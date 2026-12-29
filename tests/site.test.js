// Runs the website version in Chromium. Run `npm run build` first.
import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { mkdir, readFile } from 'node:fs/promises';
import { chromium } from 'playwright';
import { server } from '../serve.js';

const shots = process.env.SHOTS;
if (shots) await mkdir(shots, { recursive: true });
const system = '/usr/bin/google-chrome';
const start = () => chromium.launch(process.env.CHROME || existsSync(system) ? { executablePath: process.env.CHROME || system } : {});
const OWN = ['', 'app.js', 'font.woff2', 'icon.svg', 'start.js', 'style.css'];

/** Make keys, lock a message, download the picture and open it again. */
async function useIt(page, message, picture) {
  const status = (id, text) => page.waitForFunction(([i, t]) => document.getElementById(i).textContent.includes(t), [id, text]);
  await page.click('#tab-keys');
  await page.click('#make-keys');
  await page.waitForSelector('#pair', { state: 'visible' });
  await page.click('#tab-lock');
  await page.fill('#message', message);
  await page.click('#use-public');
  await page.click('#lock-go');
  await status('lock-status', 'Locked.');
  if (shots && picture) {
    await page.evaluate(() => scrollTo(0, 0));
    await page.screenshot({ path: `${shots}/${picture}.png` });
  }
  const [download] = await Promise.all([page.waitForEvent('download'), page.click('#save')]);
  await page.click('#tab-open');
  await page.setInputFiles('#received', { name: 'art.png', mimeType: 'image/png', buffer: await readFile(await download.path()) });
  await status('found', 'Found');
  await page.click('#use-private');
  await page.click('#open-go');
  await status('open-status', 'Opened.');
  assert.equal(await page.textContent('#text'), message);
}
function watch(page) {
  const problems = [], requests = [];
  page.on('pageerror', (e) => problems.push(e.message));
  page.on('console', (m) => m.type() === 'error' && problems.push(m.text()));
  page.on('request', (r) => /^(https?|wss?):/.test(r.url()) && requests.push(r));
  return { problems, requests };
}

test('the website works and sends nothing after it has loaded', async (t) => {
  await new Promise((done) => server.listen(0, '127.0.0.1', done));
  const browser = await start();
  t.after(async () => { await browser.close(); server.closeAllConnections(); server.close(); });
  const base = `http://127.0.0.1:${server.address().port}/`;
  const context = await browser.newContext({ viewport: { width: 1360, height: 1400 }, acceptDownloads: true });
  const page = await context.newPage();
  const { problems, requests } = watch(page);
  await page.goto(base, { waitUntil: 'networkidle' });
  assert.equal(await page.evaluate(() => document.fonts.check('17px "Familjen Grotesk Variable"')), true);
  for (const r of requests) {
    assert.ok(r.url().startsWith(base) && OWN.includes(r.url().slice(base.length)), r.url());
    assert.equal(r.method(), 'GET');
  }
  const loaded = requests.length;
  await useIt(page, 'Meet me at the harbour at six', 'website');
  assert.equal(requests.length, loaded, 'the page made a request after loading');
  assert.deepEqual(problems, []);

  // Nothing is stored either: a reload forgets the keys and the message.
  const stored = await page.evaluate(async () => [localStorage.length, sessionStorage.length, document.cookie, (await indexedDB.databases()).length, (await caches.keys()).length]);
  assert.deepEqual(stored, [0, 0, '', 0, 0]);
  await page.reload();
  assert.equal(await page.inputValue('#message'), '');
  assert.equal(await page.inputValue('#my-private'), '');

  // The page's own rules stop code that tries to send something out or add a script.
  const sent = requests.length;
  const outcome = await page.evaluate(async () => {
    const script = document.createElement('script');
    script.textContent = 'window.added = true';
    document.body.append(script);
    return [await fetch('/leak').then(() => 'sent', () => 'blocked'), window.added === undefined];
  });
  assert.deepEqual(outcome, ['blocked', true]);
  assert.equal(requests.slice(sent).filter((r) => r.url().includes('leak') && !r.failure()).length, 0);
});

test('the offline copy can be downloaded from the website and fits a phone', async (t) => {
  await new Promise((done) => server.listen(0, '127.0.0.1', done));
  const browser = await start();
  t.after(async () => { await browser.close(); server.closeAllConnections(); server.close(); });
  const page = await (await browser.newContext({ viewport: { width: 360, height: 780 }, acceptDownloads: true })).newPage();
  await page.goto(`http://127.0.0.1:${server.address().port}/#open`);
  assert.equal(await page.isVisible('#drop'), true);
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
  const [download] = await Promise.all([page.waitForEvent('download'), page.click('footer a[download]')]);
  assert.deepEqual(await readFile(await download.path()), await readFile(new URL('../dist/encrypted-art.html', import.meta.url)));
});

test('the website also works when index.html is opened as a file', async (t) => {
  const browser = await start();
  t.after(() => browser.close());
  const page = await (await browser.newContext({ acceptDownloads: true })).newPage();
  const { problems, requests } = watch(page);
  await page.goto(new URL('../site/index.html', import.meta.url).href);
  await useIt(page, 'From a folder');
  assert.deepEqual(requests, []);
  assert.deepEqual(problems, []);
});

test('without JavaScript the website says what it needs', async (t) => {
  const browser = await start();
  t.after(() => browser.close());
  const page = await (await browser.newContext({ javaScriptEnabled: false })).newPage();
  await page.goto(new URL('../site/index.html', import.meta.url).href);
  assert.match(await page.textContent('#asleep'), /needs JavaScript/);
  assert.equal(await page.isVisible('#asleep'), true);
  assert.equal(await page.isVisible('header'), false);
});
