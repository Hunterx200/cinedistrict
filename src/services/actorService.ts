import { MOVIES } from '../data/movies';
import { hasTmdbConfig } from './tmdb';
import { resolveCastPhoto } from './posterResolver';

export interface ActorCredit {
  id: string;
  title: string;
  year?: string;
  character?: string;
  posterUrl?: string | null;
  wikiTitle?: string;
  rating?: number;
  genre?: string;
  inCatalogMovieId?: string;
}

export interface ActorProfile {
  name: string;
  photoUrl?: string | null;
  bio?: string;
  knownFor?: string;
  credits: ActorCredit[];
}

const actorCache = new Map<string, ActorProfile>();

const TMDB_BASE = 'https://api.themoviedb.org/3';
const TMDB_IMG = 'https://image.tmdb.org/t/p/w342';

function getTmdbToken(): string {
  return (import.meta.env.VITE_TMDB_TOKEN || '').trim();
}

function findCatalogMovieId(title: string): string | undefined {
  const norm = title.toLowerCase().replace(/[^a-z0-9]/g, '');
  return MOVIES.find((m) => m.title.toLowerCase().replace(/[^a-z0-9]/g, '') === norm)?.id;
}

async function fetchFromTmdb(actorName: string): Promise<ActorProfile | null> {
  const token = getTmdbToken();
  if (!hasTmdbConfig() || !token) return null;

  const headers = {
    Authorization: `Bearer ${token}`,
    Accept: 'application/json',
  };

  const searchRes = await fetch(
    `${TMDB_BASE}/search/person?query=${encodeURIComponent(actorName)}&include_adult=false&page=1`,
    { headers }
  );
  if (!searchRes.ok) return null;
  const searchData = (await searchRes.json()) as {
    results?: { id: number; name: string; profile_path?: string | null; known_for_department?: string }[];
  };
  const person = searchData.results?.[0];
  if (!person) return null;

  const detailRes = await fetch(
    `${TMDB_BASE}/person/${person.id}?append_to_response=movie_credits`,
    { headers }
  );
  if (!detailRes.ok) return null;
  const detail = (await detailRes.json()) as {
    name?: string;
    biography?: string;
    profile_path?: string | null;
    known_for_department?: string;
    movie_credits?: {
      cast?: {
        id: number;
        title?: string;
        character?: string;
        poster_path?: string | null;
        release_date?: string;
        vote_average?: number;
        vote_count?: number;
        popularity?: number;
      }[];
    };
  };

  const seenTitles = new Set<string>();
  const credits: ActorCredit[] = (detail.movie_credits?.cast || [])
    .filter((c) => Boolean(c.title))
    .sort((a, b) => {
      const scoreA = (a.popularity || 0) + (a.vote_count || 0) * 0.05;
      const scoreB = (b.popularity || 0) + (b.vote_count || 0) * 0.05;
      return scoreB - scoreA;
    })
    .filter((c) => {
      const key = (c.title || '').toLowerCase();
      if (seenTitles.has(key)) return false;
      seenTitles.add(key);
      return true;
    })
    .slice(0, 60)
    .map((c) => {
      const title = c.title || '';
      return {
        id: `tmdb-${c.id}`,
        title,
        year: c.release_date ? c.release_date.slice(0, 4) : undefined,
        character: c.character || undefined,
        posterUrl: c.poster_path ? `${TMDB_IMG}${c.poster_path}` : null,
        rating: c.vote_average && c.vote_average > 0 ? Number(c.vote_average.toFixed(1)) : undefined,
        inCatalogMovieId: findCatalogMovieId(title),
      };
    });

  return {
    name: detail.name || actorName,
    photoUrl: detail.profile_path ? `${TMDB_IMG}${detail.profile_path}` : null,
    bio: detail.biography ? detail.biography.split('\n')[0].slice(0, 320) : undefined,
    knownFor: detail.known_for_department || 'Acting',
    credits,
  };
}

async function fetchWikipediaBio(actorName: string): Promise<{ bio?: string; photoUrl?: string | null; pageTitle?: string }> {
  try {
    const searchRes = await fetch(
      `https://en.wikipedia.org/w/api.php?action=query&list=search&srsearch=${encodeURIComponent(
        actorName.trim()
      )}&srlimit=3&format=json&origin=*`
    );
    let resolvedTitle = actorName.trim();
    if (searchRes.ok) {
      const sData = (await searchRes.json()) as {
        query?: { search?: { title: string; snippet?: string }[] };
      };
      const match = sData.query?.search?.[0];
      if (match?.title) resolvedTitle = match.title;
    }

    const res = await fetch(
      `https://en.wikipedia.org/api/rest_v1/page/summary/${encodeURIComponent(resolvedTitle)}`
    );
    if (!res.ok) return { pageTitle: resolvedTitle };
    const data = (await res.json()) as {
      title?: string;
      extract?: string;
      thumbnail?: { source?: string };
    };
    return {
      pageTitle: data.title || resolvedTitle,
      bio: data.extract ? data.extract.slice(0, 300) : undefined,
      photoUrl: data.thumbnail?.source || null,
    };
  } catch {
    return {};
  }
}

function parseFilmographyHtml(html: string): ActorCredit[] {
  try {
    const doc = new DOMParser().parseFromString(html, 'text/html');
    const results: ActorCredit[] = [];
    const seen = new Set<string>();

    const tables = Array.from(doc.querySelectorAll('table.wikitable'));
    for (const table of tables) {
      const headers = Array.from(table.querySelectorAll('tr th')).map((th) =>
        (th.textContent || '').trim().toLowerCase()
      );
      const titleIdx = headers.findIndex(
        (h) => h === 'title' || h.includes('film') || h.includes('movie')
      );
      const roleIdx = headers.findIndex((h) => h.includes('role') || h.includes('character'));

      let lastYear = '';
      const rows = Array.from(table.querySelectorAll('tr'));
      for (const row of rows) {
        const tds = row.querySelectorAll('td');
        if (tds.length === 0) continue; // pure header row (no data cells)

        const cells = Array.from(row.querySelectorAll('td, th'));
        if (cells.length === 0) continue;

        const firstText = (cells[0].textContent || '').trim();
        const firstYearMatch = firstText.match(/\b(19|20)\d{2}\b/);
        const hasYearInRow = Boolean(firstYearMatch) && firstText.length <= 15;
        if (firstYearMatch) lastYear = firstYearMatch[0];

        // If Year had rowspan on a previous row, the Title shifts to cells[0]
        const shiftedTitleIdx =
          titleIdx >= 0
            ? hasYearInRow
              ? titleIdx
              : Math.max(0, titleIdx - 1)
            : hasYearInRow
            ? 1
            : 0;

        const titleCell = cells[shiftedTitleIdx] || cells[0];
        const rawTitle = (titleCell?.textContent || '')
          .replace(/\[[^\]]*\]/g, '')
          .replace(/†|‡/g, '')
          .trim();
        if (
          !rawTitle ||
          rawTitle.length < 2 ||
          /^(year|title|film|movie|role|notes|ref|language|director|tba)$/i.test(rawTitle) ||
          /^(19|20)\d{2}$/.test(rawTitle)
        ) {
          continue;
        }

        const key = rawTitle.toLowerCase();
        if (seen.has(key)) continue;
        seen.add(key);

        const anchor = titleCell?.querySelector('a[href^="/wiki/"]:not(.new)') as HTMLAnchorElement | null;
        const hrefAttr = anchor?.getAttribute('href') || '';
        const wikiTitle = hrefAttr.startsWith('/wiki/')
          ? decodeURIComponent(hrefAttr.slice(6)).split('#')[0]
          : undefined;

        let roleText: string | undefined;
        if (roleIdx >= 0) {
          const shiftedRoleIdx = hasYearInRow ? roleIdx : Math.max(0, roleIdx - 1);
          const candidateRole = cells[shiftedRoleIdx];
          if (candidateRole && candidateRole !== titleCell) {
            roleText = (candidateRole.textContent || '').replace(/\[[^\]]*\]/g, '').trim();
          }
        }
        results.push({
          id: `wiki-${results.length}-${key.slice(0, 12)}`,
          title: rawTitle,
          year: (firstYearMatch ? firstYearMatch[0] : lastYear) || undefined,
          character: roleText && roleText !== '—' && roleText !== '-' ? roleText : undefined,
          wikiTitle,
          inCatalogMovieId: findCatalogMovieId(rawTitle),
        });
      }
    }

    if (results.length === 0) {
      const items = Array.from(doc.querySelectorAll('li'));
      for (const li of items) {
        const text = (li.textContent || '').replace(/\[[^\]]*\]/g, '').trim();
        const m = text.match(/^(.*?)\s*\(((19|20)\d{2})\)/);
        if (m && m[1]) {
          const title = m[1].trim();
          const key = title.toLowerCase();
          if (!seen.has(key) && title.length > 1 && title.length < 70) {
            seen.add(key);
            results.push({
              id: `wiki-li-${results.length}`,
              title,
              year: m[2],
              inCatalogMovieId: findCatalogMovieId(title),
            });
          }
        }
      }
    }

    return results.slice(0, 60);
  } catch {
    return [];
  }
}

async function fetchWikipediaFilmography(pageTitle: string): Promise<ActorCredit[]> {
  // 1. Check dedicated "<Actor> filmography" page first (common for major stars)
  for (const candidate of [`${pageTitle} filmography`, pageTitle]) {
    try {
      const secRes = await fetch(
        `https://en.wikipedia.org/w/api.php?action=parse&page=${encodeURIComponent(
          candidate
        )}&prop=sections&format=json&origin=*`
      );
      if (!secRes.ok) continue;
      const secData = (await secRes.json()) as {
        error?: unknown;
        parse?: { sections?: { index: string; line: string }[] };
      };
      if (secData.error || !secData.parse?.sections) continue;

      const filmSection = secData.parse.sections.find((s) =>
        /\b(films|filmography|feature films|cinema|selected filmography|as actor|as actress)\b/i.test(
          s.line
        )
      );

      const sectionParam =
        candidate.endsWith('filmography') && !filmSection
          ? ''
          : filmSection
          ? `&section=${filmSection.index}`
          : '';
      if (!candidate.endsWith('filmography') && !filmSection) continue;

      const htmlRes = await fetch(
        `https://en.wikipedia.org/w/api.php?action=parse&page=${encodeURIComponent(
          candidate
        )}${sectionParam}&prop=text&format=json&origin=*`
      );
      if (!htmlRes.ok) continue;
      const htmlData = (await htmlRes.json()) as { parse?: { text?: { '*'?: string } } };
      const html = htmlData.parse?.text?.['*'];
      if (!html) continue;

      const parsed = parseFilmographyHtml(html);
      if (parsed.length > 0) return parsed;
    } catch {
      // try next candidate
    }
  }
  return [];
}

async function fetchItunesCredits(actorName: string): Promise<ActorCredit[]> {
  try {
    const res = await fetch(
      `https://itunes.apple.com/search?term=${encodeURIComponent(actorName)}&entity=movie&limit=35`
    );
    if (!res.ok) return [];
    const data = (await res.json()) as {
      results?: {
        trackId: number;
        trackName?: string;
        releaseDate?: string;
        artworkUrl100?: string;
        primaryGenreName?: string;
      }[];
    };
    const seen = new Set<string>();
    return (data.results || [])
      .filter((item) => Boolean(item.trackName))
      .filter((item) => {
        const key = (item.trackName || '').toLowerCase();
        if (seen.has(key)) return false;
        seen.add(key);
        return true;
      })
      .slice(0, 35)
      .map((item) => {
        const title = item.trackName || '';
        return {
          id: `itunes-${item.trackId}`,
          title,
          year: item.releaseDate ? item.releaseDate.slice(0, 4) : undefined,
          posterUrl: item.artworkUrl100
            ? item.artworkUrl100.replace('100x100bb.jpg', '400x400bb.jpg')
            : null,
          genre: item.primaryGenreName,
          inCatalogMovieId: findCatalogMovieId(title),
        };
      });
  } catch {
    return [];
  }
}

async function fetchWikipediaMovieSearch(actorName: string): Promise<ActorCredit[]> {
  try {
    const res = await fetch(
      `https://en.wikipedia.org/w/api.php?action=query&list=search&srsearch=${encodeURIComponent(
        `"${actorName.trim()}" film`
      )}&srlimit=25&format=json&origin=*`
    );
    if (!res.ok) return [];
    const data = (await res.json()) as {
      query?: { search?: { title: string; snippet?: string }[] };
    };
    const results: ActorCredit[] = [];
    const seen = new Set<string>();
    const actorLower = actorName.trim().toLowerCase();

    for (const item of data.query?.search || []) {
      const raw = item.title || '';
      if (raw.toLowerCase().includes(actorLower)) continue; // skip actor's own bio/filmography page
      const cleanTitle = raw.replace(/\s*\([^)]*film[^)]*\)\s*/gi, '').trim();
      const snippet = (item.snippet || '').replace(/<[^>]+>/g, '');
      const isFilm = /\bfilm\b/i.test(raw) || /\b(film|directed by|starring|release|movie)\b/i.test(snippet);
      if (!isFilm || !cleanTitle) continue;
      const key = cleanTitle.toLowerCase();
      if (seen.has(key)) continue;
      seen.add(key);
      const yearMatch = raw.match(/\b(19|20)\d{2}\b/) || snippet.match(/\b(19|20)\d{2}\b/);
      results.push({
        id: `wikisearch-${results.length}`,
        title: cleanTitle,
        year: yearMatch ? yearMatch[0] : undefined,
        inCatalogMovieId: findCatalogMovieId(cleanTitle),
      });
    }
    return results;
  } catch {
    return [];
  }
}

export async function fetchActorFilmography(actorName: string): Promise<ActorProfile> {
  const key = actorName.trim().toLowerCase();
  const cached = actorCache.get(key);
  if (cached) return cached;

  // 1. Try TMDB first if configured
  const tmdbProfile = await fetchFromTmdb(actorName).catch(() => null);
  if (tmdbProfile && tmdbProfile.credits.length > 0) {
    actorCache.set(key, tmdbProfile);
    return tmdbProfile;
  }

  // 2. Fallback: combine in-catalog movies + Wikipedia bio/photo + Wikipedia filmography + iTunes
  const [wiki, itunesCredits, fallbackPhoto] = await Promise.all([
    fetchWikipediaBio(actorName),
    fetchItunesCredits(actorName),
    resolveCastPhoto(actorName).catch(() => null),
  ]);

  const wikiCredits = await fetchWikipediaFilmography(wiki.pageTitle || actorName).catch(
    () => [] as ActorCredit[]
  );
  const wikiSearchCredits =
    wikiCredits.length < 5
      ? await fetchWikipediaMovieSearch(actorName).catch(() => [] as ActorCredit[])
      : [];

  const catalogCredits: ActorCredit[] = MOVIES.filter((m) =>
    m.cast.some((c) => c.name.toLowerCase() === key)
  ).map((m) => {
    const roleEntry = m.cast.find((c) => c.name.toLowerCase() === key);
    return {
      id: `cat-${m.id}`,
      title: m.title,
      year: m.releaseDate,
      character: roleEntry?.role,
      posterUrl: m.posterImage || null,
      rating: m.rating,
      genre: m.genres[0],
      inCatalogMovieId: m.id,
    };
  });

  const seen = new Set<string>();
  const mergedCredits: ActorCredit[] = [];
  for (const credit of [...catalogCredits, ...wikiCredits, ...wikiSearchCredits, ...itunesCredits]) {
    const norm = credit.title.toLowerCase().trim();
    if (!norm || seen.has(norm)) continue;
    seen.add(norm);
    mergedCredits.push(credit);
  }
  const finalCredits = mergedCredits.slice(0, 60);

  const profile: ActorProfile = {
    name: actorName,
    photoUrl: wiki.photoUrl || fallbackPhoto || null,
    bio: wiki.bio,
    knownFor: 'Acting',
    credits: finalCredits,
  };

  actorCache.set(key, profile);
  return profile;
}
