import sharp from 'sharp';
import { createKeys, OVERHEAD, readKey, ready, seal } from '../src/lock.js';
import { draw, packetSize, rowsFor } from '../src/picture.js';

await ready();
const pair = createKeys();
export const PUBLIC = readKey(pair.publicKey).key, PRIVATE = readKey(pair.privateKey).key;
export const OTHER = readKey(createKeys().privateKey).key;

/** A test picture with bright, coloured, grey and completely black areas. */
export function picture(width = 400, height = 400) {
  const data = new Uint8ClampedArray(width * height * 4);
  for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) {
    const p = (y * width + x) * 4;
    const inside = Math.hypot(x - width / 2, y - height / 2) < width / 3;
    data[p] = inside ? 250 : x / width * 120;
    data[p + 1] = inside ? 200 * y / height : 0;
    data[p + 2] = inside ? 40 : (y / height) * 200;
    if (x < width / 6) data[p] = data[p + 1] = data[p + 2] = 0;
    data[p + 3] = 255;
  }
  return { width, height, data };
}
export function make(message, cols = 100, ratio = 1) {
  const rows = rowsFor(cols, ratio);
  const packet = seal(message, PUBLIC, packetSize(cols, rows));
  return { packet, cols, rows, room: packet.length - OVERHEAD, image: draw(picture(400, 400 * ratio), packet, cols, rows) };
}
export const toSharp = (image) => sharp(Buffer.from(image.data.buffer), { raw: { width: image.width, height: image.height, channels: 4 }, limitInputPixels: false });
export async function fromSharp(pipeline) {
  const { data, info } = await pipeline.ensureAlpha().raw().toBuffer({ resolveWithObject: true });
  return { width: info.width, height: info.height, data: new Uint8ClampedArray(data) };
}
export async function asJpeg(image, width, quality) {
  const jpeg = await toSharp(image).resize(width).removeAlpha().jpeg({ quality }).toBuffer();
  return fromSharp(sharp(jpeg));
}
