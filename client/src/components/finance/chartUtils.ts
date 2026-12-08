/**
 * Shared SVG chart formatting and math helpers for Finance visualizations.
 */

export function formatCompactAxisValue(val: number): string {
  if (val === 0) return '$0';
  if (val >= 1_000_000) {
    const m = val / 1_000_000;
    return `$${m % 1 === 0 ? m.toFixed(0) : m.toFixed(1)}M`;
  }
  if (val >= 1_000) {
    const k = val / 1_000;
    return `$${k >= 10 || k % 1 === 0 ? Math.round(k) : k.toFixed(1)}k`;
  }
  return `$${Math.round(val)}`;
}

export function computeNiceAxisCeiling(rawMax: number, minFloor = 100): number {
  const safeMax = Math.max(rawMax, minFloor);
  const magnitude = Math.pow(10, Math.floor(Math.log10(safeMax)));
  const normalized = safeMax / magnitude;

  let roundedTop = 10;
  if (normalized <= 1.2) roundedTop = 1.2;
  else if (normalized <= 1.5) roundedTop = 1.5;
  else if (normalized <= 2) roundedTop = 2;
  else if (normalized <= 2.5) roundedTop = 2.5;
  else if (normalized <= 3) roundedTop = 3;
  else if (normalized <= 4) roundedTop = 4;
  else if (normalized <= 5) roundedTop = 5;
  else if (normalized <= 6) roundedTop = 6;
  else if (normalized <= 8) roundedTop = 8;

  return Math.max(roundedTop * magnitude, safeMax * 1.08);
}

export function buildSmoothBezierPath(
  pts: Array<{ x: number; y: number }>,
  minY: number,
  maxY: number,
): string {
  if (pts.length === 0) return '';
  if (pts.length === 1) return `M ${pts[0].x} ${pts[0].y}`;

  const clampY = (y: number) => Math.max(minY, Math.min(maxY, y));
  let d = `M ${pts[0].x.toFixed(2)} ${pts[0].y.toFixed(2)}`;

  for (let i = 0; i < pts.length - 1; i++) {
    const p0 = pts[Math.max(0, i - 1)];
    const p1 = pts[i];
    const p2 = pts[i + 1];
    const p3 = pts[Math.min(pts.length - 1, i + 2)];

    const tension = 0.22;
    const cp1x = p1.x + (p2.x - p0.x) * tension;
    const cp1y = clampY(p1.y + (p2.y - p0.y) * tension);
    const cp2x = p2.x - (p3.x - p1.x) * tension;
    const cp2y = clampY(p2.y - (p3.y - p1.y) * tension);

    d += ` C ${cp1x.toFixed(2)} ${cp1y.toFixed(2)}, ${cp2x.toFixed(2)} ${cp2y.toFixed(2)}, ${p2.x.toFixed(2)} ${p2.y.toFixed(2)}`;
  }

  return d;
}
