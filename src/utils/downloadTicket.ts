import { BookingRecord } from '../types/cinema';

/**
 * Generates and downloads a crisp PNG M-Ticket pass with a deterministic QR matrix.
 */
export function downloadTicketPng(ticket: BookingRecord) {
  const canvas = document.createElement('canvas');
  canvas.width = 900;
  canvas.height = 460;
  const ctx = canvas.getContext('2d');
  if (!ctx) return;

  // Card background
  const grad = ctx.createLinearGradient(0, 0, canvas.width, canvas.height);
  grad.addColorStop(0, ticket.posterTheme.from);
  grad.addColorStop(0.55, '#11141E');
  grad.addColorStop(1, '#090B10');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, canvas.width, canvas.height);

  // Accent top bar
  ctx.fillStyle = '#F84464';
  ctx.fillRect(0, 0, canvas.width, 8);

  // Brand
  ctx.fillStyle = '#F84464';
  ctx.font = 'bold 18px Inter, sans-serif';
  ctx.fillText('CINEDISTRICT  •  M-TICKET PASS', 40, 52);

  // Movie Title
  ctx.fillStyle = '#FFFFFF';
  ctx.font = '800 34px Inter, sans-serif';
  ctx.fillText(ticket.movieTitle, 40, 108);

  ctx.fillStyle = '#D4D4D8';
  ctx.font = '600 17px Inter, sans-serif';
  ctx.fillText(`${ticket.language}  •  ${ticket.format}  •  ${ticket.certification}`, 40, 142);

  // Theatre & Time
  ctx.fillStyle = '#A1A1AA';
  ctx.font = '600 14px Inter, sans-serif';
  ctx.fillText('THEATRE & SCREEN', 40, 198);
  ctx.fillStyle = '#FFFFFF';
  ctx.font = 'bold 20px Inter, sans-serif';
  ctx.fillText(`${ticket.theatreName} (${ticket.theatreArea})`, 40, 226);
  ctx.fillStyle = '#FBBF24';
  ctx.font = '600 17px Inter, sans-serif';
  ctx.fillText(`${ticket.dateLabel}  •  ${ticket.showTime}  •  ${ticket.screen}`, 40, 256);

  // Seats & Booking ID
  ctx.fillStyle = '#A1A1AA';
  ctx.font = '600 14px Inter, sans-serif';
  ctx.fillText('SEATS', 40, 310);
  ctx.fillStyle = '#FFFFFF';
  ctx.font = '800 24px Inter, sans-serif';
  ctx.fillText(ticket.seats.join(', '), 40, 342);

  ctx.fillStyle = '#A1A1AA';
  ctx.font = '600 14px Inter, sans-serif';
  ctx.fillText('BOOKING ID', 40, 392);
  ctx.fillStyle = '#FFFFFF';
  ctx.font = 'bold 18px monospace';
  ctx.fillText(`${ticket.bookingId}   |   TOTAL PAID: ₹${ticket.grandTotal}`, 40, 420);

  // QR Code Box on the right
  const qrBoxX = 650;
  const qrBoxY = 100;
  const qrSize = 200;
  ctx.fillStyle = '#FFFFFF';
  ctx.fillRect(qrBoxX - 16, qrBoxY - 16, qrSize + 32, qrSize + 32);

  // Draw 21x21 deterministic QR modules
  const gridSize = 21;
  const cell = qrSize / gridSize;
  const grid: boolean[][] = Array.from({ length: gridSize }, () => Array(gridSize).fill(false));
  const drawFinder = (r0: number, c0: number) => {
    for (let r = 0; r < 7; r++) {
      for (let c = 0; c < 7; c++) {
        const isBorder = r === 0 || r === 6 || c === 0 || c === 6;
        const isCenter = r >= 2 && r <= 4 && c >= 2 && c <= 4;
        grid[r0 + r][c0 + c] = isBorder || isCenter;
      }
    }
  };
  drawFinder(0, 0);
  drawFinder(0, gridSize - 7);
  drawFinder(gridSize - 7, 0);

  let hash = 2166136261;
  for (let i = 0; i < ticket.bookingId.length; i++) {
    hash ^= ticket.bookingId.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  for (let r = 0; r < gridSize; r++) {
    for (let c = 0; c < gridSize; c++) {
      if ((r < 8 && c < 8) || (r < 8 && c >= gridSize - 8) || (r >= gridSize - 8 && c < 8)) {
        continue;
      }
      hash = (Math.imul(hash ^ (r * 31 + c), 1664525) + 1013904223) >>> 0;
      grid[r][c] = (hash & 1) === 1;
    }
  }

  ctx.fillStyle = '#090B10';
  for (let r = 0; r < gridSize; r++) {
    for (let c = 0; c < gridSize; c++) {
      if (grid[r][c]) {
        ctx.fillRect(qrBoxX + c * cell, qrBoxY + r * cell, Math.ceil(cell), Math.ceil(cell));
      }
    }
  }

  ctx.fillStyle = '#A1A1AA';
  ctx.font = '600 13px Inter, sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText('SCAN AT CINEMA ENTRY', qrBoxX + qrSize / 2, qrBoxY + qrSize + 44);

  const link = document.createElement('a');
  link.download = `CineDistrict-${ticket.bookingId}.png`;
  link.href = canvas.toDataURL('image/png');
  link.click();
}
