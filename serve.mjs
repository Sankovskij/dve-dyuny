// Локальная раздача для проверки в браузере. Для игры не нужна.
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
createServer(async (q, s) => { s.writeHead(200, { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store' }); s.end(await readFile(new URL('dve-dyuny.html', import.meta.url))); }).listen(+process.argv[2] || 5178, '127.0.0.1');
