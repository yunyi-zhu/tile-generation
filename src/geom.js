// Small 2D helpers. Points are [x, y]; affine maps are [a, b, c, d, e, f]
// meaning x' = a x + b y + c, y' = d x + e y + f (the Tactile convention).

export const apply = (T, p) => [T[0] * p[0] + T[1] * p[1] + T[2], T[3] * p[0] + T[4] * p[1] + T[5]];

export const compose = (A, B) => [
  A[0] * B[0] + A[1] * B[3], A[0] * B[1] + A[1] * B[4], A[0] * B[2] + A[1] * B[5] + A[2],
  A[3] * B[0] + A[4] * B[3], A[3] * B[1] + A[4] * B[4], A[3] * B[2] + A[4] * B[5] + A[5],
];

export const det = (T) => T[0] * T[4] - T[1] * T[3];

export function invert(T) {
  const d = det(T);
  const a = T[4] / d, b = -T[1] / d, c = -T[3] / d, e = T[0] / d;
  return [a, b, -(a * T[2] + b * T[5]), c, e, -(c * T[2] + e * T[5])];
}

export function signedArea(pts) {
  let s = 0;
  for (let i = 0; i < pts.length; i++) {
    const p = pts[i], q = pts[(i + 1) % pts.length];
    s += p[0] * q[1] - q[0] * p[1];
  }
  return s / 2;
}

export function centroid(pts) {
  let cx = 0, cy = 0, a = 0;
  for (let i = 0; i < pts.length; i++) {
    const p = pts[i], q = pts[(i + 1) % pts.length];
    const w = p[0] * q[1] - q[0] * p[1];
    cx += (p[0] + q[0]) * w; cy += (p[1] + q[1]) * w; a += w;
  }
  return [cx / (3 * a), cy / (3 * a)];
}

export function perimeter(pts) {
  let s = 0;
  for (let i = 0; i < pts.length; i++) {
    const p = pts[i], q = pts[(i + 1) % pts.length];
    s += Math.hypot(q[0] - p[0], q[1] - p[1]);
  }
  return s;
}

function segsCross(a, b, c, d) {
  const o = (p, q, r) => (q[0] - p[0]) * (r[1] - p[1]) - (q[1] - p[1]) * (r[0] - p[0]);
  const d1 = o(a, b, c), d2 = o(a, b, d), d3 = o(c, d, a), d4 = o(c, d, b);
  return d1 * d2 < 0 && d3 * d4 < 0;
}

// True if the closed polygon crosses itself.
export function selfIntersects(pts) {
  const n = pts.length;
  for (let i = 0; i < n; i++) {
    for (let j = i + 2; j < n; j++) {
      if (i === 0 && j === n - 1) continue;
      if (segsCross(pts[i], pts[(i + 1) % n], pts[j], pts[(j + 1) % n])) return true;
    }
  }
  return false;
}

// Resample a closed polyline into n points evenly spaced by arc length.
export function resampleClosed(pts, n) {
  const m = pts.length;
  const cum = [0];
  for (let i = 0; i < m; i++) {
    const p = pts[i], q = pts[(i + 1) % m];
    cum.push(cum[i] + Math.hypot(q[0] - p[0], q[1] - p[1]));
  }
  const total = cum[m];
  const out = [];
  let seg = 0;
  for (let k = 0; k < n; k++) {
    const s = (k / n) * total;
    while (seg < m - 1 && cum[seg + 1] < s) seg++;
    const len = cum[seg + 1] - cum[seg];
    const t = len > 0 ? (s - cum[seg]) / len : 0;
    const p = pts[seg], q = pts[(seg + 1) % m];
    out.push([p[0] + (q[0] - p[0]) * t, p[1] + (q[1] - p[1]) * t]);
  }
  return out;
}

export function pointInPolygon(p, poly) {
  let inside = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const a = poly[i], b = poly[j];
    if ((a[1] > p[1]) !== (b[1] > p[1]) && p[0] < ((b[0] - a[0]) * (p[1] - a[1])) / (b[1] - a[1]) + a[0]) inside = !inside;
  }
  return inside;
}

export const pathD = (pts) => 'M' + pts.map((p) => p[0].toFixed(4) + ' ' + p[1].toFixed(4)).join('L') + 'Z';

// SVG matrix() string for an affine map in the Tactile layout.
export const svgMatrix = (T) => `matrix(${T[0]} ${T[3]} ${T[1]} ${T[4]} ${T[2]} ${T[5]})`;
