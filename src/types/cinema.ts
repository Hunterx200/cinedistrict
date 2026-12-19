export type Language =
  | 'English'
  | 'Hindi'
  | 'Bengali'
  | 'Tamil'
  | 'Telugu'
  | 'Kannada'
  | 'Malayalam';

export type MovieFormat = '2D' | 'IMAX 2D' | '4DX' | 'Dolby Atmos' | 'ICE';

export type Certification = 'U' | 'UA' | 'UA 13+' | 'UA 16+' | 'A';

export interface CastMember {
  name: string;
  role: string;
  initials: string;
  accentColor: string;
  photoUrl?: string;
}

export interface Movie {
  id: string;
  title: string;
  nativeTitle?: string;
  language: Language;
  genres: string[];
  certification: Certification;
  durationMins: number;
  releaseDate: string;
  rating: number;
  votes: string;
  formats: MovieFormat[];
  synopsis: string;
  director: string;
  cast: CastMember[];
  tagline: string;
  posterImage: string;
  trailerVideoUrl?: string;
  youtubeTrailerId?: string;
  trailerCaptions: string[];
  posterTheme: {
    from: string;
    via: string;
    to: string;
    accent: string;
    pattern: 'radial' | 'diagonal' | 'grid' | 'spotlight' | 'waves';
  };
  isFeatured?: boolean;
  isTrending?: boolean;
  badge?: string;
}

export type City =
  | 'Mumbai'
  | 'Kolkata'
  | 'Chennai'
  | 'Hyderabad'
  | 'Bengaluru'
  | 'Kochi'
  | 'Delhi NCR';

export type SeatStatus = 'available' | 'selected' | 'occupied' | 'disabled';

export interface Showtime {
  id: string;
  time: string;
  format: MovieFormat;
  screen: string;
  availability: 'available' | 'filling-fast' | 'almost-full';
  priceMultiplier: number;
  occupiedSeed: number;
}

export interface Theatre {
  id: string;
  name: string;
  chain: 'PVR ICON' | 'INOX Insignia' | 'Cinepolis VIP' | 'Miraj' | 'Heritage' | 'LUXE';
  city: City;
  area: string;
  distanceKm: number;
  amenities: string[];
  cancellationAvailable: boolean;
  showtimes: Showtime[];
}

export interface SeatTier {
  id: 'RECLINER' | 'PRIME' | 'CLASSIC';
  label: string;
  basePrice: number;
  rows: string[];
}

export interface SnackItem {
  id: string;
  name: string;
  description: string;
  price: number;
  category: 'Popcorn' | 'Combos' | 'Snacks' | 'Beverages';
  imageUrl: string;
  tag?: string;
  isVeg: boolean;
  calories: string;
}

export interface BookingRecord {
  bookingId: string;
  movieId: string;
  movieTitle: string;
  language: Language;
  certification: Certification;
  posterTheme: Movie['posterTheme'];
  theatreName: string;
  theatreArea: string;
  city: City;
  dateLabel: string;
  showTime: string;
  format: MovieFormat;
  screen: string;
  seats: string[];
  snacks: { name: string; qty: number; price: number }[];
  ticketTotal: number;
  snacksTotal: number;
  convenienceFee: number;
  discount: number;
  grandTotal: number;
  bookedAt: string;
  paymentMethod: string;
  cancellationAvailable?: boolean;
  status?: 'CONFIRMED' | 'CANCELLED';
  qrSignature?: string;
}

export interface MovieReview {
  id: string;
  userId?: string | null;
  author: string;
  rating: number;
  comment: string;
  createdAt: string;
}
