import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { pathToFileURL } from 'node:url';

const files = new Map([
  ...['index.html', 'style.css', 'main.js', 'world.js', 'landscape.js', 'trees.js',
      'meadow.js', 'flowers.js', 'butterflies.js', 'controls.js', 'pond.js', 'sound.js', 'mark.svg'].map(name => ['/' + name, 'src/' + name]),
  ...['three.module.js', 'three.core.js'].map(name => ['/node_modules/three/build/' + name, 'node_modules/three/build/' + name])
]);
const types = {html: 'text/html', js: 'text/javascript', css: 'text/css', svg: 'image/svg+xml'};

export function start(port = 4173) {
  const server = createServer(async (req, res) => {
    const path = req.url.split('?')[0];
    const file = files.get(path === '/' ? '/index.html' : path);
    res.setHeader('Content-Security-Policy', "default-src 'none'; script-src 'self'; style-src 'self'; img-src 'self' data:; connect-src 'none'; base-uri 'none'; frame-ancestors 'none'; form-action 'none'");
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Cache-Control', 'no-store');
    if (!file || !['GET', 'HEAD'].includes(req.method)) {
      res.writeHead(404).end();
      return;
    }
    try {
      const data = await readFile(new URL(file, import.meta.url));
      res.writeHead(200, {'Content-Type': types[file.split('.').pop()] + '; charset=utf-8'});
      res.end(data);
    } catch {
      res.writeHead(500).end('File unavailable');
    }
  });
  return server.listen(port, '127.0.0.1');
}

if (process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url) {
  const server = start(Number(process.argv[2] ?? 4173));
  server.once('listening', () => console.log(`花の原   http://127.0.0.1:${server.address().port}/`));
  server.on('error', err => {
    console.error(err.code === 'EADDRINUSE' ? 'ポートが使用中。node server.mjs 4180 で別のポートを選択できる。' : err.message);
    process.exitCode = 1;
  });
}
