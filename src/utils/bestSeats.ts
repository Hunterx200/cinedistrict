import { SEAT_TIERS } from '../data/theatres';
import { SeatTier } from '../types/cinema';

const COLS = 12;
// Front-to-back physical row order (J = closest to screen, A = upper balcony)
const ROW_ORDER = ['J', 'H', 'G', 'F', 'E', 'D', 'C', 'B', 'A'] as const;
const SWEET_SPOT_ROW_INDEX = 4.5; // Between rows E and D

export type SeatCategoryFilter = 'ANY' | SeatTier['id'];

function getRowTier(row: string): SeatTier | undefined {
  return SEAT_TIERS.find((t) => t.rows.includes(row));
}

function crossesAisle(startCol: number, endCol: number): boolean {
  return startCol <= 6 && endCol >= 7;
}

function splitsCoupleRecliner(startCol: number, endCol: number): boolean {
  // Recliners are paired: (1,2), (3,4), (5,6), (7,8), (9,10), (11,12)
  return startCol % 2 === 0 || endCol % 2 === 1;
}

/**
 * Finds the best contiguous block of `quantity` seats in the auditorium
 * avoiding sold seats, aisle splits, and couple-recliner splits.
 */
export function findBestSeats(
  quantity: number,
  soldSeats: Set<string>,
  category: SeatCategoryFilter = 'ANY'
): string[] | null {
  if (quantity < 1 || quantity > 6) return null;

  let bestWindow: string[] | null = null;
  let bestScore = Infinity;

  ROW_ORDER.forEach((row, rowIdx) => {
    const tier = getRowTier(row);
    if (!tier) return;
    if (category !== 'ANY' && tier.id !== category) return;

    const isBalcony = tier.id === 'RECLINER';

    for (let start = 1; start <= COLS - quantity + 1; start++) {
      const end = start + quantity - 1;

      if (crossesAisle(start, end)) continue;
      if (isBalcony && splitsCoupleRecliner(start, end)) continue;

      const windowSeats: string[] = [];
      let hasSold = false;
      for (let c = start; c <= end; c++) {
        const id = `${row}${c}`;
        if (soldSeats.has(id)) {
          hasSold = true;
          break;
        }
        windowSeats.push(id);
      }
      if (hasSold) continue;

      const windowCenter = (start + end) / 2;
      const distanceFromCentre = Math.abs(windowCenter - 6.5);
      const rawRowDist = Math.abs(rowIdx - SWEET_SPOT_ROW_INDEX);
      const distanceFromSweetSpotRow = isBalcony ? rawRowDist * 0.65 : rawRowDist;

      const score = distanceFromCentre * 1.2 + distanceFromSweetSpotRow;
      if (score < bestScore) {
        bestScore = score;
        bestWindow = windowSeats;
      }
    }
  });

  return bestWindow;
}
