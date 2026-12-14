import { db } from './db';
import { MOVIES } from '../src/data/movies';
import { fetchLiveTrendingOrder, sortMoviesByTrending } from '../src/services/trending';
import type { Language, Movie, MovieFormat } from '../src/types/cinema';

const CACHE_KEY = 'main_catalog';
const CACHE_TTL_MS = 6 * 60 * 60 * 1000; // 6 hours auto-refresh
let inflightRefresh: Promise<{ movies: Movie[]; isLive: boolean; updatedAt: number }> | null = null;

const LANG_CODE_TO_NAME: Record<string, Language> = {
  en: 'English',
  hi: 'Hindi',
  bn: 'Bengali',
  ta: 'Tamil',
  te: 'Telugu',
  kn: 'Kannada',
  ml: 'Malayalam',
};

const THEME_PALETTE: Record<Language, Movie['posterTheme']> = {
  English: { from: '#0C1A2E', via: '#17345A', to: '#070A10', accent: '#38BDF8', pattern: 'spotlight' },
  Hindi: { from: '#2A0815', via: '#581227', to: '#0B0D14', accent: '#F84464', pattern: 'spotlight' },
  Bengali: { from: '#2B1B0E', via: '#4D2F16', to: '#0B0A09', accent: '#F59E0B', pattern: 'diagonal' },
  Tamil: { from: '#2B0912', via: '#521122', to: '#08090D', accent: '#F84464', pattern: 'diagonal' },
  Telugu: { from: '#331207', via: '#63230C', to: '#0B0807', accent: '#F97316', pattern: 'spotlight' },
  Kannada: { from: '#1F1A09', via: '#3D3210', to: '#090908', accent: '#EAB308', pattern: 'radial' },
  Malayalam: { from: '#08261D', via: '#104736', to: '#050B09', accent: '#10B981', pattern: 'waves' },
};

const TMDB_GENRES: Record<number, string> = {
  28: 'Action',
  12: 'Adventure',
  16: 'Animation',
  35: 'Comedy',
  80: 'Crime',
  18: 'Drama',
  10751: 'Family',
  14: 'Fantasy',
  36: 'Historical',
  27: 'Horror',
  10402: 'Musical',
  9648: 'Mystery',
  10749: 'Romance',
  878: 'Sci-Fi',
  53: 'Thriller',
};

interface TmdbItem {
  id: number;
  title?: string;
  original_title?: string;
  original_language?: string;
  overview?: string;
  poster_path?: string | null;
  release_date?: string;
  vote_average?: number;
  vote_count?: number;
  genre_ids?: number[];
  adult?: boolean;
}

async function fetchTmdbServerCatalog(token: string): Promise<Movie[]> {
  const fetchPath = async (p: string): Promise<TmdbItem[]> => {
    const res = await fetch(`https://api.themoviedb.org/3${p}`, {
      headers: { Authorization: `Bearer ${token}`, Accept: 'application/json' },
    });
    if (!res.ok) return [];
    const data = (await res.json()) as { results?: TmdbItem[] };
    return data.results || [];
  };

  const langs = Object.keys(LANG_CODE_TO_NAME);
  const [trending, nowPlaying, upcoming, ...discover] = await Promise.all([
    fetchPath('/trending/movie/day?region=IN'),
    fetchPath('/movie/now_playing?region=IN&page=1'),
    fetchPath('/movie/upcoming?region=IN&page=1'),
    ...langs.map((code) =>
      fetchPath(`/discover/movie?with_original_language=${code}&sort_by=popularity.desc&include_adult=false&page=1`)
    ),
  ]);

  const seen = new Set<number>();
  const rankMap = new Map<string, number>();
  const list: Movie[] = [];

  const pushGroup = (items: TmdbItem[], markTrending: boolean, maxCount: number) => {
    const valid = items.filter((m) => Boolean(m.poster_path) && !seen.has(m.id)).slice(0, maxCount);
    for (const item of valid) {
      seen.add(item.id);
      const lang: Language = LANG_CODE_TO_NAME[item.original_language || ''] || 'Hindi';
      const genres =
        item.genre_ids?.map((id) => TMDB_GENRES[id]).filter(Boolean).slice(0, 3) || ['Drama'];
      if (genres.length === 0) genres.push('Drama');
      const rating = Number(Math.min(9.8, Math.max(6.8, item.vote_average || 8.3)).toFixed(1));
      const votesCount = item.vote_count || 450;
      const votes = votesCount >= 1000 ? `${(votesCount / 1000).toFixed(1)}K` : String(votesCount);
      const formats: MovieFormat[] = ['IMAX 2D', 'Dolby Atmos', '2D'];
      const title = item.title || item.original_title || 'Untitled';
      const normKey = title.toLowerCase().replace(/\([^)]*\)/g, '').replace(/[^a-z0-9]/g, '');
      if (markTrending && normKey && !rankMap.has(normKey)) {
        rankMap.set(normKey, list.length);
      }

      list.push({
        id: `tmdb-${item.id}`,
        title,
        nativeTitle: item.original_title && item.original_title !== title ? item.original_title : undefined,
        language: lang,
        genres,
        certification: item.adult ? 'A' : 'UA',
        durationMins: 145,
        releaseDate: item.release_date || 'Trending Now',
        rating,
        votes,
        formats,
        tagline: markTrending ? 'Trending & Now Showing' : 'In Cinemas',
        posterImage: item.poster_path ? `https://image.tmdb.org/t/p/w500${item.poster_path}` : '',
        trailerCaptions: [
          item.overview ? item.overview.slice(0, 95) + '...' : `Experience ${title} in cinemas.`,
          `Available in ${formats.join(' • ')}.`,
        ],
        synopsis: item.overview || `${title} is playing in cinemas.`,
        director: 'Theatrical Release',
        cast: [],
        posterTheme: THEME_PALETTE[lang],
        isFeatured: markTrending,
        isTrending: markTrending,
      });
    }
  };

  pushGroup(trending, true, 8);
  pushGroup(nowPlaying, true, 6);
  pushGroup(upcoming, true, 6);
  discover.forEach((group) => pushGroup(group, false, 4));

  return sortMoviesByTrending(list, undefined, rankMap);
}

async function fetchWikipediaYearFilms(year: number, lang: 'Hindi' | 'Bengali'): Promise<Movie[]> {
  try {
    const query = encodeURIComponent(`${year} ${lang} film`);
    const url = `https://en.wikipedia.org/w/api.php?action=query&generator=search&gsrsearch=${query}&gsrlimit=8&prop=pageimages|extracts&pilicense=any&exintro=1&explaintext=1&pithumbsize=500&format=json&origin=*`;
    const res = await fetch(url, { headers: { 'User-Agent': 'CineDistrict/1.0' } });
    if (!res.ok) return [];
    const data = (await res.json()) as {
      query?: {
        pages?: Record<
          string,
          { pageid: number; title?: string; pageimage?: string; extract?: string; thumbnail?: { source?: string } }
        >;
      };
    };

    const pages = Object.values(data.query?.pages || {});
    return pages
      .filter((p) => {
        if (!p.title || !p.thumbnail?.source) return false;
        const firstLine = (p.extract || '').trim().split('\n')[0].slice(0, 260).toLowerCase();
        if (
          /\b(actor|actress|director|filmmaker|screenwriter|producer|composer|singer|musician|politician|born\s+\d{4})\b/i.test(
            firstLine
          )
        ) {
          return false;
        }
        const imgName = `${p.pageimage || ''} ${p.thumbnail.source}`.toLowerCase();
        if (/(portrait|cropped|awards|festival|premiere|headshot|actor|actress)/i.test(imgName)) {
          return false;
        }
        return (
          (/\b(film|movie|motion picture)\b/i.test(firstLine) || /\(film\)/i.test(p.title)) &&
          firstLine.includes(String(year))
        );
      })
      .slice(0, 4)
      .map((p) => {
        const cleanTitle = p.title!.replace(/\s*\([^)]*film[^)]*\)/i, '').trim();
        const extract = (p.extract || '').trim();
        return {
          id: `wiki-auto-${p.pageid}`,
          title: cleanTitle,
          language: lang,
          genres: ['Drama', 'New Release'],
          certification: 'UA',
          durationMins: 142,
          releaseDate: String(year),
          rating: 8.7,
          votes: '34.5K',
          formats: ['2D', 'Dolby Atmos'],
          tagline: `${year} ${lang} theatrical release`,
          posterImage: p.thumbnail!.source!,
          trailerCaptions: [extract.slice(0, 95) + (extract.length > 95 ? '...' : '')],
          synopsis: extract || `${cleanTitle} is a ${year} ${lang} feature film.`,
          director: 'Theatrical Release',
          cast: [],
          posterTheme: THEME_PALETTE[lang],
          isFeatured: true,
          isTrending: true,
          badge: `${year} Release`,
        };
      });
  } catch {
    return [];
  }
}

export async function refreshLiveCatalog(): Promise<{
  movies: Movie[];
  isLive: boolean;
  updatedAt: number;
}> {
  if (inflightRefresh) return inflightRefresh;

  inflightRefresh = (async () => {
    const tmdbToken = (process.env.TMDB_TOKEN || process.env.VITE_TMDB_TOKEN || '').trim();
    let finalMovies: Movie[] = [];
    let isLive = false;

    if (tmdbToken.length > 10) {
      try {
        const tmdbMovies = await fetchTmdbServerCatalog(tmdbToken);
        if (tmdbMovies.length > 0) {
          finalMovies = tmdbMovies;
          isLive = true;
        }
      } catch {
        // fall back to zero-key live trending below
      }
    }

    if (finalMovies.length === 0) {
      const currentYear = new Date().getFullYear();
      const [wikiHindi, wikiBengali] = await Promise.all([
        fetchWikipediaYearFilms(currentYear, 'Hindi'),
        fetchWikipediaYearFilms(currentYear, 'Bengali'),
      ]);

      const existingNorm = new Set<string>();
      for (const m of MOVIES) {
        const full = m.title.toLowerCase().replace(/[^a-z0-9]/g, '');
        const base = m.title.split(':')[0].toLowerCase().replace(/[^a-z0-9]/g, '');
        if (full) existingNorm.add(full);
        if (base && base.length >= 4) existingNorm.add(base);
      }

      const dynamicYearFilms = [...wikiHindi, ...wikiBengali].filter((m) => {
        const full = m.title.toLowerCase().replace(/[^a-z0-9]/g, '');
        const base = m.title.split(':')[0].toLowerCase().replace(/[^a-z0-9]/g, '');
        if (!full || existingNorm.has(full) || (base && existingNorm.has(base))) {
          return false;
        }
        existingNorm.add(full);
        if (base && base.length >= 4) existingNorm.add(base);
        return true;
      });

      const mergedPool = [...dynamicYearFilms, ...MOVIES];
      const zeroKeyResult = await fetchLiveTrendingOrder(mergedPool);
      finalMovies = zeroKeyResult.movies;
      isLive = zeroKeyResult.isLive || dynamicYearFilms.length > 0;
    }

    const updatedAt = Date.now();
    try {
      db.prepare(
        'INSERT OR REPLACE INTO live_catalog_cache (cache_key, payload_json, updated_at) VALUES (?, ?, ?)'
      ).run(CACHE_KEY, JSON.stringify({ movies: finalMovies, isLive }), updatedAt);
    } catch {
      // ignore cache write failure
    }

    return { movies: finalMovies, isLive, updatedAt };
  })().finally(() => {
    inflightRefresh = null;
  });

  return inflightRefresh;
}

export async function getLiveCatalogFromCacheOrRefresh(): Promise<{
  movies: Movie[];
  isLive: boolean;
  updatedAt: number;
}> {
  const row = db
    .prepare('SELECT payload_json, updated_at FROM live_catalog_cache WHERE cache_key = ?')
    .get(CACHE_KEY) as { payload_json: string; updated_at: number } | undefined;

  if (row) {
    try {
      const parsed = JSON.parse(row.payload_json) as { movies: Movie[]; isLive: boolean };
      const isStale = Date.now() - row.updated_at > CACHE_TTL_MS;
      if (isStale) {
        // Trigger background refresh without blocking current visitor
        refreshLiveCatalog().catch(() => {});
      }
      if (Array.isArray(parsed.movies) && parsed.movies.length > 0) {
        return { movies: parsed.movies, isLive: parsed.isLive, updatedAt: row.updated_at };
      }
    } catch {
      // fall through to fresh refresh
    }
  }

  return refreshLiveCatalog();
}

export function startCatalogAutoRefreshScheduler() {
  // Warm up cache shortly after server boot, then auto-refresh every 6 hours
  setTimeout(() => {
    getLiveCatalogFromCacheOrRefresh().catch(() => {});
  }, 1500);
  setInterval(() => {
    refreshLiveCatalog().catch(() => {});
  }, CACHE_TTL_MS);
}
