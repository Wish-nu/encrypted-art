// Reduces a picture to flat forms: which cells belong to the subject and which to the background.
// Colour, shading and fine detail are thrown away, so they are not in the finished picture at all.

/** Average colour of the source under each cell, in OKLab, where distance roughly matches what people see. */
function cells(source, cols, rows) {
  const linear = Float32Array.from({ length: 256 }, (_, i) => (i <= 10 ? i / 3294.6 : ((i / 255 + 0.055) / 1.055) ** 2.4));
  const out = new Float32Array(cols * rows * 3);
  for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) {
    const x0 = Math.floor((c * source.width) / cols), x1 = Math.max(x0 + 1, Math.floor(((c + 1) * source.width) / cols));
    const y0 = Math.floor((r * source.height) / rows), y1 = Math.max(y0 + 1, Math.floor(((r + 1) * source.height) / rows));
    let R = 0, G = 0, B = 0;
    for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) {
      const p = (y * source.width + x) * 4;
      R += linear[source.data[p]]; G += linear[source.data[p + 1]]; B += linear[source.data[p + 2]];
    }
    const n = (x1 - x0) * (y1 - y0);
    R /= n; G /= n; B /= n;
    const l = Math.cbrt(0.4122 * R + 0.5363 * G + 0.0815 * B);
    const m = Math.cbrt(0.2119 * R + 0.6807 * G + 0.1074 * B);
    const s = Math.cbrt(0.0883 * R + 0.2817 * G + 0.63 * B);
    out.set([0.2105 * l + 0.7936 * m - 0.0041 * s, 1.978 * l - 2.4286 * m + 0.4506 * s, 0.0259 * l + 0.7828 * m - 0.8087 * s], (r * cols + c) * 3);
  }
  return out;
}

/** Box blur. Digits are twice as tall as wide, so the vertical reach is half the horizontal one. */
function blur(values, cols, rows, depth, reach) {
  let from = values;
  for (const [dx, dy, n] of [[1, 0, reach], [0, 1, Math.max(1, Math.round(reach / 2))]]) {
    const to = new Float32Array(from.length);
    for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) for (let k = 0; k < depth; k++) {
      let sum = 0;
      for (let i = -n; i <= n; i++) {
        const x = Math.max(0, Math.min(cols - 1, c + i * dx)), y = Math.max(0, Math.min(rows - 1, r + i * dy));
        sum += from[(y * cols + x) * depth + k];
      }
      to[(r * cols + c) * depth + k] = sum / (2 * n + 1);
    }
    from = to;
  }
  return from;
}

const gap = (a, i, b, j) => Math.hypot(a[i] - b[j], a[i + 1] - b[j + 1], a[i + 2] - b[j + 2]);

/** The main colours along the top and the upper sides, which are usually background. */
function edgeColours(lab, cols, rows) {
  const at = [];
  for (let c = 0; c < cols; c++) at.push(c);
  for (let r = 1; r < rows / 2; r++) at.push(r * cols, r * cols + cols - 1);
  const k = 5, means = new Float32Array(k * 3), counts = new Array(k).fill(0);
  const nearest = (i, n) => {
    let best = 0;
    for (let j = 1; j < n; j++) if (gap(lab, i * 3, means, j * 3) < gap(lab, i * 3, means, best * 3)) best = j;
    return best;
  };
  const apart = (i, n) => gap(lab, i * 3, means, nearest(i, n) * 3);
  for (let j = 0; j < k; j++) { // start each colour at the edge cell least like the ones so far
    const start = j ? at.reduce((a, b) => (apart(b, j) > apart(a, j) ? b : a)) : at[0];
    means.set(lab.subarray(start * 3, start * 3 + 3), j * 3);
  }
  for (let round = 0; round < 8; round++) {
    const sum = new Float64Array(k * 3);
    counts.fill(0);
    for (const i of at) {
      const j = nearest(i, k);
      for (let d = 0; d < 3; d++) sum[j * 3 + d] += lab[i * 3 + d];
      counts[j]++;
    }
    for (let j = 0; j < k; j++) if (counts[j]) for (let d = 0; d < 3; d++) means[j * 3 + d] = sum[j * 3 + d] / counts[j];
  }
  // A colour on only a sliver of the edge is probably part of the subject.
  return counts.flatMap((n, j) => (n >= 0.1 * at.length ? [[...means.subarray(j * 3, j * 3 + 3)]] : []));
}

/** Whatever differs most from the edge colours is the subject. */
function subject(lab, cols, rows) {
  const edge = edgeColours(lab, cols, rows);
  const distance = Float32Array.from({ length: cols * rows }, (_, i) => Math.min(...edge.map((e) => gap(lab, i * 3, e, 0))));
  const cut = split(distance);
  return distance.map((d) => (d > cut ? 1 : 0));
}

/** The value that best splits the numbers into two groups (Otsu's method). */
function split(values) {
  const top = values.reduce((a, b) => Math.max(a, b), 0.001);
  const bins = new Array(128).fill(0);
  for (const v of values) bins[Math.min(127, Math.floor((v / top) * 128))]++;
  const all = bins.reduce((a, n, i) => a + n * i, 0);
  let count = 0, sum = 0, best = 0, cut = 0;
  for (let i = 0; i < 127; i++) {
    count += bins[i]; sum += bins[i] * i;
    const rest = values.length - count;
    if (!count || !rest) continue;
    const score = count * rest * (sum / count - (all - sum) / rest) ** 2;
    if (score > best) { best = score; cut = i + 1; }
  }
  return (cut / 128) * top;
}

/** For each cell, true when it belongs to a form. `find` is 'subject', 'dark' or 'light'. */
export function silhouette(source, cols, rows, find = 'subject') {
  const reach = Math.max(1, Math.round(cols / 80));
  const lab = blur(cells(source, cols, rows), cols, rows, 3, reach);
  let form;
  if (find === 'subject') form = subject(lab, cols, rows);
  else {
    const light = Float32Array.from({ length: cols * rows }, (_, i) => lab[i * 3]);
    const cut = split(light);
    form = light.map((v) => ((v > cut) === (find === 'light') ? 1 : 0));
  }
  // Smooth the outline and drop specks.
  return Array.from(blur(form, cols, rows, 1, reach * 2), (v) => v > 0.5);
}
