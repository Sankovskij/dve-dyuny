// Локальная раздача для проверки в браузере. Для игры не нужна.
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
// Страница собрана в один файл, рядом лежат только звуки: docs/sound.
const TYPE = { opus: 'audio/ogg', mp3: 'audio/mpeg' };
createServer(async (q, s) => {
  const f = /^\/sound\/([\w-]+\.(opus|mp3))$/.exec(q.url.split('?')[0]);
  try {
    const b = await readFile(new URL(f ? `docs/sound/${f[1]}` : 'dve-dyuny.html', import.meta.url));
    s.writeHead(200, { 'content-type': f ? TYPE[f[2]] : 'text/html; charset=utf-8', 'cache-control': 'no-store', 'content-length': b.length });
    s.end(b);
  } catch { s.writeHead(404); s.end(); }
}).listen(+process.argv[2] || 5178, '127.0.0.1');
