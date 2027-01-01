import { BookingRecord, City, Movie, MovieReview, Theatre } from '../types/cinema';

export interface AuthUser {
  id: string;
  name: string;
  email: string;
  role: 'user' | 'admin';
  phone?: string;
  preferredCity?: string;
  preferredLanguage?: string;
}

export interface SeatLockInfo {
  seatId: string;
  holderId: string;
  expiresAt: number;
}

export interface ShowSeatState {
  bookedSeats: string[];
  locks: SeatLockInfo[];
}

const TOKEN_KEY = 'cinedistrict_auth_token';
const HOLDER_KEY = 'cinedistrict_holder_id';
const LOCAL_USERS_KEY = 'cinedistrict_local_users';
const LOCAL_ACTIVE_USER_KEY = 'cinedistrict_local_active_user';
const LOCAL_WATCHLIST_KEY = 'cinedistrict_local_watchlist';
const LOCAL_INTERESTS_KEY = 'cinedistrict_local_interests';

interface LocalUserRecord extends AuthUser {
  password?: string;
}

const DEFAULT_LOCAL_USERS: LocalUserRecord[] = [
  {
    id: 'usr-demo-1',
    name: 'Sanu',
    email: 'demo@cinedistrict.in',
    password: 'demo123',
    role: 'user',
    preferredCity: 'Kolkata',
    preferredLanguage: 'All',
  },
  {
    id: 'usr-admin-1',
    name: 'CineDistrict Admin',
    email: 'admin@cinedistrict.in',
    password: 'admin123',
    role: 'admin',
    preferredCity: 'Kolkata',
    preferredLanguage: 'All',
  },
];

function getLocalUsers(): LocalUserRecord[] {
  try {
    const raw = localStorage.getItem(LOCAL_USERS_KEY);
    if (!raw) return DEFAULT_LOCAL_USERS;
    const parsed = JSON.parse(raw) as LocalUserRecord[];
    return Array.isArray(parsed) && parsed.length > 0 ? parsed : DEFAULT_LOCAL_USERS;
  } catch {
    return DEFAULT_LOCAL_USERS;
  }
}

function saveLocalUsers(users: LocalUserRecord[]) {
  try {
    localStorage.setItem(LOCAL_USERS_KEY, JSON.stringify(users));
  } catch {
    // ignore
  }
}

function setLocalActiveUser(user: AuthUser | null) {
  try {
    if (user) localStorage.setItem(LOCAL_ACTIVE_USER_KEY, JSON.stringify(user));
    else localStorage.removeItem(LOCAL_ACTIVE_USER_KEY);
  } catch {
    // ignore
  }
}

function getLocalActiveUser(): AuthUser | null {
  try {
    const raw = localStorage.getItem(LOCAL_ACTIVE_USER_KEY);
    return raw ? (JSON.parse(raw) as AuthUser) : null;
  } catch {
    return null;
  }
}

function isBackendUnavailable(err: unknown): boolean {
  if (!(err instanceof Error)) return true;
  return (
    err.message.includes('BACKEND_UNAVAILABLE') ||
    err.message.includes('(404)') ||
    err.message.includes('(405)') ||
    err.message.includes('Failed to fetch') ||
    err.message.includes('NetworkError')
  );
}

export function getAuthToken(): string | null {
  try {
    return localStorage.getItem(TOKEN_KEY);
  } catch {
    return null;
  }
}

export function setAuthToken(token: string | null) {
  try {
    if (token) localStorage.setItem(TOKEN_KEY, token);
    else {
      localStorage.removeItem(TOKEN_KEY);
      localStorage.removeItem(LOCAL_ACTIVE_USER_KEY);
    }
  } catch {
    // ignore storage errors
  }
}

export function getHolderId(): string {
  try {
    let id = sessionStorage.getItem(HOLDER_KEY);
    if (!id) {
      id = `holder-${Math.random().toString(36).slice(2, 10)}`;
      sessionStorage.setItem(HOLDER_KEY, id);
    }
    return id;
  } catch {
    return 'holder-fallback';
  }
}

const ADMIN_PIN_KEY = 'cinedistrict_admin_pin';

export function getAdminPin(): string {
  try {
    return sessionStorage.getItem(ADMIN_PIN_KEY) || '';
  } catch {
    return '';
  }
}

export function setAdminPin(pin: string | null) {
  try {
    if (pin) sessionStorage.setItem(ADMIN_PIN_KEY, pin);
    else sessionStorage.removeItem(ADMIN_PIN_KEY);
  } catch {
    // ignore storage errors
  }
}

async function apiRequest<T>(path: string, options: RequestInit = {}): Promise<T> {
  const token = getAuthToken();
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    ...(options.headers as Record<string, string> | undefined),
  };
  if (token) headers.Authorization = `Bearer ${token}`;
  if (path.startsWith('/api/admin')) {
    const pin = getAdminPin();
    if (pin) headers['x-admin-pin'] = pin;
  }

  const res = await fetch(path, { ...options, headers });
  const contentType = res.headers.get('content-type') || '';
  if (res.status === 404 || res.status === 405 || res.status >= 500 || !contentType.includes('application/json')) {
    throw new Error(`BACKEND_UNAVAILABLE (${res.status})`);
  }
  const data = (await res.json().catch(() => ({}))) as T & { error?: string };
  if (!res.ok) {
    throw new Error(data.error || `Request failed (${res.status})`);
  }
  return data;
}

// ==================== AUTH ====================
export async function loginApi(email: string, password: string) {
  try {
    return await apiRequest<{ token: string; user: AuthUser }>('/api/auth/login', {
      method: 'POST',
      body: JSON.stringify({ email, password }),
    });
  } catch (err) {
    if (!isBackendUnavailable(err)) throw err;
    const cleanEmail = email.trim().toLowerCase();
    const match = getLocalUsers().find(
      (u) => u.email.toLowerCase() === cleanEmail && u.password === password
    );
    if (!match) throw new Error('Invalid email or password.');
    const { password: _pw, ...user } = match;
    void _pw;
    const token = `local-${user.id}-${Date.now()}`;
    setLocalActiveUser(user);
    return { token, user };
  }
}

export async function registerApi(name: string, email: string, password: string) {
  try {
    return await apiRequest<{ token: string; user: AuthUser }>('/api/auth/register', {
      method: 'POST',
      body: JSON.stringify({ name, email, password }),
    });
  } catch (err) {
    if (!isBackendUnavailable(err)) throw err;
    const cleanEmail = email.trim().toLowerCase();
    const users = getLocalUsers();
    if (users.some((u) => u.email.toLowerCase() === cleanEmail)) {
      throw new Error('An account with this email already exists.');
    }
    const newUser: LocalUserRecord = {
      id: `usr-${Date.now()}`,
      name: name.trim(),
      email: cleanEmail,
      password,
      role: 'user',
      preferredCity: 'Kolkata',
      preferredLanguage: 'All',
    };
    saveLocalUsers([...users, newUser]);
    const { password: _pw, ...user } = newUser;
    void _pw;
    const token = `local-${user.id}-${Date.now()}`;
    setLocalActiveUser(user);
    return { token, user };
  }
}

export async function fetchCurrentUserApi() {
  try {
    return await apiRequest<{ user: AuthUser }>('/api/auth/me');
  } catch (err) {
    if (!isBackendUnavailable(err)) throw err;
    const localUser = getLocalActiveUser();
    if (!localUser) throw err;
    return { user: localUser };
  }
}

export async function updateProfileApi(payload: {
  name: string;
  preferredCity?: string;
  preferredLanguage?: string;
}) {
  try {
    return await apiRequest<{ token: string; user: AuthUser }>('/api/auth/profile', {
      method: 'PATCH',
      body: JSON.stringify(payload),
    });
  } catch (err) {
    if (!isBackendUnavailable(err)) throw err;
    const active = getLocalActiveUser();
    if (!active) throw err;
    const updated: AuthUser = {
      ...active,
      name: payload.name,
      preferredCity: payload.preferredCity ?? active.preferredCity,
      preferredLanguage: payload.preferredLanguage ?? active.preferredLanguage,
    };
    const users = getLocalUsers().map((u) =>
      u.id === active.id ? { ...u, ...updated } : u
    );
    saveLocalUsers(users);
    setLocalActiveUser(updated);
    return { token: getAuthToken() || `local-${updated.id}`, user: updated };
  }
}

export async function sendOtpApi(channel: 'email' | 'phone', identifier: string) {
  try {
    return await apiRequest<{
      ok: boolean;
      identifier: string;
      delivery: 'email' | 'sms' | 'dev-preview';
      devOtp?: string;
    }>('/api/auth/otp/send', {
      method: 'POST',
      body: JSON.stringify({ channel, identifier }),
    });
  } catch (err) {
    if (!isBackendUnavailable(err)) throw err;
    return {
      ok: true,
      identifier: identifier.trim(),
      delivery: 'dev-preview' as const,
      devOtp: '123456',
    };
  }
}

export async function verifyOtpApi(
  channel: 'email' | 'phone',
  identifier: string,
  code: string,
  name?: string
) {
  try {
    return await apiRequest<{ token: string; user: AuthUser }>('/api/auth/otp/verify', {
      method: 'POST',
      body: JSON.stringify({ channel, identifier, code, name }),
    });
  } catch (err) {
    if (!isBackendUnavailable(err)) throw err;
    if (code.trim() !== '123456') {
      throw new Error('Invalid OTP code. Use demo code 123456.');
    }
    const cleanId = identifier.trim();
    const email =
      channel === 'email'
        ? cleanId.toLowerCase()
        : `${cleanId.replace(/\D/g, '')}@phone.cinedistrict.local`;
    const users = getLocalUsers();
    let existing = users.find((u) => u.email.toLowerCase() === email);
    if (!existing) {
      existing = {
        id: `usr-${Date.now()}`,
        name: name?.trim() || (channel === 'email' ? cleanId.split('@')[0] : 'Movie Fan'),
        email,
        phone: channel === 'phone' ? cleanId : undefined,
        role: 'user',
        preferredCity: 'Kolkata',
        preferredLanguage: 'All',
      };
      saveLocalUsers([...users, existing]);
    }
    const { password: _pw, ...user } = existing;
    void _pw;
    const token = `local-${user.id}-${Date.now()}`;
    setLocalActiveUser(user);
    return { token, user };
  }
}

// ==================== WATCHLIST ====================
export async function fetchWatchlistApi() {
  try {
    return await apiRequest<{ movieIds: string[] }>('/api/watchlist');
  } catch (err) {
    if (!isBackendUnavailable(err)) throw err;
    try {
      const raw = localStorage.getItem(LOCAL_WATCHLIST_KEY);
      return { movieIds: raw ? (JSON.parse(raw) as string[]) : [] };
    } catch {
      return { movieIds: [] };
    }
  }
}

export async function toggleWatchlistApi(movieId: string) {
  try {
    return await apiRequest<{ movieIds: string[] }>('/api/watchlist/toggle', {
      method: 'POST',
      body: JSON.stringify({ movieId }),
    });
  } catch (err) {
    if (!isBackendUnavailable(err)) throw err;
    const curr = (await fetchWatchlistApi()).movieIds;
    const next = curr.includes(movieId)
      ? curr.filter((id) => id !== movieId)
      : [...curr, movieId];
    try {
      localStorage.setItem(LOCAL_WATCHLIST_KEY, JSON.stringify(next));
    } catch {
      // ignore
    }
    return { movieIds: next };
  }
}

// ==================== REVIEWS ====================
export function fetchReviewsApi(movieId: string) {
  return apiRequest<{ reviews: MovieReview[] }>(`/api/reviews/${encodeURIComponent(movieId)}`);
}

export function postReviewApi(movieId: string, payload: { author: string; rating: number; comment: string }) {
  return apiRequest<{ review: MovieReview }>(`/api/reviews/${encodeURIComponent(movieId)}`, {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export function deleteReviewApi(movieId: string, reviewId: string) {
  return apiRequest<{ ok: boolean; id: string }>(
    `/api/reviews/${encodeURIComponent(movieId)}/${encodeURIComponent(reviewId)}`,
    { method: 'DELETE' }
  );
}

// ==================== SHOWTIME SEATS & WEBSOCKET ====================
export function makeShowKey(movieId: string, theatreId: string, showtimeId: string, dateLabel: string) {
  return `${movieId}|${theatreId}|${showtimeId}|${dateLabel}`;
}

export function fetchShowSeatsApi(showKey: string) {
  return apiRequest<ShowSeatState>(`/api/shows/${encodeURIComponent(showKey)}/seats`);
}

export function lockShowSeatsApi(showKey: string, seats: string[]) {
  return apiRequest<{ ok: boolean; expiresAt: number } & ShowSeatState>(
    `/api/shows/${encodeURIComponent(showKey)}/lock`,
    {
      method: 'POST',
      body: JSON.stringify({ seats, holderId: getHolderId() }),
    }
  );
}

export function unlockShowSeatsApi(showKey: string) {
  return apiRequest<{ ok: boolean } & ShowSeatState>(
    `/api/shows/${encodeURIComponent(showKey)}/unlock`,
    {
      method: 'POST',
      body: JSON.stringify({ holderId: getHolderId() }),
    }
  );
}

export function subscribeShowSeats(
  showKey: string,
  onUpdate: (state: ShowSeatState) => void
): () => void {
  if (typeof window === 'undefined') return () => {};
  const proto = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
  const wsUrl = `${proto}//${window.location.host}/ws?showKey=${encodeURIComponent(showKey)}`;
  let ws: WebSocket | null = null;

  try {
    ws = new WebSocket(wsUrl);
    ws.onmessage = (evt) => {
      try {
        const msg = JSON.parse(evt.data) as {
          type?: string;
          bookedSeats?: string[];
          locks?: SeatLockInfo[];
        };
        if (msg.type === 'SEATS_UPDATED') {
          onUpdate({
            bookedSeats: msg.bookedSeats || [],
            locks: msg.locks || [],
          });
        }
      } catch {
        // ignore malformed message
      }
    };
  } catch {
    // ignore WS connection errors
  }

  return () => {
    try {
      ws?.close();
    } catch {
      // ignore
    }
  };
}

// ==================== PAYMENTS (RAZORPAY / DEMO) ====================
export function createPaymentOrderApi(payload: {
  seats: string[];
  priceMultiplier: number;
  snacks: { itemId: string; quantity: number }[];
  promoCode?: string;
}) {
  return apiRequest<{
    mode: 'razorpay' | 'demo';
    keyId?: string;
    orderId: string;
    amount: number;
    currency: string;
    totalAmount: number;
  }>('/api/payments/create-order', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export function verifyPaymentApi(payload: {
  mode: 'razorpay' | 'demo';
  razorpay_order_id?: string;
  razorpay_payment_id?: string;
  razorpay_signature?: string;
}) {
  return apiRequest<{ verified: boolean; paymentId: string }>('/api/payments/verify', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

// ==================== BOOKINGS ====================
export interface CreateBookingPayload {
  movieId: string;
  movieTitle: string;
  movieLanguage: string;
  movieCertification: string;
  theatreId: string;
  theatreName: string;
  theatreCity: string;
  showtimeId: string;
  showTime: string;
  showFormat: string;
  priceMultiplier: number;
  dateLabel: string;
  seats: string[];
  snacks: { itemId: string; quantity: number }[];
  promoCode?: string;
  paymentMethod: string;
}

export function createBookingApi(payload: CreateBookingPayload) {
  return apiRequest<{ booking: BookingRecord & { qrSignature?: string } }>('/api/bookings', {
    method: 'POST',
    body: JSON.stringify({ ...payload, holderId: getHolderId() }),
  });
}

export function fetchBookingsApi(guestBookingIds: string[] = []) {
  const query = guestBookingIds.length > 0 ? `?bookingIds=${encodeURIComponent(guestBookingIds.join(','))}` : '';
  return apiRequest<{ bookings: BookingRecord[] }>(`/api/bookings${query}`);
}

export function cancelBookingApi(bookingId: string) {
  return apiRequest<{ ok: boolean; bookingId: string }>(`/api/bookings/${encodeURIComponent(bookingId)}`, {
    method: 'DELETE',
  });
}

// ==================== LIVE CATALOG & ADMIN ====================
export function fetchLiveCatalogFromServerApi() {
  return apiRequest<{ movies: Movie[]; isLive: boolean; updatedAt: number }>('/api/catalog/live');
}

export function fetchCustomMoviesApi() {
  return apiRequest<{ movies: Movie[] }>('/api/movies/custom');
}

export function fetchAdminStatsApi() {
  return apiRequest<{
    totalBookings: number;
    totalRevenue: number;
    totalUsers: number;
    activeLocks: number;
    recentBookings: {
      booking_id: string;
      movie_title: string;
      theatre_name: string;
      total_amount: number;
      status: string;
      created_at: string;
    }[];
  }>('/api/admin/stats');
}

export function createAdminMovieApi(movie: Partial<Movie> & { title: string; language: Movie['language'] }) {
  return apiRequest<{ movie: Movie }>('/api/admin/movies', {
    method: 'POST',
    body: JSON.stringify({ movie }),
  });
}

export function deleteAdminMovieApi(id: string) {
  return apiRequest<{ ok: boolean }>(`/api/admin/movies/${encodeURIComponent(id)}`, {
    method: 'DELETE',
  });
}

// ==================== THEATRES ====================
export function fetchTheatresApi(city?: City) {
  const q = city ? `?city=${encodeURIComponent(city)}` : '';
  return apiRequest<{ theatres: Theatre[] }>(`/api/theatres${q}`);
}

export function createAdminTheatreApi(payload: {
  name: string;
  chain: string;
  city: City;
  area: string;
  distanceKm: number;
}) {
  return apiRequest<{ theatre: Theatre }>('/api/admin/theatres', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export function deleteAdminTheatreApi(id: string) {
  return apiRequest<{ ok: boolean }>(`/api/admin/theatres/${encodeURIComponent(id)}`, {
    method: 'DELETE',
  });
}

// ==================== GATE TICKET VERIFICATION ====================
export function verifyTicketApi(bookingId: string, sig?: string) {
  const q = sig ? `?sig=${encodeURIComponent(sig)}` : '';
  return apiRequest<{
    valid: boolean;
    status: string;
    bookingId: string;
    movieTitle: string;
    theatreName: string;
    showTime: string;
    dateLabel: string;
    seats: string[];
  }>(`/api/tickets/verify/${encodeURIComponent(bookingId.trim())}${q}`);
}

// ==================== MOVIE INTERESTS ====================
export async function fetchMovieInterestsApi() {
  try {
    return await apiRequest<{ counts: Record<string, number>; myInterests: string[] }>(
      `/api/movies/interests?holderId=${encodeURIComponent(getHolderId())}`
    );
  } catch (err) {
    if (!isBackendUnavailable(err)) throw err;
    try {
      const raw = localStorage.getItem(LOCAL_INTERESTS_KEY);
      const myInterests = raw ? (JSON.parse(raw) as string[]) : [];
      const counts: Record<string, number> = {};
      myInterests.forEach((id) => {
        counts[id] = 1;
      });
      return { counts, myInterests };
    } catch {
      return { counts: {}, myInterests: [] };
    }
  }
}

export async function toggleMovieInterestApi(movieId: string) {
  try {
    return await apiRequest<{ movieId: string; interested: boolean; count: number }>(
      `/api/movies/${encodeURIComponent(movieId)}/interest`,
      {
        method: 'POST',
        body: JSON.stringify({ holderId: getHolderId() }),
      }
    );
  } catch (err) {
    if (!isBackendUnavailable(err)) throw err;
    const { myInterests } = await fetchMovieInterestsApi();
    const interested = !myInterests.includes(movieId);
    const next = interested
      ? [...myInterests, movieId]
      : myInterests.filter((id) => id !== movieId);
    try {
      localStorage.setItem(LOCAL_INTERESTS_KEY, JSON.stringify(next));
    } catch {
      // ignore
    }
    return { movieId, interested, count: interested ? 1 : 0 };
  }
}
