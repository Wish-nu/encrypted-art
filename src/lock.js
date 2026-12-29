// Keys, locking and unlocking. A message is locked with the receiver's public key and opens only with
// their private key: libsodium's sealed box (X25519 key agreement, then XSalsa20-Poly1305).
import sodium from 'libsodium-wrappers';
import { base58 } from '@scure/base';
import { wordlist } from '@scure/bip39/wordlists/english.js';

const KEY = 32, CHECK = 4, LENGTH = 2;
// A packet starts with a one-time public key, then the tamper check.
const ONE_TIME_KEY = 32, TAG = 16;
/** Bytes of a sealed packet that are not message text. */
export const OVERHEAD = ONE_TIME_KEY + TAG + LENGTH;

const utf8 = new TextEncoder();
export const byteLength = (text) => utf8.encode(text).length;
export const ready = () => sodium.ready;

const hash = (label, bytes, size) => sodium.crypto_generichash(32, bytes, utf8.encode(`encrypted-art ${label}`)).slice(0, size);

/** A key as text that survives chat apps. The last 4 bytes catch typing and copying mistakes. */
function toText(kind, key) {
  const all = new Uint8Array(KEY + CHECK);
  all.set(key);
  all.set(hash(kind, key, CHECK), KEY);
  return `art-${kind}-${base58.encode(all)}`;
}

/** Find a key in pasted text. Returns { kind: 'public' | 'private', key }, or null when there is no intact key. */
export function readKey(text) {
  const found = /art-(public|private)-([1-9A-HJ-NP-Za-km-z]+)/i.exec(text.replace(/[\s\u200b-\u200f\u2060\ufeff]+/g, ''));
  // Words typed straight after the key would run into it, so try the text as it was pasted too.
  const loose = /art-(public|private)-([1-9A-HJ-NP-Za-km-z]+)/i.exec(text);
  for (const match of [loose, found]) {
    if (!match) continue;
    const kind = match[1].toLowerCase();
    let all;
    try { all = base58.decode(match[2]); } catch { continue; }
    if (all.length !== KEY + CHECK) continue;
    const key = all.slice(0, KEY);
    if (hash(kind, key, CHECK).every((v, i) => v === all[KEY + i])) return { kind, key };
  }
  return null;
}

/** A new random key pair, as text. */
export const createKeys = () => keysFrom(sodium.crypto_box_keypair().privateKey);
export const keysFrom = (privateKey) => ({ publicKey: toText('public', publicFrom(privateKey)), privateKey: toText('private', privateKey) });
export const publicFrom = (privateKey) => sodium.crypto_scalarmult_base(privateKey);

/** Eight words (88 bits) that two people can compare aloud to be sure a public key was not swapped. */
export function fingerprint(publicKey) {
  let bits = 0n;
  for (const b of hash('fingerprint', publicKey, 16)) bits = (bits << 8n) | BigInt(b);
  return Array.from({ length: 8 }, (_, i) => wordlist[Number((bits >> BigInt(117 - 11 * i)) & 2047n)]).join(' ');
}

/** Encrypt `message` for the owner of `publicKey` into exactly `size` bytes. */
export function seal(message, publicKey, size) {
  const text = utf8.encode(message);
  if (text.length > size - OVERHEAD) throw new Error('The message is too long for this picture.');
  // Padding to a fixed size hides how long the message is.
  const plain = new Uint8Array(size - ONE_TIME_KEY - TAG);
  plain[0] = text.length >> 8;
  plain[1] = text.length & 255;
  plain.set(text, LENGTH);
  try {
    return sodium.crypto_box_seal(plain, publicKey);
  } catch {
    throw new Error('This public key cannot be used. Ask your friend for a new one.');
  } finally {
    sodium.memzero(plain);
  }
}

/** Decrypt a packet. Returns null for the wrong key or altered data: the two look the same. */
export function open(packet, privateKey) {
  if (packet.length < OVERHEAD) return null;
  try {
    const plain = sodium.crypto_box_seal_open(packet, publicFrom(privateKey), privateKey);
    const length = (plain[0] << 8) | plain[1];
    return new TextDecoder().decode(plain.slice(LENGTH, LENGTH + length));
  } catch {
    return null;
  }
}
