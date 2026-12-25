// Стенд баланса. node test/balance.mjs [боёв на клетку] [партий на пару]
// 1) бои на равную сумму, 2) целые партии двух одинаковых ботов: добыча, стройка, найм, атаки.
// Размер карты для партий: SIZE=100 перед командой.
// Примерить числа без правки defs.js: TUNE='{"gop_melee":{"dmg":18},"tune":{"rush":1.2}}' node test/balance.mjs
import { Worker, isMainThread, parentPort, workerData } from 'node:worker_threads';
import { availableParallelism } from 'node:os';
import { fileURLToPath } from 'node:url';
import { genMap } from '../src/map.js';
import { Sim, tune } from '../src/sim.js';
import { DEF, FACS, FACTIONS } from '../src/defs.js';
import { Bot, style } from './bot.mjs';

for (const [k, v] of Object.entries(JSON.parse(process.env.TUNE || '{}'))) Object.assign(k === 'tune' ? tune : DEF[k], v);
const PAIRS = FACS.map((f, i) => [f, FACS[(i + 1) % 3]]), SUMS = [450, 900, 1500, 2500];
const any = l => l[Math.random() * l.length | 0];
// пустырь в центре карты: бои не зависят от застройки
const arena = () => { const m = genMap(3); m.grid.fill(0); m.posts = []; m.tram = null; m.crosses = []; return m; };

// 1 — победил A, 0 — победил B
export const duel = (...a) => .5 + Math.sign(duelScore(...a)) / 2;
// какая доля войска уцелела у победителя: от 1 (A разгромил) до -1 (B разгромил)
export function duelScore(A, B, budget, swap, mix = any([.4, .6, .8, 1])) {
  const s = new Sim(arena(), swap ? [B, A] : [A, B], false, 0), b = [...s.all('building')][0];
  s.facs.forEach((f, o) => {
    let m = budget, near = 0; const l = [];
    for (let i = 0; ; i++) {
      const t = `${f}_${near <= i * mix ? 'melee' : 'ranged'}`, c = DEF[t].cost;
      if (m < c && Math.random() > m / c) break; // остаток не пропадает: в среднем обе стороны тратят поровну
      m -= c; if (t.endsWith('melee')) near++;
      const u = s.spawn(t, b); u.o = o;
      [u.x, u.y] = s.path.nearestFree(36 + (i % 8), (o ? 43 : 38) + (o ? 1 : -1) * Math.floor(i / 8) * .9); l.push(u.id);
      if (m <= 0) break;
    }
    s.command(o, { c: 'amove', ids: l, x: 40, y: o ? 38 : 43 });
  });
  const worth = o => { let n = 0; for (const u of s.all('unit')) if (u.o === o && !u.ghost) n += DEF[u.type].cost * u.hp / DEF[u.type].hp; return n / budget; };
  const al = o => { for (const u of s.all('unit')) if (u.o === o && !u.ghost) return true; return false; };
  let n = 0; while (al(0) && al(1) && n++ < 2400) s.step();
  const r = worth(0) - worth(1); return swap ? -r : r;
}
export function match(A, B, swap, seed) {
  const s = new Sim(genMap(seed, +process.env.SIZE || 80), swap ? [B, A] : [A, B]), st = [style(), style()], bots = [0, 1].map(o => new Bot(s, o, st[o]));
  while (s.over < 0 && s.tick < 20 * 60 * 30) { if (s.tick % 20 === 0) for (const b of s.tick % 40 ? bots : [bots[1], bots[0]]) b.think(); s.step(); }
  const r = s.over < 0 ? .5 : s.over ? 0 : 1; if (swap) st.reverse();
  return { r: swap ? 1 - r : r, min: s.tick / 1200, st };
}

if (!isMainThread && workerData?.length) {
  for (const j of workerData) parentPort.postMessage({ ...j, ...(j.sum ? { r: duel(...j.p, j.sum, j.swap) } : match(...j.p, j.swap, j.seed)) });
} else if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const D = +(process.argv[2] ?? 200), M = +(process.argv[3] ?? 200), jobs = [], out = [];
  for (const p of PAIRS) {
    for (const sum of SUMS) for (let i = 0; i < D; i++) jobs.push({ p, sum, swap: i % 2 });
    for (let i = 0; i < M; i++) jobs.push({ p, swap: i % 2, seed: 1 + (i >> 1) });
  }
  const n = availableParallelism();
  await Promise.all([...Array(n)].map((_, i) => new Promise((ok, no) => new Worker(new URL(import.meta.url), { workerData: jobs.filter((_, j) => j % n === i) }).on('message', m => out.push(m)).on('error', no).on('exit', ok))));
  const avg = l => l.length ? (l.reduce((a, x) => a + x, 0) / l.length * 100).toFixed(0).padStart(3) + '%' : '  –', nm = p => p.map(f => FACTIONS[f].name).join(' > ').padEnd(24);
  const of = (f, l) => l.filter(x => x.p.includes(f)).map(x => x.p[0] === f ? x.r : 1 - x.r);
  if (D) { console.log('Бои на равную сумму'.padEnd(24), SUMS.map(s => String(s).padStart(5)).join(' '), ' всего');
    for (const p of PAIRS) { const l = out.filter(x => x.sum && x.p[0] === p[0]); console.log(nm(p), SUMS.map(s => avg(l.filter(x => x.sum === s).map(x => x.r)).padStart(5)).join(' '), avg(l.map(x => x.r)).padStart(6)); } }
  if (M) { console.log('\nЦелые партии');
    const g = out.filter(x => !x.sum);
    for (const p of PAIRS) { const l = g.filter(x => x.p[0] === p[0]); console.log(nm(p), avg(l.map(x => x.r)), ` средняя длина ${(l.reduce((a, x) => a + x.min, 0) / l.length).toFixed(1)} мин, ничьих ${l.filter(x => x.r === .5).length}`); }
    console.log('\nПобеды фракции в партиях: всего и по сумме первой атаки (300 / 600 / 1000 / 1600)');
    for (const f of FACS) console.log(FACTIONS[f].name.padEnd(12), avg(of(f, g)), ' ', [300, 600, 1000, 1600].map(w => avg(g.filter(x => x.p.includes(f) && x.st[x.p.indexOf(f)].wave === w).map(x => x.p[0] === f ? x.r : 1 - x.r))).join(' ')); }
}
