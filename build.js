// Builds one self-contained page: dist/encrypted-art.html (and dist/hosted.html, for a host with its own CSP).
import { build } from 'esbuild';
import { mkdir, readdir, readFile, writeFile } from 'node:fs/promises';

const font = await readFile('node_modules/@fontsource-variable/familjen-grotesk/files/familjen-grotesk-latin-wght-normal.woff2', 'base64');
const { outputFiles: [js] } = await build({
  entryPoints: ['src/app.js'], bundle: true, minify: true, write: false, format: 'iife',
  platform: 'browser', target: 'es2020', charset: 'utf8', legalComments: 'inline',
});
const css = `@font-face{font-family:"Familjen Grotesk Variable";src:url(data:font/woff2;base64,${font}) format("woff2");font-weight:400 700;font-display:swap}\n${await readFile('src/style.css', 'utf8')}`;
// The browser itself blocks every network request from the downloaded page.
const csp = `<meta http-equiv="Content-Security-Policy" content="default-src 'none'; script-src 'unsafe-inline' 'wasm-unsafe-eval'; style-src 'unsafe-inline'; img-src data: blob:; font-src data:; base-uri 'none'; form-action 'none'">`;
// The libraries inside the page keep their licence texts.
const licences = [];
for (const name of ['libsodium-wrappers', '@zxing/library', '@scure/base', '@scure/bip39', '@fontsource-variable/familjen-grotesk']) {
  const file = (await readdir(`node_modules/${name}`)).find((f) => /^licen[cs]e/i.test(f));
  const text = file ? await readFile(`node_modules/${name}/${file}`, 'utf8') : JSON.parse(await readFile(`node_modules/${name}/package.json`, 'utf8')).license;
  licences.push(`${name}\n\n${text.trim()}`);
}
const page = (await readFile('src/index.html', 'utf8'))
  .replace('/*CSS*/', () => css)
  .replace('</html>', () => `</html>\n<!--\n${licences.join('\n\n----\n\n').replaceAll('--', '- -')}\n-->`)
  .replace('/*JS*/', () => js.text.replaceAll('</script', '<\\/script'));
await mkdir('dist', { recursive: true });
await writeFile('dist/encrypted-art.html', page.replace('<!--CSP-->', csp));
await writeFile('dist/hosted.html', page.replace('<!--CSP-->\n', ''));
console.log(`dist/encrypted-art.html ${(page.length / 1024).toFixed(0)} KB`);
