import { makeTarget, fitType, rank, tilingTypes } from './fit.js';
import { isohedralSVG, instances } from './render.js';
import { apply, compose, invert, resampleClosed, pointInPolygon, pathD, svgMatrix } from './geom.js';
import { Pad, PAD } from './pad.js';

const $ = (id) => document.getElementById(id);
const statusEl = $('status'), mainView = $('main-view'), info = $('info'), matches = $('matches');
const R_MAIN = 3.2;

// ---- preset shapes (y points down, roughly within [-1, 1]) -----------------
const chaikin = (pts, rounds) => {
  for (let r = 0; r < rounds; r++) {
    const out = [];
    for (let i = 0; i < pts.length; i++) {
      const p = pts[i], q = pts[(i + 1) % pts.length];
      out.push([0.75 * p[0] + 0.25 * q[0], 0.75 * p[1] + 0.25 * q[1]], [0.25 * p[0] + 0.75 * q[0], 0.25 * p[1] + 0.75 * q[1]]);
    }
    pts = out;
  }
  return pts;
};
const arc = (cx, cy, r, a0, a1, n) => Array.from({ length: n + 1 }, (_, i) => {
  const a = ((a0 + ((a1 - a0) * i) / n) * Math.PI) / 180;
  return [cx + r * Math.cos(a), cy + r * Math.sin(a)];
});
const PRESETS = {
  Heart: Array.from({ length: 90 }, (_, i) => {
    const t = (i / 90) * 2 * Math.PI;
    return [(16 * Math.sin(t) ** 3) / 17, -(13 * Math.cos(t) - 5 * Math.cos(2 * t) - 2 * Math.cos(3 * t) - Math.cos(4 * t)) / 17];
  }),
  Fish: chaikin([[-1, 0], [-0.5, -0.45], [0.1, -0.5], [0.55, -0.2], [1, -0.6], [0.85, 0], [1, 0.6], [0.55, 0.2], [0.1, 0.5], [-0.5, 0.45]], 2),
  Leaf: chaikin([[-1, 0.1], [-0.3, -0.5], [0.5, -0.35], [1, -0.1], [0.4, 0.45], [-0.4, 0.45]], 3),
  Cat: chaikin([[-0.8, -0.95], [-0.35, -0.5], [0.35, -0.5], [0.8, -0.95], [0.9, 0.1], [0.5, 0.75], [0, 0.9], [-0.5, 0.75], [-0.9, 0.1]], 1),
  Bird: chaikin([[-1, -0.25], [-0.6, -0.55], [-0.2, -0.35], [0.3, -0.9], [0.45, -0.25], [1, -0.3], [0.75, 0.15], [0.2, 0.45], [-0.4, 0.35], [-0.7, -0.05]], 2),
  Star: Array.from({ length: 10 }, (_, i) => {
    const a = (-90 + 36 * i) * (Math.PI / 180), r = i % 2 ? 0.42 : 1;
    return [r * Math.cos(a), r * Math.sin(a)];
  }),
  Moon: [...arc(0, 0, 1, 50, 310, 40), ...arc(0.5, 0, Math.hypot(0.643 - 0.5, 0.766), 280.6, 79.4, 30).slice(1, -1)],
  Drop: chaikin([[0, -1], [0.55, 0.1], [0.6, 0.55], [0, 1], [-0.6, 0.55], [-0.55, 0.1]], 2),
  Tree: [[0, -1], [0.6, -0.1], [0.3, -0.1], [0.75, 0.6], [0.15, 0.6], [0.15, 1], [-0.15, 1], [-0.15, 0.6], [-0.75, 0.6], [-0.3, -0.1], [-0.6, -0.1]],
  House: [[0, -1], [0.9, -0.1], [0.65, -0.1], [0.65, 0.9], [-0.65, 0.9], [-0.65, -0.1], [-0.9, -0.1]],
  Arrow: [[-1, -0.3], [0.2, -0.3], [0.2, -0.7], [1, 0], [0.2, 0.7], [0.2, 0.3], [-1, 0.3]],
  Boot: [[-0.6, -1], [0.1, -1], [0.1, 0.2], [0.9, 0.3], [0.9, 1], [-0.6, 1]],
  Bolt: [[0.1, -1], [-0.6, 0.1], [-0.05, 0.1], [-0.3, 1], [0.6, -0.25], [0.05, -0.25], [0.45, -1]],
};
const FIRST = 4; // presets shown before "More"

// ---- state -------------------------------------------------------------------
let token = 0, ranked = [], target = null, selected = 0;
let decor = [];        // strokes drawn on the tile, in the shape's normalized frame
let padImage = null;   // picture shown inside each tile (data URL), if any
let padFill = null;    // tile color behind a picture: the picture's average color
let view = [];         // placements of the tiles currently on screen
let brush = { color: '#2a2a2a', width: 0.07 };

// ---- pad ---------------------------------------------------------------------
const TOOLS = ['pen', 'erase'];
const setTool = (t) => {
  pad.tool = t;
  for (const name of TOOLS) $('tool-' + name).classList.toggle('on', name === t);
};
const pad = new Pad($('pad'), (what) => {
  $('generate').disabled = pad.isEmpty();
  // With a picture on the pad, every stroke traces it, so the drawing tools hide.
  const picture = !!pad.lastImage();
  for (const name of TOOLS) $('tool-' + name).hidden = picture;
  $('draw-hint').hidden = picture;
  $('image-hint').hidden = !picture;
  if (what === 'traced') { if (pad.outline()) generate(); else statusEl.textContent = 'Draw around the part of the picture you want.'; }
  else if (picture && !pad.outline()) statusEl.textContent = 'Draw around the part of the picture you want.';
  else if (!pad.isEmpty() && !pad.traced) statusEl.textContent = 'Click "Generate tiling" when the shape is ready.';
});
for (const name of TOOLS) $('tool-' + name).onclick = () => setTool(name);
$('pad-undo').onclick = () => pad.undo();
$('pad-clear').onclick = () => { pad.clear(); statusEl.textContent = ''; };
$('generate').onclick = () => generate();

{
  const box = $('samples'), more = document.createElement('span');
  more.hidden = true;
  more.className = 'row';
  more.style.marginTop = '0';
  Object.entries(PRESETS).forEach(([name, pts], i) => {
    const b = document.createElement('button');
    b.textContent = name;
    b.onclick = () => {
      pad.setPreset(pts.map(([x, y]) => [PAD / 2 + 110 * x, PAD / 2 + 110 * y]));
      generate();
    };
    (i < FIRST ? box : more).appendChild(b);
  });
  const toggle = document.createElement('button');
  toggle.textContent = `More (${Object.keys(PRESETS).length - FIRST})`;
  toggle.onclick = () => {
    more.hidden = !more.hidden;
    toggle.textContent = more.hidden ? `More (${Object.keys(PRESETS).length - FIRST})` : 'Fewer';
  };
  box.appendChild(toggle);
  box.after(more);
}

// ---- picture upload ----------------------------------------------------------
$('upload-btn').onclick = () => $('upload').click();
$('upload').onchange = async (ev) => {
  const file = ev.target.files[0];
  ev.target.value = '';
  if (!file) return;
  try {
    const bmp = await createImageBitmap(file);
    const s = Math.min(1, 400 / Math.max(bmp.width, bmp.height));
    const c = document.createElement('canvas');
    c.width = Math.max(1, Math.round(bmp.width * s)); c.height = Math.max(1, Math.round(bmp.height * s));
    c.getContext('2d').drawImage(bmp, 0, 0, c.width, c.height);
    pad.addImage(c);
  } catch (e) {
    statusEl.textContent = 'That file could not be read as a picture.';
  }
};

// ---- generate ----------------------------------------------------------------
const smooth = (pts, rounds) => {
  for (let r = 0; r < rounds; r++) {
    const n = pts.length;
    pts = pts.map((p, i) => {
      const a = pts[(i + n - 1) % n], b = pts[(i + 1) % n];
      return [(a[0] + 2 * p[0] + b[0]) / 4, (a[1] + 2 * p[1] + b[1]) / 4];
    });
  }
  return pts;
};

async function generate(keepDecor = false) {
  const raw = pad.outline();
  if (!raw) {
    statusEl.textContent = pad.lastImage()
      ? 'Draw around the part of the picture you want first.'
      : 'There is no shape yet. Draw something bigger, or close your outline.';
    return false;
  }
  const pts = smooth(resampleClosed(raw, 300), 3);
  pad.showTraced(pts);
  // Tiles show the original picture, so where a tile reaches past the traced
  // line it is filled with the picture's own pixels.
  padImage = pad.hasImage() ? pad.composite(600, true).toDataURL('image/png') : null;
  padFill = pad.averageColor();
  if (!keepDecor) decor = [];
  return run(pts);
}

async function run(pts) {
  const my = ++token;
  target = makeTarget(pts);
  const results = [];
  const t0 = performance.now();
  for (let i = 0; i < tilingTypes.length; i++) {
    results.push(fitType(tilingTypes[i], target));
    if (i % 5 === 4) {
      statusEl.textContent = `Fitting tiling types: ${i + 1} of ${tilingTypes.length}`;
      await new Promise((r) => setTimeout(r));
      if (my !== token) return false;
    }
  }
  ranked = rank(results).filter((r) => !r.crossed);
  statusEl.textContent = ranked.length
    ? `Done in ${((performance.now() - t0) / 1000).toFixed(1)} s. The dashed line is the shape that was used.`
    : 'No tiling type gave a valid tile for this shape. Try a simpler outline.';
  renderMatches();
  show(0);
  return true;
}

// ---- drawing the tiling ------------------------------------------------------
const FLIP = [-1, 0, 0, 0, 1, 0];
const spec = (r) => ({
  type: r.type, params: r.params, outline: r.outline,
  display: r.mirror ? compose(FLIP, r.toSketch) : r.toSketch,
});
const pct = (r) => (r.err * 100).toFixed(1) + '%';
const strokePath = (s) =>
  `<path d="M${s.pts.map((p) => p[0].toFixed(4) + ' ' + p[1].toFixed(4)).join('L')}" fill="none" stroke="${s.color}" stroke-width="${s.width}" stroke-linecap="round" stroke-linejoin="round"/>`;
const decorString = (strokes, image, norm) =>
  (image ? `<image href="${image}" x="0" y="0" width="${PAD}" height="${PAD}" transform="${svgMatrix(norm)}"/>` : '') +
  strokes.map(strokePath).join('');

function renderMatches() {
  matches.innerHTML = '';
  ranked.slice(0, 12).forEach((r, i) => {
    const b = document.createElement('button');
    b.className = 'match';
    b.dataset.i = i;
    b.innerHTML =
      isohedralSVG(spec(r), { radius: 2, id: 'm' + i, stroke: 1.6, fill: padFill, decor: padImage ? decorString([], padImage, target.norm) : null }) +
      `<span><b>IH${r.type}</b> &middot; off by ${pct(r)}</span>`;
    b.onclick = () => show(i);
    matches.appendChild(b);
  });
}

function show(i) {
  const r = ranked[i];
  const has = !!r;
  for (const id of ['save', 'copy-png', 'download-png', 'download-svg']) $(id).disabled = !has;
  $('decor-tools').hidden = $('decor-hint').hidden = !has;
  mainView.classList.toggle('drawable', has);
  if (!has) {
    mainView.innerHTML = '<div class="placeholder">Your tiling will appear here.</div>';
    info.textContent = '';
    view = [];
    return;
  }
  selected = i;
  const sp = spec(r);
  const overlay = $('overlay').checked
    ? `<path class="overlay" d="${pathD(target.outline)}" fill="none" stroke="#c4552d" stroke-width="0.05" stroke-dasharray="0.14 0.1"/>`
    : '';
  mainView.innerHTML = isohedralSVG(sp, { radius: R_MAIN, id: 'main', decor: decorString(decor, padImage, target.norm), extra: overlay, outline: $('outlines').checked, fill: padFill });
  view = instances(sp, R_MAIN).map((t) => {
    const Mi = invert(compose(sp.display, t.T));
    return { Mi, S: compose(sp.display, Mi) };
  });
  const rules = r.edgeKinds.map((k, n) => k + (r.edgeIds[n] + 1)).join(' ');
  info.innerHTML =
    `<b>Isohedral type IH${r.type}</b> &middot; outline off by <b>${pct(r)}</b> of tile size` +
    `<br>${r.corners.length} corners, edge rules <code>${rules}</code>` +
    (r.mirror ? ', fitted to the mirror image of the shape' : '') +
    ` (<a href="understanding/#edge-rules">what the letters mean</a>)`;
  for (const el of matches.children) el.classList.toggle('on', +el.dataset.i === i);
}
$('overlay').onchange = () => show(selected);
$('outlines').onchange = () => show(selected);

// ---- drawing a pattern on the tiles -----------------------------------------
{
  const COLORS = ['#2a2a2a', '#ffffff', '#c4552d', '#1f6f8b', '#5b8c2a', '#e2b33c'];
  const SIZES = [0.03, 0.07, 0.15];
  COLORS.forEach((c) => {
    const b = document.createElement('button');
    b.style.background = c;
    b.title = 'Color';
    b.classList.toggle('on', c === brush.color);
    b.onclick = () => {
      brush.color = c;
      for (const x of $('swatches').children) x.classList.toggle('on', x === b);
    };
    $('swatches').appendChild(b);
  });
  SIZES.forEach((w, n) => {
    const b = document.createElement('button');
    b.title = ['Thin', 'Medium', 'Thick'][n];
    b.innerHTML = `<i style="width:${4 + 5 * n}px;height:${4 + 5 * n}px"></i>`;
    b.classList.toggle('on', w === brush.width);
    b.onclick = () => {
      brush.width = w;
      for (const x of $('sizes').children) x.classList.toggle('on', x === b);
    };
    $('sizes').appendChild(b);
  });

  let cur = null, el = null;
  const viewPoint = (ev) => {
    const r = mainView.querySelector('svg').getBoundingClientRect();
    return [-R_MAIN + ((ev.clientX - r.left) / r.width) * 2 * R_MAIN, -R_MAIN + ((ev.clientY - r.top) / r.height) * 2 * R_MAIN];
  };
  const update = () => el.setAttribute('d', 'M' + cur.pts.map((p) => p[0].toFixed(4) + ' ' + p[1].toFixed(4)).join('L'));
  mainView.addEventListener('pointerdown', (ev) => {
    const r = ranked[selected];
    if (!r || !mainView.querySelector('svg')) return;
    const p = viewPoint(ev);
    const tile = view.find((v) => pointInPolygon(apply(v.Mi, p), r.outline));
    if (!tile) return;
    ev.preventDefault();
    mainView.setPointerCapture(ev.pointerId);
    const q = apply(tile.S, p);
    cur = { color: brush.color, width: brush.width, pts: [q, q], S: tile.S };
    el = document.createElementNS('http://www.w3.org/2000/svg', 'path');
    for (const [k, v] of Object.entries({ fill: 'none', stroke: cur.color, 'stroke-width': cur.width, 'stroke-linecap': 'round', 'stroke-linejoin': 'round' })) el.setAttribute(k, v);
    mainView.querySelector('.decor').appendChild(el);
    update();
  });
  mainView.addEventListener('pointermove', (ev) => {
    if (!cur) return;
    cur.pts.push(apply(cur.S, viewPoint(ev)));
    update();
  });
  const end = () => {
    if (!cur) return;
    decor.push({ color: cur.color, width: cur.width, pts: cur.pts });
    cur = el = null;
  };
  mainView.addEventListener('pointerup', end);
  mainView.addEventListener('pointercancel', end);
  $('decor-undo').onclick = () => { decor.pop(); show(selected); };
  $('decor-clear').onclick = () => { decor = []; show(selected); };
}

// ---- export ------------------------------------------------------------------
function exportSVG(size) {
  const svg = mainView.querySelector('svg').cloneNode(true);
  svg.querySelector('.overlay')?.remove();
  svg.setAttribute('width', size); svg.setAttribute('height', size);
  return new XMLSerializer().serializeToString(svg);
}
const download = (blob, name) => {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
};
$('download-svg').onclick = () => download(new Blob([exportSVG(1000)], { type: 'image/svg+xml' }), `tiling-IH${ranked[selected].type}.svg`);
// The tiling on screen as a PNG blob.
const renderPNG = (SIZE = 2000) => new Promise((resolve, reject) => {
  const img = new Image();
  img.onload = () => {
    const c = document.createElement('canvas');
    c.width = c.height = SIZE;
    const ctx = c.getContext('2d');
    ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, SIZE, SIZE);
    ctx.drawImage(img, 0, 0, SIZE, SIZE);
    c.toBlob((b) => (b ? resolve(b) : reject(new Error('no image'))), 'image/png');
  };
  img.onerror = () => reject(new Error('render failed'));
  img.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(exportSVG(SIZE));
});
$('download-png').onclick = () =>
  renderPNG().then((b) => download(b, `tiling-IH${ranked[selected].type}.png`), () => { statusEl.textContent = 'The PNG could not be created in this browser.'; });
$('copy-png').onclick = async () => {
  const btn = $('copy-png');
  try {
    // The blob is passed as a promise so Safari accepts it within the click.
    await navigator.clipboard.write([new ClipboardItem({ 'image/png': renderPNG() })]);
    btn.textContent = 'Copied';
  } catch (e) {
    btn.textContent = 'Copy failed';
    statusEl.textContent = 'This browser did not allow copying the image. Use Download PNG instead.';
  }
  setTimeout(() => { btn.textContent = 'Copy image'; }, 1600);
};

// ---- saved designs (kept in this browser) -----------------------------------
const KEY = 'tile-generation:saved:v1', MAX_SAVED = 18;
const loadSaved = () => { try { return JSON.parse(localStorage.getItem(KEY)) || []; } catch (e) { return []; } };
let saved = loadSaved();

function storeSaved() {
  try {
    localStorage.setItem(KEY, JSON.stringify(saved));
    return true;
  } catch (e) {
    return false;
  }
}

function renderSaved() {
  const box = $('saved');
  box.innerHTML = '';
  $('saved-empty').hidden = saved.length > 0;
  saved.forEach((e) => {
    const item = document.createElement('div');
    item.className = 'item';
    const open = document.createElement('button');
    open.className = 'open';
    open.title = `IH${e.result.type}, saved ${new Date(e.time).toLocaleString()}`;
    open.innerHTML = isohedralSVG(spec(e.result), { radius: 2, id: 's' + e.id, stroke: 1.6, fill: e.fill, decor: decorString(e.decor, e.image, e.norm) });
    open.onclick = () => restore(e);
    const del = document.createElement('button');
    del.className = 'del';
    del.title = 'Delete';
    del.textContent = '×';
    del.onclick = () => { saved = saved.filter((x) => x !== e); storeSaved(); renderSaved(); };
    item.append(open, del);
    box.appendChild(item);
  });
}

$('save').onclick = () => {
  const r = ranked[selected];
  if (!r) return;
  saved.unshift({
    id: Date.now().toString(36), time: Date.now(),
    result: r, norm: target.norm, decor: decor.map((s) => ({ ...s })),
    image: padImage, fill: padFill, trace: pad.lastImage()?.trace || null,
    items: padImage ? null : pad.items.map((it) => ({ kind: it.kind, width: it.width, pts: it.pts })),
  });
  saved = saved.slice(0, MAX_SAVED);
  while (!storeSaved() && saved.length > 1) saved.pop(); // out of space: drop the oldest
  renderSaved();
  statusEl.textContent = 'Saved. Open it again from "Saved designs".';
};

async function restore(e) {
  if (e.image) {
    const img = new Image();
    await new Promise((res, rej) => { img.onload = res; img.onerror = rej; img.src = e.image; });
    const c = document.createElement('canvas');
    c.width = c.height = 600;
    c.getContext('2d').drawImage(img, 0, 0, 600, 600);
    if (e.trace) pad.restoreImage(c, e.trace);
    else pad.setItems([{ kind: 'image', src: null, cut: c, x: 0, y: 0, w: PAD, h: PAD }]);
  } else {
    pad.setItems(e.items.map((it) => ({ ...it })));
  }
  if (!(await generate())) return;
  decor = e.decor.map((s) => ({ ...s }));
  const i = ranked.findIndex((r) => r.type === e.result.type);
  show(i >= 0 ? i : 0);
}

renderSaved();
