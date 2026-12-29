// Shows the website on this computer only: npm start, then open the address it prints.
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';

const root = new URL('./site/', import.meta.url);
const types = { html: 'text/html; charset=utf-8', js: 'text/javascript; charset=utf-8', css: 'text/css; charset=utf-8', svg: 'image/svg+xml', woff2: 'font/woff2', txt: 'text/plain; charset=utf-8' };
const files = ['index.html', 'start.js', 'app.js', 'style.css', 'font.woff2', 'icon.svg', 'licences.txt', 'encrypted-art.html'];

export const server = createServer(async (request, response) => {
  const name = new URL(request.url, 'http://localhost').pathname.slice(1) || 'index.html';
  if (!files.includes(name)) return response.writeHead(404).end('Not found');
  try {
    const body = await readFile(new URL(name, root));
    response.writeHead(200, { 'Content-Type': types[name.split('.').pop()], 'Cache-Control': 'no-store' }).end(body);
  } catch {
    response.writeHead(404).end('Run npm run build first.');
  }
});

if (import.meta.main ?? process.argv[1]?.endsWith('serve.js')) {
  server.listen(Number(process.env.PORT) || 8080, '127.0.0.1', () => console.log(`Open http://localhost:${server.address().port}`));
}
