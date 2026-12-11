// SVG drawing for tilings.
import { IsohedralTiling, EdgeShape } from '../lib/tactile.js';
import { apply, invert, det, signedArea, centroid, pathD, svgMatrix } from './geom.js';

export const PALETTE = ['#f3d9a4', '#a9cdd0', '#e9aa9c', '#c8d5a6'];
const STROKE = '#2a2a2a';

const svgOpen = (R, cls = '') =>
  `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${-R} ${-R} ${2 * R} ${2 * R}" class="${cls}" role="img">`;

// ---- Isohedral tilings (Tactile) -------------------------------------------

// Gentle default curves for each edge shape, obeying its symmetry rule.
export function demoShapes(tiling, amp = 0.1, seed = 1) {
  const N = 14, shapes = [];
  for (let id = 0; id < tiling.numEdgeShapes(); id++) {
    const kind = tiling.getEdgeShape(id);
    const r1 = Math.sin(seed * 12.9898 + id * 78.233) * 43758.5453, r2 = Math.sin(seed * 39.3468 + id * 11.135) * 24634.6345;
    const a = (r1 - Math.floor(r1) - 0.5) * 2 * amp, b = (r2 - Math.floor(r2) - 0.5) * 2 * amp;
    const pts = [];
    for (let k = 0; k <= N; k++) {
      const x = k / N;
      let y = 0;
      if (kind === EdgeShape.J) y = a * Math.sin(Math.PI * x) + b * Math.sin(2 * Math.PI * x);
      else if (kind === EdgeShape.S) y = (Math.abs(b) < amp * 0.4 ? amp * 0.6 : b) * Math.sin(2 * Math.PI * x);
      else if (kind === EdgeShape.U) y = (Math.abs(a) < amp * 0.4 ? amp * 0.6 : a) * Math.sin(Math.PI * x);
      pts.push([x, y]);
    }
    shapes.push(pts);
  }
  return shapes;
}

export function outlineFromShapes(tiling, shapes) {
  const pts = [];
  for (const e of tiling.shape()) {
    const s = shapes[e.id], n = s.length - 1;
    for (let k = 0; k < n; k++) pts.push(apply(e.T, s[e.rev ? n - k : k]));
  }
  return pts;
}

export const edgeRuleString = (tiling) =>
  [...tiling.shape()].map((e) => 'JUSI'[e.shape - EdgeShape.J] + (e.id + 1)).join(' ');

// Tile placements covering a view of half-width R: [{ T, col }], where T maps
// tile coordinates to tiling coordinates.
export function instances(spec, R) {
  const tiling = new IsohedralTiling(spec.type);
  tiling.setParameters(spec.params);
  const D = spec.display, Di = invert(D);
  const t1 = tiling.getT1(), t2 = tiling.getT2(), sc = Math.sqrt(Math.abs(det(D)));
  const pad = R + 1 + sc * (Math.hypot(t1.x, t1.y) + Math.hypot(t2.x, t2.y));
  const corners = [[-pad, -pad], [pad, -pad], [pad, pad], [-pad, pad]].map((p) => apply(Di, p));
  const xs = corners.map((p) => p[0]), ys = corners.map((p) => p[1]);
  const list = [];
  for (const t of tiling.fillRegionBounds(Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys))) {
    if (list.length > 6000) break;
    list.push({ T: t.T, col: PALETTE[tiling.getColour(t.t1, t.t2, t.aspect)] });
  }
  return list;
}

// Draw an isohedral tiling.
//   spec.type, spec.params   Tactile tiling type and parameters
//   spec.outline             tile outline in tiling coordinates
//   spec.display             affine map from tiling coordinates to the view
//   opts.radius              half-width of the view
//   opts.decor               SVG drawn inside every tile, given in view
//                            coordinates relative to the tile at the center
//   opts.outline             false to draw the tiles without outlines
//   opts.fill                one color for every tile instead of the palette
//   opts.extra               SVG added on top, in view coordinates
export function isohedralSVG(spec, opts = {}) {
  const R = opts.radius || 3;
  const D = spec.display, id = opts.id || 't';
  const list = instances(spec, R);
  if (opts.fill) for (const t of list) t.col = opts.fill;
  const sw = ((opts.stroke || 1) * R * 0.008) / Math.sqrt(Math.abs(det(D)));
  const outlined = opts.outline !== false;
  // Without outlines, each tile gets a hairline in its own color so that no
  // gaps show between neighbors.
  const uses = (ref, fill) => list.map((t) => `<use href="#${ref}"${fill ? ` fill="${t.col}"${outlined ? '' : ` stroke="${t.col}"`}` : ''} transform="${svgMatrix(t.T)}"/>`).join('');
  const seam = `stroke-width="${sw * 0.4}" stroke-linejoin="round"`;
  const g = (attrs, body) => `<g transform="${svgMatrix(D)}" ${attrs}>${body}</g>`;
  const outlineAttrs = `stroke="${STROKE}" stroke-width="${sw}" stroke-linejoin="round"`;
  let defs = `<path id="${id}" d="${pathD(spec.outline)}"/>`, body;
  if (opts.decor != null) {
    defs +=
      `<clipPath id="${id}c"><use href="#${id}"/></clipPath>` +
      `<g id="${id}d" clip-path="url(#${id}c)"><g class="decor" transform="${svgMatrix(invert(D))}">${opts.decor}</g></g>`;
    body = g(outlined ? 'stroke="none"' : seam, uses(id, true)) + g('', uses(id + 'd', false)) +
      (outlined ? g(`fill="none" ${outlineAttrs}`, uses(id, false)) : '');
  } else {
    body = g(outlined ? outlineAttrs : seam, uses(id, true));
  }
  return svgOpen(R, opts.cls) + `<defs>${defs}</defs>` + body + (opts.extra || '') + '</svg>';
}

// Display map that centers a tile and scales it to unit area.
export function unitDisplay(outline) {
  const c = centroid(outline), s = 1 / Math.sqrt(Math.abs(signedArea(outline)));
  return [s, 0, -s * c[0], 0, s, -s * c[1]];
}

// A Tactile type drawn with straight or gently curved edges.
export function typeSpec(type, { curved = true, seed = 1, amp = 0.1, params } = {}) {
  const tiling = new IsohedralTiling(type);
  if (params) tiling.setParameters(params);
  const outline = curved
    ? outlineFromShapes(tiling, demoShapes(tiling, amp, seed))
    : tiling.vertices().map((v) => [v.x, v.y]);
  return { type, params: tiling.getParameters(), outline, display: unitDisplay(outline), tiling };
}

// ---- Explicit periodic tilings (named.js) ----------------------------------

// Draw { tiles, t1, t2 }. The view is centered on the cell and scaled so one
// tile has unit area. opts.extra(toView) may return SVG to draw on top.
export function periodicSVG(t, opts = {}) {
  const R = opts.radius || 3;
  const all = t.tiles.flat();
  const cx = all.reduce((a, p) => a + p[0], 0) / all.length, cy = all.reduce((a, p) => a + p[1], 0) / all.length;
  const s = 1 / Math.sqrt(Math.abs(signedArea(t.tiles[0])));
  const D = [s, 0, -s * cx, 0, s, -s * cy];
  const cellR = Math.max(...all.map((p) => Math.hypot(p[0] - cx, p[1] - cy))) * s;
  const d = t.t1[0] * t.t2[1] - t.t1[1] * t.t2[0];
  const reach = R + cellR;
  // Lattice coordinates needed to cover the view.
  const corners = [[-reach, -reach], [reach, -reach], [reach, reach], [-reach, reach]].map(([x, y]) => {
    const px = x / s, py = y / s;
    return [(px * t.t2[1] - py * t.t2[0]) / d, (py * t.t1[0] - px * t.t1[1]) / d];
  });
  const i0 = Math.floor(Math.min(...corners.map((c) => c[0]))), i1 = Math.ceil(Math.max(...corners.map((c) => c[0])));
  const j0 = Math.floor(Math.min(...corners.map((c) => c[1]))), j1 = Math.ceil(Math.max(...corners.map((c) => c[1])));
  const k = t.tiles.length;
  let defs = '', body = '';
  const id = opts.id || 'p';
  t.tiles.forEach((poly, n) => { defs += `<path id="${id}${n}" d="${pathD(poly)}"/>`; });
  for (let i = i0; i <= i1; i++) {
    for (let j = j0; j <= j1; j++) {
      const dx = i * t.t1[0] + j * t.t2[0], dy = i * t.t1[1] + j * t.t2[1];
      for (let n = 0; n < k; n++) {
        const c = k <= 2 ? (((n * 2 + i + 2 * j) % 3) + 3) % 3 : n % (k % 3 === 0 ? 3 : 4);
        body += `<use href="#${id}${n}" fill="${PALETTE[c]}" x="${dx}" y="${dy}"/>`;
      }
    }
  }
  const extra = opts.extra ? opts.extra((p) => apply(D, p)) : '';
  return (
    svgOpen(R, opts.cls) +
    `<defs>${defs}</defs>` +
    `<g transform="${svgMatrix(D)}" stroke="${STROKE}" stroke-width="${((opts.stroke || 1) * R * 0.008) / s}" stroke-linejoin="round">${body}</g>` +
    extra +
    '</svg>'
  );
}
