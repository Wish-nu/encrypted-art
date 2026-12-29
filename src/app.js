import { byteLength, createKeys, fingerprint, keysFrom, open, OVERHEAD, readKey, ready, seal } from './lock.js';
import { draw, packetSize, read, rowsFor, WIDTHS } from './picture.js';
import { samples } from './samples.js';

const $ = (id) => document.getElementById(id);
const say = (id, text) => { $(id).textContent = text; };
/** Let the browser show the last status before slow work starts. */
const breathe = () => new Promise((done) => setTimeout(done, 30));
const number = (n) => n.toLocaleString('en');

/** Run `action` on the button or Enter. Some sandboxed viewers block form submission, so this avoids it. */
function onSubmit(form, button, action) {
  $(form).onsubmit = (e) => e.preventDefault();
  $(button).onclick = action;
  $(form).onkeydown = (e) => {
    if (e.key !== 'Enter' || e.isComposing || e.target.tagName !== 'INPUT' || e.target.type === 'file') return;
    e.preventDefault();
    if (!$(button).disabled) action();
  };
}

// ---- Tabs ----
const tabs = [...document.querySelectorAll('[role=tab]')];
function show(tab) {
  for (const t of tabs) {
    const on = t === tab;
    t.setAttribute('aria-selected', on);
    t.tabIndex = on ? 0 : -1;
    $(t.getAttribute('aria-controls')).hidden = !on;
  }
}
tabs.forEach((tab, i) => {
  tab.onclick = () => show(tab);
  tab.onkeydown = (e) => {
    const step = { ArrowRight: 1, ArrowLeft: -1 }[e.key];
    if (!step) return;
    const next = tabs[(i + step + tabs.length) % tabs.length];
    next.focus();
    show(next);
  };
});

// ---- My keys ----
let mine = null; // { publicKey, privateKey } as text, kept only while the page is open
function showKeys(keys, text) {
  mine = keys;
  $('my-public').value = keys.publicKey;
  $('my-private').value = keys.privateKey;
  say('my-words', fingerprint(readKey(keys.publicKey).key));
  for (const id of ['pair', 'use-public', 'use-private']) $(id).hidden = false;
  say('make-keys', 'Make different keys');
  say('copy-status', '');
  say('keys-status', text);
}
$('make-keys').onclick = async () => {
  await ready();
  const again = mine !== null;
  showKeys(createKeys(), again ? 'New keys made. Messages locked for your earlier key still need the earlier private key.' : 'Keys made. Save the private key before you close this page.');
};
onSubmit('keys-form', 'old-go', async () => {
  await ready();
  const found = readKey($('old-key').value);
  if (found?.kind !== 'private') return say('keys-status', found ? 'That is a public key. Paste the private one.' : 'This is not a complete private key. It starts with art-private-.');
  $('old-key').value = '';
  showKeys(keysFrom(found.key), 'These are the keys that belong to it.');
});
for (const kind of ['public', 'private']) {
  $(`copy-${kind}`).onclick = async () => {
    try {
      await navigator.clipboard.writeText(mine[`${kind}Key`]);
      say('copy-status', kind === 'public' ? 'Public key copied. Send it to your friend.' : 'Private key copied. Paste it into your password manager.');
    } catch {
      $(`my-${kind}`).select();
      say('copy-status', 'This browser did not allow copying. The key is selected, so copy it yourself.');
    }
  };
}

// ---- Pictures ----
/** Load a file into pixels, no larger than `limit` on its longest side. */
async function pixels(file, limit) {
  const image = await createImageBitmap(file);
  return shrink(image, limit);
}
function shrink(image, limit, crop = false) {
  let { width: w, height: h } = image, x = 0, y = 0;
  if (crop) { // no more than twice as long as it is wide, or the reverse
    if (w > 2 * h) { x = (w - 2 * h) / 2; w = 2 * h; }
    if (h > 2 * w) { y = (h - 2 * w) / 2; h = 2 * w; }
  }
  const scale = Math.min(1, limit / Math.max(w, h));
  const c = Object.assign(document.createElement('canvas'), { width: Math.max(1, Math.round(w * scale)), height: Math.max(1, Math.round(h * scale)) });
  const g = c.getContext('2d', { willReadFrequently: true });
  g.fillStyle = '#fff'; // behind transparent pictures
  g.fillRect(0, 0, c.width, c.height);
  g.imageSmoothingQuality = 'high';
  g.drawImage(image, x, y, w, h, 0, 0, c.width, c.height);
  return g.getImageData(0, 0, c.width, c.height);
}
function paint(canvas, image) {
  canvas.width = image.width;
  canvas.height = image.height;
  canvas.getContext('2d').putImageData(new ImageData(image.data, image.width, image.height), 0, 0);
}

// ---- Lock ----
let source, locked = false;
const grid = () => {
  const cols = Number($('size').value);
  const rows = rowsFor(cols, source.height / source.width);
  return { cols, rows, size: packetSize(cols, rows) };
};

function preview() {
  const { cols, rows, size } = grid();
  paint($('art'), draw(source, crypto.getRandomValues(new Uint8Array(size)), cols, rows, $('find').value));
  unlockState('Preview. No message inside yet.');
  countRoom();
}
function unlockState(caption) {
  locked = false;
  say('caption', caption);
  $('take').hidden = true;
  say('lock-status', '');
}
function countRoom() {
  const left = grid().size - OVERHEAD - byteLength($('message').value);
  say('room', left >= 0 ? `Room for about ${number(left)} more characters. Emoji and accents use more.`
    : `Too long by ${number(-left)} characters. Shorten it or choose more detail.`);
  return left;
}
function labelSizes() {
  const names = ['Low', 'Medium', 'High'];
  const chosen = $('size').value || '100';
  $('size').replaceChildren(...WIDTHS.map((cols, i) => {
    const room = packetSize(cols, rowsFor(cols, source.height / source.width)) - OVERHEAD;
    return new Option(`${names[i]}: up to ${number(room)} characters`, cols);
  }));
  $('size').value = chosen;
}
function choose(image, button) {
  source = image;
  for (const b of $('samples').children) b.setAttribute('aria-pressed', b === button);
  labelSizes();
  preview();
}
for (const { name, paint: make } of samples) {
  const art = make();
  const button = document.createElement('button');
  button.type = 'button';
  button.setAttribute('aria-label', name);
  button.append(art);
  button.onclick = () => choose(shrink(art, 800), button);
  $('samples').append(button);
}
$('picture').onchange = async (e) => {
  const file = e.target.files[0];
  if (!file) return;
  try {
    choose(shrink(await createImageBitmap(file), 1000, true));
  } catch {
    say('lock-status', 'This file could not be opened as a picture. Try a JPEG or PNG.');
  }
  e.target.value = '';
};
$('size').onchange = preview;
$('find').onchange = preview;
const stale = () => { if (locked) unlockState('You changed something. Lock the message again to update the picture.'); };
$('message').oninput = () => { stale(); countRoom(); };

const ASK = 'Your friend makes one in this app, under My keys, and sends it to you.';
say('key-hint', ASK);
async function checkKey() {
  const text = $('public-key').value;
  await ready();
  if (text !== $('public-key').value) return;
  const found = readKey(text);
  say('key-hint', !text.trim() ? ASK
    : !found ? 'This key is incomplete or mistyped. A public key starts with art-public-.'
      : found.kind === 'private' ? 'Stop: this is a private key. If someone sent it to you, it is no longer secret. Ask them to make new keys.'
        : `Call your friend and check that they see the same words: ${fingerprint(found.key)}`);
}
$('public-key').oninput = () => { stale(); checkKey(); };
$('use-public').onclick = () => { $('public-key').value = mine.publicKey; $('public-key').oninput(); };
$('use-private').onclick = () => { $('private-key').value = mine.privateKey; };

onSubmit('lock-form', 'lock-go', async () => {
  const message = $('message').value, keyText = $('public-key').value;
  if (!message.trim()) { say('lock-status', 'Type a message first.'); return $('message').focus(); }
  if (countRoom() < 0) { say('lock-status', 'The message is too long for this picture.'); return $('message').focus(); }
  await ready();
  const friend = readKey(keyText);
  if (friend?.kind !== 'public') { say('lock-status', "Paste your friend's public key first."); return $('public-key').focus(); }
  $('lock-go').disabled = true;
  say('lock-status', 'Locking…');
  await breathe();
  try {
    const { cols, rows, size } = grid();
    const packet = seal(message, friend.key, size);
    const image = draw(source, packet, cols, rows, $('find').value);
    // Read our own picture back before handing it over.
    const check = read(image);
    if (check.error || check.packet.some((v, i) => v !== packet[i])) throw new Error('The picture could not be read back. Try another picture.');
    if (message !== $('message').value || keyText !== $('public-key').value) return say('lock-status', 'You changed something. Lock it again.');
    paint($('art'), image);
    locked = true;
    say('caption', 'Your message is locked in these digits.');
    $('take').hidden = false;
    say('lock-status', 'Locked. Only the matching private key can open it. In WhatsApp and similar apps, send it as a document when you can.');
  } catch (error) {
    say('lock-status', error.message);
  } finally {
    $('lock-go').disabled = false;
  }
});

const png = () => new Promise((done) => $('art').toBlob(done, 'image/png'));
$('save').onclick = async () => {
  const data = await png();
  const filename = 'encrypted-art.png';
  if (window.claude?.use) {
    try {
      const downloads = await window.claude.use('downloads');
      if (!downloads) return say('lock-status', 'Downloads are not available here. Use Copy picture.');
      await downloads.save({ filename, data });
      say('lock-status', 'Picture downloaded.');
    } catch { say('lock-status', 'The picture was not downloaded.'); }
    return;
  }
  const link = Object.assign(document.createElement('a'), { href: URL.createObjectURL(data), download: filename });
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 10000);
};
$('copy').onclick = async () => {
  try {
    await navigator.clipboard.write([new ClipboardItem({ 'image/png': png() })]);
    say('lock-status', 'Picture copied.');
  } catch {
    say('lock-status', 'This browser did not allow copying. Download the picture instead.');
  }
};

// ---- Open ----
let received = null;
function closeLetter() {
  say('text', 'Your message will appear here.');
  $('text').classList.remove('opened');
}
async function receive(file) {
  received = null;
  closeLetter();
  say('open-status', '');
  say('found', 'Looking for the digits…');
  await breathe();
  let result;
  try { result = read(await pixels(file, 4000)); } catch { return say('found', 'This file could not be opened as a picture.'); }
  if (result.error === 'none') return say('found', 'No encrypted art found. The corner squares must be visible and the picture upright.');
  if (result.error) return say('found', 'This is encrypted art, but too much of it is missing or blurred. Ask for the original file.');
  received = result;
  say('found', `Found ${number(result.cols * result.rows)} digits${result.repaired ? ` and repaired ${number(result.repaired)} damaged bytes` : ''}.`);
}
$('received').onchange = (e) => { if (e.target.files[0]) receive(e.target.files[0]); e.target.value = ''; };
$('drop').ondragover = (e) => { e.preventDefault(); $('drop').classList.add('over'); };
$('drop').ondragleave = () => $('drop').classList.remove('over');
$('drop').ondrop = (e) => {
  e.preventDefault();
  $('drop').classList.remove('over');
  if (e.dataTransfer.files[0]) receive(e.dataTransfer.files[0]);
};
addEventListener('paste', (e) => {
  const file = [...e.clipboardData.files].find((f) => f.type.startsWith('image/'));
  if (file && !$('open').hidden) receive(file);
});
onSubmit('open-form', 'open-go', async () => {
  if (!received) return say('open-status', 'Choose a picture first.');
  const packet = received.packet;
  closeLetter();
  await ready();
  const own = readKey($('private-key').value);
  if (own?.kind !== 'private') return say('open-status', own ? 'That is a public key, which only locks. Paste your private key.' : 'Paste your complete private key. It starts with art-private-.');
  const message = open(packet, own.key);
  if (message === null) return say('open-status', 'Not opened. It was locked for a different key, or someone altered it.');
  say('open-status', 'Opened. The message was not altered, but the picture does not prove who sent it.');
  say('text', message);
  $('text').classList.add('opened');
});

$('samples').firstChild.click();
// A link that ends in #keys, #lock or #open goes straight to that tab.
const linked = $(`tab-${location.hash.slice(1)}`);
if (linked) show(linked);
// From here on, a stray error must not replace the working page with the preview notice.
document.documentElement.classList.add('running');
// The encryption library needs WebAssembly. Where a viewer blocks it, show the notice instead of buttons that fail.
(async () => WebAssembly.compile(new Uint8Array([0, 97, 115, 109, 1, 0, 0, 0])))()
  .catch(() => document.documentElement.classList.remove('starting'));
