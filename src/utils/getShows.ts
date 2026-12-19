import { THEATRES } from '../data/theatres';
import { City, Movie, MovieFormat, Showtime, Theatre } from '../types/cinema';

const TIME_SLOTS = [
  { time: '09:45 AM', hour: 9, screenPool: ['Audi 1', 'IMAX Laser', 'Screen 2'] },
  { time: '11:30 AM', hour: 11, screenPool: ['Audi 2', 'Insignia 1', 'Main Audi'] },
  { time: '01:50 PM', hour: 13, screenPool: ['Audi 3', 'Dolby Atmos', 'Screen 1'] },
  { time: '04:30 PM', hour: 16, screenPool: ['4DX Arena', 'IMAX Audi', 'Audi 4'] },
  { time: '07:15 PM', hour: 19, screenPool: ['IMAX Laser', 'Audi 1', 'LUXE Main'] },
  { time: '10:20 PM', hour: 22, screenPool: ['Audi 5', 'Dolby Atmos', 'Night Screen'] },
] as const;

function hashString(input: string): number {
  let h = 2166136261;
  for (let i = 0; i < input.length; i++) {
    h ^= input.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

function createSeededRandom(seed: number) {
  let state = seed >>> 0;
  return () => {
    state += 0x6d2b79f5;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function getAvailabilityByHour(
  hour: number,
  rand: () => number
): { availability: Showtime['availability']; occupiedSeed: number } {
  const r = rand();
  // Evening prime shows fill up fastest; morning shows are most open
  if (hour >= 18 && hour <= 21) {
    if (r < 0.55) return { availability: 'almost-full', occupiedSeed: 52 + Math.floor(r * 25) };
    return { availability: 'filling-fast', occupiedSeed: 35 + Math.floor(r * 18) };
  }
  if (hour >= 13 && hour < 18) {
    if (r < 0.5) return { availability: 'filling-fast', occupiedSeed: 30 + Math.floor(r * 20) };
    return { availability: 'available', occupiedSeed: 14 + Math.floor(r * 15) };
  }
  if (r < 0.25) return { availability: 'filling-fast', occupiedSeed: 28 + Math.floor(r * 12) };
  return { availability: 'available', occupiedSeed: 8 + Math.floor(r * 15) };
}

function getFormatPriceMultiplier(format: MovieFormat, hour: number): number {
  let baseMult = 1.0;
  switch (format) {
    case 'IMAX 2D':
      baseMult = 1.45;
      break;
    case '4DX':
      baseMult = 1.35;
      break;
    case 'ICE':
      baseMult = 1.25;
      break;
    case 'Dolby Atmos':
      baseMult = 1.15;
      break;
    default:
      baseMult = 1.0;
  }
  // Morning shows are discounted; evening/night prime shows carry a small prime surcharge
  if (hour < 12) return Number((baseMult * 0.85).toFixed(2));
  if (hour >= 18) return Number((baseMult * 1.1).toFixed(2));
  return baseMult;
}

/**
 * Deterministic showtime generator seeded by (movie + city + day).
 * Returns theatres in the city sorted by distance.
 */
export function getShows(
  movie: Movie,
  city: City,
  dayKey: string,
  theatresSource: Theatre[] = THEATRES
): Theatre[] {
  const seed = hashString(`${movie.id}|${city}|${dayKey}`);
  const rand = createSeededRandom(seed);

  const cityTheatres = theatresSource.filter((t) => t.city === city);
  const pool = cityTheatres.length > 0 ? cityTheatres : theatresSource.slice(0, 3);

  const generated = pool.map((theatre, tIdx) => {
    const showtimes: Showtime[] = [];

    TIME_SLOTS.forEach((slot, sIdx) => {
      // Deterministic per-slot inclusion (guarantee at least 3-5 shows per theatre)
      const keep = rand() > 0.25 || showtimes.length < 3;
      if (!keep) return;

      const formatIdx = Math.floor(rand() * movie.formats.length);
      const format = movie.formats[formatIdx] || '2D';
      const screen = slot.screenPool[Math.floor(rand() * slot.screenPool.length)];
      const { availability, occupiedSeed } = getAvailabilityByHour(slot.hour, rand);

      showtimes.push({
        id: `${theatre.id}-${dayKey}-${tIdx}-${sIdx}`,
        time: slot.time,
        format,
        screen,
        availability,
        priceMultiplier: getFormatPriceMultiplier(format, slot.hour),
        occupiedSeed,
      });
    });

    return {
      ...theatre,
      showtimes,
    };
  });

  return generated.sort((a, b) => a.distanceKm - b.distanceKm);
}
