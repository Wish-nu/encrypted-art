// Draws bytes as a picture made of 0s and 1s, and reads them back from the pixels.
// Works on plain { width, height, data } RGBA images, so it runs in a browser and in Node.
//
// Layout, in modules (one module = one digit's width; a digit is 1 wide and 2 high):
//   2 margin | corner mark 7 | ... | corner mark 7 | 2 margin
// The digits sit between a top and a bottom band of 8 modules that hold the four corner marks.
import { dataSize, protect, restore } from './repair.js';
import { silhouette } from './silhouette.js';

const MARGIN = 2, MARK = 7, BAND = 8;
/** Digits across. The reader tries each one, so the picture needs no header. */
export const WIDTHS = [100, 140, 200];
// Two grays only. The darker one is still light enough for its digits to be read from a poor copy.
const FORM = 235, GROUND = 96;

/** Digits down, for a picture `ratio` times as tall as it is wide. */
export const rowsFor = (cols, ratio) => Math.max(20, Math.round((cols * ratio) / 2));
const byteCount = (cols, rows) => Math.floor((cols * rows) / 8);
/** Bytes left for the sealed packet once the repair data is added. */
export const packetSize = (cols, rows) => dataSize(byteCount(cols, rows));

// Distance from a point to a line segment.
function toSegment(x, y, ax, ay, bx, by) {
  const dx = bx - ax, dy = by - ay;
  const t = Math.max(0, Math.min(1, ((x - ax) * dx + (y - ay) * dy) / (dx * dx + dy * dy)));
  return Math.hypot(x - ax - t * dx, y - ay - t * dy);
}
// Is this point of a 1 x 2 cell inside the ink? Drawn here, not with a font, so every device agrees.
const STROKE = 0.115;
const INK = [
  (x, y) => Math.abs(toSegment(x, y, 0.5, 0.62, 0.5, 1.38) - 0.27) < STROKE,
  (x, y) => toSegment(x, y, 0.52, 0.34, 0.52, 1.66) < STROKE + 0.015
    || toSegment(x, y, 0.52, 0.34, 0.27, 0.6) < STROKE
    || toSegment(x, y, 0.26, 1.66, 0.78, 1.66) < STROKE,
];
function glyph(bit, w, h) {
  const out = new Float32Array(w * h), n = 5;
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    let hits = 0;
    for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
      hits += INK[bit]((x + (i + 0.5) / n) / w, ((y + (j + 0.5) / n) / h) * 2);
    }
    out[y * w + x] = hits / (n * n);
  }
  return out;
}

const markIsWhite = (x, y) => {
  const d = Math.max(Math.abs(x - 3), Math.abs(y - 3));
  return d === 3 || d <= 1;
};

/** Draw `packet` as a gray silhouette of `source`. `module` is the width of one digit in pixels. */
export function draw(source, packet, cols, rows, find = 'subject', module = cols > 150 ? 12 : 16) {
  const total = byteCount(cols, rows);
  if (packet.length !== dataSize(total)) throw new Error('The packet does not fit this grid.');
  const bytes = protect(packet, total);
  const width = (cols + 2 * MARGIN) * module;
  const height = (2 * rows + 2 * BAND + 2 * MARGIN) * module;
  const data = new Uint8ClampedArray(width * height * 4);
  for (let i = 3; i < data.length; i += 4) data[i] = 255;

  for (const mx of [0, cols - MARK]) for (const my of [0, 2 * rows + 2 * BAND - MARK]) {
    for (let y = 0; y < MARK * module; y++) for (let x = 0; x < MARK * module; x++) {
      if (!markIsWhite(Math.floor(x / module), Math.floor(y / module))) continue;
      const p = (((MARGIN + my) * module + y) * width + (MARGIN + mx) * module + x) * 4;
      data[p] = data[p + 1] = data[p + 2] = 255;
    }
  }

  const form = silhouette(source, cols, rows, find);
  const shapes = [glyph(0, module, 2 * module), glyph(1, module, 2 * module)];
  for (let i = 0; i < cols * rows; i++) {
    // The few digits left over after the last whole byte copy an earlier one.
    const b = i >> 3 < total ? i : i - 8 * total;
    const shape = shapes[(bytes[b >> 3] >> (7 - (b & 7))) & 1];
    const x0 = (MARGIN + (i % cols)) * module;
    const y0 = (MARGIN + BAND + 2 * Math.floor(i / cols)) * module;
    const gray = form[i] ? FORM : GROUND;
    for (let y = 0; y < 2 * module; y++) for (let x = 0; x < module; x++) {
      const a = shape[y * module + x];
      if (!a) continue;
      const p = ((y0 + y) * width + x0 + x) * 4;
      data[p] = data[p + 1] = data[p + 2] = gray * a;
    }
  }
  return { width, height, data };
}

// ---- Reading ----

function brightness({ width, height, data }) {
  const out = new Uint8Array(width * height);
  for (let i = 0; i < out.length; i++) out[i] = Math.max(data[i * 4], data[i * 4 + 1], data[i * 4 + 2]);
  return out;
}

/** Runs of light and dark along a line, as [start, end) positions with sub-pixel edges. */
function edges(get, length) {
  const at = [];
  let previous = get(0);
  for (let i = 1; i < length; i++) {
    const v = get(i);
    if ((v >= 128) !== (previous >= 128)) at.push({ x: i - 0.5 + (128 - previous) / (v - previous), up: v >= 128 });
    previous = v;
  }
  return at;
}
// Looks for light-dark-light-dark-light in the proportions 1:1:3:1:1.
function markAt(e, i) {
  if (!e[i].up || i + 5 >= e.length) return null;
  const module = (e[i + 5].x - e[i].x) / 7;
  if (module < 2) return null;
  const slack = Math.max(0.5 * module, 0.9);
  for (let k = 0; k < 5; k++) {
    if (Math.abs(e[i + k + 1].x - e[i + k].x - (k === 2 ? 3 : 1) * module) > slack) return null;
  }
  return { centre: (e[i].x + e[i + 5].x) / 2, module };
}

function findMarks(light, width, height) {
  const found = [];
  for (let y = 0; y < height; y++) {
    const row = edges((x) => light[y * width + x], width);
    for (let i = 0; i < row.length; i++) {
      const across = markAt(row, i);
      if (!across) continue;
      const x = Math.round(across.centre - 0.5);
      if (found.some((m) => Math.hypot(m.x - across.centre, m.y - y) < 3 * m.module)) continue;
      const y0 = Math.max(0, Math.floor(y - 7 * across.module));
      const y1 = Math.min(height, Math.ceil(y + 7 * across.module));
      const column = edges((j) => light[(y0 + j) * width + x], y1 - y0);
      for (let j = 0; j < column.length; j++) {
        const down = markAt(column, j);
        if (!down || Math.abs(down.module / across.module - 1) > 0.25) continue;
        const cy = down.centre + y0;
        if (Math.abs(cy - y) > 2.2 * across.module) continue;
        // Measure across again through the true centre.
        const line = edges((k) => light[Math.round(cy - 0.5) * width + k], width);
        const best = line.map((_, k) => markAt(line, k)).find((m) => m && Math.abs(m.centre - across.centre) < across.module);
        if (best) found.push({ x: best.centre, y: cy, module: (best.module + down.module) / 2 });
        break;
      }
    }
  }
  return found;
}

/** Upright rectangles that could be the frame, from any three corner marks. */
function* frames(marks) {
  const seen = new Set();
  const list = marks.slice(0, 40);
  for (const corner of list) for (const h of list) for (const v of list) {
    const m = corner.module;
    if (h === corner || v === corner || Math.abs(h.module / m - 1) > 0.2 || Math.abs(v.module / m - 1) > 0.2) continue;
    if (Math.abs(h.y - corner.y) > 1.5 * m || Math.abs(v.x - corner.x) > 1.5 * m) continue;
    const left = Math.min(corner.x, h.x), right = Math.max(corner.x, h.x);
    const top = Math.min(corner.y, v.y), bottom = Math.max(corner.y, v.y);
    if (right - left < 60 * m || bottom - top < 30 * m) continue;
    const key = [left, right, top, bottom].map((n) => Math.round(n / 3)).join();
    if (!seen.has(key)) { seen.add(key); yield { left, right, top, bottom, module: m }; }
  }
}

const CELL = 10; // samples across a digit when reading
const SHAPES = [0, 1].map((bit) => {
  const g = glyph(bit, CELL, 2 * CELL);
  const mean = g.reduce((a, b) => a + b, 0) / g.length;
  const size = Math.hypot(...g.map((v) => v - mean));
  return g.map((v) => (v - mean) / size);
});

function readDigits(light, width, height, frame, cols, rows) {
  const sx = (frame.right - frame.left) / (cols - MARK);
  const sy = (frame.bottom - frame.top) / (2 * rows + 2 * BAND - MARK);
  const x0 = frame.left - (MARK / 2) * sx;
  const y0 = frame.top + (BAND - MARK / 2) * sy;
  const at = (x, y) => (x < 0 || y < 0 || x >= width || y >= height ? 0 : light[y * width + x]);
  const bytes = new Uint8Array(byteCount(cols, rows));
  for (let i = 0; i < bytes.length * 8; i++) {
    const cx = x0 + (i % cols) * sx, cy = y0 + 2 * Math.floor(i / cols) * sy;
    let zero = 0, one = 0;
    for (let y = 0; y < 2 * CELL; y++) for (let x = 0; x < CELL; x++) {
      const px = cx + ((x + 0.5) / CELL) * sx - 0.5, py = cy + ((y + 0.5) / CELL) * sy - 0.5;
      const ix = Math.floor(px), iy = Math.floor(py), fx = px - ix, fy = py - iy;
      const v = (at(ix, iy) * (1 - fx) + at(ix + 1, iy) * fx) * (1 - fy)
        + (at(ix, iy + 1) * (1 - fx) + at(ix + 1, iy + 1) * fx) * fy;
      zero += v * SHAPES[0][y * CELL + x];
      one += v * SHAPES[1][y * CELL + x];
    }
    if (one > zero) bytes[i >> 3] |= 128 >> (i & 7);
  }
  return bytes;
}

/**
 * Find encrypted art in an image. Returns { packet, repaired, cols, rows, bytes },
 * or { error: 'none' } when no frame is found, or { error: 'damaged' } when it cannot be repaired.
 */
export function read(image) {
  const light = brightness(image);
  let framed = false;
  for (const frame of frames(findMarks(light, image.width, image.height))) {
    framed = true;
    // The corner marks' size suggests which grid it is: try the nearest first.
    const guess = (frame.right - frame.left) / frame.module + MARK;
    for (const cols of [...WIDTHS].sort((a, b) => Math.abs(a - guess) - Math.abs(b - guess))) {
      const module = (frame.right - frame.left) / (cols - MARK);
      const rows = Math.round(((frame.bottom - frame.top) / module - 2 * BAND + MARK) / 2);
      if (rows < 20 || rows > 2 * cols) continue;
      for (const r of [rows, rows - 1, rows + 1]) {
        const bytes = readDigits(light, image.width, image.height, frame, cols, r);
        const result = restore(bytes);
        if (result) return { ...result, cols, rows: r, bytes };
      }
    }
  }
  return { error: framed ? 'damaged' : 'none' };
}
