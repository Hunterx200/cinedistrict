const posterCache = new Map<string, string>();
const inflightCache = new Map<string, Promise<string | null>>();

function optimizeImdbPoster(url: string): string {
  return url.replace(/\._V1_.*\.(jpg|jpeg|png)$/i, '._V1_UX500_.$1');
}

async function fetchWikipediaPoster(title: string): Promise<string | null> {
  try {
    const q = encodeURIComponent(`${title.trim()} film`);
    const url = `https://en.wikipedia.org/w/api.php?action=query&generator=search&gsrsearch=${q}&gsrlimit=5&prop=pageimages&pilicense=any&pithumbsize=500&format=json&origin=*`;
    const res = await fetch(url);
    if (!res.ok) return null;
    const data = (await res.json()) as {
      query?: { pages?: Record<string, { title?: string; thumbnail?: { source?: string } }> };
    };
    const pages = Object.values(data.query?.pages || {});
    const withThumb = pages.find((p) => p.thumbnail?.source);
    return withThumb?.thumbnail?.source || null;
  } catch {
    return null;
  }
}

async function fetchImdbPoster(title: string): Promise<string | null> {
  try {
    const clean = title.trim().toLowerCase().replace(/[^a-z0-9 ]/g, '');
    if (clean.length < 2) return null;
    const res = await fetch(
      `https://v3.sg.media-amazon.com/suggestion/x/${encodeURIComponent(clean)}.json`
    );
    if (!res.ok) return null;
    const data = (await res.json()) as {
      d?: { l?: string; qid?: string; q?: string; i?: { imageUrl?: string } }[];
    };
    const match = (data.d || []).find(
      (item) => item.i?.imageUrl && (item.qid === 'movie' || item.q === 'feature' || item.l)
    );
    return match?.i?.imageUrl ? optimizeImdbPoster(match.i.imageUrl) : null;
  } catch {
    return null;
  }
}

/**
 * Resolves a working poster URL for a movie when its primary posterImage is missing or fails to load.
 * When `requireCors` is true (for WebGL CanvasTexture), prioritizes Wikipedia thumbnails which support CORS.
 */
export function resolveMoviePoster(title: string, requireCors = false): Promise<string | null> {
  const cacheKey = `${requireCors ? 'cors:' : ''}${title.toLowerCase().trim()}`;
  const cached = posterCache.get(cacheKey);
  if (cached) return Promise.resolve(cached);

  const existing = inflightCache.get(cacheKey);
  if (existing) return existing;

  const task = (async () => {
    const wikiUrl = await fetchWikipediaPoster(title);
    if (wikiUrl) {
      posterCache.set(cacheKey, wikiUrl);
      return wikiUrl;
    }
    if (!requireCors) {
      const imdbUrl = await fetchImdbPoster(title);
      if (imdbUrl) {
        posterCache.set(cacheKey, imdbUrl);
        return imdbUrl;
      }
    }
    return null;
  })().finally(() => {
    inflightCache.delete(cacheKey);
  });

  inflightCache.set(cacheKey, task);
  return task;
}
