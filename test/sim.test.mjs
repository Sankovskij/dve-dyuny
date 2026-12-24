import assert from 'node:assert/strict';
import { genMap } from '../src/map.js';
import { Sim } from '../src/sim.js';
import { DEF } from '../src/defs.js';

const run = (s, sec) => { for (let i = 0; i < sec * 20; i++) s.step(); };
const mine = (s, o, t) => [...s.ents.values()].filter(e => e.o === o && e.type === t);
const spot = (s, type, o, near) => {
  // ближайшее допустимое место рядом с домом
  for (let r = 4; r < 20; r++) for (let j = -r; j <= r; j++) for (let i = -r; i <= r; i++) {
    const before = s.ents.size, x = near.x + i, y = near.y + j;
    s.command(o, { c: 'build', ids: mine(s, o, 'worker').slice(0, 2).map(u => u.id), b: type, x, y });
    if (s.ents.size > before) return mine(s, o, type).at(-1);
  }
};

for (let seed = 1; seed <= 200; seed++) {
  const { grid, N } = genMap(seed);
  for (let i = 0; i < N * N; i++) assert.equal(grid[i], grid[N * N - 1 - i], 'карта симметрична');
}
let s = new Sim(genMap(5));
run(s, 60);
assert(s.food[0] > 300 && s.food[1] > 300, 'стартовые рабочие носят еду: ' + s.food);
console.log('еда через минуту', s.food);

for (const o of [0, 1]) {
  const home = mine(s, o, 'town')[0];
  s.food[o] = 1000;
  const farm = spot(s, 'farm', o, home); assert(farm);
  assert.equal(s.food[o], 1000 - DEF.farm.cost);
  s.command(o, { c: 'help', t: farm.id, ids: mine(s, o, 'worker').map(u => u.id) });
  for (let i = 0; i < 400 && farm.prog < .6; i++) s.step();
  const bs = mine(s, o, 'worker').filter(u => u.st === 3);
  assert(bs.length > 1 && bs.every((u, i) => bs.every((w, j) => i === j || Math.hypot(u.x - w.x, u.y - w.y) > .7)), 'строители не стоят друг в друге');
  run(s, 25); assert.equal(farm.prog, 1);
  assert(mine(s, o, 'worker').some(u => u.ord?.t === farm.id), 'строители сами идут работать на ферму');
  const hall = spot(s, 'hall', o, home); assert(hall); run(s, 40); assert.equal(hall.prog, 1);
  s.food[o] = 1000;
  s.command(o, { c: 'rally', t: hall.id, x: 40, y: 40 });
  for (const u of ['knight', 'ranger', 'worker']) s.command(o, { c: 'train', t: hall.id, u });
  assert.equal(hall.q.length, 2, 'в зале героев рабочих не нанять');
  s.command(o, { c: 'train', t: home.id, u: 'worker' });
  run(s, 60);
  assert.equal(mine(s, o, 'knight').length, 1); assert.equal(mine(s, o, 'ranger').length, 1); assert.equal(mine(s, o, 'worker').length, 5);
}
// чужими командовать нельзя, мусор из сети не ломает игру
const foe = mine(s, 0, 'knight')[0], fx = foe.x;
s.command(1, { c: 'move', ids: [foe.id], x: 5, y: 5 }); run(s, 2); assert(Math.abs(foe.x - fx) < .5);
for (const bad of [null, 5, {}, { c: 'move', ids: 'x' }, { c: 'move', ids: [1, null, {}], x: NaN, y: 1 }, { c: 'build', ids: [], b: '__proto__' }, { c: 'train', t: {}, u: 1 }, { c: 'rally', t: 9999 }]) s.command(1, bad);

// толпа через всю карту
s = new Sim(genMap(11));
const home = mine(s, 0, 'town')[0], crowd = [];
for (let i = 0; i < 46; i++) crowd.push(s.spawn('knight', home));
let t0 = performance.now();
s.command(0, { c: 'move', ids: crowd.map(u => u.id), x: 63, y: 58 });
s.step(); console.log('приказ толпе, мс', (performance.now() - t0).toFixed(1));
run(s, 60);
const far = crowd.filter(u => Math.hypot(u.x - 63, u.y - 58) > 9).length;
console.log('не дошли', far, 'из', crowd.length); assert.equal(far, 0);
for (const u of s.all('unit')) assert(s.path.free(u.x, u.y));
t0 = performance.now(); run(s, 10); console.log('шаг, мс', ((performance.now() - t0) / 200).toFixed(3), 'снимок, байт', JSON.stringify(s.snapshot()).length);
// ягоды кончаются — рабочие находят другие
for (const e of s.all('resource')) if (Math.hypot(e.cx - 15, e.cy - 15) < 10 && e.cx > 18) e.amount = 25;
run(s, 60); assert(mine(s, 0, 'worker').every(u => u.ord), 'рабочие не простаивают');
console.log('OK');
