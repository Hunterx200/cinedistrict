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

function getReleaseYearScore(releaseDate: string): number {
  const match = releaseDate.match(/\b(20\d{2})\b/);
  if (match) return parseInt(match[1], 10) * 100_000;
  if (/now|trending|featured|upcoming|diwali|2026|2027/i.test(releaseDate)) return 2026 * 100_000;
  return 2022 * 100_000;
}

/**
 * Sorts movies strictly in 1st, 2nd, 3rd sequence:
 * 1. Live chart rank (#1, #2, #3...) in exact order
 * 2. Live Wikipedia views
 * 3. Newest releases & trending catalog titles
 */
export function sortMoviesByTrending(
  movies: Movie[],
  liveViewsMap?: Map<string, number>,
  liveRankMap?: Map<string, number>
): Movie[] {
  const scored = movies.map((m, idx) => {
    const base =
      getReleaseYearScore(m.releaseDate) +
      (m.isTrending ? 500_000 : 0) +
      (m.isFeatured ? 120_000 : 0) +
      m.rating * 10_000 +
      Math.min(100_000, parseVotesCount(m.votes) * 0.1);

    const key = normalizeTitle(m.title.split(':')[0]);
    const fullKey = normalizeTitle(m.title);
    const liveViews = liveViewsMap?.get(fullKey) || liveViewsMap?.get(key) || 0;
    const liveRank = liveRankMap?.get(fullKey) ?? liveRankMap?.get(key);

    // Dominant tier weights so #1, #2, #3 live sequence is NEVER overridden by static votes
    const rankBoost = liveRank !== undefined ? 100_000_000 - liveRank * 1_000_000 : 0;
    const viewsBoost = liveViews > 0 ? 10_000_000 + liveViews * 10 : 0;

    return {
      movie: m,
      score: rankBoost + viewsBoost + base,
      hasLiveSignal: liveRank !== undefined || liveViews > 0,
      idx,
    };
  });

  scored.sort((a, b) => b.score - a.score || a.idx - b.idx);

  const rankedPool = scored.map((entry) => ({
    ...entry.movie,
    hasLiveSignal: entry.hasLiveSignal,
  }));

  // Sequence: 3 Hindi/Pan-Indian movies followed by 1 slot alternating Bengali & English
  // (keeps Hindi/Indian movies at 3 parts and Bengali + English sharing the 1-part spotlight slot)
  const mainIndianQueue = rankedPool.filter(
    (m) => m.language !== 'English' && m.language !== 'Bengali'
  );
  const bengaliQueue = rankedPool.filter((m) => m.language === 'Bengali');
  const maxEnglish = Math.max(2, Math.floor((mainIndianQueue.length + bengaliQueue.length) / 3));
  const englishQueue = rankedPool.filter((m) => m.language === 'English').slice(0, maxEnglish);
  const interleaved: typeof rankedPool = [];

  let mIdx = 0;
  let bIdx = 0;
  let eIdx = 0;
  let preferBengali = true;

  while (mIdx < mainIndianQueue.length || bIdx < bengaliQueue.length || eIdx < englishQueue.length) {
    for (let k = 0; k < 3 && mIdx < mainIndianQueue.length; k++) {
      interleaved.push(mainIndianQueue[mIdx++]);
    }

    if (preferBengali) {
      if (bIdx < bengaliQueue.length) {
        interleaved.push(bengaliQueue[bIdx++]);
      } else if (eIdx < englishQueue.length) {
        interleaved.push(englishQueue[eIdx++]);
      }
    } else {
      if (eIdx < englishQueue.length) {
        interleaved.push(englishQueue[eIdx++]);
      } else if (bIdx < bengaliQueue.length) {
        interleaved.push(bengaliQueue[bIdx++]);
      }
    }
    preferBengali = !preferBengali;
  }

  return interleaved.map((movie, rank) => {
    const { hasLiveSignal, ...cleanMovie } = movie;
    return {
      ...cleanMovie,
      // Top 8 (6 Indian + 2 English) are the Hero Spotlight featured trending & new releases
      isFeatured: rank < 8,
      isTrending: rank < 8 || hasLiveSignal ? true : cleanMovie.isTrending,
      badge:
        rank < 3
          ? `🔥 #${rank + 1} Trending`
          : cleanMovie.badge,
    };
  });
}

async function fetchItunesTrending(): Promise<Movie[]> {
  const feeds = [
    'https://itunes.apple.com/in/rss/topmovies/limit=12/json',
    'https://itunes.apple.com/us/rss/topmovies/limit=4/json',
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
  const existingKeys = new Set<string>();
  for (const m of movies) {
    const full = normalizeTitle(m.title);
    const base = normalizeTitle(m.title.split(':')[0]);
    if (full) existingKeys.add(full);
    if (base && base.length >= 4) existingKeys.add(base);
  }
  const newTrendingMovies: Movie[] = [];

  liveTrending.forEach((tm, idx) => {
    const key = normalizeTitle(tm.title);
    const baseKey = normalizeTitle(tm.title.split(':')[0]);
    if (key && !liveRankMap.has(key)) {
      liveRankMap.set(key, idx);
    }
    if (key && !existingKeys.has(key) && !(baseKey && existingKeys.has(baseKey))) {
      existingKeys.add(key);
      if (baseKey && baseKey.length >= 4) existingKeys.add(baseKey);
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
