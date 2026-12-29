import test from 'node:test';
import assert from 'node:assert/strict';
import { createKeys, fingerprint, keysFrom, open, OVERHEAD, publicFrom, readKey, ready, seal } from '../src/lock.js';

await ready();
const keys = createKeys(), other = createKeys();
const PUBLIC = readKey(keys.publicKey).key, PRIVATE = readKey(keys.privateKey).key, OTHER = readKey(other.privateKey).key;

test('a message opens with the matching private key, including emoji and other scripts', () => {
  const message = 'Meet at 6 — bring the café keys. 你好 🔑';
  assert.equal(open(seal(message, PUBLIC, 400), PRIVATE), message);
});
test('another private key, or the public key, opens nothing', () => {
  const packet = seal('secret', PUBLIC, 200);
  assert.equal(open(packet, OTHER), null);
  assert.equal(open(packet, PUBLIC), null);
});
test('changing any part of the packet is detected', () => {
  const packet = seal('secret', PUBLIC, 120);
  for (const at of [0, 31, 32, 47, 48, 70, 119]) { // one-time key, tag, ciphertext
    const changed = packet.slice();
    changed[at] ^= 1;
    assert.equal(open(changed, PRIVATE), null, `byte ${at}`);
  }
});
test('the same message never locks the same way twice', () => {
  assert.notDeepEqual(seal('same', PUBLIC, 120), seal('same', PUBLIC, 120));
});
test('the packet size does not reveal the message length', () => {
  assert.equal(seal('a', PUBLIC, 300).length, 300);
  assert.equal(seal('a'.repeat(200), PUBLIC, 300).length, 300);
});
test('the message limit is exact', () => {
  const full = 'x'.repeat(100);
  assert.equal(open(seal(full, PUBLIC, 100 + OVERHEAD), PRIVATE), full);
  assert.throws(() => seal(full + 'x', PUBLIC, 100 + OVERHEAD), /too long/);
});
test('keys survive a chat message around them, line breaks and hidden characters', () => {
  assert.equal(readKey(keys.publicKey).kind, 'public');
  assert.equal(readKey(keys.privateKey).kind, 'private');
  const k = keys.publicKey;
  for (const text of [`Here is my key: ${k} thanks!`, `Hi\n${k}\nSee you`, ` ${k.slice(0, 30)}\n${k.slice(30)} `, `\u200b${k.slice(0, 20)}\u200b${k.slice(20)}`]) {
    assert.deepEqual(readKey(text)?.key, PUBLIC, text);
  }
});
test('a mistyped, shortened or relabelled key is refused', () => {
  const k = keys.publicKey, last = k.at(-1) === 'A' ? 'B' : 'A';
  for (const text of ['', 'hello', k.slice(0, -1), k.slice(0, -1) + last, k.replace('public', 'private')]) assert.equal(readKey(text), null, text);
});
test('a private key gives back the same pair', () => assert.deepEqual(keysFrom(PRIVATE), keys));
test('the words to compare are stable and differ between keys', () => {
  assert.equal(fingerprint(PUBLIC).split(' ').length, 8);
  assert.equal(fingerprint(PUBLIC), fingerprint(publicFrom(PRIVATE)));
  assert.notEqual(fingerprint(PUBLIC), fingerprint(publicFrom(OTHER)));
});
test('an unusable public key is refused', () => {
  assert.throws(() => seal('hi', new Uint8Array(32), 200), /cannot be used/);
});
test('decrypts a sealed box as published by libsodium', async () => {
  // The packet is a plain libsodium sealed box, so any other libsodium program can open it.
  const { default: sodium } = await import('libsodium-wrappers');
  const plain = sodium.crypto_box_seal_open(seal('hi', PUBLIC, 60), PUBLIC, PRIVATE);
  assert.deepEqual([...plain.slice(0, 4)], [0, 2, 104, 105]);
});
