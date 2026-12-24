// Стенд баланса: бои на равную сумму. node test/balance.mjs
import { genMap } from '../src/map.js';
import { Sim, tune } from '../src/sim.js';
import { DEF, FACS } from '../src/defs.js';
// пустырь в центре карты: бои не зависят от застройки
const arena = () => { const m = genMap(3); m.grid.fill(0); m.posts = []; m.tram = null; return m; };
export function duel(A, B, budget, games = 10) {
  let w = 0;
  for (let g = 0; g < games; g++) {
    const s = new Sim(arena(), g % 2 ? [B, A] : [A, B]);
    for (const e of [...s.all('unit')]) s.remove(e);
    s.facs.forEach((f, o) => {
      let m = budget + Math.random() * 90; const l = [];
      for (let i = 0; ; i++) { const t = `${f}_${i % 5 < 3 ? 'melee' : 'ranged'}`; m -= DEF[t].cost; if (m < 0) break;
        const u = s.spawn(t, [...s.ents.values()].find(e => e.kind === 'building')); u.o = o;
        [u.x, u.y] = s.path.nearestFree(36 + (i % 8), (o ? 43 : 38) + (o ? 1 : -1) * Math.floor(i / 8) * .9); l.push(u.id); }
      s.command(o, { c: 'amove', ids: l, x: 40, y: o ? 38 : 43 });
    });
    const al = o => { for (const u of s.all('unit')) if (u.o === o && !u.ghost) return true; return false; };
    let n = 0; while (al(0) && al(1) && n++ < 2400) s.step();
    if (al(g % 2 ? 1 : 0)) w++;
  }
  return w / games;
}
if (process.argv[1].endsWith('balance.mjs')) {
  const set = (k, v) => k === 'rush' ? tune.rush = v : DEF[k].cost = v;
  for (const rush of process.argv.length > 2 ? process.argv.slice(2).map(Number) : [tune.rush]) {
    set('rush', rush); console.log('темп толпы', rush);
    for (const b of [450, 900, 1500, 2500]) console.log('  сумма', b, FACS.map((f, i) => `${f}>${FACS[(i + 1) % 3]} ${duel(f, FACS[(i + 1) % 3], b, 30).toFixed(2)}`).join('  '));
  }
}
