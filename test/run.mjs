// Запускает независимые части проверок одновременно.
import { spawn } from 'node:child_process';
const file = new URL('sim.test.mjs', import.meta.url).pathname;
const codes = await Promise.all(['keys', 'map', 'kinds', 'game', 'local', 'many', 'police', 'backup', 'guard', 'fight', 'ice', 'train', 'cars', 'net', 'rival', 'levels'].map(p => new Promise(ok => spawn(process.execPath, [decodeURIComponent(file), p], { stdio: 'inherit' }).on('close', ok))));
process.exit(codes.some(c => c !== 0) ? 1 : 0);
