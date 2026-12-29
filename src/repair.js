// Spreads the sealed bytes over the picture and adds Reed-Solomon repair data. This is not security.
import { GenericGF, ReedSolomonDecoder, ReedSolomonEncoder } from '@zxing/library';

const FIELD = GenericGF.QR_CODE_FIELD_256;
const REPAIR_SHARE = 0.24; // repairs up to 12% of each block

/** Split `total` bytes into blocks of at most 255, each with an even number of repair bytes. */
export function plan(total) {
  const count = Math.ceil(total / 255);
  return Array.from({ length: count }, (_, i) => {
    const size = Math.floor(total / count) + (i < total % count ? 1 : 0);
    const repair = 2 * Math.round((size * REPAIR_SHARE) / 2);
    return { size, repair, data: size - repair };
  });
}
export const dataSize = (total) => plan(total).reduce((sum, b) => sum + b.data, 0);

/** A fixed, public shuffle, so a local smudge is shared out between the blocks. */
function shuffle(total) {
  const order = Uint32Array.from({ length: total }, (_, i) => i);
  let s = 0x9e3779b9;
  for (let i = total - 1; i > 0; i--) {
    s ^= s << 13; s ^= s >>> 17; s ^= s << 5;
    const j = (s >>> 0) % (i + 1);
    [order[i], order[j]] = [order[j], order[i]];
  }
  return order;
}

export function protect(packet, total) {
  const order = shuffle(total);
  const out = new Uint8Array(total);
  const encoder = new ReedSolomonEncoder(FIELD);
  let from = 0, at = 0;
  for (const b of plan(total)) {
    const block = new Int32Array(b.size);
    block.set(packet.subarray(from, from + b.data));
    from += b.data;
    encoder.encode(block, b.repair);
    for (const v of block) out[order[at++]] = v;
  }
  return out;
}

/** Returns { packet, repaired } or null when there is too much damage. */
export function restore(bytes) {
  const order = shuffle(bytes.length);
  const packet = new Uint8Array(dataSize(bytes.length));
  const decoder = new ReedSolomonDecoder(FIELD);
  let to = 0, at = 0, repaired = 0;
  for (const b of plan(bytes.length)) {
    const block = Int32Array.from({ length: b.size }, () => bytes[order[at++]]);
    const before = block.slice();
    try { decoder.decode(block, b.repair); } catch { return null; }
    repaired += block.reduce((n, v, i) => n + (v !== before[i]), 0);
    packet.set(block.subarray(0, b.data), to);
    to += b.data;
  }
  return { packet, repaired };
}
