import { Certification, Language, Movie, MovieFormat } from '../types/cinema';

const TMDB_BASE = 'https://api.themoviedb.org/3';
const TMDB_IMG_BASE = 'https://image.tmdb.org/t/p/w500';

const LANG_CODE_TO_NAME: Record<string, Language> = {
  en: 'English',
  hi: 'Hindi',
  bn: 'Bengali',
  ta: 'Tamil',
  te: 'Telugu',
  kn: 'Kannada',
  ml: 'Malayalam',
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

const THEME_PALETTE: Record<Language, Movie['posterTheme']> = {
  English: { from: '#0C1A2E', via: '#17345A', to: '#070A10', accent: '#38BDF8', pattern: 'spotlight' },
  Hindi: { from: '#2A0815', via: '#581227', to: '#0B0D14', accent: '#F84464', pattern: 'spotlight' },
  Bengali: { from: '#2B1B0E', via: '#4D2F16', to: '#0B0A09', accent: '#F59E0B', pattern: 'diagonal' },
  Tamil: { from: '#2B0912', via: '#521122', to: '#08090D', accent: '#F84464', pattern: 'diagonal' },
  Telugu: { from: '#331207', via: '#63230C', to: '#0B0807', accent: '#F97316', pattern: 'spotlight' },
  Kannada: { from: '#1F1A09', via: '#3D3210', to: '#090908', accent: '#EAB308', pattern: 'radial' },
  Malayalam: { from: '#08261D', via: '#104736', to: '#050B09', accent: '#10B981', pattern: 'waves' },
};

const ACCENT_COLORS = ['#F84464', '#F59E0B', '#38BDF8', '#10B981', '#A855F7'];

interface TmdbMovieItem {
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

interface TmdbDetailResponse extends TmdbMovieItem {
  runtime?: number;
  tagline?: string;
  genres?: { id: number; name: string }[];
  credits?: {
    cast?: { name: string; character?: string; profile_path?: string | null }[];
    crew?: { name: string; job?: string }[];
  };
  videos?: {
    results?: { key: string; site: string; type: string; official?: boolean }[];
  };
  release_dates?: {
    results?: {
      iso_3166_1: string;
      release_dates: { certification: string }[];
    }[];
  };
}

const enrichCache = new Map<string, Movie>();

function getToken(): string {
  return (import.meta.env.VITE_TMDB_TOKEN || '').trim();
}

export function hasTmdbConfig(): boolean {
  return getToken().length > 10;
}

async function tmdbFetch<T>(path: string): Promise<T> {
  const token = getToken();
  const res = await fetch(`${TMDB_BASE}${path}`, {
    headers: {
      Authorization: `Bearer ${token}`,
      Accept: 'application/json',
    },
  });
  if (!res.ok) {
    throw new Error(`TMDB HTTP ${res.status}`);
  }
  return res.json() as Promise<T>;
}

function formatVotes(count: number): string {
  if (count >= 1000) return `${(count / 1000).toFixed(1)}K`;
  return String(Math.max(120, count));
}

function inferFormats(genres: string[], rating: number): MovieFormat[] {
  const formats: MovieFormat[] = ['2D'];
  if (genres.includes('Action') || genres.includes('Sci-Fi') || rating >= 7.8) {
    formats.unshift('Dolby Atmos');
  }
  if (genres.includes('Action') || genres.includes('Adventure') || genres.includes('Fantasy')) {
    formats.unshift('IMAX 2D');
  }
  return formats;
}

function getInitials(name: string): string {
  return name
    .split(' ')
    .filter(Boolean)
    .slice(0, 2)
    .map((p) => p[0].toUpperCase())
    .join('');
}

export function mapTmdbToMovie(item: TmdbMovieItem, isFeatured = false): Movie {
  const lang: Language = LANG_CODE_TO_NAME[item.original_language || ''] || 'Hindi';
  const genres =
    item.genre_ids && item.genre_ids.length > 0
      ? item.genre_ids.map((id) => TMDB_GENRES[id]).filter(Boolean).slice(0, 3)
      : ['Drama'];
  if (genres.length === 0) genres.push('Drama');

  const rawRating = item.vote_average && item.vote_average > 0 ? item.vote_average : 8.2;
  const rating = Number(Math.min(9.8, Math.max(6.2, rawRating)).toFixed(1));
  const title = item.title || item.original_title || 'Untitled';
  const posterImage = item.poster_path ? `${TMDB_IMG_BASE}${item.poster_path}` : '';

  return {
    id: `tmdb-${item.id}`,
    title,
    nativeTitle: item.original_title && item.original_title !== title ? item.original_title : undefined,
    language: lang,
    genres,
    certification: item.adult ? 'A' : 'UA',
    durationMins: 145,
    releaseDate: item.release_date || 'In Cinemas',
    rating,
    votes: formatVotes(item.vote_count || 450),
    formats: inferFormats(genres, rating),
    tagline: 'Now showing in theatres near you.',
    posterImage,
    trailerCaptions: [
      item.overview ? item.overview.slice(0, 95) + '...' : `Experience ${title} on the big screen.`,
      `Available in ${inferFormats(genres, rating).join(' • ')}.`,
      'Book your 3D auditorium seats now.',
    ],
    synopsis: item.overview || `${title} is playing in cinemas across India.`,
    director: 'Theatrical Release',
    cast: [],
    posterTheme: THEME_PALETTE[lang],
    isFeatured,
    isTrending: rating >= 7.5,
    badge: isFeatured ? 'New Release' : undefined,
  };
}

/**
 * Fetches currently trending + now-playing + popular theatrical releases across Indian languages.
 */
export async function fetchLiveCatalog(): Promise<Movie[]> {
  const langs = Object.keys(LANG_CODE_TO_NAME);
  const [trendingRes, nowPlayingRes, ...discoverResponses] = await Promise.all([
    tmdbFetch<{ results: TmdbMovieItem[] }>('/trending/movie/day?region=IN').catch(() => ({
      results: [] as TmdbMovieItem[],
    })),
    tmdbFetch<{ results: TmdbMovieItem[] }>('/movie/now_playing?region=IN&page=1').catch(() => ({
      results: [] as TmdbMovieItem[],
    })),
    ...langs.map((code) =>
      tmdbFetch<{ results: TmdbMovieItem[] }>(
        `/discover/movie?with_original_language=${code}&sort_by=popularity.desc&include_adult=false&page=1`
      )
    ),
  ]);

  const movies: Movie[] = [];
  const seenIds = new Set<number>();

  const pushItems = (items: TmdbMovieItem[], markTrending: boolean, maxCount: number) => {
    const valid = items.filter((m) => Boolean(m.poster_path) && !seenIds.has(m.id)).slice(0, maxCount);
    valid.forEach((item, idx) => {
      seenIds.add(item.id);
      const mapped = mapTmdbToMovie(item, markTrending || idx === 0);
      if (markTrending) {
        mapped.isTrending = true;
        mapped.isFeatured = true;
        mapped.badge = movies.length < 3 ? `🔥 Trending #${movies.length + 1}` : 'Trending Now';
      }
      movies.push(mapped);
    });
  };

  pushItems(trendingRes.results || [], true, 8);
  pushItems(nowPlayingRes.results || [], true, 6);
  discoverResponses.forEach((res) => {
    pushItems(res.results || [], false, 4);
  });

  return movies;
}

/**
 * Searches TMDB globally for any movie matching `query`.
 */
export async function searchTmdbMovies(query: string): Promise<Movie[]> {
  const q = encodeURIComponent(query.trim());
  if (!q) return [];
  const data = await tmdbFetch<{ results: TmdbMovieItem[] }>(
    `/search/movie?query=${q}&include_adult=false&page=1`
  );
  return (data.results || [])
    .filter((m) => Boolean(m.poster_path))
    .slice(0, 12)
    .map((m) => mapTmdbToMovie(m, false));
}

/**
 * Lazily fetches full credits, runtime, certification, and official YouTube trailer ID for a TMDB movie.
 */
export async function enrichTmdbMovie(movie: Movie): Promise<Movie> {
  if (!movie.id.startsWith('tmdb-') || !hasTmdbConfig()) return movie;
  const cached = enrichCache.get(movie.id);
  if (cached) return cached;

  const tmdbId = movie.id.replace('tmdb-', '');
  try {
    const detail = await tmdbFetch<TmdbDetailResponse>(
      `/movie/${tmdbId}?append_to_response=credits,videos,release_dates`
    );

    const director =
      detail.credits?.crew?.find((c) => c.job === 'Director')?.name || movie.director;

    const cast = (detail.credits?.cast || []).slice(0, 3).map((c, idx) => ({
      name: c.name,
      role: c.character || 'Lead',
      initials: getInitials(c.name),
      accentColor: ACCENT_COLORS[idx % ACCENT_COLORS.length],
      photoUrl: c.profile_path ? `https://image.tmdb.org/t/p/w185${c.profile_path}` : undefined,
    }));

    const ytVideos = (detail.videos?.results || []).filter(
      (v) => v.site === 'YouTube' && (v.type === 'Trailer' || v.type === 'Teaser')
    );
    const preferredYt = ytVideos.find((v) => v.official) || ytVideos[0];

    const indiaCert = detail.release_dates?.results
      ?.find((r) => r.iso_3166_1 === 'IN')
      ?.release_dates?.find((d) => d.certification)?.certification;

    const mappedCert: Certification =
      indiaCert === 'U' || indiaCert === 'UA' || indiaCert === 'A'
        ? indiaCert
        : movie.certification;

    const enriched: Movie = {
      ...movie,
      durationMins: detail.runtime && detail.runtime > 0 ? detail.runtime : movie.durationMins,
      tagline: detail.tagline || movie.tagline,
      director,
      cast: cast.length > 0 ? cast : movie.cast,
      certification: mappedCert,
      youtubeTrailerId: preferredYt?.key || movie.youtubeTrailerId,
    };

    enrichCache.set(movie.id, enriched);
    return enriched;
  } catch {
    return movie;
  }
}
