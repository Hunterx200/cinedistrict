import { BookingRecord, Movie, MovieReview } from '../types/cinema';

export interface AuthUser {
  id: string;
  name: string;
  email: string;
  role: 'user' | 'admin';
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
    else localStorage.removeItem(TOKEN_KEY);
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

async function apiRequest<T>(path: string, options: RequestInit = {}): Promise<T> {
  const token = getAuthToken();
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    ...(options.headers as Record<string, string> | undefined),
  };
  if (token) headers.Authorization = `Bearer ${token}`;

  const res = await fetch(path, { ...options, headers });
  const data = (await res.json().catch(() => ({}))) as T & { error?: string };
  if (!res.ok) {
    throw new Error(data.error || `Request failed (${res.status})`);
  }
  return data;
}

// ==================== AUTH ====================
export function loginApi(email: string, password: string) {
  return apiRequest<{ token: string; user: AuthUser }>('/api/auth/login', {
    method: 'POST',
    body: JSON.stringify({ email, password }),
  });
}

export function registerApi(name: string, email: string, password: string) {
  return apiRequest<{ token: string; user: AuthUser }>('/api/auth/register', {
    method: 'POST',
    body: JSON.stringify({ name, email, password }),
  });
}

export function fetchCurrentUserApi() {
  return apiRequest<{ user: AuthUser }>('/api/auth/me');
}

// ==================== WATCHLIST ====================
export function fetchWatchlistApi() {
  return apiRequest<{ movieIds: string[] }>('/api/watchlist');
}

export function toggleWatchlistApi(movieId: string) {
  return apiRequest<{ movieIds: string[] }>('/api/watchlist/toggle', {
    method: 'POST',
    body: JSON.stringify({ movieId }),
  });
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
