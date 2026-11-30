/**
 * Screen 2 court geometry and probability colour scale.
 *
 * Probabilities are deliberately NOT generated in this file. The heatmap values
 * come from the backend model through POST /api/heatmap.
 */

export interface HexShotCell {
  id: string;
  col: number;
  row: number;
  svgX: number;
  svgY: number;
  points: string;
  /** NBA half-court coordinates in feet, with the hoop at (0, 0). */
  xFt: number;
  yFt: number;
  distanceFt: number;
  zone: string;
  makeProb: number | null;
  available: boolean;
  unavailableReason: string | null;
  color: string;
}

// Half-court SVG projection constants (viewBox: 0 0 540 504; 10px = 1 ft)
export const COURT_SVG_WIDTH = 540;
export const COURT_SVG_HEIGHT = 504;
export const COURT_PAD_X = 20;
export const COURT_PAD_TOP = 16;
export const COURT_SCALE = 10;
export const COURT_WIDTH_FT = 50;
export const COURT_MIN_Y_FT = -5.25;
export const COURT_MAX_Y_FT = 41.75;

// Hoop center in SVG coordinates: (270, 433.5)
export const HOOP_SVG_X = COURT_PAD_X + (COURT_WIDTH_FT / 2) * COURT_SCALE;
export const HOOP_SVG_Y = COURT_PAD_TOP + COURT_MAX_Y_FT * COURT_SCALE;

export const UNAVAILABLE_HEATMAP_COLOR = 'rgb(31, 43, 62)';

export function courtFtToSvg(xFt: number, yFt: number): { x: number; y: number } {
  return {
    x: HOOP_SVG_X + xFt * COURT_SCALE,
    y: HOOP_SVG_Y - yFt * COURT_SCALE,
  };
}

function clamp(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, value));
}

const COLOR_STOPS: Array<{ p: number; rgb: [number, number, number] }> = [
  { p: 5, rgb: [45, 29, 98] },
  { p: 17, rgb: [30, 58, 128] },
  { p: 29, rgb: [18, 105, 145] },
  { p: 41, rgb: [20, 165, 154] },
  { p: 53, rgb: [232, 168, 56] },
  { p: 64, rgb: [249, 115, 22] },
  { p: 76, rgb: [252, 211, 77] },
];

/** Convert an actual model probability (percentage) to the existing court palette. */
export function getHeatmapColor(makeProbPct: number): string {
  const clamped = clamp(
    makeProbPct,
    COLOR_STOPS[0].p,
    COLOR_STOPS[COLOR_STOPS.length - 1].p,
  );

  for (let i = 0; i < COLOR_STOPS.length - 1; i += 1) {
    const start = COLOR_STOPS[i];
    const end = COLOR_STOPS[i + 1];
    if (clamped >= start.p && clamped <= end.p) {
      const t = (clamped - start.p) / (end.p - start.p);
      const r = Math.round(start.rgb[0] + (end.rgb[0] - start.rgb[0]) * t);
      const g = Math.round(start.rgb[1] + (end.rgb[1] - start.rgb[1]) * t);
      const b = Math.round(start.rgb[2] + (end.rgb[2] - start.rgb[2]) * t);
      return `rgb(${r}, ${g}, ${b})`;
    }
  }

  const last = COLOR_STOPS[COLOR_STOPS.length - 1].rgb;
  return `rgb(${last[0]}, ${last[1]}, ${last[2]})`;
}

/** Build the pointy-top hexagon SVG vertices around (cx, cy). */
function buildHexPoints(cx: number, cy: number, radius: number): string {
  const points: string[] = [];
  for (let i = 0; i < 6; i += 1) {
    const angle = (Math.PI / 180) * (60 * i - 30);
    const x = cx + radius * Math.cos(angle);
    const y = cy + radius * Math.sin(angle);
    points.push(`${x.toFixed(1)},${y.toFixed(1)}`);
  }
  return points.join(' ');
}

/**
 * Build the same dense hex grid used by the original screen, without assigning
 * synthetic probabilities. The API can accept at most 500 locations per call,
 * so the caller batches this 624-cell grid into multiple requests.
 */
export function generateCourtHexGeometry(): HexShotCell[] {
  const hexSpacingR = 12.2;
  const hexDrawR = 11.4;
  const dx = Math.sqrt(3) * hexSpacingR;
  const dy = 1.5 * hexSpacingR;

  const minSvgX = COURT_PAD_X;
  const maxSvgX = COURT_PAD_X + COURT_WIDTH_FT * COURT_SCALE;
  const minSvgY = COURT_PAD_TOP;
  const maxSvgY = COURT_PAD_TOP + (COURT_MAX_Y_FT - COURT_MIN_Y_FT) * COURT_SCALE;

  const cells: HexShotCell[] = [];
  let row = 0;

  for (let svgY = minSvgY + 2; svgY <= maxSvgY + 4; svgY += dy) {
    const rowOffset = row % 2 === 1 ? dx / 2 : 0;
    let col = 0;

    for (let svgX = minSvgX + rowOffset; svgX <= maxSvgX + dx * 0.4; svgX += dx) {
      const rawXFt = (svgX - HOOP_SVG_X) / COURT_SCALE;
      const rawYFt = (HOOP_SVG_Y - svgY) / COURT_SCALE;

      if (
        rawXFt < -25.1 || rawXFt > 25.1 ||
        rawYFt < COURT_MIN_Y_FT - 0.3 ||
        rawYFt > COURT_MAX_Y_FT + 0.3
      ) {
        col += 1;
        continue;
      }

      const xFt = Number(clamp(rawXFt, -25, 25).toFixed(1));
      const yFt = Number(clamp(rawYFt, COURT_MIN_Y_FT, COURT_MAX_Y_FT).toFixed(1));

      cells.push({
        id: `hex-${row}-${col}`,
        col,
        row,
        svgX,
        svgY,
        points: buildHexPoints(svgX, svgY, hexDrawR),
        xFt,
        yFt,
        distanceFt: Number(Math.hypot(xFt, yFt).toFixed(1)),
        zone: 'Waiting for model',
        makeProb: null,
        available: false,
        unavailableReason: null,
        color: UNAVAILABLE_HEATMAP_COLOR,
      });

      col += 1;
    }

    row += 1;
  }

  return cells;
}
