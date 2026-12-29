// Runs the built page in Chromium. Run `npm run build` first.
import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { mkdir, readFile } from 'node:fs/promises';
import { chromium } from 'playwright';
import sharp from 'sharp';

const shots = process.env.SHOTS; // folder for README screenshots
if (shots) await mkdir(shots, { recursive: true });
const page_ = new URL('../dist/encrypted-art.html', import.meta.url).href;
const system = '/usr/bin/google-chrome';
const start = () => chromium.launch(process.env.CHROME || existsSync(system) ? { executablePath: process.env.CHROME || system } : {});

test('a preview that blocks code says how to open the app', async (t) => {
  const browser = await start();
  t.after(() => browser.close());
  const page = await (await browser.newContext({ javaScriptEnabled: false, viewport: { width: 390, height: 780 } })).newPage();
  await page.goto(page_);
  assert.equal(await page.isVisible('#asleep'), true);
  assert.equal(await page.isVisible('#tab-open'), false);
});

test('tabs work by touch on a phone', async (t) => {
  const browser = await start();
  t.after(() => browser.close());
  const page = await (await browser.newContext({ hasTouch: true, isMobile: true, viewport: { width: 390, height: 780 } })).newPage();
  await page.goto(page_);
  assert.equal(await page.isVisible('#asleep'), false);
  for (const [tab, panel] of [['keys', '#make-keys'], ['open', '#drop'], ['lock', '#lock-go']]) {
    await page.tap(`#tab-${tab}`);
    assert.equal(await page.isVisible(panel), true, tab);
  }
});

test('lock, download, and open a message in the page', async (t) => {
  const browser = await start();
  t.after(() => browser.close());
  const context = await browser.newContext({ viewport: { width: 1360, height: 960 }, acceptDownloads: true, colorScheme: 'light' });
  const page = await context.newPage();
  const problems = [], requests = [];
  page.on('pageerror', (e) => problems.push(e.message));
  page.on('console', (m) => m.type() === 'error' && problems.push(m.text()));
  page.on('request', (r) => /^(https?|wss?):/.test(r.url()) && requests.push(r.url()));
  const shot = (name) => shots && page.screenshot({ path: `${shots}/${name}.png` });
  const status = (id, text) => page.waitForFunction(([i, s]) => document.getElementById(i).textContent.includes(s), [id, text], { timeout: 60000 });

  await page.goto(page_);
  await page.click('#lock-go');
  await status('lock-status', 'Type a message');
  const message = 'Surprise party on Saturday, 7:30 at the café. Don’t tell Sam! 🎂';
  await page.fill('#message', message);
  await page.click('#lock-go');
  await status('lock-status', 'public key first');

  // The receiver makes keys on their own device, here a second page.
  const friend = await context.newPage();
  friend.on('pageerror', (e) => problems.push(e.message));
  await friend.goto(`${page_}#keys`);
  await friend.click('#make-keys');
  await friend.waitForSelector('#pair', { state: 'visible' });
  const publicKey = await friend.inputValue('#my-public'), privateKey = await friend.inputValue('#my-private');
  const words = await friend.textContent('#my-words');

  await page.fill('#public-key', privateKey);
  await status('key-hint', 'Stop');
  await page.fill('#public-key', publicKey.slice(0, -2));
  await status('key-hint', 'incomplete');
  await page.fill('#public-key', `My key: ${publicKey}`);
  await status('key-hint', words);
  await page.click('#lock-go');
  await status('lock-status', 'Locked.');
  await shot('lock');
  const [download] = await Promise.all([page.waitForEvent('download'), page.click('#save')]);
  const original = await readFile(await download.path());
  if (shots) await sharp(original).resize(1000).png().toFile(`${shots}/art.png`);

  // What a chat app might do to it.
  const squeezed = await sharp(original).resize(1080).jpeg({ quality: 60 }).toBuffer();
  await friend.click('#tab-open');
  await friend.setInputFiles('#received', { name: 'photo.jpg', mimeType: 'image/jpeg', buffer: squeezed });
  const friendStatus = (id, text) => friend.waitForFunction(([i, t]) => document.getElementById(i).textContent.includes(t), [id, text]);
  await friendStatus('found', 'Found');
  await friend.fill('#private-key', publicKey);
  await friend.click('#open-go');
  await friendStatus('open-status', 'only locks');
  await friend.fill('#private-key', privateKey);
  await friend.click('#open-go');
  await friendStatus('open-status', 'Opened.');
  assert.equal(await friend.textContent('#text'), message);
  if (shots) await friend.screenshot({ path: `${shots}/open.png` });
  await friend.click('#tab-keys');
  await friend.fill('#old-key', privateKey);
  await friend.press('#old-key', 'Enter');
  await friendStatus('keys-status', 'belong to it');
  assert.equal(await friend.inputValue('#my-public'), publicKey);

  // Someone else with the picture and their own keys cannot open it, not even the sender.
  await page.click('#tab-keys');
  await page.click('#make-keys');
  await page.waitForSelector('#pair', { state: 'visible' });
  await shot('keys');
  await page.click('#tab-open');
  await page.setInputFiles('#received', { name: 'art.png', mimeType: 'image/png', buffer: original });
  await status('found', 'Found');
  await page.click('#use-private');
  await page.click('#open-go');
  await status('open-status', 'Not opened');
  const plain = await sharp({ create: { width: 600, height: 400, channels: 3, background: '#37a' } }).png().toBuffer();
  await page.setInputFiles('#received', { name: 'plain.png', mimeType: 'image/png', buffer: plain });
  await status('found', 'No encrypted art found');
  await page.setInputFiles('#received', { name: 'x.png', mimeType: 'image/png', buffer: Buffer.from('not a picture') });
  await status('found', 'could not be opened as a picture');

  // An own picture, very wide and transparent, on a phone in dark mode.
  await page.setViewportSize({ width: 360, height: 780 });
  await page.emulateMedia({ colorScheme: 'dark' });
  await page.click('#tab-lock');
  await page.fill('#message', 'something else');
  assert.equal(await page.isVisible('#take'), false, 'a changed message withdraws the finished picture');
  await page.click('#use-public');
  const wide = await sharp({ create: { width: 1800, height: 500, channels: 4, background: { r: 0, g: 160, b: 90, alpha: 0.5 } } }).png().toBuffer();
  await page.setInputFiles('#picture', { name: 'wide.png', mimeType: 'image/png', buffer: wide });
  await page.selectOption('#size', '200');
  await page.click('#lock-go');
  await status('lock-status', 'Locked.');
  if (shots) await page.screenshot({ path: `${shots}/phone.png`, fullPage: true });
  for (const tab of ['keys', 'lock', 'open']) {
    await page.click(`#tab-${tab}`);
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), `${tab} is too wide for a phone`);
  }
  assert.deepEqual(problems, []);
  assert.deepEqual(requests, [], 'the page made a network request');
});
