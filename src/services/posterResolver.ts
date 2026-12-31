const posterCache = new Map<string, string>();
const inflightCache = new Map<string, Promise<string | null>>();
const MAX_CONCURRENT_POSTERS = 4;
let activePosterTasks = 0;
const posterWaitQueue: (() => void)[] = [];

async function withPosterSlot<T>(fn: () => Promise<T>): Promise<T> {
  if (activePosterTasks >= MAX_CONCURRENT_POSTERS) {
    await new Promise<void>((resolve) => posterWaitQueue.push(resolve));
  }
  activePosterTasks++;
  try {
    return await fn();
  } finally {
    activePosterTasks--;
    const next = posterWaitQueue.shift();
    if (next) next();
  }
}

function optimizeImdbPoster(url: string): string {
  return url.replace(/\._V1_.*\.(jpg|jpeg|png)$/i, '._V1_UX500_.$1');
}

function normalizePosterTitle(value: string): string {
  return value
    .toLowerCase()
    .replace(/\([^)]*\)/g, '')
    .replace(/[^a-z0-9]/g, '');
}

export interface PosterHint {
  year?: string;
  language?: string;
  director?: string;
}

async function fetchWikipediaPoster(title: string, hint?: PosterHint): Promise<string | null> {
  try {
    const yearMatch = hint?.year?.match(/\b(19|20)\d{2}\b/)?.[0] || '';
    const langHint = hint?.language && hint.language !== 'English' ? hint.language : '';
    const q = encodeURIComponent(`${title.trim()} ${yearMatch} ${langHint} film`.replace(/\s+/g, ' ').trim());
    const url = `https://en.wikipedia.org/w/api.php?action=query&generator=search&gsrsearch=${q}&gsrlimit=6&prop=pageimages|extracts&pilicense=any&exintro=1&explaintext=1&pithumbsize=500&format=json&origin=*`;
    const res = await fetch(url);
    if (!res.ok) return null;
    const data = (await res.json()) as {
      query?: {
        pages?: Record<
          string,
          { title?: string; pageimage?: string; extract?: string; thumbnail?: { source?: string } }
        >;
      };
    };
    const pages = Object.values(data.query?.pages || {});
    const normTarget = normalizePosterTitle(title);
    const normBase = normalizePosterTitle(title.split(':')[0]);

    const candidates = pages.filter((p) => {
      if (!p.thumbnail?.source) return false;
      const pageTitle = (p.title || '').toLowerCase();
      const cleanPageTitle = normalizePosterTitle(pageTitle);
      if (cleanPageTitle !== normTarget && cleanPageTitle !== normBase) return false;

      const firstLine = (p.extract || '').trim().split('\n')[0].slice(0, 260).toLowerCase();
      if (
        /\b(actor|actress|director|filmmaker|screenwriter|producer|composer|cinematographer|singer|musician|model|politician|born\s+\d{4})\b/i.test(
          firstLine
        )
      ) {
        return false;
      }

      const imgName = `${p.pageimage || ''} ${p.thumbnail.source}`.toLowerCase();
      if (
        /(cropped|portrait|awards|festival|premiere|launch|press|interview|event|snapped|promoting|actor|actress|director|headshot)/i.test(
          imgName
        )
      ) {
        return false;
      }

      return /\b(film|movie|motion picture)\b/i.test(firstLine) || /\(film\)/i.test(pageTitle);
    });

    if (candidates.length === 0) return null;

    // Year mismatch guard: don't show a 2002/2008 poster for a 2025/2026 release
    const hintYearNum = Number(yearMatch);
    const yearFiltered =
      hintYearNum >= 2024
        ? candidates.filter((p) => {
            const txt = `${p.title || ''} ${(p.extract || '').slice(0, 260)}`;
            const pageYears = Array.from(txt.matchAll(/\b(19\d{2}|20\d{2})\b/g)).map((m) => Number(m[1]));
            if (pageYears.length === 0) return true;
            return pageYears.some((y) => y >= 2020);
          })
        : candidates;
    if (yearFiltered.length === 0) return null;

    if (yearFiltered.length === 1) return yearFiltered[0].thumbnail?.source || null;

    yearFiltered.sort((a, b) => {
      const score = (p: typeof a) => {
        const text = `${p.title || ''} ${(p.extract || '').slice(0, 300)}`.toLowerCase();
        let s = 0;
        if (yearMatch && text.includes(yearMatch)) s += 10;
        if (hint?.language && text.includes(hint.language.toLowerCase())) s += 8;
        if (hint?.director && text.includes(hint.director.toLowerCase().split(' ')[0])) s += 5;
        return s;
      };
      return score(b) - score(a);
    });

    return yearFiltered[0].thumbnail?.source || null;
  } catch {
    return null;
  }
}

async function fetchWikipediaPageThumb(wikiTitle: string): Promise<string | null> {
  try {
    const res = await fetch(
      `https://en.wikipedia.org/w/api.php?action=query&titles=${encodeURIComponent(
        wikiTitle
      )}&redirects=1&prop=pageimages&pilicense=any&pithumbsize=400&format=json&origin=*`
    );
    if (res.ok) {
      const data = (await res.json()) as {
        query?: { pages?: Record<string, { thumbnail?: { source?: string } }> };
      };
      const pages = Object.values(data.query?.pages || {});
      const thumb = pages.find((p) => p.thumbnail?.source)?.thumbnail?.source;
      if (thumb) return thumb;
    }

    const restRes = await fetch(
      `https://en.wikipedia.org/api/rest_v1/page/summary/${encodeURIComponent(wikiTitle)}`
    );
    if (!restRes.ok) return null;
    const restData = (await restRes.json()) as {
      thumbnail?: { source?: string };
      originalimage?: { source?: string };
    };
    return restData.thumbnail?.source || restData.originalimage?.source || null;
  } catch {
    return null;
  }
}

async function fetchImdbPoster(title: string, hint?: PosterHint): Promise<string | null> {
  try {
    const clean = title.trim().toLowerCase().replace(/[^a-z0-9 ]/g, '');
    if (clean.length < 2) return null;
    const shard = /[a-z0-9]/.test(clean[0]) ? clean[0] : 'x';
    const res = await fetch(
      `https://v3.sg.media-imdb.com/suggestion/${shard}/${encodeURIComponent(clean)}.json`
    );
    if (!res.ok) return null;
    const data = (await res.json()) as {
      d?: { id?: string; l?: string; y?: number; qid?: string; q?: string; i?: { imageUrl?: string } }[];
    };
    const normTarget = normalizePosterTitle(title);
    const normBase = normalizePosterTitle(title.split(':')[0]);
    const hintYearNum = Number(hint?.year?.match(/\b(19|20)\d{2}\b/)?.[0] || 0);
    const validMovies = (data.d || []).filter(
      (item) =>
        Boolean(item.id?.startsWith('tt') && item.i?.imageUrl) &&
        (item.qid === 'movie' ||
          item.qid === 'tvMovie' ||
          /feature|movie/i.test(item.q || '')) &&
        (hintYearNum < 2024 || !item.y || item.y >= 2020)
    );
    let candidates = validMovies.filter((item) => {
      const itemNorm = normalizePosterTitle(item.l || '');
      return itemNorm === normTarget || itemNorm === normBase;
    });
    if (candidates.length === 0 && normTarget.length >= 4) {
      candidates = validMovies.filter((item) => {
        const itemNorm = normalizePosterTitle(item.l || '');
        return itemNorm.includes(normTarget) || normTarget.includes(itemNorm);
      });
    }
    if (candidates.length === 0) return null;
    candidates.sort((a, b) => (b.y || 0) - (a.y || 0));
    return candidates[0].i?.imageUrl ? optimizeImdbPoster(candidates[0].i.imageUrl) : null;
  } catch {
    return null;
  }
}

async function fetchItunesPoster(title: string): Promise<string | null> {
  try {
    const q = encodeURIComponent(title.trim());
    const res = await fetch(`https://itunes.apple.com/search?term=${q}&entity=movie&limit=5`);
    if (!res.ok) return null;
    const data = (await res.json()) as {
      results?: { trackName?: string; artworkUrl100?: string }[];
    };
    const normTarget = normalizePosterTitle(title);
    const normBase = normalizePosterTitle(title.split(':')[0]);
    const match =
      (data.results || []).find((r) => {
        if (!r.artworkUrl100 || !r.trackName) return false;
        const tn = normalizePosterTitle(r.trackName);
        return tn === normTarget || tn === normBase;
      }) ||
      (normTarget.length >= 4
        ? (data.results || []).find((r) => {
            if (!r.artworkUrl100 || !r.trackName) return false;
            const tn = normalizePosterTitle(r.trackName);
            return tn.includes(normTarget) || normTarget.includes(tn);
          })
        : undefined);
    return match?.artworkUrl100 ? match.artworkUrl100.replace(/\/\d+x\d+bb\./i, '/600x900bb.') : null;
  } catch {
    return null;
  }
}

/**
 * Resolves a working poster URL for a movie when its primary posterImage is missing or fails to load.
 * When `requireCors` is true (for WebGL CanvasTexture), prioritizes Wikipedia thumbnails and falls back to /api/poster-proxy.
 */
export function resolveMoviePoster(
  title: string,
  requireCors = false,
  wikiTitle?: string,
  hint?: PosterHint
): Promise<string | null> {
  const hintKey = hint ? `:${hint.year || ''}:${hint.language || ''}` : '';
  const cacheKey = `${requireCors ? 'cors:' : ''}${title.toLowerCase().trim()}${hintKey}`;
  const cached = posterCache.get(cacheKey);
  if (cached) return Promise.resolve(cached);

  const existing = inflightCache.get(cacheKey);
  if (existing) return existing;

  const task = withPosterSlot(async () => {
    if (wikiTitle) {
      const exactWikiThumb = await fetchWikipediaPageThumb(wikiTitle);
      if (exactWikiThumb) {
        posterCache.set(cacheKey, exactWikiThumb);
        return exactWikiThumb;
      }
    }
    const wikiUrl = await fetchWikipediaPoster(title, hint);
    if (wikiUrl) {
      posterCache.set(cacheKey, wikiUrl);
      return wikiUrl;
    }
    const imdbUrl = await fetchImdbPoster(title, hint);
    if (imdbUrl) {
      const finalUrl = requireCors
        ? `/api/poster-proxy?url=${encodeURIComponent(imdbUrl)}`
        : imdbUrl;
      posterCache.set(cacheKey, finalUrl);
      return finalUrl;
    }
    const itunesUrl = await fetchItunesPoster(title);
    if (itunesUrl) {
      const finalUrl = requireCors
        ? `/api/poster-proxy?url=${encodeURIComponent(itunesUrl)}`
        : itunesUrl;
      posterCache.set(cacheKey, finalUrl);
      return finalUrl;
    }

    // Sequel fallback: e.g. "Chor Nikal Ke Bhaga 2" or "Dune: Part Three" -> base title
    const baseTitle = title
      .replace(/[:\s]+(Part\s*(One|Two|Three|Four|\d+)|2|3|4|II|III|IV)$/i, '')
      .trim();
    if (baseTitle && baseTitle !== title.trim()) {
      const baseWiki = await fetchWikipediaPoster(baseTitle);
      if (baseWiki) {
        posterCache.set(cacheKey, baseWiki);
        return baseWiki;
      }
      const baseImdb = await fetchImdbPoster(baseTitle);
      if (baseImdb) {
        const finalUrl = requireCors
          ? `/api/poster-proxy?url=${encodeURIComponent(baseImdb)}`
          : baseImdb;
        posterCache.set(cacheKey, finalUrl);
        return finalUrl;
      }
    }
    return null;
  }).finally(() => {
    inflightCache.delete(cacheKey);
  });

  inflightCache.set(cacheKey, task);
  return task;
}

/**
 * Fallback resolver used when a primary image URL fails to load in <img> (e.g. Wikimedia 429).
 * Skips Wikipedia and tries IMDb + iTunes directly.
 */
export function resolveMoviePosterFallback(title: string, hint?: PosterHint): Promise<string | null> {
  const cacheKey = `fb:${title.toLowerCase().trim()}`;
  const cached = posterCache.get(cacheKey);
  if (cached) return Promise.resolve(cached);

  const existing = inflightCache.get(cacheKey);
  if (existing) return existing;

  const task = withPosterSlot(async () => {
    const imdbUrl = await fetchImdbPoster(title, hint);
    if (imdbUrl) {
      posterCache.set(cacheKey, imdbUrl);
      return imdbUrl;
    }
    const itunesUrl = await fetchItunesPoster(title);
    if (itunesUrl) {
      posterCache.set(cacheKey, itunesUrl);
      return itunesUrl;
    }
    return null;
  }).finally(() => {
    inflightCache.delete(cacheKey);
  });

  inflightCache.set(cacheKey, task);
  return task;
}

const castPhotoCache = new Map<string, string>();
const castInflightCache = new Map<string, Promise<string | null>>();

async function fetchImdbPersonPhoto(name: string): Promise<string | null> {
  try {
    const clean = name.trim().toLowerCase().replace(/[^a-z0-9 ]/g, '');
    if (clean.length < 2) return null;
    const shard = /[a-z0-9]/.test(clean[0]) ? clean[0] : 'x';
    const res = await fetch(
      `https://v3.sg.media-imdb.com/suggestion/${shard}/${encodeURIComponent(clean)}.json`
    );
    if (!res.ok) return null;
    const data = (await res.json()) as {
      d?: { id?: string; i?: { imageUrl?: string } }[];
    };
    const match = (data.d || []).find(
      (item) => item.id?.startsWith('nm') && item.i?.imageUrl
    );
    return match?.i?.imageUrl
      ? match.i.imageUrl.replace(/\._V1_.*\.(jpg|jpeg|png)$/i, '._V1_UX220_.$1')
      : null;
  } catch {
    return null;
  }
}

async function fetchWikipediaPersonPhoto(name: string): Promise<string | null> {
  try {
    const url = `https://en.wikipedia.org/w/api.php?action=query&titles=${encodeURIComponent(
      name.trim()
    )}&redirects=1&prop=pageimages&pilicense=any&pithumbsize=220&format=json&origin=*`;
    const res = await fetch(url);
    if (res.ok) {
      const data = (await res.json()) as {
        query?: { pages?: Record<string, { thumbnail?: { source?: string } }> };
      };
      const pages = Object.values(data.query?.pages || {});
      const withThumb = pages.find((p) => p.thumbnail?.source);
      if (withThumb?.thumbnail?.source) return withThumb.thumbnail.source;
    }

    const searchUrl = `https://en.wikipedia.org/w/api.php?action=query&generator=search&gsrsearch=${encodeURIComponent(
      `${name.trim()} actor`
    )}&gsrlimit=3&prop=pageimages&pilicense=any&pithumbsize=220&format=json&origin=*`;
    const sRes = await fetch(searchUrl);
    if (!sRes.ok) return null;
    const sData = (await sRes.json()) as {
      query?: { pages?: Record<string, { thumbnail?: { source?: string } }> };
    };
    const sPages = Object.values(sData.query?.pages || {});
    return sPages.find((p) => p.thumbnail?.source)?.thumbnail?.source || null;
  } catch {
    return null;
  }
}

/**
 * Resolves a portrait/headshot photo URL for a cast member using IMDb and Wikipedia.
 */
export function resolveCastPhoto(name: string): Promise<string | null> {
  const key = name.toLowerCase().trim();
  if (!key) return Promise.resolve(null);
  const cached = castPhotoCache.get(key);
  if (cached) return Promise.resolve(cached);

  const existing = castInflightCache.get(key);
  if (existing) return existing;

  const task = (async () => {
    const imdbUrl = await fetchImdbPersonPhoto(name);
    if (imdbUrl) {
      castPhotoCache.set(key, imdbUrl);
      return imdbUrl;
    }
    const wikiUrl = await fetchWikipediaPersonPhoto(name);
    if (wikiUrl) {
      castPhotoCache.set(key, wikiUrl);
      return wikiUrl;
    }
    return null;
  })().finally(() => {
    castInflightCache.delete(key);
  });

  castInflightCache.set(key, task);
  return task;
}

/**
 * Alternate cast photo resolver when the primary URL fails to load in <img>.
 */
export async function resolveCastPhotoFallback(name: string): Promise<string | null> {
  const key = `fb:${name.toLowerCase().trim()}`;
  const cached = castPhotoCache.get(key);
  if (cached) return cached;
  const wikiUrl = await fetchWikipediaPersonPhoto(name);
  if (wikiUrl) {
    castPhotoCache.set(key, wikiUrl);
    return wikiUrl;
  }
  return null;
}
