import test from 'node:test';
import assert from 'node:assert/strict';
import { open } from '../src/lock.js';
import { draw, read, WIDTHS } from '../src/picture.js';
import { silhouette } from '../src/silhouette.js';
import { protect, restore, dataSize } from '../src/repair.js';
import { asJpeg, fromSharp, make, OTHER, picture, PRIVATE, toSharp } from './helpers.js';

const MESSAGE = 'The spare key is under the blue pot. 🔑';
const opens = (image) => {
  const found = read(image);
  assert.equal(found.error, undefined, `reader said "${found.error}"`);
  assert.equal(open(found.packet, PRIVATE), MESSAGE);
  return found;
};

test('repair data fixes a stripe over 9% of the bytes and refuses more than it can fix', () => {
  const total = 625;
  const packet = Uint8Array.from({ length: dataSize(total) }, (_, i) => (i * 37) & 255);
  const bytes = protect(packet, total);
  const damaged = bytes.slice();
  for (let i = 0; i < 0.09 * total; i++) damaged[i] ^= 255; // one solid stripe
  assert.deepEqual(restore(damaged).packet, packet);
  for (let i = 0; i < 0.4 * total; i++) damaged[i] = bytes[i] ^ 255;
  assert.equal(restore(damaged), null);
});
for (const cols of WIDTHS) for (const ratio of [0.6, 1, 1.4]) {
  test(`reads an untouched picture ${cols} digits wide, shape ${ratio}`, () => {
    const art = make(MESSAGE, cols, ratio);
    const found = opens(art.image);
    assert.equal(found.repaired, 0);
    assert.deepEqual([found.cols, found.rows], [art.cols, art.rows]);
  });
}
const small = make(MESSAGE, 100), large = make(MESSAGE, 200);
for (const [art, name, sizes] of [[small, 'small', [1600, 1080, 800, 640]], [large, 'large', [1600, 1280]]]) {
  for (const width of sizes) for (const quality of [80, 50, 30]) {
    test(`reads ${name} art as a ${width} px JPEG at quality ${quality}`, async () => {
      opens(await asJpeg(art.image, width, quality));
    });
  }
}
for (const background of ['#ffffff', '#0b141a', '#e5ddd5']) {
  test(`reads a screenshot with ${background} around the picture`, async () => {
    const inner = await toSharp(small.image).resize(940).png().toBuffer();
    const { default: sharp } = await import('sharp');
    const shot = sharp({ create: { width: 1080, height: 2000, channels: 3, background } }).composite([{ input: inner, left: 71, top: 333 }]);
    opens(await fromSharp(sharp(await shot.jpeg({ quality: 70 }).toBuffer())));
  });
}
test('reads a picture with one corner covered', async () => {
  const image = { ...small.image, data: small.image.data.slice() };
  const w = image.width;
  for (let y = 0; y < w * 0.2; y++) for (let x = 0; x < w * 0.2; x++) image.data.fill(90, (y * w + x) * 4, (y * w + x) * 4 + 3);
  assert.ok(opens(image).repaired > 0);
});
test('says so when half of the picture is missing', async () => {
  const image = await fromSharp(toSharp(small.image).extract({ left: 0, top: 0, width: 800, height: small.image.height }));
  assert.ok(read(image).error);
});
test('finds nothing in an ordinary picture', () => {
  assert.deepEqual(read(picture()), { error: 'none' });
});
test('the wrong private key opens nothing after reading', () => {
  assert.equal(open(read(small.image).packet, OTHER), null);
});

test('the picture keeps two grays and no colour from the source', () => {
  const { data, width } = small.image;
  const strongest = new Set();
  for (let i = 0; i < data.length; i += 4) {
    assert.ok(data[i] === data[i + 1] && data[i] === data[i + 2]);
    if (data[i]) strongest.add(data[i]);
  }
  assert.ok(width && strongest.has(96) && strongest.has(235));
});
for (const [find, inside, outside] of [['subject', true, false], ['light', true, false], ['dark', false, true]]) {
  test(`the silhouette separates a disc from its background: ${find}`, () => {
    const form = silhouette(picture(), 100, 50, find);
    assert.equal(form[25 * 100 + 50], inside);
    assert.equal(form[2 * 100 + 50], outside);
  });
}
test('a picture of one flat colour can still carry a message', () => {
  const flat = { width: 50, height: 50, data: new Uint8ClampedArray(10000).fill(255) };
  for (const find of ['subject', 'dark', 'light']) opens(draw(flat, small.packet, small.cols, small.rows, find));
});
