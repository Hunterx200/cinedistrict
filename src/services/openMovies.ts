import { Language, Movie } from '../types/cinema';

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

function inferLanguageFromText(text: string): Language {
  const lower = text.toLowerCase();
  if (lower.includes('bengali')) return 'Bengali';
  if (lower.includes('tamil')) return 'Tamil';
  if (lower.includes('telugu')) return 'Telugu';
  if (lower.includes('kannada')) return 'Kannada';
  if (lower.includes('malayalam')) return 'Malayalam';
  if (lower.includes('hindi') || lower.includes('bollywood')) return 'Hindi';
  return 'English';
}

interface ImdbSuggestionItem {
  id: string;
  l?: string; // Title
  q?: string; // Type label e.g. 'feature'
  qid?: string; // 'movie'
  s?: string; // Starring cast
  y?: number; // Release year
  i?: {
    imageUrl?: string;
  };
}

interface WikiPage {
  pageid: number;
  title: string;
  extract?: string;
  pageimage?: string;
  thumbnail?: { source: string };
}

function optimizeImdbPoster(url: string): string {
  // Resize huge Amazon/IMDb posters to 420px wide for fast mobile/iPhone loading
  return url.replace(/\._V1_.*\.(jpg|jpeg|png)$/i, '._V1_UX420_.$1');
}

async function searchImdbSuggestions(query: string): Promise<Movie[]> {
  const clean = query.trim().toLowerCase().replace(/[^a-z0-9 ]/g, '');
  if (clean.length < 2) return [];

  const encoded = encodeURIComponent(clean);
  const res = await fetch(`https://v3.sg.media-imdb.com/suggestion/x/${encoded}.json`);
  if (!res.ok) return [];

  const data = (await res.json()) as { d?: ImdbSuggestionItem[] };
  return (data.d || [])
    .filter(
      (item) =>
        item.l &&
        item.i?.imageUrl &&
        item.id.startsWith('tt') &&
        (item.qid === 'movie' || item.q === 'feature')
    )
    .slice(0, 8)
    .map((item) => {
      const title = item.l!;
      const castNames = (item.s || '')
        .split(',')
        .map((c) => c.trim())
        .filter(Boolean)
        .slice(0, 3);
      const cast = castNames.map((name, idx) => ({
        name,
        role: 'Cast',
        initials: name
          .split(' ')
          .filter(Boolean)
          .slice(0, 2)
          .map((p) => p[0].toUpperCase())
          .join(''),
        accentColor: ACCENT_COLORS[idx % ACCENT_COLORS.length],
      }));

      const lang = inferLanguageFromText(`${title} ${item.s || ''}`);
      return {
        id: `imdb-${item.id}`,
        title,
        language: lang,
        genres: ['Feature', 'Cinema'],
        certification: 'UA',
        durationMins: 148,
        releaseDate: item.y ? String(item.y) : 'In Cinemas',
        rating: 8.7,
        votes: '42.0K',
        formats: ['2D', 'IMAX 2D', 'Dolby Atmos'],
        tagline: item.s ? `Starring ${item.s}` : 'Now available for 3D cinema booking',
        posterImage: optimizeImdbPoster(item.i!.imageUrl!),
        trailerCaptions: [
          title,
          item.s ? `Starring ${item.s}` : 'Experience it in 3D Cinema Hall',
          'Available in 2D • IMAX 2D • Dolby Atmos',
        ],
        synopsis: item.s
          ? `${title}${item.y ? ` (${item.y})` : ''} starring ${item.s}.`
          : `${title} — book your 3D auditorium seats now.`,
        director: 'Feature Film',
        cast,
        posterTheme: THEME_PALETTE[lang],
        isTrending: true,
      };
    });
}

async function searchWikipediaMovies(query: string): Promise<Movie[]> {
  const q = encodeURIComponent(`${query.trim()} film`);
  const url = `https://en.wikipedia.org/w/api.php?action=query&generator=search&gsrsearch=${q}&gsrlimit=6&prop=pageimages|extracts&pilicense=any&exintro=1&explaintext=1&pithumbsize=420&format=json&origin=*`;
  const res = await fetch(url);
  if (!res.ok) return [];
  const data = (await res.json()) as { query?: { pages?: Record<string, WikiPage> } };
  const pages = Object.values(data.query?.pages || {});

  return pages
    .filter((p) => {
      if (!p.thumbnail?.source) return false;
      const extract = (p.extract || '').trim();
      const firstLine = extract.split('\n')[0].slice(0, 260).toLowerCase();
      // Reject actor/actress/director/crew biography pages
      if (
        /\b(actor|actress|director|filmmaker|screenwriter|producer|composer|cinematographer|singer|musician|model|politician|born\s+\d{4})\b/i.test(
          firstLine
        )
      ) {
        return false;
      }
      // Reject Wikipedia thumbnails that are clearly person portraits / event photos
      const imgName = (p.pageimage || '').toLowerCase();
      if (
        /(cropped|portrait|awards|festival|premiere|launch|press|interview|event|snapped|promoting|actor|actress|director)/i.test(
          imgName
        )
      ) {
        return false;
      }
      // Accept only actual movie/film articles
      return /\b(film|movie|motion picture)\b/i.test(firstLine) || /\(film\)/i.test(p.title);
    })
    .map((p) => {
      const cleanTitle = p.title.replace(/\s*\([^)]*film[^)]*\)/i, '').trim();
      const extract = (p.extract || '').trim();
      const lang = inferLanguageFromText(extract);

      return {
        id: `wiki-${p.pageid}`,
        title: cleanTitle,
        language: lang,
        genres: ['Drama', 'Feature'],
        certification: 'UA',
        durationMins: 145,
        releaseDate: 'Featured',
        rating: 8.5,
        votes: '18.2K',
        formats: ['2D', 'Dolby Atmos'],
        tagline: 'Live catalog discovery via Wikipedia',
        posterImage: p.thumbnail!.source,
        trailerCaptions: [
          extract.slice(0, 95) + (extract.length > 95 ? '...' : ''),
          `Now available for 3D cinema booking in ${lang}.`,
        ],
        synopsis: extract || `${cleanTitle} is a ${lang}-language feature film.`,
        director: 'Feature Film',
        cast: [],
        posterTheme: THEME_PALETTE[lang],
      };
    });
}

/**
 * Zero-key live movie search & 2-letter autocomplete combining
 * IMDb's public suggestion endpoint and Wikipedia's API.
 */
export async function searchOpenMovies(query: string): Promise<Movie[]> {
  if (query.trim().length < 2) return [];

  const [imdbRes, wikiRes] = await Promise.allSettled([
    searchImdbSuggestions(query),
    searchWikipediaMovies(query),
  ]);

  const combined: Movie[] = [];
  const seen = new Set<string>();

  const pushUnique = (list: Movie[]) => {
    for (const m of list) {
      const key = m.title.toLowerCase().replace(/[^a-z0-9]/g, '');
      if (key && !seen.has(key)) {
        seen.add(key);
        combined.push(m);
      }
    }
  };

  if (imdbRes.status === 'fulfilled') pushUnique(imdbRes.value);
  if (wikiRes.status === 'fulfilled') pushUnique(wikiRes.value);

  return combined.slice(0, 12);
}

const trailerCache = new Map<string, string>();

async function isYoutubeEmbeddable(videoId: string): Promise<boolean> {
  try {
    const res = await fetch(
      `https://www.youtube.com/oembed?url=https://www.youtube.com/watch?v=${videoId}&format=json`
    );
    return res.ok;
  } catch {
    return true;
  }
}

const PIPED_INSTANCES = [
  'https://api.piped.private.coffee',
  'https://pipedapi.kavin.rocks',
  'https://pipedapi.adminforge.de',
];

/**
 * Resolves a real YouTube trailer ID for any searched movie with zero API key
 * using CORS-enabled Piped search APIs, verifying embeddability via YouTube oEmbed.
 */
export async function enrichOpenMovieTrailer(
  movie: Movie,
  skipIds?: Set<string>
): Promise<Movie> {
  if (movie.youtubeTrailerId && !skipIds?.has(movie.youtubeTrailerId)) return movie;
  const cached = trailerCache.get(movie.id);
  if (cached && !skipIds?.has(cached)) return { ...movie, youtubeTrailerId: cached };

  try {
    const yearHint =
      movie.releaseDate && /^\d{4}/.test(movie.releaseDate)
        ? movie.releaseDate.slice(0, 4)
        : '';
    const q = encodeURIComponent(`${movie.title} ${yearHint} official trailer`.trim());

    // 1. Prefer our own backend /api/trailer (TMDB -> YouTube -> iTunes MP4)
    let serverVideoUrl: string | undefined;
    try {
      const skipQuery = skipIds && skipIds.size > 0 ? `&skip=${encodeURIComponent(Array.from(skipIds).join(','))}` : '';
      const serverRes = await fetch(
        `/api/trailer?title=${encodeURIComponent(movie.title)}&year=${encodeURIComponent(yearHint)}${skipQuery}`
      );
      if (serverRes.ok) {
        const serverData = (await serverRes.json()) as {
          youtubeTrailerId?: string | null;
          trailerVideoUrl?: string | null;
        };
        if (serverData.youtubeTrailerId && !skipIds?.has(serverData.youtubeTrailerId)) {
          trailerCache.set(movie.id, serverData.youtubeTrailerId);
          return { ...movie, youtubeTrailerId: serverData.youtubeTrailerId };
        }
        if (serverData.trailerVideoUrl) {
          serverVideoUrl = serverData.trailerVideoUrl;
        }
      }
    } catch {
      // Fallback to Piped instances below
    }

    let items: { url?: string; title?: string }[] = [];
    for (const base of PIPED_INSTANCES) {
      try {
        const res = await fetch(`${base}/search?q=${q}&filter=videos`);
        if (!res.ok) continue;
        const data = (await res.json()) as {
          items?: { url?: string; title?: string }[];
        };
        if (data.items && data.items.length > 0) {
          items = data.items;
          break;
        }
      } catch {
        // try next Piped instance
      }
    }

    if (items.length > 0) {
      const prioritized = [
        ...items.filter((it) => it.url && /trailer|teaser/i.test(it.title || '')),
        ...items.filter((it) => it.url && !/trailer|teaser/i.test(it.title || '')),
      ];

      const candidateIds: string[] = [];
      for (const it of prioritized) {
        const m = it.url?.match(/v=([a-zA-Z0-9_-]{11})/);
        if (m?.[1] && !skipIds?.has(m[1]) && !candidateIds.includes(m[1])) {
          candidateIds.push(m[1]);
        }
        if (candidateIds.length >= 8) break;
      }

      for (const id of candidateIds) {
        if (await isYoutubeEmbeddable(id)) {
          trailerCache.set(movie.id, id);
          return { ...movie, youtubeTrailerId: id };
        }
      }
    }

    if (serverVideoUrl) {
      return { ...movie, youtubeTrailerId: undefined, trailerVideoUrl: serverVideoUrl };
    }

    // Client-side iTunes trailer fallback if server didn't return one
    try {
      const itRes = await fetch(
        `https://itunes.apple.com/search?term=${encodeURIComponent(movie.title)}&entity=movie&limit=5`
      );
      if (itRes.ok) {
        const itData = (await itRes.json()) as {
          results?: { previewUrl?: string }[];
        };
        const preview = (itData.results || []).find((r) => Boolean(r.previewUrl))?.previewUrl;
        if (preview) {
          return { ...movie, youtubeTrailerId: undefined, trailerVideoUrl: preview };
        }
      }
    } catch {
      // ignore
    }
  } catch {
    // Fallback to animated poster reel if network fails
  }
  return { ...movie, youtubeTrailerId: undefined };
}
