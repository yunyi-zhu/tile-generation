// Drawing pad: several strokes, an eraser, preset shapes and uploaded pictures.
// Tools: 'pen' and 'erase' draw. For an uploaded picture, 'trace' cuts it along
// a line drawn by hand.
// The shape sent to the generator is the outermost outline of everything on
// the pad: any area that cannot be reached from the pad's border.

export const PAD = 300; // pad size in its own units
const K = 2;            // canvas pixels per pad unit
const INK = '#2a2a2a', FILL = '#f3d9a4', ACCENT = '#c4552d';

// The part of a picture inside its hand-traced outline (im.trace, in pad
// units), as a canvas the size of im.src. Null until an outline is traced.
export function cutout(im) {
  if (!im.trace) return null;
  const src = im.src;
  const out = document.createElement('canvas');
  out.width = src.width; out.height = src.height;
  const ctx = out.getContext('2d');
  ctx.beginPath();
  im.trace.forEach((p, k) => {
    const x = ((p[0] - im.x) / im.w) * src.width, y = ((p[1] - im.y) / im.h) * src.height;
    if (k) ctx.lineTo(x, y); else ctx.moveTo(x, y);
  });
  ctx.closePath();
  ctx.clip();
  ctx.drawImage(src, 0, 0);
  return out;
}

// Outermost outline of a binary mask (w x h, 1 = ink), as a closed polygon.
export function traceOutline(ink, w, h) {
  // Flood the outside from the border through empty pixels.
  const outside = new Uint8Array(w * h), queue = new Int32Array(w * h);
  let head = 0, tail = 0;
  const push = (i) => { if (!ink[i] && !outside[i]) { outside[i] = 1; queue[tail++] = i; } };
  for (let x = 0; x < w; x++) { push(x); push((h - 1) * w + x); }
  for (let y = 0; y < h; y++) { push(y * w); push(y * w + w - 1); }
  while (head < tail) {
    const i = queue[head++], x = i % w, y = (i - x) / w;
    if (x > 0) push(i - 1);
    if (x < w - 1) push(i + 1);
    if (y > 0) push(i - w);
    if (y < h - 1) push(i + w);
  }
  // Largest connected piece of what is left.
  const label = new Int32Array(w * h);
  let best = 0, bestSize = 0, bestStart = -1, next = 0;
  for (let s = 0; s < w * h; s++) {
    if (outside[s] || label[s]) continue;
    const id = ++next;
    let size = 0;
    head = tail = 0;
    queue[tail++] = s; label[s] = id;
    while (head < tail) {
      const i = queue[head++], x = i % w, y = (i - x) / w;
      size++;
      const go = (j) => { if (!outside[j] && !label[j]) { label[j] = id; queue[tail++] = j; } };
      if (x > 0) go(i - 1);
      if (x < w - 1) go(i + 1);
      if (y > 0) go(i - w);
      if (y < h - 1) go(i + w);
    }
    if (size > bestSize) { bestSize = size; best = id; bestStart = s; }
  }
  if (!best) return null;
  const inside = (x, y) => x >= 0 && y >= 0 && x < w && y < h && label[y * w + x] === best;
  // Walk the boundary with the shape on the right-hand side.
  const sx = bestStart % w, sy = (bestStart - sx) / w;
  let x = sx, y = sy, dir = 0;
  const pts = [];
  const DX = [1, 0, -1, 0], DY = [0, 1, 0, -1];
  for (let guard = 0; guard < 8 * w * h; guard++) {
    pts.push([x, y]);
    x += DX[dir]; y += DY[dir];
    let L, R;
    if (dir === 0) { L = inside(x, y - 1); R = inside(x, y); }
    else if (dir === 1) { L = inside(x, y); R = inside(x - 1, y); }
    else if (dir === 2) { L = inside(x - 1, y); R = inside(x - 1, y - 1); }
    else { L = inside(x - 1, y - 1); R = inside(x, y - 1); }
    if (!R) dir = (dir + 1) % 4; else if (L) dir = (dir + 3) % 4;
    if (x === sx && y === sy && dir === 0) break;
  }
  return { pts, area: bestSize };
}

export class Pad {
  constructor(canvas, onChange) {
    this.canvas = canvas;
    canvas.width = canvas.height = PAD * K;
    this.ctx = canvas.getContext('2d');
    this.items = [];
    this.tool = 'pen';
    this.width = 5;
    this.traced = null;
    this.onChange = onChange || (() => {});
    this.cur = null;   // stroke being drawn
    const point = (ev) => {
      const r = canvas.getBoundingClientRect();
      return [((ev.clientX - r.left) / r.width) * PAD, ((ev.clientY - r.top) / r.height) * PAD];
    };
    canvas.addEventListener('pointerdown', (ev) => {
      canvas.setPointerCapture(ev.pointerId);
      const p = point(ev);
      this.traced = null;
      if (this.lastImage()) {
        this.cur = { tracing: true, pts: [p, p] };
      } else {
        this.cur = { kind: this.tool === 'erase' ? 'erase' : 'pen', width: this.tool === 'erase' ? this.width * 3 : this.width, pts: [p, p] };
        this.items.push(this.cur);
      }
      this.redraw();
    });
    canvas.addEventListener('pointermove', (ev) => {
      if (!this.cur) return;
      const p = point(ev), q = this.cur.pts[this.cur.pts.length - 1];
      if (Math.hypot(p[0] - q[0], p[1] - q[1]) > 1.5) { this.cur.pts.push(p); this.redraw(); }
    });
    const end = () => {
      if (!this.cur) return;
      const c = this.cur, im = this.lastImage();
      this.cur = null;
      if (c.tracing && im) {
        if (c.pts.length >= 8) { im.trace = c.pts; this.recut(im); } else this.redraw();
      } else this.onChange();
    };
    canvas.addEventListener('pointerup', end);
    canvas.addEventListener('pointercancel', end);
    this.redraw();
  }

  isEmpty() { return this.items.length === 0; }
  hasImage() { return this.items.some((i) => i.kind === 'image'); }
  lastImage() { return [...this.items].reverse().find((i) => i.kind === 'image' && i.src); }

  setItems(items) { this.items = items; this.traced = null; this.redraw(); this.onChange(); }
  undo() {
    const last = this.items[this.items.length - 1];
    this.traced = null;
    if (last && last.kind === 'image' && last.src && last.trace) {
      last.trace = null;
      this.recut(last);
      return;
    }
    this.items.pop();
    this.redraw(); this.onChange();
  }

  recut(im) {
    im.cut = cutout(im);
    this.traced = null;
    this.redraw(); this.onChange('traced');
  }
  clear() { this.setItems([]); }
  setPreset(pts) { this.setItems([{ kind: 'fill', pts }]); }

  // Place a picture (canvas) on the pad, ready to be traced.
  addImage(src) {
    const s = Math.min(260 / src.width, 260 / src.height);
    const w = src.width * s, h = src.height * s;
    const im = { kind: 'image', src, trace: null, x: (PAD - w) / 2, y: (PAD - h) / 2, w, h };
    im.cut = null;
    this.setItems([im]);
  }

  // whole: draw pictures in full instead of only their traced part.
  paint(ctx, k, whole = false) {
    ctx.lineCap = ctx.lineJoin = 'round';
    for (const it of this.items) {
      if (it.kind === 'image') {
        if (whole && it.src) ctx.drawImage(it.src, it.x * k, it.y * k, it.w * k, it.h * k);
        else if (it.cut) ctx.drawImage(it.cut, it.x * k, it.y * k, it.w * k, it.h * k);
        continue;
      }
      ctx.beginPath();
      it.pts.forEach((p, i) => (i ? ctx.lineTo(p[0] * k, p[1] * k) : ctx.moveTo(p[0] * k, p[1] * k)));
      if (it.kind === 'fill') {
        ctx.closePath();
        ctx.fillStyle = FILL; ctx.fill();
        ctx.lineWidth = 1.5 * k; ctx.strokeStyle = INK; ctx.stroke();
      } else {
        ctx.globalCompositeOperation = it.kind === 'erase' ? 'destination-out' : 'source-over';
        ctx.lineWidth = it.width * k; ctx.strokeStyle = INK; ctx.stroke();
        ctx.globalCompositeOperation = 'source-over';
      }
    }
  }

  redraw() {
    const { ctx } = this;
    ctx.clearRect(0, 0, PAD * K, PAD * K);
    if (this.isEmpty()) {
      ctx.fillStyle = '#aaa'; ctx.font = `${14 * K}px sans-serif`; ctx.textAlign = 'center';
      ctx.fillText('draw here', (PAD * K) / 2, (PAD * K) / 2);
      return;
    }
    // A picture shows in full until it is traced; after that the part
    // outside the outline stays faintly visible.
    for (const it of this.items) {
      if (it.kind !== 'image' || !it.src) continue;
      ctx.globalAlpha = it.cut ? 0.28 : 1;
      ctx.drawImage(it.src, it.x * K, it.y * K, it.w * K, it.h * K);
      ctx.globalAlpha = 1;
    }
    this.paint(ctx, K);
    if (this.cur && this.cur.tracing) {
      ctx.beginPath();
      this.cur.pts.forEach((p, i) => (i ? ctx.lineTo(p[0] * K, p[1] * K) : ctx.moveTo(p[0] * K, p[1] * K)));
      ctx.lineWidth = 2 * K; ctx.strokeStyle = ACCENT; ctx.stroke();
    }
    if (this.traced) {
      ctx.beginPath();
      this.traced.forEach((p, i) => (i ? ctx.lineTo(p[0] * K, p[1] * K) : ctx.moveTo(p[0] * K, p[1] * K)));
      ctx.closePath();
      ctx.lineWidth = 2 * K; ctx.strokeStyle = ACCENT; ctx.setLineDash([6 * K, 4 * K]); ctx.stroke(); ctx.setLineDash([]);
    }
  }

  // The pad's contents as a picture with a transparent background. With
  // whole = true an uploaded picture is included in full, not just its traced part.
  composite(size, whole = false) {
    const c = document.createElement('canvas');
    c.width = c.height = size;
    this.paint(c.getContext('2d'), size / PAD, whole);
    return c;
  }

  // Average color of the picture on the pad, as a CSS color.
  averageColor() {
    const im = this.lastImage();
    if (!im) return null;
    const c = document.createElement('canvas');
    c.width = c.height = 16;
    const ctx = c.getContext('2d');
    ctx.drawImage(im.src, 0, 0, 16, 16);
    const d = ctx.getImageData(0, 0, 16, 16).data;
    let r = 0, g = 0, b = 0, n = 0;
    for (let i = 0; i < d.length; i += 4) {
      const a = d[i + 3] / 255;
      r += d[i] * a; g += d[i + 1] * a; b += d[i + 2] * a; n += a;
    }
    return n ? `rgb(${Math.round(r / n)}, ${Math.round(g / n)}, ${Math.round(b / n)})` : null;
  }

  // Put a picture back on the pad with a given traced outline.
  restoreImage(src, trace) {
    const im = { kind: 'image', src, trace, x: 0, y: 0, w: PAD, h: PAD };
    im.cut = cutout(im);
    this.setItems([im]);
  }

  // Outermost outline of everything on the pad, in pad units, or null.
  outline() {
    const c = this.composite(PAD);
    const d = c.getContext('2d').getImageData(0, 0, PAD, PAD).data;
    const ink = new Uint8Array(PAD * PAD);
    for (let i = 0; i < PAD * PAD; i++) ink[i] = d[4 * i + 3] > 100 ? 1 : 0;
    const t = traceOutline(ink, PAD, PAD);
    if (!t || t.area < 300) return null;
    return t.pts;
  }

  showTraced(pts) { this.traced = pts; this.redraw(); }
}
