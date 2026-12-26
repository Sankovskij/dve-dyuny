// Локальная раздача для проверки в браузере. Для игры не нужна.
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
// Страница собрана в один файл, рядом лежат звуки (docs/sound) и страница озвучки (docs/ozvuchka).
const TYPE = { opus: 'audio/ogg', mp3: 'audio/mpeg', html: 'text/html; charset=utf-8', js: 'text/javascript; charset=utf-8', json: 'application/json', webp: 'image/webp' };
createServer(async (q, s) => {
  const u = q.url.split('?')[0].replace(/^\/ozvuchka\/$/, '/ozvuchka/index.html'), f = /^\/((?:sound|ozvuchka(?:\/img)?)\/[\w-]+\.(\w+))$/.exec(u);
  try {
    const b = await readFile(new URL(f ? `docs/${f[1]}` : 'dve-dyuny.html', import.meta.url));
    s.writeHead(200, { 'content-type': f ? TYPE[f[2]] || 'text/plain' : 'text/html; charset=utf-8', 'cache-control': 'no-store', 'content-length': b.length });
    s.end(b);
  } catch { s.writeHead(404); s.end(); }
}).listen(+process.argv[2] || 5178, '127.0.0.1');
