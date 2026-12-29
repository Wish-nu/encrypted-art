// Builds one self-contained page: dist/encrypted-art.html (and dist/hosted.html, for a host with its own CSP).
// Also builds the website: the folder site/, plain files for any static host.
import { build } from 'esbuild';
import { copyFile, mkdir, readdir, readFile, rm, writeFile } from 'node:fs/promises';

const fontFile = 'node_modules/@fontsource-variable/familjen-grotesk/files/familjen-grotesk-latin-wght-normal.woff2';
const font = await readFile(fontFile, 'base64');
const { outputFiles: [js] } = await build({
  entryPoints: ['src/app.js'], bundle: true, minify: true, write: false, format: 'iife',
  platform: 'browser', target: 'es2020', charset: 'utf8', legalComments: 'inline',
});
const styles = await readFile('src/style.css', 'utf8');
const cssWith = (url) => `@font-face{font-family:"Familjen Grotesk Variable";src:url(${url}) format("woff2");font-weight:400 700;font-display:swap}\n${styles}`;
const css = cssWith(`data:font/woff2;base64,${font}`);
// The browser itself blocks every network request from the downloaded page.
const csp = `<meta http-equiv="Content-Security-Policy" content="default-src 'none'; script-src 'unsafe-inline' 'wasm-unsafe-eval'; style-src 'unsafe-inline'; img-src data: blob:; font-src data:; base-uri 'none'; form-action 'none'">`;
// The libraries inside the page keep their licence texts.
const licences = [];
for (const name of ['libsodium-wrappers', '@zxing/library', '@scure/base', '@scure/bip39', '@fontsource-variable/familjen-grotesk']) {
  const file = (await readdir(`node_modules/${name}`)).find((f) => /^licen[cs]e/i.test(f));
  const text = file ? await readFile(`node_modules/${name}/${file}`, 'utf8') : JSON.parse(await readFile(`node_modules/${name}/package.json`, 'utf8')).license;
  licences.push(`${name}\n\n${text.trim()}`);
}
const template = await readFile('src/index.html', 'utf8');
const page = template
  .replace(/<!--\/?(STYLE|START|APP|SITE)-->/g, '')
  .replace('/*CSS*/', () => css)
  .replace('</html>', () => `</html>\n<!--\n${licences.join('\n\n----\n\n').replaceAll('--', '- -')}\n-->`)
  .replace('/*JS*/', () => js.text.replaceAll('</script', '<\\/script'));
await mkdir('dist', { recursive: true });
await writeFile('dist/encrypted-art.html', page.replace('<!--CSP-->', csp));
await writeFile('dist/hosted.html', page.replace('<!--CSP-->\n', ''));
console.log(`dist/encrypted-art.html ${(page.length / 1024).toFixed(0)} KB`);

// ---- Website ----
// Separate files let the site forbid inline code, which the one-file app cannot.
const policy = "default-src 'none'; script-src 'self' 'wasm-unsafe-eval'; style-src 'self'; font-src 'self'; img-src 'self' data: blob:; base-uri 'none'; form-action 'none'";
const siteNote = `
  <p><strong>On this website:</strong> your messages, keys and pictures stay in your browser. The host can still see that you visited, and whoever controls the site could change its code. <a href="encrypted-art.html" download>Download the offline copy</a> to keep a version that nobody can change later. <a href="licences.txt">Licences</a></p>
`;
const part = (name) => template.match(new RegExp(`<!--${name}-->([\\s\\S]*?)<!--/${name}-->`))[1];
const script = (name) => part(name).replace(/<\/?script>/g, '');
const site = template
  .replace('<!--CSP-->', () => `<meta http-equiv="Content-Security-Policy" content="${policy}">
<meta name="referrer" content="no-referrer">
<meta name="description" content="Lock a message inside a picture made of 0s and 1s. Only your friend's private key opens it. Everything happens in your browser.">
<link rel="icon" href="icon.svg" type="image/svg+xml">`)
  .replace(/<meta name="claude:search".*\n/, '')
  .replace(/<div id="asleep">[\s\S]*?<\/div>/, () => `<div id="asleep">
  <h1>The app cannot run here</h1>
  <p>It needs JavaScript and WebAssembly, and this browser is blocking or missing one of them. Turn them on for this page, or try an up-to-date Chrome, Edge, Firefox or Safari.</p>
</div>`)
  .replace(`<!--START-->${part('START')}<!--/START-->`, () => '<script src="start.js"></script>')
  .replace(`<!--STYLE-->${part('STYLE')}<!--/STYLE-->`, () => '<link rel="stylesheet" href="style.css">')
  .replace(`<!--APP-->${part('APP')}<!--/APP-->`, () => '<script src="app.js"></script>')
  .replace('<!--SITE-->', () => siteNote);
await rm('site', { recursive: true, force: true });
await mkdir('site');
await Promise.all([
  writeFile('site/index.html', site),
  writeFile('site/start.js', script('START')),
  writeFile('site/style.css', cssWith('font.woff2')),
  writeFile('site/app.js', js.text),
  writeFile('site/licences.txt', licences.join('\n\n----\n\n')),
  writeFile('site/.nojekyll', ''), // tells GitHub Pages to serve the files as they are
  copyFile(fontFile, 'site/font.woff2'),
  copyFile('src/icon.svg', 'site/icon.svg'),
  copyFile('dist/encrypted-art.html', 'site/encrypted-art.html'),
]);
console.log('site/ built');
