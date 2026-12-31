import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import rateLimit from 'express-rate-limit';
import bcrypt from 'bcryptjs';
import { WebSocketServer, WebSocket } from 'ws';
import { db, cleanExpiredLocks } from './db';
import { startPostgresSyncScheduler } from './pgSync';
import {
  getLiveCatalogFromCacheOrRefresh,
  refreshLiveCatalog,
  startCatalogAutoRefreshScheduler,
} from './liveCatalog';
import { issueOtp, OtpChannel, sendBookingConfirmationEmail, verifyOtpCode } from './otp';
import {
  AuthedRequest,
  optionalAuth,
  requireAdmin,
  requireAuth,
  signTicketQr,
  signToken,
} from './auth';
import { PROMO_CODES, SEAT_TIERS, SNACKS } from '../src/data/theatres';

const PORT = Number(process.env.PORT || 4000);
const LOCK_TTL_MS = 5 * 60 * 1000; // 5-minute seat hold

const app = express();
app.set('trust proxy', 1);
app.use(
  helmet({
    contentSecurityPolicy: false,
    crossOriginResourcePolicy: false,
  })
);
const allowedOrigin = process.env.CLIENT_URL?.trim();
app.use(
  cors(
    allowedOrigin
      ? { origin: allowedOrigin, credentials: true }
      : undefined
  )
);
app.use(express.json({ limit: '1mb' }));

const apiLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 300,
  standardHeaders: true,
  legacyHeaders: false,
});

const authLimiter = rateLimit({
  windowMs: 10 * 60 * 1000,
  max: 25,
  message: { error: 'Too many authentication attempts. Please wait a few minutes.' },
  standardHeaders: true,
  legacyHeaders: false,
});

app.use('/api', apiLimiter);
app.use('/api/auth', authLimiter);

const server = http.createServer(app);
const wss = new WebSocketServer({ server, path: '/ws' });

// Track WebSocket subscribers per showKey
const showSubscribers = new Map<string, Set<WebSocket>>();

function getSeatStateForShow(showKey: string) {
  cleanExpiredLocks();

  const confirmedRows = db
    .prepare("SELECT seats_json FROM bookings WHERE show_key = ? AND status = 'CONFIRMED'")
    .all(showKey) as { seats_json: string }[];

  const bookedSeats = new Set<string>();
  for (const row of confirmedRows) {
    try {
      const parsed = JSON.parse(row.seats_json) as string[];
      parsed.forEach((s) => bookedSeats.add(s));
    } catch {
      // ignore malformed row
    }
  }

  const lockRows = db
    .prepare('SELECT seat_id, holder_id, expires_at FROM seat_locks WHERE show_key = ?')
    .all(showKey) as { seat_id: string; holder_id: string; expires_at: number }[];

  return {
    bookedSeats: Array.from(bookedSeats),
    locks: lockRows.map((r) => ({
      seatId: r.seat_id,
      holderId: r.holder_id,
      expiresAt: r.expires_at,
    })),
  };
}

function broadcastShowUpdate(showKey: string) {
  const subs = showSubscribers.get(showKey);
  if (!subs || subs.size === 0) return;
  const payload = JSON.stringify({
    type: 'SEATS_UPDATED',
    showKey,
    ...getSeatStateForShow(showKey),
  });
  for (const client of subs) {
    if (client.readyState === WebSocket.OPEN) {
      client.send(payload);
    }
  }
}

wss.on('connection', (ws, req) => {
  let subscribedKey: string | null = null;
  try {
    const url = new URL(req.url || '/ws', `http://localhost:${PORT}`);
    const showKey = url.searchParams.get('showKey');
    if (showKey) {
      subscribedKey = showKey;
      if (!showSubscribers.has(showKey)) showSubscribers.set(showKey, new Set());
      showSubscribers.get(showKey)!.add(ws);
      ws.send(
        JSON.stringify({
          type: 'SEATS_UPDATED',
          showKey,
          ...getSeatStateForShow(showKey),
        })
      );
    }
  } catch {
    // ignore malformed URL
  }

  ws.on('close', () => {
    if (subscribedKey && showSubscribers.has(subscribedKey)) {
      showSubscribers.get(subscribedKey)!.delete(ws);
      if (showSubscribers.get(subscribedKey)!.size === 0) {
        showSubscribers.delete(subscribedKey);
      }
    }
  });
});

// ==================== LIVE AUTO-UPDATING CATALOG ====================
app.get('/api/catalog/live', async (_req, res) => {
  try {
    const result = await getLiveCatalogFromCacheOrRefresh();
    res.json(result);
  } catch {
    res.status(500).json({ error: 'Failed to load live catalog' });
  }
});

app.post('/api/admin/catalog/refresh', requireAdmin, async (_req, res) => {
  try {
    const result = await refreshLiveCatalog();
    res.json(result);
  } catch {
    res.status(500).json({ error: 'Failed to refresh live catalog' });
  }
});

// ==================== HEALTH ====================
app.get('/api/health', (_req, res) => {
  res.json({ ok: true, service: 'CineDistrict API', timestamp: new Date().toISOString() });
});

// ==================== SERVER-SIDE TRAILER RESOLVER (TMDB -> YouTube -> iTunes MP4) ====================
const serverTrailerCache = new Map<string, { youtubeTrailerId: string | null; trailerVideoUrl: string | null }>();

async function resolveItunesTrailerServer(title: string): Promise<string | null> {
  try {
    const res = await fetch(
      `https://itunes.apple.com/search?term=${encodeURIComponent(title)}&entity=movie&limit=6`
    );
    if (!res.ok) return null;
    const data = (await res.json()) as {
      results?: { trackName?: string; previewUrl?: string }[];
    };
    const normTarget = title.toLowerCase().replace(/[^a-z0-9]/g, '');
    const items = (data.results || []).filter((r) => Boolean(r.previewUrl));
    const exact = items.find((r) =>
      (r.trackName || '').toLowerCase().replace(/[^a-z0-9]/g, '').includes(normTarget)
    );
    return (exact || items[0])?.previewUrl || null;
  } catch {
    return null;
  }
}

app.get('/api/trailer', async (req, res) => {
  const title = String(req.query.title || '').trim();
  const year = String(req.query.year || '').trim();
  const skipParam = String(req.query.skip || '').trim();
  const skipIds = new Set(skipParam ? skipParam.split(',').map((s) => s.trim()) : []);
  if (!title) {
    res.status(400).json({ error: 'Missing title' });
    return;
  }

  const cacheKey = `${title.toLowerCase()}|${year}`;
  const cached = serverTrailerCache.get(cacheKey);
  if (cached && (!cached.youtubeTrailerId || !skipIds.has(cached.youtubeTrailerId))) {
    res.json(cached);
    return;
  }

  // 1. Try TMDB API if token is configured on Render
  const tmdbToken = (process.env.VITE_TMDB_TOKEN || process.env.TMDB_TOKEN || '').trim();
  if (tmdbToken.length > 10) {
    try {
      const searchUrl = `https://api.themoviedb.org/3/search/movie?query=${encodeURIComponent(title)}${
        /^\d{4}$/.test(year) ? `&year=${year}` : ''
      }`;
      const sRes = await fetch(searchUrl, {
        headers: { Authorization: `Bearer ${tmdbToken}`, Accept: 'application/json' },
      });
      if (sRes.ok) {
        const sData = (await sRes.json()) as { results?: { id: number }[] };
        const tmdbId = sData.results?.[0]?.id;
        if (tmdbId) {
          const vRes = await fetch(`https://api.themoviedb.org/3/movie/${tmdbId}/videos`, {
            headers: { Authorization: `Bearer ${tmdbToken}`, Accept: 'application/json' },
          });
          if (vRes.ok) {
            const vData = (await vRes.json()) as {
              results?: { key?: string; site?: string; type?: string; official?: boolean }[];
            };
            const yt = (vData.results || []).find(
              (v) =>
                v.site === 'YouTube' &&
                v.key &&
                !skipIds.has(v.key) &&
                (v.type === 'Trailer' || v.type === 'Teaser')
            );
            if (yt?.key) {
              const payload = { youtubeTrailerId: yt.key, trailerVideoUrl: null };
              serverTrailerCache.set(cacheKey, payload);
              res.json(payload);
              return;
            }
          }
        }
      }
    } catch {
      // fall through
    }
  }

  // 2. Try YouTube HTML search + oEmbed check
  const q = `${title} ${year} official trailer`.trim();
  try {
    const ytRes = await fetch(
      `https://www.youtube.com/results?search_query=${encodeURIComponent(q)}`,
      {
        headers: {
          'User-Agent':
            'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36',
          'Accept-Language': 'en-US,en;q=0.9',
        },
      }
    );
    if (ytRes.ok) {
      const html = await ytRes.text();
      const matches = Array.from(html.matchAll(/"videoId":"([a-zA-Z0-9_-]{11})"/g));
      const candidateIds: string[] = [];
      for (const m of matches) {
        const id = m[1];
        if (id && !skipIds.has(id) && !candidateIds.includes(id)) {
          candidateIds.push(id);
        }
        if (candidateIds.length >= 8) break;
      }

      for (const id of candidateIds) {
        try {
          const oRes = await fetch(
            `https://www.youtube.com/oembed?url=https://www.youtube.com/watch?v=${id}&format=json`
          );
          if (oRes.ok) {
            const payload = { youtubeTrailerId: id, trailerVideoUrl: null };
            serverTrailerCache.set(cacheKey, payload);
            res.json(payload);
            return;
          }
        } catch {
          // try next candidate
        }
      }
    }
  } catch {
    // fall through
  }

  // 3. Guaranteed fallback: iTunes official movie trailer MP4/M4V (works on all datacenter IPs)
  const itunesUrl = await resolveItunesTrailerServer(title);
  const fallbackPayload = { youtubeTrailerId: null, trailerVideoUrl: itunesUrl };
  if (itunesUrl) serverTrailerCache.set(cacheKey, fallbackPayload);
  res.json(fallbackPayload);
});

// ==================== CORS IMAGE PROXY FOR 3D WEBGL POSTERS ====================
const ALLOWED_POSTER_HOSTS = [
  'm.media-amazon.com',
  'upload.wikimedia.org',
  'image.tmdb.org',
  'mzstatic.com',
];

app.get('/api/poster-proxy', async (req, res) => {
  const rawUrl = String(req.query.url || '').trim();
  if (!rawUrl) {
    res.status(400).send('Missing url');
    return;
  }
  try {
    const parsed = new URL(rawUrl);
    const allowed =
      parsed.protocol === 'https:' &&
      ALLOWED_POSTER_HOSTS.some(
        (host) => parsed.hostname === host || parsed.hostname.endsWith(`.${host}`)
      );
    if (!allowed) {
      res.status(403).send('Host not allowed');
      return;
    }

    const upstream = await fetch(parsed.toString(), {
      headers: { 'User-Agent': 'CineDistrict/1.0' },
    });
    if (!upstream.ok) {
      res.status(upstream.status).send('Upstream error');
      return;
    }

    const contentType = upstream.headers.get('content-type') || 'image/jpeg';
    const buf = Buffer.from(await upstream.arrayBuffer());
    res.setHeader('Access-Control-Allow-Origin', '*');
    res.setHeader('Cache-Control', 'public, max-age=86400');
    res.setHeader('Content-Type', contentType);
    res.send(buf);
  } catch {
    res.status(502).send('Failed to fetch poster');
  }
});

// ==================== AUTH ====================
app.post('/api/auth/register', (req, res) => {
  const name = String(req.body?.name || '').trim();
  const email = String(req.body?.email || '').trim().toLowerCase();
  const password = String(req.body?.password || '');

  if (name.length < 2 || !email.includes('@') || password.length < 6) {
    res.status(400).json({ error: 'Valid name, email, and password (6+ chars) are required.' });
    return;
  }

  const existing = db.prepare('SELECT id FROM users WHERE email = ?').get(email);
  if (existing) {
    res.status(409).json({ error: 'An account with this email already exists.' });
    return;
  }

  const id = `usr-${crypto.randomUUID().slice(0, 8)}`;
  const passwordHash = bcrypt.hashSync(password, 10);
  const now = new Date().toISOString();

  db.prepare(
    'INSERT INTO users (id, name, email, password_hash, role, created_at) VALUES (?, ?, ?, ?, ?, ?)'
  ).run(id, name, email, passwordHash, 'user', now);

  const user = { id, name, email, role: 'user' as const };
  res.status(201).json({ token: signToken(user), user });
});

app.post('/api/auth/login', (req, res) => {
  const email = String(req.body?.email || '').trim().toLowerCase();
  const password = String(req.body?.password || '');

  const row = db
    .prepare('SELECT id, name, email, password_hash, role FROM users WHERE email = ?')
    .get(email) as
    | { id: string; name: string; email: string; password_hash: string; role: 'user' | 'admin' }
    | undefined;

  if (!row || !bcrypt.compareSync(password, row.password_hash)) {
    res.status(401).json({ error: 'Invalid email or password.' });
    return;
  }

  const user = { id: row.id, name: row.name, email: row.email, role: row.role };
  res.json({ token: signToken(user), user });
});

app.get('/api/auth/me', requireAuth, (req: AuthedRequest, res) => {
  const row = db
    .prepare('SELECT id, name, email, role, phone, preferred_city, preferred_language FROM users WHERE id = ?')
    .get(req.user!.id) as Record<string, unknown> | undefined;

  if (!row) {
    res.json({ user: req.user });
    return;
  }

  res.json({
    user: {
      id: row.id,
      name: row.name,
      email: row.email,
      role: row.role,
      phone: row.phone || undefined,
      preferredCity: row.preferred_city || undefined,
      preferredLanguage: row.preferred_language || undefined,
    },
  });
});

app.patch('/api/auth/profile', requireAuth, (req: AuthedRequest, res) => {
  const name = String(req.body?.name || '').trim();
  const preferredCity = req.body?.preferredCity ? String(req.body.preferredCity).trim() : null;
  const preferredLanguage = req.body?.preferredLanguage ? String(req.body.preferredLanguage).trim() : null;

  if (name.length < 2) {
    res.status(400).json({ error: 'Name must be at least 2 characters.' });
    return;
  }

  db.prepare(
    'UPDATE users SET name = ?, preferred_city = ?, preferred_language = ? WHERE id = ?'
  ).run(name, preferredCity, preferredLanguage, req.user!.id);

  const row = db
    .prepare('SELECT id, name, email, role, phone, preferred_city, preferred_language FROM users WHERE id = ?')
    .get(req.user!.id) as Record<string, unknown>;

  const updatedUser = {
    id: String(row.id),
    name: String(row.name),
    email: String(row.email),
    role: row.role as 'user' | 'admin',
    phone: row.phone ? String(row.phone) : undefined,
    preferredCity: row.preferred_city ? String(row.preferred_city) : undefined,
    preferredLanguage: row.preferred_language ? String(row.preferred_language) : undefined,
  };
  res.json({
    token: signToken({ id: updatedUser.id, name: updatedUser.name, email: updatedUser.email, role: updatedUser.role }),
    user: updatedUser,
  });
});

app.post('/api/auth/otp/send', async (req, res) => {
  const channel: OtpChannel = req.body?.channel === 'phone' ? 'phone' : 'email';
  const identifier = String(req.body?.identifier || '').trim();
  try {
    const result = await issueOtp(channel, identifier);
    res.json({ ok: true, ...result });
  } catch (err) {
    res.status(400).json({ error: err instanceof Error ? err.message : 'Failed to send OTP.' });
  }
});

app.post('/api/auth/otp/verify', (req, res) => {
  const channel: OtpChannel = req.body?.channel === 'phone' ? 'phone' : 'email';
  const rawIdentifier = String(req.body?.identifier || '').trim();
  const code = String(req.body?.code || '').trim();
  const customName = String(req.body?.name || '').trim();

  if (!code) {
    res.status(400).json({ error: 'Please enter the 6-digit OTP code.' });
    return;
  }

  try {
    const identifier = verifyOtpCode(channel, rawIdentifier, code);
    let row = (
      channel === 'email'
        ? db.prepare('SELECT id, name, email, role FROM users WHERE email = ?').get(identifier)
        : db.prepare('SELECT id, name, email, role FROM users WHERE phone = ?').get(identifier)
    ) as { id: string; name: string; email: string; role: 'user' | 'admin' } | undefined;

    if (!row) {
      const id = `usr-${crypto.randomUUID().slice(0, 8)}`;
      const name =
        customName ||
        (channel === 'email' ? identifier.split('@')[0] : `Member ${identifier.slice(-4)}`);
      const email =
        channel === 'email'
          ? identifier
          : `${identifier.replace(/\D/g, '')}@phone.cinedistrict.local`;
      const phone = channel === 'phone' ? identifier : null;
      const randomPassHash = bcrypt.hashSync(crypto.randomUUID(), 10);
      const now = new Date().toISOString();

      db.prepare(
        'INSERT INTO users (id, name, email, password_hash, role, created_at, phone) VALUES (?, ?, ?, ?, ?, ?, ?)'
      ).run(id, name, email, randomPassHash, 'user', now, phone);

      row = { id, name, email, role: 'user' };
    }

    const user = { id: row.id, name: row.name, email: row.email, role: row.role };
    res.json({ token: signToken(user), user });
  } catch (err) {
    res.status(400).json({ error: err instanceof Error ? err.message : 'OTP verification failed.' });
  }
});

// ==================== WATCHLIST ====================
app.get('/api/watchlist', requireAuth, (req: AuthedRequest, res) => {
  const rows = db
    .prepare('SELECT movie_id FROM watchlist WHERE user_id = ? ORDER BY created_at DESC')
    .all(req.user!.id) as { movie_id: string }[];
  res.json({ movieIds: rows.map((r) => r.movie_id) });
});

app.post('/api/watchlist/toggle', requireAuth, (req: AuthedRequest, res) => {
  const movieId = String(req.body?.movieId || '').trim();
  if (!movieId) {
    res.status(400).json({ error: 'movieId is required' });
    return;
  }

  const existing = db
    .prepare('SELECT movie_id FROM watchlist WHERE user_id = ? AND movie_id = ?')
    .get(req.user!.id, movieId);

  if (existing) {
    db.prepare('DELETE FROM watchlist WHERE user_id = ? AND movie_id = ?').run(
      req.user!.id,
      movieId
    );
  } else {
    db.prepare('INSERT INTO watchlist (user_id, movie_id, created_at) VALUES (?, ?, ?)').run(
      req.user!.id,
      movieId,
      new Date().toISOString()
    );
  }

  const rows = db
    .prepare('SELECT movie_id FROM watchlist WHERE user_id = ? ORDER BY created_at DESC')
    .all(req.user!.id) as { movie_id: string }[];
  res.json({ movieIds: rows.map((r) => r.movie_id) });
});

// ==================== REVIEWS ====================
app.get('/api/reviews/:movieId', (req, res) => {
  const rows = db
    .prepare(
      'SELECT id, user_id, author, rating, comment, created_at FROM reviews WHERE movie_id = ? ORDER BY created_at DESC LIMIT 40'
    )
    .all(req.params.movieId) as {
    id: string;
    user_id: string | null;
    author: string;
    rating: number;
    comment: string;
    created_at: string;
  }[];

  res.json({
    reviews: rows.map((r) => ({
      id: r.id,
      userId: r.user_id,
      author: r.author,
      rating: r.rating,
      comment: r.comment,
      createdAt: r.created_at,
    })),
  });
});

app.post('/api/reviews/:movieId', optionalAuth, (req: AuthedRequest, res) => {
  const comment = String(req.body?.comment || '').trim();
  const rating = Math.min(10, Math.max(1, Math.round(Number(req.body?.rating || 9))));
  const author = req.user?.name || String(req.body?.author || 'Cinema Guest').trim() || 'Cinema Guest';

  if (comment.length < 3) {
    res.status(400).json({ error: 'Review comment must be at least 3 characters.' });
    return;
  }

  const id = `rev-${crypto.randomUUID().slice(0, 8)}`;
  const createdAt = new Date().toISOString();

  db.prepare(
    'INSERT INTO reviews (id, movie_id, user_id, author, rating, comment, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)'
  ).run(id, req.params.movieId, req.user?.id || null, author, rating, comment, createdAt);

  res.status(201).json({
    review: { id, userId: req.user?.id || null, author, rating, comment, createdAt },
  });
});

app.delete('/api/reviews/:movieId/:reviewId', requireAuth, (req: AuthedRequest, res) => {
  const row = db
    .prepare('SELECT id, user_id FROM reviews WHERE id = ? AND movie_id = ?')
    .get(req.params.reviewId, req.params.movieId) as { id: string; user_id: string | null } | undefined;

  if (!row) {
    res.status(404).json({ error: 'Review not found.' });
    return;
  }
  if (row.user_id !== req.user!.id && req.user!.role !== 'admin') {
    res.status(403).json({ error: 'You can only delete your own reviews.' });
    return;
  }

  db.prepare('DELETE FROM reviews WHERE id = ?').run(row.id);
  res.json({ ok: true, id: row.id });
});

// ==================== SHOWTIME SEATS & REAL-TIME LOCKS ====================
app.get('/api/shows/:showKey/seats', (req, res) => {
  const showKey = decodeURIComponent(req.params.showKey);
  res.json(getSeatStateForShow(showKey));
});

app.post('/api/shows/:showKey/lock', (req, res) => {
  const showKey = decodeURIComponent(req.params.showKey);
  const seats = Array.isArray(req.body?.seats) ? (req.body.seats as string[]) : [];
  const holderId = String(req.body?.holderId || '').trim();

  if (!holderId || seats.length === 0) {
    res.status(400).json({ error: 'holderId and non-empty seats array are required.' });
    return;
  }

  const state = getSeatStateForShow(showKey);
  const bookedSet = new Set(state.bookedSeats);
  const lockedByOther = new Map(
    state.locks.filter((l) => l.holderId !== holderId).map((l) => [l.seatId, l.holderId])
  );

  const conflicts = seats.filter((s) => bookedSet.has(s) || lockedByOther.has(s));
  if (conflicts.length > 0) {
    res.status(409).json({
      error: `Seats ${conflicts.join(', ')} are no longer available.`,
      conflicts,
      ...state,
    });
    return;
  }

  const expiresAt = Date.now() + LOCK_TTL_MS;
  const upsert = db.prepare(
    'INSERT OR REPLACE INTO seat_locks (show_key, seat_id, holder_id, expires_at) VALUES (?, ?, ?, ?)'
  );
  db.exec('BEGIN');
  try {
    // Release previous locks by this holder on this show that are not in the new selection
    db.prepare('DELETE FROM seat_locks WHERE show_key = ? AND holder_id = ?').run(showKey, holderId);
    for (const seatId of seats) {
      upsert.run(showKey, seatId, holderId, expiresAt);
    }
    db.exec('COMMIT');
  } catch (err) {
    db.exec('ROLLBACK');
    res.status(500).json({ error: 'Failed to lock seats.' });
    return;
  }

  broadcastShowUpdate(showKey);
  res.json({ ok: true, expiresAt, ...getSeatStateForShow(showKey) });
});

app.post('/api/shows/:showKey/unlock', (req, res) => {
  const showKey = decodeURIComponent(req.params.showKey);
  const holderId = String(req.body?.holderId || '').trim();
  if (!holderId) {
    res.status(400).json({ error: 'holderId is required.' });
    return;
  }
  db.prepare('DELETE FROM seat_locks WHERE show_key = ? AND holder_id = ?').run(showKey, holderId);
  broadcastShowUpdate(showKey);
  res.json({ ok: true, ...getSeatStateForShow(showKey) });
});

// ==================== BOOKINGS (SERVER-SIDE PRICING & ATOMIC CHECKOUT) ====================
function computeAuthoritativeTicketTotal(seats: string[], priceMultiplier: number): number {
  let total = 0;
  for (const seatId of seats) {
    const rowLetter = seatId.charAt(0).toUpperCase();
    const tier = SEAT_TIERS.find((t) => t.rows.includes(rowLetter));
    const basePrice = tier ? tier.basePrice : 250;
    total += Math.round((basePrice * priceMultiplier) / 10) * 10;
  }
  return total;
}

function computeAuthoritativeSnacksTotal(
  snacks: { itemId: string; quantity: number }[]
): { snacksTotal: number; resolvedSnacks: { item: (typeof SNACKS)[number]; quantity: number }[] } {
  let snacksTotal = 0;
  const resolvedSnacks: { item: (typeof SNACKS)[number]; quantity: number }[] = [];
  for (const entry of snacks) {
    const item = SNACKS.find((s) => s.id === entry.itemId);
    const qty = Math.max(0, Math.min(20, Math.floor(Number(entry.quantity || 0))));
    if (item && qty > 0) {
      snacksTotal += item.price * qty;
      resolvedSnacks.push({ item, quantity: qty });
    }
  }
  return { snacksTotal, resolvedSnacks };
}

function isBookingClosedForToday(dateLabel: string, showTime: string): boolean {
  if (!dateLabel || !showTime) return false;
  const now = new Date();
  const days = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
  const months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  const todayLabel = `${days[now.getDay()]}, ${now.getDate()} ${months[now.getMonth()]}`;
  if (String(dateLabel).trim() !== todayLabel) return false;

  const match = String(showTime).trim().match(/^(\d{1,2}):(\d{2})\s*(AM|PM)$/i);
  if (!match) return false;
  let h = parseInt(match[1], 10);
  const m = parseInt(match[2], 10);
  const ampm = match[3].toUpperCase();
  if (ampm === 'PM' && h !== 12) h += 12;
  if (ampm === 'AM' && h === 12) h = 0;

  const showMins = h * 60 + m;
  const nowMins = now.getHours() * 60 + now.getMinutes();
  return showMins - nowMins <= 30;
}

function computeBookingSummary(
  seats: string[],
  priceMultiplier: number,
  snacks: { itemId: string; quantity: number }[],
  promoCode?: string
) {
  const mult = Number(priceMultiplier) > 0 ? Number(priceMultiplier) : 1.0;
  const ticketTotal = computeAuthoritativeTicketTotal(seats, mult);
  const convenienceFee = seats.length * 32;
  const { snacksTotal, resolvedSnacks } = computeAuthoritativeSnacksTotal(
    Array.isArray(snacks) ? snacks : []
  );

  const cleanPromo = typeof promoCode === 'string' ? promoCode.trim().toUpperCase() : '';
  const promoRule = cleanPromo ? PROMO_CODES[cleanPromo] : undefined;
  const subtotal = ticketTotal + convenienceFee + snacksTotal;
  const discountAmount = promoRule
    ? Math.min(promoRule.maxDiscount, Math.round((subtotal * promoRule.discountPercent) / 100))
    : 0;
  const totalAmount = Math.max(0, subtotal - discountAmount);

  return {
    ticketTotal,
    convenienceFee,
    snacksTotal,
    resolvedSnacks,
    discountAmount,
    promoCode: promoRule ? cleanPromo : undefined,
    totalAmount,
  };
}

app.post('/api/payments/create-order', async (req, res) => {
  const { seats, priceMultiplier = 1, snacks = [], promoCode } = req.body || {};
  if (!Array.isArray(seats) || seats.length === 0) {
    res.status(400).json({ error: 'Seats are required to create a payment order.' });
    return;
  }

  const summary = computeBookingSummary(seats, priceMultiplier, snacks, promoCode);
  const amountPaise = Math.max(100, summary.totalAmount * 100);
  const keyId = (process.env.RAZORPAY_KEY_ID || '').trim();
  const keySecret = (process.env.RAZORPAY_KEY_SECRET || '').trim();

  if (keyId && keySecret) {
    try {
      const auth = Buffer.from(`${keyId}:${keySecret}`).toString('base64');
      const rzpRes = await fetch('https://api.razorpay.com/v1/orders', {
        method: 'POST',
        headers: {
          Authorization: `Basic ${auth}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          amount: amountPaise,
          currency: 'INR',
          receipt: `rcpt_${Date.now()}`,
        }),
      });
      if (!rzpRes.ok) {
        res.status(502).json({ error: 'Razorpay order creation failed.' });
        return;
      }
      const order = (await rzpRes.json()) as { id: string; amount: number; currency: string };
      res.json({
        mode: 'razorpay',
        keyId,
        orderId: order.id,
        amount: order.amount,
        currency: order.currency,
        totalAmount: summary.totalAmount,
      });
      return;
    } catch {
      res.status(502).json({ error: 'Unable to reach Razorpay.' });
      return;
    }
  }

  res.json({
    mode: 'demo',
    orderId: `order_demo_${crypto.randomUUID().slice(0, 10)}`,
    amount: amountPaise,
    currency: 'INR',
    totalAmount: summary.totalAmount,
  });
});

app.post('/api/payments/verify', (req, res) => {
  const { mode, razorpay_order_id, razorpay_payment_id, razorpay_signature } = req.body || {};
  if (mode === 'razorpay') {
    const keySecret = (process.env.RAZORPAY_KEY_SECRET || '').trim();
    if (!keySecret || !razorpay_order_id || !razorpay_payment_id || !razorpay_signature) {
      res.status(400).json({ verified: false, error: 'Missing Razorpay payment signature.' });
      return;
    }
    const expected = crypto
      .createHmac('sha256', keySecret)
      .update(`${razorpay_order_id}|${razorpay_payment_id}`)
      .digest('hex');
    if (expected !== razorpay_signature) {
      res.status(400).json({ verified: false, error: 'Invalid Razorpay payment signature.' });
      return;
    }
    res.json({ verified: true, paymentId: razorpay_payment_id });
    return;
  }

  res.json({ verified: true, paymentId: `pay_demo_${crypto.randomUUID().slice(0, 8)}` });
});

app.post('/api/bookings', requireAuth, (req: AuthedRequest, res) => {
  const {
    movieId,
    movieTitle,
    movieLanguage,
    movieCertification,
    theatreId,
    theatreName,
    theatreCity,
    showtimeId,
    showTime,
    showFormat,
    priceMultiplier,
    dateLabel,
    seats,
    snacks = [],
    promoCode,
    paymentMethod = 'UPI / Card',
    holderId,
  } = req.body || {};

  if (!movieId || !theatreId || !showtimeId || !dateLabel || !Array.isArray(seats) || seats.length === 0) {
    res.status(400).json({ error: 'Missing required booking fields.' });
    return;
  }

  if (isBookingClosedForToday(String(dateLabel), String(showTime || ''))) {
    res.status(400).json({ error: 'Booking closes 30 minutes before showtime.' });
    return;
  }

  const showKey = `${movieId}|${theatreId}|${showtimeId}|${dateLabel}`;
  const state = getSeatStateForShow(showKey);
  const bookedSet = new Set(state.bookedSeats);
  const lockedByOther = new Set(
    state.locks.filter((l) => l.holderId !== holderId).map((l) => l.seatId)
  );

  const conflicts = (seats as string[]).filter((s) => bookedSet.has(s) || lockedByOther.has(s));
  if (conflicts.length > 0) {
    res.status(409).json({
      error: `Seats ${conflicts.join(', ')} were just booked or held by someone else.`,
      conflicts,
    });
    return;
  }

  const mult = Number(priceMultiplier) > 0 ? Number(priceMultiplier) : 1.0;
  const ticketTotal = computeAuthoritativeTicketTotal(seats, mult);
  const convenienceFee = seats.length * 32;
  const { snacksTotal, resolvedSnacks } = computeAuthoritativeSnacksTotal(
    Array.isArray(snacks) ? snacks : []
  );

  const cleanPromo = typeof promoCode === 'string' ? promoCode.trim().toUpperCase() : '';
  const promoRule = cleanPromo ? PROMO_CODES[cleanPromo] : undefined;
  const subtotal = ticketTotal + convenienceFee + snacksTotal;
  const discountAmount = promoRule
    ? Math.min(promoRule.maxDiscount, Math.round((subtotal * promoRule.discountPercent) / 100))
    : 0;
  const totalAmount = Math.max(0, subtotal - discountAmount);

  const bookingId = `BMS-${Math.floor(100000 + Math.random() * 900000)}`;
  const qrSignature = signTicketQr(bookingId, showKey, seats);
  const createdAt = new Date().toISOString();

  db.exec('BEGIN');
  try {
    db.prepare(
      `INSERT INTO bookings (
        booking_id, user_id, movie_id, movie_title, movie_language, movie_certification,
        theatre_id, theatre_name, theatre_city, show_key, show_time, show_format,
        date_label, seats_json, snacks_json, ticket_total, convenience_fee, snacks_total,
        discount_amount, promo_code, total_amount, payment_method, qr_signature, status, created_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'CONFIRMED', ?)`
    ).run(
      bookingId,
      req.user?.id || null,
      String(movieId),
      String(movieTitle || 'Movie'),
      String(movieLanguage || 'Hindi'),
      String(movieCertification || 'UA'),
      String(theatreId),
      String(theatreName || 'Theatre'),
      String(theatreCity || 'Kolkata'),
      showKey,
      String(showTime || ''),
      String(showFormat || '2D'),
      String(dateLabel),
      JSON.stringify(seats),
      JSON.stringify(resolvedSnacks),
      ticketTotal,
      convenienceFee,
      snacksTotal,
      discountAmount,
      promoRule ? cleanPromo : null,
      totalAmount,
      String(paymentMethod),
      qrSignature,
      createdAt
    );

    if (holderId) {
      db.prepare('DELETE FROM seat_locks WHERE show_key = ? AND holder_id = ?').run(
        showKey,
        String(holderId)
      );
    }
    db.exec('COMMIT');
  } catch (err) {
    db.exec('ROLLBACK');
    res.status(500).json({ error: 'Failed to persist booking.' });
    return;
  }

  broadcastShowUpdate(showKey);

  if (req.user?.email) {
    sendBookingConfirmationEmail(req.user.email, {
      bookingId,
      movieTitle: String(movieTitle || 'Movie'),
      theatreName: String(theatreName || 'Theatre'),
      theatreCity: String(theatreCity || 'Kolkata'),
      dateLabel: String(dateLabel),
      showTime: String(showTime || ''),
      showFormat: String(showFormat || '2D'),
      seats,
      totalAmount,
    }).catch(() => {});
  }

  res.status(201).json({
    booking: {
      bookingId,
      movieTitle,
      movieLanguage,
      movieCertification,
      theatreName,
      theatreCity,
      showTime,
      showFormat,
      dateLabel,
      seats,
      snacks: resolvedSnacks,
      ticketTotal,
      convenienceFee,
      snacksTotal,
      discountAmount,
      promoCode: promoRule ? cleanPromo : undefined,
      totalAmount,
      paymentMethod,
      qrSignature,
      createdAt,
    },
  });
});

app.get('/api/bookings', optionalAuth, (req: AuthedRequest, res) => {
  const idsParam = String(req.query.bookingIds || '').trim();
  let rows: Record<string, unknown>[] = [];

  if (req.user) {
    rows = db
      .prepare('SELECT * FROM bookings WHERE user_id = ? ORDER BY created_at DESC LIMIT 50')
      .all(req.user.id) as Record<string, unknown>[];
  } else if (idsParam) {
    const ids = idsParam
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean)
      .slice(0, 50);
    if (ids.length > 0) {
      const placeholders = ids.map(() => '?').join(',');
      rows = db
        .prepare(
          `SELECT * FROM bookings WHERE booking_id IN (${placeholders}) ORDER BY created_at DESC`
        )
        .all(...ids) as Record<string, unknown>[];
    }
  }

  res.json({
    bookings: rows.map((r) => ({
      bookingId: r.booking_id,
      movieTitle: r.movie_title,
      movieLanguage: r.movie_language,
      movieCertification: r.movie_certification,
      theatreName: r.theatre_name,
      theatreCity: r.theatre_city,
      showTime: r.show_time,
      showFormat: r.show_format,
      dateLabel: r.date_label,
      seats: JSON.parse(String(r.seats_json || '[]')),
      snacks: JSON.parse(String(r.snacks_json || '[]')),
      ticketTotal: r.ticket_total,
      convenienceFee: r.convenience_fee,
      snacksTotal: r.snacks_total,
      discountAmount: r.discount_amount,
      promoCode: r.promo_code || undefined,
      totalAmount: r.total_amount,
      paymentMethod: r.payment_method,
      qrSignature: r.qr_signature,
      status: r.status || 'CONFIRMED',
      createdAt: r.created_at,
    })),
  });
});

app.delete('/api/bookings/:bookingId', requireAuth, (req: AuthedRequest, res) => {
  const row = db
    .prepare('SELECT booking_id, show_key, user_id FROM bookings WHERE booking_id = ?')
    .get(req.params.bookingId) as { booking_id: string; show_key: string; user_id: string | null } | undefined;

  if (!row) {
    res.status(404).json({ error: 'Booking not found.' });
    return;
  }

  if (row.user_id && req.user && row.user_id !== req.user.id && req.user.role !== 'admin') {
    res.status(403).json({ error: 'Not authorized to cancel this booking.' });
    return;
  }

  db.prepare("UPDATE bookings SET status = 'CANCELLED' WHERE booking_id = ?").run(row.booking_id);
  broadcastShowUpdate(row.show_key);
  res.json({ ok: true, bookingId: row.booking_id });
});

app.get('/api/tickets/verify/:bookingId', (req, res) => {
  const sig = String(req.query.sig || '');
  const row = db
    .prepare('SELECT booking_id, show_key, seats_json, qr_signature, status, movie_title, theatre_name, show_time, date_label FROM bookings WHERE booking_id = ?')
    .get(req.params.bookingId) as Record<string, unknown> | undefined;

  if (!row) {
    res.status(404).json({ valid: false, error: 'Ticket not found' });
    return;
  }

  const seats = JSON.parse(String(row.seats_json || '[]')) as string[];
  const expected = signTicketQr(String(row.booking_id), String(row.show_key), seats);
  const signatureOk = !sig || (sig === expected && sig === row.qr_signature);
  const valid = row.status === 'CONFIRMED' && signatureOk;

  res.json({
    valid,
    status: row.status,
    bookingId: row.booking_id,
    movieTitle: row.movie_title,
    theatreName: row.theatre_name,
    showTime: row.show_time,
    dateLabel: row.date_label,
    seats,
  });
});

// ==================== THEATRES (DATABASE-DRIVEN) ====================
app.get('/api/theatres', (req, res) => {
  const city = String(req.query.city || '').trim();
  const rows = (
    city
      ? db.prepare('SELECT * FROM theatres WHERE city = ? ORDER BY distance_km ASC').all(city)
      : db.prepare('SELECT * FROM theatres ORDER BY city ASC, distance_km ASC').all()
  ) as Record<string, unknown>[];

  res.json({
    theatres: rows.map((r) => ({
      id: r.id,
      name: r.name,
      chain: r.chain,
      city: r.city,
      area: r.area,
      distanceKm: r.distance_km,
      amenities: JSON.parse(String(r.amenities_json || '[]')),
      cancellationAvailable: Boolean(r.cancellation_available),
      showtimes: [],
    })),
  });
});

app.post('/api/admin/theatres', requireAdmin, (req, res) => {
  const name = String(req.body?.name || '').trim();
  const chain = String(req.body?.chain || '').trim() || 'CineDistrict';
  const city = String(req.body?.city || '').trim();
  const area = String(req.body?.area || '').trim();
  const distanceKm = Math.max(0.5, Number(req.body?.distanceKm || 3.5));
  const amenities = Array.isArray(req.body?.amenities)
    ? req.body.amenities
    : ['IMAX Laser', 'Dolby Atmos', 'Recliners'];

  if (!name || !city || !area) {
    res.status(400).json({ error: 'Theatre name, city, and area are required.' });
    return;
  }

  const id = `th-custom-${crypto.randomUUID().slice(0, 8)}`;
  db.prepare(
    `INSERT INTO theatres (id, name, chain, city, area, distance_km, amenities_json, cancellation_available, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, 1, ?)`
  ).run(id, name, chain, city, area, distanceKm, JSON.stringify(amenities), new Date().toISOString());

  res.status(201).json({
    theatre: {
      id,
      name,
      chain,
      city,
      area,
      distanceKm,
      amenities,
      cancellationAvailable: true,
      showtimes: [],
    },
  });
});

app.delete('/api/admin/theatres/:id', requireAdmin, (req, res) => {
  db.prepare('DELETE FROM theatres WHERE id = ?').run(req.params.id);
  res.json({ ok: true });
});

// ==================== MOVIE INTERESTS ("I'm Interested") ====================
app.get('/api/movies/interests', optionalAuth, (req: AuthedRequest, res) => {
  const userKey = req.user?.id || String(req.query.holderId || '').trim();
  const countRows = db
    .prepare('SELECT movie_id, COUNT(*) as cnt FROM movie_interests GROUP BY movie_id')
    .all() as { movie_id: string; cnt: number }[];

  const counts: Record<string, number> = {};
  for (const r of countRows) counts[r.movie_id] = r.cnt;

  let myInterests: string[] = [];
  if (userKey) {
    const myRows = db
      .prepare('SELECT movie_id FROM movie_interests WHERE user_key = ?')
      .all(userKey) as { movie_id: string }[];
    myInterests = myRows.map((r) => r.movie_id);
  }

  res.json({ counts, myInterests });
});

app.post('/api/movies/:movieId/interest', optionalAuth, (req: AuthedRequest, res) => {
  const movieId = decodeURIComponent(req.params.movieId);
  const userKey = req.user?.id || String(req.body?.holderId || '').trim();
  if (!userKey) {
    res.status(400).json({ error: 'User or session key required.' });
    return;
  }

  const existing = db
    .prepare('SELECT movie_id FROM movie_interests WHERE movie_id = ? AND user_key = ?')
    .get(movieId, userKey);

  if (existing) {
    db.prepare('DELETE FROM movie_interests WHERE movie_id = ? AND user_key = ?').run(movieId, userKey);
  } else {
    db.prepare('INSERT INTO movie_interests (movie_id, user_key, created_at) VALUES (?, ?, ?)').run(
      movieId,
      userKey,
      new Date().toISOString()
    );
  }

  const countRow = db
    .prepare('SELECT COUNT(*) as cnt FROM movie_interests WHERE movie_id = ?')
    .get(movieId) as { cnt: number };

  res.json({ movieId, interested: !existing, count: countRow.cnt });
});

// ==================== ADMIN & CUSTOM MOVIES ====================
app.get('/api/movies/custom', (_req, res) => {
  const rows = db
    .prepare('SELECT payload_json FROM custom_movies ORDER BY created_at DESC')
    .all() as { payload_json: string }[];
  res.json({
    movies: rows.map((r) => JSON.parse(r.payload_json)),
  });
});

app.post('/api/admin/movies', requireAdmin, (req, res) => {
  const movie = req.body?.movie;
  if (!movie?.title || !movie?.language) {
    res.status(400).json({ error: 'Movie title and language are required.' });
    return;
  }
  const id = movie.id || `custom-${crypto.randomUUID().slice(0, 8)}`;
  const payload = { ...movie, id };
  db.prepare('INSERT OR REPLACE INTO custom_movies (id, payload_json, created_at) VALUES (?, ?, ?)').run(
    id,
    JSON.stringify(payload),
    new Date().toISOString()
  );
  res.status(201).json({ movie: payload });
});

app.delete('/api/admin/movies/:id', requireAdmin, (req, res) => {
  db.prepare('DELETE FROM custom_movies WHERE id = ?').run(req.params.id);
  res.json({ ok: true });
});

app.get('/api/admin/stats', requireAdmin, (_req, res) => {
  cleanExpiredLocks();
  const bookingStats = db
    .prepare(
      "SELECT COUNT(*) as totalBookings, COALESCE(SUM(total_amount), 0) as totalRevenue FROM bookings WHERE status = 'CONFIRMED'"
    )
    .get() as { totalBookings: number; totalRevenue: number };
  const userStats = db.prepare('SELECT COUNT(*) as totalUsers FROM users').get() as {
    totalUsers: number;
  };
  const lockStats = db.prepare('SELECT COUNT(*) as activeLocks FROM seat_locks').get() as {
    activeLocks: number;
  };
  const recentBookings = db
    .prepare(
      'SELECT booking_id, movie_title, theatre_name, total_amount, status, created_at FROM bookings ORDER BY created_at DESC LIMIT 15'
    )
    .all();

  res.json({
    totalBookings: bookingStats.totalBookings,
    totalRevenue: bookingStats.totalRevenue,
    totalUsers: userStats.totalUsers,
    activeLocks: lockStats.activeLocks,
    recentBookings,
  });
});

// ==================== PRODUCTION STATIC SERVING ====================
const DIST_DIR = path.resolve(process.cwd(), 'dist');
if (fs.existsSync(DIST_DIR)) {
  app.use(express.static(DIST_DIR));
  app.get('/{*splat}', (req, res, next) => {
    if (req.path.startsWith('/api') || req.path.startsWith('/ws')) {
      next();
      return;
    }
    res.sendFile(path.join(DIST_DIR, 'index.html'));
  });
}

server.listen(PORT, () => {
  console.log(`🎬 CineDistrict Full-Stack Server running on http://localhost:${PORT}`);
  startCatalogAutoRefreshScheduler();
  startPostgresSyncScheduler(db);
});
