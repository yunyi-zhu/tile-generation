import { NAMED, byId } from './named.js';
import { periodicSVG, isohedralSVG, typeSpec, edgeRuleString } from './render.js';
import { tilingTypes } from '../lib/tactile.js';

const $ = (id) => document.getElementById(id);
const fig = (svg, caption) => `<figure>${svg}<figcaption>${caption}</figcaption></figure>`;

// ---- shapes that always tile ----
$('figs-always').innerHTML = ['any-triangle', 'any-quad', 'dart']
  .map((id) => fig(periodicSVG(byId[id], { radius: 2.6, id }), `<b>${byId[id].name}.</b> ${byId[id].note}`))
  .join('');

// ---- convex hexagons ----
{
  const two = typeSpec(6, { curved: false });
  $('figs-hex').innerHTML =
    fig(periodicSVG(byId['reinhardt-1'], { radius: 2.8, id: 'h1' }), `<b>Family 1.</b> One pair of opposite sides is parallel and equal. Tiles with translations and half-turns.`) +
    fig(isohedralSVG(two, { radius: 2.8, id: 'h2' }), '<b>Family 2.</b> Two pairs of equal sides, with three angles summing to 360 degrees. Tiles with half-turns and glide reflections, so half the tiles are mirror images.') +
    fig(periodicSVG(byId['reinhardt-3'], { radius: 2.8, id: 'h3' }), `<b>Family 3.</b> Three alternate corners are 120 degrees and the two sides at each of them are equal. Tiles with 120 degree turns.`);
}

// ---- named tilings with presets ----
{
  const groups = ['Regular', 'Laves'];
  const presets = $('presets');
  const select = (t) => {
    $('named-view').innerHTML = periodicSVG(t, { radius: t.id === 'floret' ? 4.2 : 3.4, id: 'n' });
    $('named-note').innerHTML = `<b>${t.name}.</b> ${t.note}`;
    for (const b of presets.querySelectorAll('button')) b.classList.toggle('on', b.dataset.id === t.id);
  };
  for (const g of groups) {
    const h = document.createElement('h4');
    h.textContent = g === 'Laves' ? 'Laves tilings' : 'Regular tilings';
    presets.appendChild(h);
    for (const t of NAMED.filter((x) => x.family === g)) {
      const b = document.createElement('button');
      b.textContent = t.name;
      b.dataset.id = t.id;
      b.onclick = () => select(t);
      presets.appendChild(b);
    }
  }
  select(byId.cairo);
}

// ---- edge rules: translation criterion and Conway criterion ----
{
  const add = (a, b) => [a[0] + b[0], a[1] + b[1]], sub = (a, b) => [a[0] - b[0], a[1] - b[1]];
  const N = 16;
  // Curve from P to Q with sideways offset f(t).
  const curve = (P, Q, f) => {
    const d = sub(Q, P), n = [-d[1], d[0]];
    return Array.from({ length: N + 1 }, (_, k) => {
      const t = k / N, o = f(t);
      return [P[0] + d[0] * t + n[0] * o, P[1] + d[1] * t + n[1] * o];
    });
  };
  const free = (r) => (t) => r[0] * Math.sin(Math.PI * t) + r[1] * Math.sin(2 * Math.PI * t) + r[2] * Math.sin(3 * Math.PI * t);
  const centro = (r) => (t) => r[0] * Math.sin(2 * Math.PI * t) + r[1] * Math.sin(4 * Math.PI * t);
  const rnd = (n, a) => Array.from({ length: n }, () => (Math.random() - 0.5) * 2 * a);
  const line = (pts, toView, color, w = 0.07) =>
    `<polyline points="${pts.map((p) => toView(p).join(',')).join(' ')}" fill="none" stroke="${color}" stroke-width="${w}" stroke-linecap="round" stroke-linejoin="round"/>`;
  const label = (p, text, toView, c) => {
    const q = toView(p), v = toView(c), d = Math.hypot(q[0] - v[0], q[1] - v[1]) || 1;
    const x = q[0] + ((q[0] - v[0]) / d) * 0.28, y = q[1] + ((q[1] - v[1]) / d) * 0.28;
    return `<circle cx="${q[0]}" cy="${q[1]}" r="0.06" fill="#222"/><text x="${x}" y="${y + 0.1}" text-anchor="middle" font-size="0.3" font-weight="600" stroke="#fff" stroke-width="0.09" paint-order="stroke">${text}</text>`;
  };
  const center = (pts) => [pts.reduce((a, p) => a + p[0], 0) / pts.length, pts.reduce((a, p) => a + p[1], 0) / pts.length];
  const COL = ['#c4552d', '#1f6f8b', '#5b8c2a'];

  const draw = () => {
    // Translation only: hexagon with opposite edges as parallel copies.
    const p = [1.1, 0.1], q = [0.5, 0.9], r = [-0.6, 0.7];
    const A = [0, 0], B = p, C = add(p, q), D = add(C, r), E = add(q, r), F = r;
    const c1 = curve(A, B, free(rnd(3, 0.13))), c2 = curve(B, C, free(rnd(3, 0.13))), c3 = curve(C, D, free(rnd(3, 0.13)));
    const shift = (pts, v) => pts.map((x) => add(x, v));
    const e1 = shift(c1, add(q, r)).reverse(), e2 = shift(c2, sub(r, p)).reverse(), e3 = shift(c3, sub([0, 0], add(p, q))).reverse();
    const hexOutline = [...c1.slice(0, -1), ...c2.slice(0, -1), ...c3.slice(0, -1), ...e1.slice(0, -1), ...e2.slice(0, -1), ...e3.slice(0, -1)];
    const trans = periodicSVG({ tiles: [hexOutline], t1: add(q, r), t2: sub(r, p) }, {
      radius: 2.8, id: 'bn',
      extra: (v) => {
        const c = center(hexOutline);
        return line(c1, v, COL[0]) + line(e1, v, COL[0]) + line(c2, v, COL[1]) + line(e2, v, COL[1]) + line(c3, v, COL[2]) + line(e3, v, COL[2]) +
          [A, B, C, D, E, F].map((P, i) => label(P, 'ABCDEF'[i], v, c)).join('');
      },
    });

    // Conway criterion.
    const a = [0, 0], b = [1, 0.05], cc = [1.6, 0.65], d = [1.2, 1.45], e = [0.2, 1.4], f = [-0.45, 0.6];
    const ab = curve(a, b, free(rnd(3, 0.14)));
    const ed = shift(ab, sub(e, a));
    const bc = curve(b, cc, centro(rnd(2, 0.1))), cd = curve(cc, d, centro(rnd(2, 0.1)));
    const ef = curve(e, f, centro(rnd(2, 0.1))), fa = curve(f, a, centro(rnd(2, 0.1)));
    const de = ed.slice().reverse();
    const outline = [...ab.slice(0, -1), ...bc.slice(0, -1), ...cd.slice(0, -1), ...de.slice(0, -1), ...ef.slice(0, -1), ...fa.slice(0, -1)];
    const t1 = sub(e, a), t2 = sub(add(e, f), add(b, cc));
    const half = outline.map((x) => [b[0] + cc[0] - x[0], b[1] + cc[1] - x[1]]);
    const mids = [[b, cc], [cc, d], [e, f], [f, a]].map(([m, n]) => [(m[0] + n[0]) / 2, (m[1] + n[1]) / 2]);
    const conway = periodicSVG({ tiles: [outline, half], t1, t2 }, {
      radius: 2.8, id: 'cw',
      extra: (v) => {
        const c = center(outline);
        return line(ab, v, COL[0]) + line(ed, v, COL[0]) + [bc, cd, ef, fa].map((x) => line(x, v, COL[1])).join('') +
          mids.map((m) => { const w = v(m); return `<circle cx="${w[0]}" cy="${w[1]}" r="0.08" fill="#fff" stroke="${COL[1]}" stroke-width="0.04"/>`; }).join('') +
          [a, b, cc, d, e, f].map((P, i) => label(P, 'ABCDEF'[i], v, c)).join('');
      },
    });

    $('figs-edges').innerHTML =
      fig(trans, '<b>Translation only.</b> Edges of the same color are parallel copies of each other: AB with ED, BC with FE, CD with AF.') +
      fig(conway, '<b>Conway criterion.</b> AB and ED (red) are parallel copies. Each blue edge is symmetric under a half-turn about its midpoint (white dots).');
  };
  draw();
  $('reroll').onclick = draw;
}

// ---- isohedral atlas ----
{
  const grid = $('atlas-grid');
  const KIND = { J: 'any curve', S: 'half-turn symmetric', U: 'mirror symmetric', I: 'straight' };
  const select = (tp) => {
    const s = typeSpec(tp);
    $('atlas-view').innerHTML = `<figure>${isohedralSVG(s, { radius: 3, id: 'ad' })}</figure>`;
    const rules = edgeRuleString(s.tiling);
    const kinds = [...new Set(rules.replace(/[0-9 ]/g, ''))];
    $('atlas-info').innerHTML =
      `<h3 style="margin-top:0">IH${tp}</h3><ul>` +
      `<li>${s.tiling.numVertices()} corners</li>` +
      `<li>Edge rules in order around the tile: <code>${rules}</code></li>` +
      kinds.map((k) => `<li><b>${k}</b>: ${KIND[k]}</li>`).join('') +
      `<li>${s.tiling.numParameters()} free parameter${s.tiling.numParameters() === 1 ? '' : 's'} for the corner positions</li>` +
      `<li>${s.tiling.numAspects()} tile orientation${s.tiling.numAspects() === 1 ? '' : 's'} in the tiling</li></ul>`;
    for (const b of grid.children) b.classList.toggle('on', +b.dataset.tp === tp);
  };
  for (const tp of tilingTypes) {
    const b = document.createElement('button');
    b.dataset.tp = tp;
    b.innerHTML = isohedralSVG(typeSpec(tp), { radius: 1.9, id: 'a' + tp, stroke: 1.6 }) + `<span>IH${tp}</span>`;
    b.onclick = () => select(tp);
    grid.appendChild(b);
  }
  select(4);
}
