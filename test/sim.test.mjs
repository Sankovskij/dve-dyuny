import assert from 'node:assert/strict';
import { genMap } from '../src/map.js';
import { Sim } from '../src/sim.js';
import { DEF, FACS } from '../src/defs.js';

const run = (s, sec) => { for (let i = 0; i < sec * 20; i++) s.step(); };
const mine = (s, o, t) => [...s.ents.values()].filter(e => e.o === o && e.role === t);
const ids = l => l.map(u => u.id);
const spot = (s, type, o, near) => {
  for (let r = 4; r < 20; r++) for (let j = -r; j <= r; j++) for (let i = -r; i <= r; i++) {
    const before = s.ents.size;
    s.command(o, { c: 'build', ids: ids(mine(s, o, 'worker').slice(0, 2)), b: type, x: near.x + i, y: near.y + j });
    if (s.ents.size > before) return mine(s, o, DEF[type].role).at(-1);
  }
};
for (let seed = 1; seed <= 200; seed++) {
  const { grid, N } = genMap(seed);
  for (let i = 0; i < N * N; i++) assert.equal(grid[i], grid[N * N - 1 - i], 'карта симметрична');
}
// экономика и стройка у каждой фракции
for (const f of FACS) {
  const s = new Sim(genMap(5), [f, f]);
  run(s, 60); assert(s.food[0] > 300 && s.food[1] > 300, 'стартовые рабочие носят добычу: ' + s.food);
  for (const o of [0, 1]) {
    const home = mine(s, o, 'base')[0]; s.food[o] = 1000;
    const eco = spot(s, `${f}_eco`, o, home); assert(eco); assert.equal(s.food[o], 1000 - DEF[`${f}_eco`].cost);
    s.command(o, { c: 'help', t: eco.id, ids: ids(mine(s, o, 'worker')) });
    for (let i = 0; i < 400 && eco.prog < .6; i++) s.step();
    const bs = mine(s, o, 'worker').filter(u => u.st === 3);
    assert(bs.length > 1 && bs.every((u, i) => bs.every((w, j) => i === j || Math.hypot(u.x - w.x, u.y - w.y) > .7)), 'строители не стоят друг в друге');
    run(s, 25); assert.equal(eco.prog, 1);
    const f0 = s.food[o]; run(s, 40); assert(s.food[o] > f0 + 60, 'добыча у ларька идёт');
    const army = spot(s, `${f}_army`, o, home); assert(army); run(s, 40); assert.equal(army.prog, 1);
    s.food[o] = 1000;
    for (const u of ['melee', 'ranged', 'worker']) s.command(o, { c: 'train', t: army.id, u: `${f}_${u}` });
    assert.equal(army.q.length, 2, 'рабочих нанимают не здесь');
    s.command(o, { c: 'train', t: home.id, u: `${f}_worker` });
    run(s, 25);
    assert.equal(mine(s, o, 'melee').length, 1); assert.equal(mine(s, o, 'ranged').length, 1); assert.equal(mine(s, o, 'worker').length, 5);
  }
  const foe = mine(s, 0, 'melee')[0], fx = foe.x;
  s.command(1, { c: 'move', ids: [foe.id], x: 5, y: 5 }); run(s, 2); assert(Math.abs(foe.x - fx) < .5);
  for (const bad of [null, 5, {}, { c: 'move', ids: 'x' }, { c: 'move', ids: [1, null, {}], x: NaN, y: 1 }, { c: 'build', ids: [], b: '__proto__' }, { c: 'train', t: {}, u: 1 }, { c: 'rally', t: 9999 }, { c: 'attack', t: null, ids: [1] }, { c: 'amove' }]) s.command(1, bad);
}
// толпа через весь посёлок
{
  const s = new Sim(genMap(11)), home = mine(s, 0, 'base')[0], crowd = [];
  for (const e of [...s.ents.values()]) if (e.o === 1 && e.kind === 'unit') s.remove(e);
  for (let i = 0; i < 46; i++) crowd.push(s.spawn('gop_melee', home));
  s.command(0, { c: 'move', ids: ids(crowd), x: 57, y: 57 }); run(s, 60);
  const far = crowd.filter(u => Math.hypot(u.x - 57, u.y - 57) > 11).length;
  console.log('не дошли', far, 'из', crowd.length); assert.equal(far, 0);
  for (const u of s.all('unit')) assert(s.path.free(u.x, u.y));
  // и сносит базу
  s.command(0, { c: 'amove', ids: ids(crowd), x: 64, y: 67 });
  const t0 = performance.now(); let n = 0; while (s.over < 0 && n++ < 1200) s.step();
  assert.equal(s.over, 0, 'победа за снос всех зданий'); console.log('база снесена за', n / 20, 'с, шаг', ((performance.now() - t0) / n).toFixed(2), 'мс');
}
// бой: ближний сильнее вблизи, стрелок бьёт издалека, эффекты работают
{
  const seen = new Set();
  const fight = (A, B, budget = 900) => {
    let w = 0; const G = 12;
    for (let g = 0; g < G; g++) {
      const s = new Sim(genMap(3), [A, B]);
      for (const e of [...s.all('unit')]) s.remove(e);
      [A, B].forEach((f, o) => {
        let m = budget; const l = [];
        for (let i = 0; m >= 70; i++) { const t = `${f}_${i % 2 ? 'ranged' : 'melee'}`; m -= DEF[t].cost; if (m < 0) break; const u = s.spawn(t, mine(s, 0, 'base')[0]); u.o = o; u.x = 16 + (i % 5) * .8; u.y = o ? 26.5 : 18.5; if (!s.path.free(u.x, u.y)) [u.x, u.y] = s.path.nearestFree(u.x, u.y); l.push(u); }
        s.command(o, { c: 'amove', ids: ids(l), x: 18, y: o ? 19 : 25 });
      });
      let n = 0; const al = o => [...s.all('unit')].filter(u => u.o === o && !u.ghost).length;
      while (al(0) && al(1) && n++ < 2400) { s.step(); for (const u of s.all('unit')) { if (u.stun > s.tick) seen.add('stun'); if (u.slow > s.tick) seen.add('slow'); if (u.weak > s.tick) seen.add('weak'); if (u.charmed) seen.add('charm'); if (u.ghost) seen.add('ghost'); if (u.rush) seen.add('rush'); } }
      assert(n < 2400, 'бой заканчивается'); w += al(0) ? 1 : 0;
    }
    return `${w}:${G - w}`;
  };
  console.log('бои на равную сумму: гопники–готы', fight('gop', 'goth'), ' готы–алкоголики', fight('goth', 'alco'), ' алкоголики–гопники', fight('alco', 'gop'));
  assert.deepEqual([...seen].sort(), ['charm', 'ghost', 'rush', 'slow', 'stun', 'weak']);
}
console.log('OK');
