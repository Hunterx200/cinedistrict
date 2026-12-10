import { Language, Movie, MovieFormat } from '../types/cinema';

function parseVotesCount(votes: string): number {
  const clean = votes.trim().toUpperCase();
  const num = parseFloat(clean);
  if (Number.isNaN(num)) return 0;
  if (clean.endsWith('M')) return num * 1_000_000;
  if (clean.endsWith('K')) return num * 1_000;
  return num;
}

function normalizeTitle(title: string): string {
  return title
    .toLowerCase()
    .replace(/\([^)]*\)/g, '')
    .replace(/[^a-z0-9]/g, '');
}

const THEME_PALETTE: Record<Language, Movie['posterTheme']> = {
  English: { from: '#0C1A2E', via: '#17345A', to: '#070A10', accent: '#38BDF8', pattern: 'spotlight' },
  Hindi: { from: '#2A0815', via: '#581227', to: '#0B0D14', accent: '#F84464', pattern: 'spotlight' },
  Bengali: { from: '#2B1B0E', via: '#4D2F16', to: '#0B0A09', accent: '#F59E0B', pattern: 'diagonal' },
  Tamil: { from: '#2B0912', via: '#521122', to: '#08090D', accent: '#F84464', pattern: 'diagonal' },
  Telugu: { from: '#331207', via: '#63230C', to: '#0B0807', accent: '#F97316', pattern: 'spotlight' },
  Kannada: { from: '#1F1A09', via: '#3D3210', to: '#090908', accent: '#EAB308', pattern: 'radial' },
  Malayalam: { from: '#08261D', via: '#104736', to: '#050B09', accent: '#10B981', pattern: 'waves' },
};

function inferLanguage(text: string, fallback: Language = 'English'): Language {
  const lower = text.toLowerCase();
  if (lower.includes('bengali')) return 'Bengali';
  if (lower.includes('tamil')) return 'Tamil';
  if (lower.includes('telugu')) return 'Telugu';
  if (lower.includes('kannada')) return 'Kannada';
  if (lower.includes('malayalam')) return 'Malayalam';
  if (lower.includes('hindi') || lower.includes('bollywood')) return 'Hindi';
  if (lower.includes('english') || lower.includes('hollywood') || lower.includes('american')) return 'English';
  return fallback;
}

function upscaleItunesPoster(url: string): string {
  return url.replace(/\/\d+x\d+bb\./i, '/600x900bb.');
}

interface ItunesEntry {
  id?: { attributes?: { 'im:id'?: string } };
  'im:name'?: { label?: string };
  'im:image'?: { label?: string }[];
  'im:artist'?: { label?: string };
  'im:releaseDate'?: { attributes?: { label?: string }; label?: string };
  summary?: { label?: string };
  category?: { attributes?: { label?: string } };
}

function mapItunesEntryToMovie(
  entry: ItunesEntry,
  rank: number,
  fallbackLang: Language = 'English'
): Movie | null {
  const title = entry['im:name']?.label?.trim();
  const images = entry['im:image'] || [];
  const rawImg = images[images.length - 1]?.label;
  if (!title || !rawImg) return null;

  const id = entry.id?.attributes?.['im:id'] || normalizeTitle(title);
  const synopsis = entry.summary?.label?.trim() || `${title} is trending in cinemas right now.`;
  const genre = entry.category?.attributes?.label?.trim() || 'Drama';
  const director = entry['im:artist']?.label?.trim() || 'Theatrical Release';
  const releaseDate =
    entry['im:releaseDate']?.attributes?.label ||
    entry['im:releaseDate']?.label?.slice(0, 4) ||
    'Trending Now';
  const lang = inferLanguage(`${title} ${synopsis}`, fallbackLang);
  const formats: MovieFormat[] = ['IMAX 2D', 'Dolby Atmos', '2D'];
  const rating = Number(Math.max(7.8, 9.3 - rank * 0.08).toFixed(1));
  const votes = `${Math.max(18, Math.round(240 - rank * 14))}.0K`;

  return {
    id: `trending-${id}`,
    title,
    language: lang,
    genres: [genre, 'Trending'],
    certification: 'UA',
    durationMins: 145,
    releaseDate,
    rating,
    votes,
    formats,
    tagline: `Trending #${rank + 1} right now`,
    posterImage: upscaleItunesPoster(rawImg),
    trailerCaptions: [
      synopsis.slice(0, 95) + (synopsis.length > 95 ? '...' : ''),
      `Available in ${formats.join(' • ')}.`,
      'Book your 3D auditorium seats now.',
    ],
    synopsis,
    director,
    cast: [],
    posterTheme: THEME_PALETTE[lang],
    isFeatured: true,
    isTrending: true,
    badge: rank < 3 ? `🔥 Trending #${rank + 1}` : 'Trending Now',
  };
}

/**
 * Sorts movies so whichever is trending highest comes first (#1 in Hero Ring & 01 in Now Showing).
 * Live chart ranks and live Wikipedia view counts take priority over static catalog scores.
 */
export function sortMoviesByTrending(
  movies: Movie[],
  liveViewsMap?: Map<string, number>,
  liveRankMap?: Map<string, number>
): Movie[] {
  const scored = movies.map((m, idx) => {
    const base =
      (m.isTrending ? 500_000 : 0) +
      (m.isFeatured ? 120_000 : 0) +
      m.rating * 35_000 +
      parseVotesCount(m.votes);

    const key = normalizeTitle(m.title.split(':')[0]);
    const fullKey = normalizeTitle(m.title);
    const liveViews = liveViewsMap?.get(fullKey) || liveViewsMap?.get(key) || 0;
    const liveRank = liveRankMap?.get(fullKey) ?? liveRankMap?.get(key);
    const rankBoost = liveRank !== undefined ? 2_500_000 + Math.max(0, 40 - liveRank) * 60_000 : 0;
    const viewsBoost = liveViews > 0 ? 1_200_000 + liveViews * 50 : 0;

    return {
      movie: m,
      score: base + rankBoost + viewsBoost,
      hasLiveSignal: liveRank !== undefined || liveViews > 0,
      idx,
    };
  });

  scored.sort((a, b) => b.score - a.score || a.idx - b.idx);

  return scored.map((entry, rank) => ({
    ...entry.movie,
    isFeatured: rank < 8 ? true : entry.movie.isFeatured,
    isTrending: rank < 5 || entry.hasLiveSignal ? true : entry.movie.isTrending,
    badge:
      rank === 0
        ? '🔥 Trending #1'
        : rank < 3 && entry.hasLiveSignal
          ? `🔥 Trending #${rank + 1}`
          : entry.movie.badge,
  }));
}

async function fetchItunesTrending(): Promise<Movie[]> {
  const feeds = [
    'https://itunes.apple.com/in/rss/topmovies/limit=12/json',
    'https://itunes.apple.com/us/rss/topmovies/limit=8/json',
  ];
  const results = await Promise.allSettled(
    feeds.map(async (url) => {
      const res = await fetch(url);
      if (!res.ok) return [] as ItunesEntry[];
      const data = (await res.json()) as { feed?: { entry?: ItunesEntry[] } };
      return data.feed?.entry || [];
    })
  );

  const merged: Movie[] = [];
  const seen = new Set<string>();
  let rank = 0;

  for (const res of results) {
    if (res.status !== 'fulfilled') continue;
    for (const entry of res.value) {
      const movie = mapItunesEntryToMovie(entry, rank);
      if (!movie) continue;
      const key = normalizeTitle(movie.title);
      if (key && !seen.has(key)) {
        seen.add(key);
        merged.push(movie);
        rank += 1;
      }
    }
  }

  return merged;
}

async function fetchWikipediaMostViewed(): Promise<Map<string, number>> {
  const viewsMap = new Map<string, number>();

  try {
    const res = await fetch(
      'https://en.wikipedia.org/w/api.php?action=query&list=mostviewed&pvimlimit=100&format=json&origin=*'
    );
    if (res.ok) {
      const data = (await res.json()) as {
        query?: { mostviewed?: { title: string; count: number }[] };
      };
      for (const item of data.query?.mostviewed || []) {
        const norm = normalizeTitle(item.title);
        if (norm) {
          viewsMap.set(norm, Math.max(viewsMap.get(norm) || 0, item.count || 0));
        }
      }
    }
  } catch {
    // ignore and try Wikimedia fallback below
  }

  if (viewsMap.size > 0) return viewsMap;

  try {
    const d = new Date(Date.now() - 2 * 86_400_000);
    const yyyy = d.getUTCFullYear();
    const mm = String(d.getUTCMonth() + 1).padStart(2, '0');
    const dd = String(d.getUTCDate()).padStart(2, '0');
    const res = await fetch(
      `https://wikimedia.org/api/rest_v1/metrics/pageviews/top/en.wikipedia/all-access/${yyyy}/${mm}/${dd}`
    );
    if (res.ok) {
      const data = (await res.json()) as {
        items?: { articles?: { article: string; views: number }[] }[];
      };
      for (const art of data.items?.[0]?.articles || []) {
        const norm = normalizeTitle(art.article.replace(/_/g, ' '));
        if (norm) {
          viewsMap.set(norm, Math.max(viewsMap.get(norm) || 0, art.views));
        }
      }
    }
  } catch {
    // ignore network errors
  }

  return viewsMap;
}

/**
 * Fetches live currently-trending movies (zero API key, CORS-enabled) from Apple Top Movies
 * and Wikipedia Most Viewed, merges any new trending titles into the catalog, and ranks them first.
 */
export async function fetchLiveTrendingOrder(
  movies: Movie[]
): Promise<{ movies: Movie[]; isLive: boolean }> {
  const [itunesRes, wikiRes] = await Promise.allSettled([
    fetchItunesTrending(),
    fetchWikipediaMostViewed(),
  ]);

  const liveTrending = itunesRes.status === 'fulfilled' ? itunesRes.value : [];
  const viewsMap = wikiRes.status === 'fulfilled' ? wikiRes.value : new Map<string, number>();

  const liveRankMap = new Map<string, number>();
  const existingKeys = new Set(movies.map((m) => normalizeTitle(m.title)));
  const newTrendingMovies: Movie[] = [];

  liveTrending.forEach((tm, idx) => {
    const key = normalizeTitle(tm.title);
    if (key && !liveRankMap.has(key)) {
      liveRankMap.set(key, idx);
    }
    if (key && !existingKeys.has(key)) {
      existingKeys.add(key);
      newTrendingMovies.push(tm);
    }
  });

  const combined = [...newTrendingMovies, ...movies];
  const isLive = liveTrending.length > 0 || viewsMap.size > 0;

  return {
    movies: sortMoviesByTrending(combined, viewsMap, liveRankMap),
    isLive,
  };
}
