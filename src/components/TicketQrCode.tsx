import React, { useMemo } from 'react';

interface TicketQrCodeProps {
  value: string;
  size?: number;
}

/**
 * Generates a deterministic QR-style finder + data matrix SVG unique to `value` (bookingId).
 */
export const TicketQrCode: React.FC<TicketQrCodeProps> = ({ value, size = 76 }) => {
  const modules = useMemo(() => {
    const gridSize = 21;
    const grid: boolean[][] = Array.from({ length: gridSize }, () =>
      Array(gridSize).fill(false)
    );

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

    // Deterministic hash stream from bookingId
    let hash = 2166136261;
    for (let i = 0; i < value.length; i++) {
      hash ^= value.charCodeAt(i);
      hash = Math.imul(hash, 16777619);
    }

    for (let r = 0; r < gridSize; r++) {
      for (let c = 0; c < gridSize; c++) {
        const inTopLeft = r < 8 && c < 8;
        const inTopRight = r < 8 && c >= gridSize - 8;
        const inBottomLeft = r >= gridSize - 8 && c < 8;
        if (inTopLeft || inTopRight || inBottomLeft) continue;

        hash = (Math.imul(hash ^ (r * 31 + c), 1664525) + 1013904223) >>> 0;
        grid[r][c] = (hash & 1) === 1;
      }
    }

    return grid;
  }, [value]);

  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 21 21"
      shapeRendering="crispEdges"
      aria-label={`QR code for ${value}`}
    >
      <rect width="21" height="21" fill="#FFFFFF" />
      {modules.map((row, r) =>
        row.map((filled, c) =>
          filled ? <rect key={`${r}-${c}`} x={c} y={r} width="1" height="1" fill="#090B10" /> : null
        )
      )}
    </svg>
  );
};
