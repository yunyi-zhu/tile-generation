// Find the tileable shape closest to a target outline.
//
// The search space is the isohedral tilings (Grunbaum and Shephard's IH types,
// as implemented by Craig Kaplan's Tactile library). Each type gives a tile
// whose corners depend on a few real parameters and whose edges follow rules:
//   J  any curve            S  curve with 180-degree symmetry about its midpoint
//   U  mirror-symmetric     I  straight line
// with some edges required to be copies of each other. Every point in that
// space is a shape that tiles, so the problem becomes: which point is closest
// to the sketch? This follows the idea of Kaplan and Salesin's "Escherization"
// (SIGGRAPH 2000), with a simpler optimizer:
//   - choose where the tile's corners fall along the sketch (breakpoints)
//   - for fixed corners, the best edge curves have a closed form: pull each
//     sketch segment back into its edge's frame, average the segments that
//     must share a curve, and symmetrize
//   - Nelder-Mead searches over the tiling parameters and breakpoints

import { IsohedralTiling, tilingTypes, EdgeShape } from '../lib/tactile.js';
import { apply, compose, det, invert, signedArea, centroid, selfIntersects } from './geom.js';

export { tilingTypes };

const M = 20;      // segments per tile edge
const DENSE = 720; // samples of the target outline
const MIN_GAP = 0.02;

// Normalize an outline: centroid at the origin, unit area, positive orientation.
export function normalizeOutline(pts) {
  let p = pts.slice();
  if (signedArea(p) < 0) p.reverse();
  const c = centroid(p);
  const s = 1 / Math.sqrt(Math.abs(signedArea(p)));
  return p.map(([x, y]) => [(x - c[0]) * s, (y - c[1]) * s]);
}

function denseTable(pts) {
  const m = pts.length;
  const cum = new Float64Array(m + 1);
  for (let i = 0; i < m; i++) {
    const p = pts[i], q = pts[(i + 1) % m];
    cum[i + 1] = cum[i] + Math.hypot(q[0] - p[0], q[1] - p[1]);
  }
  const total = cum[m];
  const tab = new Float64Array(2 * DENSE);
  let seg = 0;
  for (let k = 0; k < DENSE; k++) {
    const s = (k / DENSE) * total;
    while (seg < m - 1 && cum[seg + 1] < s) seg++;
    const len = cum[seg + 1] - cum[seg];
    const t = len > 0 ? (s - cum[seg]) / len : 0;
    const p = pts[seg], q = pts[(seg + 1) % m];
    tab[2 * k] = p[0] + (q[0] - p[0]) * t;
    tab[2 * k + 1] = p[1] + (q[1] - p[1]) * t;
  }
  return tab;
}

// Target = normalized outline plus its mirror image, both sampled densely.
export function makeTarget(pts) {
  const outline = normalizeOutline(pts);
  // Map from the input frame to the normalized frame: p -> (p - c) * s.
  const c = centroid(pts), s = 1 / Math.sqrt(Math.abs(signedArea(pts)));
  const norm = [s, 0, -s * c[0], 0, s, -s * c[1]];
  const mirrored = outline.map(([x, y]) => [-x, y]).reverse();
  return { outline, norm, tables: [denseTable(outline), denseTable(mirrored)] };
}

function sample(tab, u, out, o) {
  let f = (u - Math.floor(u)) * DENSE;
  let i = Math.floor(f);
  const t = f - i;
  if (i >= DENSE) i = 0;
  const j = i + 1 === DENSE ? 0 : i + 1;
  out[o] = tab[2 * i] + (tab[2 * j] - tab[2 * i]) * t;
  out[o + 1] = tab[2 * i + 1] + (tab[2 * j + 1] - tab[2 * i + 1]) * t;
}

function nelderMead(f, x0, step, maxIter) {
  const n = x0.length;
  const pts = [x0.slice()];
  for (let i = 0; i < n; i++) {
    const p = x0.slice();
    p[i] += step[i];
    pts.push(p);
  }
  let vals = pts.map(f);
  const order = () => {
    const idx = vals.map((v, i) => i).sort((a, b) => vals[a] - vals[b]);
    const np = idx.map((i) => pts[i]), nv = idx.map((i) => vals[i]);
    for (let i = 0; i <= n; i++) { pts[i] = np[i]; vals[i] = nv[i]; }
  };
  for (let it = 0; it < maxIter; it++) {
    order();
    if (vals[n] - vals[0] < 1e-7) break;
    const c = new Array(n).fill(0);
    for (let i = 0; i < n; i++) for (let k = 0; k < n; k++) c[k] += pts[i][k] / n;
    const worst = pts[n];
    const at = (t) => c.map((ck, k) => ck + t * (worst[k] - ck));
    const xr = at(-1), fr = f(xr);
    if (fr < vals[0]) {
      const xe = at(-2), fe = f(xe);
      if (fe < fr) { pts[n] = xe; vals[n] = fe; } else { pts[n] = xr; vals[n] = fr; }
    } else if (fr < vals[n - 1]) {
      pts[n] = xr; vals[n] = fr;
    } else {
      const xc = at(fr < vals[n] ? -0.5 : 0.5), fc = f(xc);
      if (fc < Math.min(fr, vals[n])) { pts[n] = xc; vals[n] = fc; } else {
        for (let i = 1; i <= n; i++) {
          pts[i] = pts[i].map((v, k) => pts[0][k] + 0.5 * (v - pts[0][k]));
          vals[i] = f(pts[i]);
        }
      }
    }
  }
  order();
  return { x: pts[0], f: vals[0] };
}

// One fitting problem: a tiling type against one orientation of the target.
class Problem {
  constructor(type, tab) {
    this.tiling = new IsohedralTiling(type);
    this.type = type;
    this.tab = tab;
    this.np = this.tiling.numParameters();
    this.n = this.tiling.numVertices();
    this.defaults = this.tiling.getParameters();
    const sh = [...this.tiling.shape()];
    this.ids = sh.map((e) => e.id);
    this.kinds = [];
    for (let i = 0; i < this.tiling.numEdgeShapes(); i++) this.kinds.push(this.tiling.getEdgeShape(i));
    this.shapes = this.kinds.map(() => new Float64Array(2 * (M + 1)));
    this.wsum = new Float64Array(this.kinds.length);
    this.q = new Float64Array(this.n * 2 * (M + 1));
    this.w = new Float64Array(this.n);
    this.revs = new Array(this.n);
    this.u = new Float64Array(this.n + 1);
    this.A = null;
    this.tmp = new Float64Array(2);
  }

  // x = [tiling parameters..., start, gap logits...]
  initial() {
    const v = this.tiling.vertices().map((p) => [p.x, p.y]);
    const lens = v.map((p, i) => Math.hypot(v[(i + 1) % this.n][0] - p[0], v[(i + 1) % this.n][1] - p[1]));
    const tot = lens.reduce((a, b) => a + b, 0);
    return [...this.defaults, 0, ...lens.map((l) => Math.log(Math.max(l / tot, 1e-3)))];
  }

  breakpoints(x) {
    const n = this.n, np = this.np;
    let mx = -Infinity;
    for (let i = 0; i < n; i++) mx = Math.max(mx, x[np + 1 + i]);
    let sum = 0;
    for (let i = 0; i < n; i++) sum += Math.exp(x[np + 1 + i] - mx);
    let u = x[np];
    for (let i = 0; i < n; i++) {
      this.u[i] = u;
      u += MIN_GAP + (1 - MIN_GAP * n) * Math.exp(x[np + 1 + i] - mx) / sum;
    }
    this.u[n] = u;
  }

  // Returns the RMS distance between the best tile for x and the target.
  evaluate(x) {
    const { tiling, n, np, tab, tmp } = this;
    for (let i = 0; i < np; i++) if (!Number.isFinite(x[i]) || Math.abs(x[i]) > 20) return 1e3;
    tiling.setParameters(x.slice(0, np));
    const V = tiling.vertices().map((p) => [p.x, p.y]);

    // Reject degenerate corner polygons.
    const area = signedArea(V);
    let per = 0, minLen = Infinity;
    for (let i = 0; i < n; i++) {
      const l = Math.hypot(V[(i + 1) % n][0] - V[i][0], V[(i + 1) % n][1] - V[i][1]);
      per += l; minLen = Math.min(minLen, l);
    }
    if (!(area > 0.004 * per * per) || minLen < 0.03 * per || selfIntersects(V)) return 1e3;

    this.breakpoints(x);

    // Similarity (no reflection) taking the tile corners to the breakpoints.
    let cvx = 0, cvy = 0, cbx = 0, cby = 0;
    const B = [];
    for (let i = 0; i < n; i++) {
      sample(tab, this.u[i], tmp, 0);
      B.push([tmp[0], tmp[1]]);
      cvx += V[i][0] / n; cvy += V[i][1] / n; cbx += tmp[0] / n; cby += tmp[1] / n;
    }
    let ar = 0, ai = 0, den = 0;
    for (let i = 0; i < n; i++) {
      const vx = V[i][0] - cvx, vy = V[i][1] - cvy, bx = B[i][0] - cbx, by = B[i][1] - cby;
      ar += vx * bx + vy * by; ai += vx * by - vy * bx; den += vx * vx + vy * vy;
    }
    ar /= den; ai /= den;
    if (ar * ar + ai * ai < 1e-8) return 1e3;
    const A = [ar, -ai, cbx - (ar * cvx - ai * cvy), ai, ar, cby - (ai * cvx + ar * cvy)];
    this.A = A;

    // Pull each target segment back into its edge frame and accumulate.
    for (const s of this.shapes) s.fill(0);
    this.wsum.fill(0);
    let j = 0;
    for (const e of tiling.shape()) {
      const W = compose(A, e.T);
      const Wi = invert(W);
      const span = this.u[j + 1] - this.u[j];
      const w = span * Math.abs(det(W));
      this.w[j] = w; this.revs[j] = e.rev;
      const acc = this.shapes[e.id];
      this.wsum[e.id] += w;
      const base = j * 2 * (M + 1);
      for (let k = 0; k <= M; k++) {
        sample(tab, this.u[j] + (span * k) / M, tmp, 0);
        const qx = Wi[0] * tmp[0] + Wi[1] * tmp[1] + Wi[2];
        const qy = Wi[3] * tmp[0] + Wi[4] * tmp[1] + Wi[5];
        this.q[base + 2 * k] = qx; this.q[base + 2 * k + 1] = qy;
        const idx = e.rev ? M - k : k;
        acc[2 * idx] += w * qx; acc[2 * idx + 1] += w * qy;
      }
      j++;
    }

    // Best edge curves: weighted average, then enforce each edge's symmetry.
    for (let id = 0; id < this.shapes.length; id++) {
      const s = this.shapes[id], kind = this.kinds[id], ws = this.wsum[id];
      for (let k = 0; k < 2 * (M + 1); k++) s[k] /= ws;
      if (kind === EdgeShape.I) {
        for (let k = 0; k <= M; k++) { s[2 * k] = k / M; s[2 * k + 1] = 0; }
      } else if (kind === EdgeShape.S || kind === EdgeShape.U) {
        const sg = kind === EdgeShape.S ? -1 : 1;
        for (let k = 0; k <= M / 2; k++) {
          const m = M - k;
          const x1 = (s[2 * k] + 1 - s[2 * m]) / 2;
          const y1 = (s[2 * k + 1] + sg * s[2 * m + 1]) / 2;
          s[2 * k] = x1; s[2 * k + 1] = y1;
          s[2 * m] = 1 - x1; s[2 * m + 1] = sg * y1;
        }
        if (kind === EdgeShape.S) { s[M] = 0.5; s[M + 1] = 0; }
      }
      s[0] = 0; s[1] = 0; s[2 * M] = 1; s[2 * M + 1] = 0;
    }

    // Residual.
    let err = 0;
    for (j = 0; j < n; j++) {
      const s = this.shapes[this.ids[j]];
      const base = j * 2 * (M + 1);
      let e = 0;
      for (let k = 0; k <= M; k++) {
        const idx = this.revs[j] ? M - k : k;
        const dx = s[2 * idx] - this.q[base + 2 * k], dy = s[2 * idx + 1] - this.q[base + 2 * k + 1];
        e += dx * dx + dy * dy;
      }
      err += (this.w[j] * e) / (M + 1);
    }
    return Math.sqrt(err);
  }

  // Tile outline in tiling coordinates for the last evaluated x.
  outline() {
    const pts = [];
    let j = 0;
    for (const e of this.tiling.shape()) {
      const s = this.shapes[e.id];
      for (let k = 0; k < M; k++) {
        const idx = e.rev ? M - k : k;
        pts.push(apply(e.T, [s[2 * idx], s[2 * idx + 1]]));
      }
      j++;
    }
    return pts;
  }

  solve() {
    const f = (x) => this.evaluate(x);
    const x0 = this.initial();
    const starts = [];
    const S = 4 * this.n;
    for (let k = 0; k < S; k++) {
      const x = x0.slice();
      x[this.np] = k / S;
      starts.push({ x, f: f(x) });
    }
    starts.sort((a, b) => a.f - b.f);
    const step = x0.map((v, i) => (i < this.np ? 0.08 : i === this.np ? 0.03 : 0.25));
    let best = null;
    for (const s of starts.slice(0, 3)) {
      let r = nelderMead(f, s.x, step, 220);
      r = nelderMead(f, r.x, step.map((v) => v * 0.4), 160);
      if (!best || r.f < best.f) best = r;
    }
    const err = this.evaluate(best.x); // refresh shapes for best.x
    return { x: best.x, err };
  }
}

// Fit one tiling type; returns the better of the plain and mirrored fits.
export function fitType(type, target) {
  let best = null;
  for (let mirror = 0; mirror < 2; mirror++) {
    const p = new Problem(type, target.tables[mirror]);
    const r = p.solve();
    if (r.err >= 1e3) continue;
    const outline = p.outline();
    const crossed = selfIntersects(outline);
    const cand = {
      type, mirror: mirror === 1, err: r.err, crossed,
      params: r.x.slice(0, p.np),
      outline,                 // tile in tiling coordinates
      toSketch: p.A.slice(),   // tiling coordinates -> normalized sketch frame
      corners: p.tiling.vertices().map((v) => [v.x, v.y]),
      edgeKinds: p.ids.map((id) => 'JUSI'[p.kinds[id] - EdgeShape.J]),
      edgeIds: p.ids.slice(),
    };
    const score = (c) => c.err + (c.crossed ? 10 : 0);
    if (!best || score(cand) < score(best)) best = cand;
  }
  return best;
}

export function rank(results) {
  return results.filter(Boolean).sort((a, b) => (a.crossed - b.crossed) || (a.err - b.err));
}
