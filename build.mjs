// Собирает всю игру в один файл dve-dyuny.html, которым можно просто поделиться.
import { build } from 'esbuild';
import { SOUNDS } from './src/sounds.js';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
const r = await build({ entryPoints: ['src/main.js'], bundle: true, minifySyntax: true, minifyWhitespace: true, format: 'iife', target: ['chrome100', 'safari15.4', 'firefox100'], write: false, legalComments: 'inline', charset: 'utf8' });
const js = r.outputFiles[0].text.replace(/<\/script/gi, '<\\/script');
const html = readFileSync('src/index.html', 'utf8').replace('/*GAME*/', () => js);
writeFileSync('dve-dyuny.html', html);
mkdirSync('docs', { recursive: true });
writeFileSync('docs/index.html', html); // эту копию показывает GitHub Pages
// Странице озвучки (docs/ozvuchka) говорим, что сейчас звучит в игре
if (existsSync('docs/ozvuchka')) writeFileSync('docs/ozvuchka/game.js', 'const GAME = ' + JSON.stringify({ packs: SOUNDS.packs, list: SOUNDS.list }) + ';\n');
console.log('dve-dyuny.html', Math.round(js.length / 1024), 'КБ');
