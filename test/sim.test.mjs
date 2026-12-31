import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { genMap, packMap, seatAllies, unpackMap } from '../src/map.js';
import { links } from '../src/roads.js';
import { Sim as Game } from '../src/sim.js';
import { BEACH, coast, seaAxes } from '../src/water.js';
import { MODELS } from '../src/models.js';
import { iceList, nearest, shoreK } from '../src/shore.js';
import { lineOf, nearing, trainOf } from '../src/train.js';
import { Bot as Rival } from '../src/bot.js';
import { STEPS, survey } from '../src/teach.js';
import { Bot, style } from './bot.mjs';
import { armsOf, routes, signal } from '../src/traffic.js';
import { canPlace, RAID, FACTIONS, RIVAL, START_HP, builtHp, FROST, RANGER, WOOD_SURF, EDGE, ICE, ICE_SURF, AGGRO, BACK, MONU, ONLY, BIG, HOMES, LAMP, LIVING, BONUS, DEF, KINDS, TRAFFIC, STEAL, ROB, STORM, QUEUE_MAX, solid, SIGHT, SOBER, SIZES, SWAT, GUARD, MATES, PUB, DUMP, FACS, INCOME, TRAIN, sideOf, LOCAL, NONE, NPC, TALK, WORDS, TYPES } from '../src/defs.js';
import { Feed, Mirror, diff, patch } from '../src/delta.js';
import { View } from '../src/view.js';
import { ACTS, Keys, SCHEMES, assign, banned, comboOf, same, share } from '../src/keys.js';

class Sim extends Game { constructor(map, facs, fog) { super(map, facs, fog, 0); this.trains = []; this.cars.all = []; } } // без стартовых рабочих: их каждая проверка нанимает сама; без поездов и машин: они проверяются отдельно, в частях train и cars

// пустырь в центре карты: бои не зависят от застройки
// карта зеркальна везде, кроме участков, где напротив стоят разные места с людьми (uneven в map.js): их границы лежат в lot у местных
const mirrored = (m, arr, what) => { const { N } = m, free = new Set(); for (const p of m.posts) if (p.lot) { const [x, y, w, h] = p.lot; for (let j = y; j < y + h; j++) for (let i = x; i < x + w; i++) free.add(j * N + i).add(N * N - 1 - j * N - i); } for (let i = 0; i < N * N; i++) if (!free.has(i)) assert.equal(arr[i], arr[N * N - 1 - i], what); };
const arena = () => { const m = genMap(3); m.grid.fill(0); m.posts = []; m.tram = null; return m; };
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
const hire = (s, n) => { for (const o of [0, 1]) for (let i = 0; i < n; i++) { const b = mine(s, o, 'base')[0], u = s.spawn(`${s.facs[o]}_worker`, b); s.orderGather(u, b.rally.f); } };
const STATUES = Object.values(MONU).flatMap(Object.keys);
const only = process.argv[2], part = p => !only || only === p; // map, kinds, game, local, police или fight, без аргумента — всё
if (part('keys')) {
  const mem = {}, box = { getItem: k => mem[k] ?? null, setItem: (k, v) => { mem[k] = v; } }, ev = (code, m = '') => ({ code, ctrlKey: m.includes('c'), altKey: m.includes('a'), shiftKey: m.includes('s'), metaKey: m.includes('m') });
  for (const k of ['usual', 'classic']) for (const a in ACTS) for (const c of SCHEMES[k].binds[a]) { assert(c.endsWith('#') || !banned(a, c), `${k}: ${c} можно назначить`); for (const b in ACTS) if (b !== a && !share(a, b)) assert(!SCHEMES[k].binds[b].some(d => same(c, d)), `${k}: ${a} и ${b} не спорят`); }
  const k = new Keys(box); assert.deepEqual(k.hit(ev('KeyA')), ['left', 'attack']); assert.deepEqual(k.hit(ev('KeyQ', 's')), ['b1'], 'лишний Shift не мешает'); assert.deepEqual(k.hit(ev('KeyQ', 'c')), []);
  assert.deepEqual([k.hit(ev('Digit3')), k.hit(ev('Digit3', 's')), k.hit(ev('Digit3', 'a'))], [['pick'], ['save'], ['add']]); assert.equal(k.pan(), 'Стрелки, WASD'); assert.deepEqual(k.overlap(), ['A', 'S']); assert.equal(k.name('save'), 'Shift + 1–9');
  k.apply('classic'); assert.deepEqual([k.hit(ev('Digit3', 'c')), k.hit(ev('Digit3', 's')), k.hit(ev('Escape'))], [['save'], ['add'], ['cancel']]); assert(k.adds(ev('', 's')) && !k.adds(ev('')));
  // сочетания: назначаются, отбираются у прежнего хозяина и переживают перезагрузку вкладки
  const own = k.of('usual'); assert.deepEqual(assign(own, 'attack', 0, 'Ctrl+Shift+KeyK'), []); assert.deepEqual(assign(own, 'stop', 0, 'Ctrl+Shift+KeyK'), ['attack']); assert.deepEqual(own.attack, []); assert.deepEqual(assign(own, 'b1', 1, 'Digit5'), ['pick'], 'цифра спорит с отрядами');
  assert.deepEqual(assign(own, 'attack', 0, 'KeyW'), [], 'карта и кнопка уживаются'); k.apply('own', own);
  const z = new Keys(box); assert.equal(z.scheme, 'own'); assert.deepEqual(z.own, own); assert.deepEqual(z.hit(ev('KeyK', 'cs')), ['stop']); assert.deepEqual(z.hit(ev('KeyK')), []); assert.equal(z.name('stop'), 'Ctrl + Shift + K');
  assert(banned('home', 'Ctrl+KeyW') && banned('save', 'Ctrl+KeyK') && banned('home', 'Escape') && !banned('cancel', 'Escape') && !banned('save', 'Ctrl+Digit4')); assert.equal(comboOf(ev('ControlLeft', 'c')), ''); assert.equal(comboOf(ev('KeyC', 'm')), '');
  for (const bad of ['{', 'null', '{"scheme":"own"}', '{"scheme":"own","own":{"up":[5,"Ctrl+KeyW"],"save":["KeyQ"]}}']) { mem.keys = bad; const q = new Keys(box); for (const a in ACTS) assert(Array.isArray(q.binds[a])); assert.deepEqual(q.hit(ev('KeyW', 'c')), []); }
}
if (part('map')) {
  // руки и ноги у людей прикреплены к анимации
  for (const k in DEF) if (DEF[k].kind === 'unit' && !DEF[k].drives) { const l = MODELS[k]().attributes.aLimb; assert(l && l.array.some(v => v > 0), 'ноги и руки двигаются: ' + k); }
  // каждая модель собирается, и у каждого предмета карты она есть
  for (const k in MODELS) assert(!MODELS[k]().attributes.position.array.some(Number.isNaN), 'модель ' + k);
  for (let seed = 1; seed <= 100; seed++) for (const p of genMap(seed).props) assert(MODELS[p[0]], 'нет модели ' + p[0]);
}
if (part('kinds'))
// виды карт: каждый складывается, зеркален, проходим; приметные места выпадают вразнобой
{
  let lifts = 0, parks = 0, homes = 0, yards = 0, cards = 0; const groves = new Set(), sides = new Set(), seen = new Set(), sets = new Set(), many = {}, AS = { market: 'stall', gas: 'gaspumps', stadium: 'goal', cemetery: 'grave' };
  for (let seed = 1; seed <= 60; seed++) { const k = genMap(seed).kind; many[k] = (many[k] || 0) + 1; }
  assert.equal(Object.keys(many).length, Object.keys(KINDS).length, 'без выбора выпадают все виды');
  for (const kind in KINDS) for (let seed = 1; seed <= 30; seed++) {
    const m = genMap(seed + kind.length * 1000 + kind.charCodeAt(0), 80, kind), { grid, surf, N } = m, kinds = new Set(m.props.map(p => p[0])); assert.equal(m.kind, kind); cards++;
    const { posts, ...open } = m, got = unpackMap(JSON.parse(JSON.stringify({ k: 'i', me: 1, names: [], facs: [], ...packMap(m) }))); // карта, какой её получает гость
    assert.deepEqual(got, JSON.parse(JSON.stringify(open), (k, v) => k === 'grid' ? grid : k === 'surf' ? surf : v), 'гость получает всю карту'); assert.deepEqual(links(got), links(m), 'заезды у гостя те же');
    mirrored(m, grid, 'карта симметрична'); if (kind !== 'sea') mirrored(m, surf, 'покрытие симметрично');
    for (const t of ['tribune', 'marketgate']) assert(m.props.filter(p => p[0] === t).length < 2, `стадион и рынок на карте одни: ${t}, карта ${seed}, ${kind}`);
    for (const [t, l, n] of [['marketgate', ['stall', 'container'], 13], ['grave', ['grave', 'cross', 'bare'], 16]]) for (const p of m.posts) if (p.lot && (t === 'grave' ? p.say === 'grave' : p.k === 'gadalka')) { const [x, y, w, h] = p.lot, k = m.props.filter(q => l.includes(q[0]) && q[1] >= x && q[2] >= y && q[1] < x + w && q[2] < y + h).length; assert(k >= n, `место построено целиком: ${t}, ${k}, карта ${seed}, ${kind}`); }
    { const own = m.posts.filter(p => p.lot), at = (x, y) => own.filter(p => p.lot[0] === x && p.lot[1] === y).map(p => p.k + (p.mix || '') + (p.say || '')).sort().join(); for (const { lot: [x, y, w, h] } of own) { const a = at(x, y), b = at(N - x - w, N - y - h); assert(a && b && a !== b, `напротив стоит другое место с людьми, карта ${seed}, ${kind}`); } }
    for (const k of kinds) seen.add(k); sets.add([...Object.keys(BIG), ...Object.keys(BACK), ...STATUES].filter(k => kinds.has(AS[k] || k)).join());
    for (const k in ONLY) assert(!kinds.has(k) || ONLY[k].includes(kind), `${k} не бывает на карте вида ${kind}`);
    for (const p of m.posts) { assert((p.mix || [p.k]).every(k => DEF[k] && NPC.back[k] && TALK[k])); assert(p.route || p.spots.length); }
    assert(!(m.rails.length && m.tram), 'поезд и трамвай не пересекаются');
    { // вокруг жилых домов нет ничего, кроме тротуара (бывает ещё угол соседнего дома во дворе и машина на обочине): дом можно обойти; снаряды стоят на песке, и край площадки свободен
      for (const [t, x, y, w, h] of m.props) if (LIVING.has(t)) { homes++; for (let j = y - 1; j <= y + h; j++) for (let i = x - 1; i <= x + w; i++) if (!m.props.some(q => (LIVING.has(q[0]) || q[0] === 'car') && i >= q[1] && j >= q[2] && i < q[1] + q[3] && j < q[2] + q[4])) assert(!solid(grid[j * N + i]), `вокруг дома можно пройти: ${t}, карта ${seed}, ${kind}`); }
      const toys = m.props.filter(p => p[0] === 'horse'); if (toys.length) yards++; for (const p of toys) assert.equal(surf[p[2] * N + p[1]], 4);
    }
    if (kind === 'prom') assert(m.rails.length === 2 && m.gates.length >= 4, 'на промзоне поезд есть всегда, карта ' + seed);
    if (kind === 'prom') assert(kinds.has('factory') || kinds.has('boiler') || kinds.has('tank'));
    assert.equal(!!m.sea, kind === 'sea'); if (kind !== 'winter') assert.equal(m.water.length > 0, kind === 'river');
    for (const r of m.roads) { // мосты прямые: над водой дорога почти не гнётся и пересекает речку поперёк
      const dir = (l, i) => { const a = l[Math.max(0, i - 2)], b = l[Math.min(l.length - 1, i + 2)]; return Math.atan2(b[1] - a[1], b[0] - a[0]); }, turn = (a, b) => Math.abs(Math.atan2(Math.sin(a - b), Math.cos(a - b))); let first = null;
      r.forEach(([x, y], i) => {
        const [d, l, k] = m.water.flatMap(l => l.map((q, k) => [Math.hypot(q[0] - x, q[1] - y) - q[2], l, k])).reduce((a, b) => b[0] < a[0] ? b : a, [9]); if (d > 1.5) { first = null; return; }
        first ??= dir(r, i); assert(turn(first, dir(r, i)) < .45, `мост не изгибается, ${kind}, карта ${seed}`); assert(Math.abs(Math.sin(dir(r, i) - dir(l, k))) > .8, `мост идёт поперёк речки, ${kind}, карта ${seed}`);
      });
    }
    if (m.sea) { // море с одной стороны, ходить там нельзя; песок и зонтики только у моря, дороги к нему не выходят
      const uv = seaAxes(m.sea, N); let sand = 0;
      for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) { const [u, t] = uv(x + .5, y + .5), c = surf[y * N + x]; if (u < coast(m.sea, t)) assert(solid(grid[y * N + x]), 'в море не ходят'); if (u < BEACH) assert(c !== 9, 'дорога не ведёт в море'); if (c === 14) { sand++; assert(u < BEACH); } }
      assert(sand > N * 4); const l = m.props.filter(p => p[0] === 'umbrella'); assert(l.length > 5, 'зонтики есть, карта ' + seed); for (const p of l) assert(uv(p[1] + .5, p[2] + .5)[0] < BEACH);
      sides.add(m.sea.side);
    }
    { // лес с одной стороны, не там, где море и не напротив него; в полосе есть сосны, а у зеркального края на их месте другие деревья
      assert(m.wood && m.wood.side !== m.sea?.side && (!m.sea || (m.wood.side === 't') !== (m.sea.side === 't'))); groves.add(m.wood.side);
      const uv = seaAxes(m.wood, N), l = m.props.filter(p => ['sosna', 'el', 'bereza'].includes(p[0]) && surf[p[2] * N + p[1]] !== WOOD_SURF); assert(l.length >= 5, `лес есть, карта ${seed}: ${l.length}`);
      for (const p of l) { assert(uv(p[1] + .5, p[2] + .5)[0] < EDGE, 'сосны только у лесного края'); assert.equal(grid[p[2] * N + p[1]], 1); }
      const les = m.posts.filter(p => p.k === 'lesnik'); assert(les.length === 0 || les.length === 2); if (les.length) parks++; for (const p of les) { assert(p.trees.length > 5); for (const [x, y] of p.trees) assert.equal(grid[(y | 0) * N + (x | 0)], 3, 'сквозь лесопарк можно ходить'); }
    }
    if (kind === 'river') { // между игроками вода: без мостов не пройти, пешеходных мостов два
      assert(surf.includes(10) && grid.includes(2)); const dry = grid.slice(), q = [], start = m.starts.map(([x, y]) => (y + 1) * N + x + 1);
      for (let i = 0; i < N * N; i++) if (surf[i] === 10) dry[i] = 2;
      const reach = g => { const s = new Set([start[0]]); q.push(start[0]); while (q.length) { const c = q.pop(); for (const d of [1, -1, N, -N]) if (!solid(g[c + d]) && !s.has(c + d)) { s.add(c + d); q.push(c + d); } } return s; };
      assert(reach(grid).has(start[1])); const a = reach(dry); assert(a.has(start[1]), 'по дороге через реку тоже можно, карта ' + seed);
    }
    for (const [t, x, y, w, h, rot] of m.props) if (t === 'avrora') for (let u = -4; u <= 4; u += .5) assert.equal(grid[Math.floor(y + h / 2 - Math.sin(rot * Math.PI / 2) * u) * N + Math.floor(x + w / 2 + Math.cos(rot * Math.PI / 2) * u)], 2, '«Аврора» на воде, карта ' + seed);
    for (const p of m.props) if (p[0] === 'avrora') for (const q of m.props) if (q[0] === 'razvod') assert(Math.hypot(p[1] + 4 - q[1] - 1.5, p[2] + 4 - q[2] - 1.5) > 5.4, '«Аврора» не задевает разводной мост, карта ' + seed);
    const half = m.props.filter(p => p[0] === 'razvod'); assert(kind === 'river' || !half.length, 'разводной мост бывает только на речке'); assert(half.length % 4 === 0, 'у разводного моста две половины, и у зеркального тоже'); lifts += half.length / 4;
    for (const [, x, y, , , r] of half) { const [i, j] = [[1, 3], [3, 1], [1, -1], [-1, 1]][r % 4]; assert([-1, 0, 1].some(k => grid[(y + j + (i === 1 ? 0 : k)) * N + x + i + (i === 1 ? k : 0)] === 2), 'крыло моста поднято над водой, карта ' + seed); }
    const d = m.posts.find(p => p.k === 'ded'); if (d) for (const [x, y] of d.route) assert(!solid(grid[(y | 0) * N + (x | 0)]), 'деду ничего не мешает, карта ' + seed);
  }
  assert.equal(groves.size, 3, 'лес бывает с трёх сторон'); assert(parks > 150, 'лесопарк почти на каждой карте: ' + parks);
  assert(homes > 180 && yards > cards / 2, `жилые дома и площадки есть: ${homes}, ${yards} из ${cards}`);
  assert.equal(sides.size, 3, 'море бывает слева, справа и впереди');
  for (const k of ['lounger', 'palm', 'boat', 'rescue', 'cabin', 'icecream', ...Object.keys({ ...BIG, ...BACK }).map(k => AS[k] || k), ...STATUES, 'chizhik', ...HOMES, 'svechka', 'barak', 'crossing', 'shell']) assert(seen.has(k), k + ' встречается');
  let graves = 0; for (let seed = 1; seed <= 40; seed++) { // с кладбища можно выйти в обе стороны
    const m = genMap(seed), l = m.posts.filter(p => p.say === 'grave'); if (!l.length) continue;
    const p = new Sim({ ...m, posts: [], tram: null }).path, to = p.nearestFree(m.starts[0][0] + 1.5, m.starts[0][1] + 3.5);
    for (const { box: [x, y] } of l) for (const row of [y - 1, y + 8]) for (const i of [4, 5]) {
      graves++; const out = row < y ? row - 1 : row + 1; assert(p.free(x + i + .5, row + .5) && p.free(x + i + .5, out + .5), `ворота кладбища закрыты: ${seed}`);
      const q = p.find(x + i + .5, out + .5, to[0] | 0, to[1] | 0, to[0] | 0, to[1] | 0, 0).at(-1); assert(q && Math.hypot(q[0] - to[0], q[1] - to[1]) < 1.5, `от ворот кладбища есть дорога: ${seed}`);
    }
  }
  assert(graves > 0, 'кладбища бывают'); assert(lifts > 4 && lifts < 30, 'разводной мост бывает, но не всегда: ' + lifts);
  console.log('разных наборов приметных мест:', sets.size, 'из', 30 * Object.keys(KINDS).length); assert(sets.size > 140);
}
if (part('map'))
// карта: равные условия, далёкие свалки, всё обязательное на месте, повторов нет
{
  for (const { N } of SIZES.slice(1)) for (let seed = 1; seed <= 60; seed++) { // большие карты
    const m = genMap(seed, N), p = new Sim(m).path; assert.equal(m.N, N); assert(m.posts.some(p => p.k === 'granny'), 'бабка есть'); assert(m.res.length >= 8);
    mirrored(m, m.grid, 'карта симметрична');
    for (const [x, y] of m.starts) for (const r of m.res) { const q = p.find(...p.nearestFree(x + 1.5, y + 3.5), r[0] + 2, r[1] + 2, r[0] + 2, r[1] + 2, 0).at(-1); assert(q && Math.hypot(q[0] - r[0] - 2, q[1] - r[1] - 2) < 1.5, `до свалки можно дойти, карта ${seed}, ${N}`); }
  }
  { // карта плотная: людей хватает, но у каждой ничьей свалки есть место под базу
    let folk = 0; const cards = 60;
    for (let seed = 1; seed <= cards; seed++) {
      const m = genMap(seed * 17 + 3); for (const p of m.posts) folk += p.n / cards;
      for (const [x, y] of m.res.slice(2)) {
        let ok = false; for (let j = y - 5; j < y + 7 && !ok; j++) for (let i = x - 5; i < x + 7 && !ok; i++) ok = Math.hypot(i - x - .5, j - y - .5) < 5.6 && canPlace('gop_base', i, j, m.N, m.grid, (a, b) => a >= x && b >= y && a < x + 4 && b < y + 4);
        assert(ok, `у свалки есть место под базу, карта ${seed * 17 + 3}`);
      }
    }
    // вторая база целиком: хотя бы у одной ничьей свалки встают главное здание, казарма и ларёк
    for (const { N } of SIZES) for (let seed = 1; seed <= 25; seed++) {
      const m = genMap(seed * 13, N), gap = (a, b) => a[0] > b[0] + b[2] || b[0] > a[0] + a[2] || a[1] > b[1] + b[2] || b[1] > a[1] + a[2];
      assert(m.res.slice(2).some(([x, y]) => {
        const spots = t => { const z = DEF[t].size, l = []; for (let j = y - 1 - z; j <= y + 5; j++) for (let i = x - 1 - z; i <= x + 5; i++) if (canPlace(t, i, j, N, m.grid, (a, b) => a >= x && b >= y && a < x + 4 && b < y + 4)) l.push([i, j, z]); return l; };
        const army = spots('gop_army'), eco = spots('gop_eco'); return spots('gop_base').some(p => army.some(q => gap(p, q) && eco.some(o => gap(o, p) && gap(o, q))));
      }), `есть место под вторую базу, ${N}, карта ${seed * 13}`);
    }
    console.log('местных на маленькой карте в среднем:', folk.toFixed(1)); assert(folk > 30, 'маленькая карта не пустая');
  }
  const looks = new Set(), often = {}, trams = [0, 0, 0];
  for (let seed = 1; seed <= 300; seed++) {
    const m = genMap(seed), { grid, N, res, starts } = m, has = t => m.props.some(p => p[0] === t);
    mirrored(m, grid, 'карта симметрична');
    const path = new Sim(m).path, walk = (o, r) => { let [x, y] = path.nearestFree(starts[o][0] + 1.5, starts[o][1] + 3.5), d = 0; for (const [a, b] of path.find(x, y, r[0] + 2, r[1] + 2, r[0] + 2, r[1] + 2, 0)) { d += Math.hypot(a - x, b - y); x = a; y = b; } assert(Math.hypot(x - r[0] - 2, y - r[1] - 2) < 1.5, 'до свалки можно дойти'); return d; };
    assert(res.length >= 6);
    res.forEach((r, i) => {
      const a = walk(0, r), b = walk(1, r), lo = Math.min(a, b);
      if (i < 2) assert(lo < 14 && r[2] === DUMP.home, 'домашняя свалка рядом'); else assert(lo > 16, `ничья свалка далеко: ${lo}, карта ${seed}`);
    });
    assert(m.posts.some(p => p.k === 'granny'), 'бабка есть на карте ' + seed);
    for (const t of ['bare', 'lamp', 'dacha']) assert(has(t), `${t} есть на карте ${seed}`); assert(STATUES.some(has), 'памятник есть на карте ' + seed);
    for (const [w, l] of Object.entries(MONU)) for (const p of m.props) if (l[p[0]]) assert(p[3] === +w && p[4] === +w, 'постамент по размеру: ' + p[0]);
    for (const t of ['school', 'church', 'panel', 'dacha', 'digger', ...Object.keys(BACK), ...STATUES]) if (has(t)) often[t] = (often[t] || 0) + 1;
    trams[m.tram?.n || 0]++;
    // рельсы: замкнуты, зеркальны, ничем не загорожены, далеко от баз
    if (m.tram) { const p = m.tram.pts, h = p.length / 2; assert(m.tram.stops.length >= 1);
    p.forEach(([x, y], i) => { assert(Math.abs(p[(i + h) % (h * 2)][0] - N + x) < .02 && Math.abs(p[(i + h) % (h * 2)][1] - N + y) < .02); assert(Math.hypot(p[(i + 1) % (h * 2)][0] - x, p[(i + 1) % (h * 2)][1] - y) < .56); assert.equal(grid[(y | 0) * N + (x | 0)], 3, 'рельсы свободны, карта ' + seed); for (const [a, b] of starts) assert(Math.hypot(a + 1.5 - x, b + 1.5 - y) > 13); }); }
    looks.add(grid.join(''));
  }
  assert.equal(looks.size, 300, 'карты не повторяются');
  console.log('есть на картах, из 300:', often, 'трамваев 0/1/2:', trams.join('/'));
  for (const t of ['school', 'church', 'panel', 'dacha', 'digger', ...Object.keys(BACK), ...STATUES]) assert(often[t] > (BACK[t] || STATUES.includes(t) ? 3 : 30) && (t === 'panel' || t === 'dacha' || often[t] < 300), t + ' бывает, но не всегда');
  assert(trams.every(n => n > 30));
}
if (part('game')) {
// характер фракций: алкоголики дешевле, быстрее и слабее готов, готы — гопников
for (const r of ['melee', 'ranged']) for (const k of ['hp', 'dmg', 'cost', 'time']) { const [a, g, p] = ['alco', 'goth', 'gop'].map(f => DEF[`${f}_${r}`][k]); assert(a <= g && g < p, `${r} ${k}: ${a} ${g} ${p}`); }
// старт: двое рабочих сразу идут на свалку, денег ещё на двоих, новички идут туда же
for (const f of FACS) for (const seed of [7, 8, 9]) {
  const s = new Game(genMap(seed), [f, f]), home = mine(s, 0, 'base')[0];
  for (const o of [0, 1]) { const ws = mine(s, o, 'worker'); assert.equal([...s.all('unit')].filter(u => u.o === o).length, 2); assert(ws.length === 2 && ws.every(u => u.ord?.t === mine(s, o, 'base')[0].rally.f), 'рабочие сразу при деле'); }
  for (let i = 0; i < 3; i++) s.command(0, { c: 'train', t: home.id, u: `${f}_worker` });
  assert.equal(home.q.length, 2); assert.equal(s.food[0], 0);
  run(s, 60); assert.equal(mine(s, 0, 'worker').length, 4); assert.equal(mine(s, 1, 'worker').length, 2); assert(s.food[0] >= 100 && s.food[1] >= 150, 'рабочие приносят добычу: ' + s.food);
}
// несколько выделенных зданий: по одному в каждое, а если денег мало — туда, где очередь короче
{
  const s = new Sim(arena()), h = mine(s, 0, 'base')[0], c = DEF.gop_worker.cost, add = (x, y) => s.finish(s.addPlace('gop_base', 0, h.x + x, h.y + y)), a = add(8, 0), b = add(0, 8), all = [h, a, b], ts = ids(all), go = l => s.command(0, { c: 'train', ts: l, u: 'gop_worker' }), len = () => all.map(e => e.q.length);
  s.food[0] = c * 3; go(ts); assert.deepEqual(len(), [1, 1, 1]); assert.equal(s.food[0], 0);
  s.food[0] = c; go([h.id]); s.food[0] = c * 2 + 5; go(ts); assert.deepEqual(len(), [2, 2, 2]); assert.equal(s.food[0], 5);
  h.q.push('gop_worker'); a.q.push('gop_worker'); s.food[0] = c; go(ts); assert.deepEqual(len(), [3, 3, 3], 'где короче');
  s.food[0] = 1e4; for (let i = 0; i < 9; i++) go([...ts, ...ts]); assert.deepEqual(len(), [QUEUE_MAX, QUEUE_MAX, QUEUE_MAX]); assert.equal(s.food[0], 1e4 - c * 6);
  s.food[1] = 1e4; s.command(1, { c: 'train', ts, u: 'gop_worker' }); s.command(1, { c: 'train', ts: [null, {}, 1e9], u: 'gop_worker' }); assert.equal(s.food[1], 1e4, 'чужими не командует');
}
// точка сбора на своём здании: рабочие сразу собирают или достраивают, бойцы встают вокруг стен
for (const f of FACS) {
  const s = new Sim(arena(), [f, f]), h = mine(s, 0, 'base')[0], put = (r, x, y, prog = 1) => { const b = s.addPlace(`${f}_${r}`, 0, x, y); if (prog) s.finish(b); return b; };
  const e = put('eco', 38, 38), a = put('army', 46, 38), rally = (b, t) => s.command(0, { c: 'rally', t: b.id, x: t.cx, y: t.cy, f: t.id }), hireAt = (b, r) => { b.q.push(`${f}_${r}`); b.tp = 1e3; s.step(); return [...s.all('unit')].at(-1); };
  rally(h, e); const w = [1, 2, 3, 4].map(() => hireAt(h, 'worker')); assert(w.every(u => u.ord?.k === 'gather' && u.ord.t === e.id), 'рабочие идут к ларьку'); const had = s.food[0]; run(s, 60); assert(s.food[0] > had + INCOME.give * 2, 'и носят из него');
  rally(a, e); const us = Array.from({ length: 10 }, (_, i) => hireAt(a, i % 2 ? 'melee' : 'ranged')); run(s, 15);
  for (const u of us) { const d = s.distPlace(u, e); assert(d > 0 && d < 3, 'стоит у стен: ' + d); assert(!u.ord); }
  assert(us.some(u => u.x < e.x) && us.some(u => u.x > e.x + 3) && us.some(u => u.y < e.y), 'вокруг, а не кучей');
  assert(us.every(u => us.every(v => u === v || Math.hypot(u.x - v.x, u.y - v.y) > .7)), 'с промежутками');
  const n = put('eco', 38, 48, 0); rally(h, n); const v = hireAt(h, 'worker'); assert.equal(v.ord?.k, 'build'); run(s, 30); assert(n.prog >= 1 && v.ord?.t === n.id && v.ord.k === 'gather', 'достроил и собирает');
  s.remove(e); const late = hireAt(a, 'melee'); assert.equal(late.ord?.k, 'move', 'здания уже нет — идёт к флажку');
  const foe = mine(s, 1, 'base')[0]; rally(h, foe); assert.equal(h.rally.f, 0, 'чужое здание — просто точка');
}
// рабочий без дела сам идёт за добычей; куда послали — там немного ждёт; без базы стоит молча; к дальним свалкам не ходит
{
  const s = new Sim({ ...genMap(5), posts: [], tram: null }), home = mine(s, 0, 'base')[0], u = s.spawn('gop_worker', home), d0 = home.rally.f;
  run(s, 2); assert.equal(u.ord?.t, d0, 'пошёл на домашнюю свалку'); run(s, 40); assert(s.food[0] > 100, 'и носит добычу');
  s.command(0, { c: 'stop', ids: [u.id] }); run(s, 4); assert(!u.ord, 'после «стоп» ждёт'); run(s, 2); assert.equal(u.ord?.k, 'gather');
  const [x, y] = s.path.nearestFree(home.cx + 6, home.cy + 1); s.command(0, { c: 'move', ids: [u.id], x, y }); for (let i = 0; i < 400 && u.ord; i++) s.step();
  run(s, 4); assert(!u.ord && Math.hypot(u.x - x, u.y - y) < 1, 'куда послали, там и ждёт'); run(s, 2); assert.equal(u.ord?.k, 'gather');
  s.remove(s.ents.get(d0)); run(s, 6); assert(!u.ord, 'на дальнюю свалку сам не идёт');
  u.carry = 5; s.remove(home); s.events.length = 0; run(s, 10); assert(!u.ord && !s.events.length, 'без базы стоит молча');
}
// очередь строек: сначала первая, потом вторая; «помочь» — сначала эта; отменённую пропускают; «стоп» стирает очередь
{
  const start = () => { const s = new Sim({ ...genMap(5), posts: [], tram: null }), home = mine(s, 0, 'base')[0]; hire(s, 2); s.food[0] = 5000; return { s, home, ws: mine(s, 0, 'worker'), put: () => spot(s, 'gop_army', 0, home) }; };
  { const { s, ws, put } = start(), a = put(), b = put(), c = put(); assert(a !== b && b !== c);
    while (a.prog < 1 && s.tick < 4000) { s.step(); assert(!b.prog && !c.prog, 'вторая ждёт первую'); } assert.equal(a.prog, 1);
    while (b.prog < 1 && s.tick < 8000) { s.step(); assert(!c.prog, 'третья ждёт вторую'); } assert.equal(b.prog, 1);
    run(s, 60); assert.equal(c.prog, 1); assert(ws.every(u => u.ord?.k === 'gather'), 'после строек снова за добычей'); }
  { const { s, ws, put } = start(), a = put(), b = put(); run(s, 3); s.command(0, { c: 'help', t: b.id, ids: ids(ws) }); const was = a.prog; while (b.prog < 1 && s.tick < 4000) s.step(); assert.equal(b.prog, 1); assert(a.prog - was < .01, 'сначала та, куда позвали'); run(s, 60); assert.equal(a.prog, 1, 'потом первая'); }
  { const { s, put } = start(), a = put(), b = put(), c = put(); s.command(0, { c: 'cancel', t: b.id }); s.command(0, { c: 'cancel', t: a.id }); run(s, 60); assert.equal(c.prog, 1, 'отменённые пропустили'); }
  { const { s, ws, put } = start(), a = put(), b = put(); s.command(0, { c: 'stop', ids: ids(ws) }); run(s, 60); assert(a.prog < 1 && !b.prog, 'после «стоп» не строят'); }
}
// экономика и стройка у каждой фракции
for (const f of FACS) {
  const s = new Sim(genMap(5), [f, f]); hire(s, 4);
  run(s, 60); assert(s.food[0] > 200 && s.food[1] > 200, 'стартовые рабочие носят добычу: ' + s.food);
  for (const o of [0, 1]) {
    const home = mine(s, o, 'base')[0]; s.food[o] = 1000;
    const eco = spot(s, `${f}_eco`, o, home); assert(eco); assert.equal(s.food[o], 1000 - DEF[`${f}_eco`].cost);
    s.command(o, { c: 'help', t: eco.id, ids: ids(mine(s, o, 'worker')) });
    for (let i = 0; i < 400 && eco.prog < .6; i++) s.step();
    const bs = mine(s, o, 'worker').filter(u => u.st === 3);
    assert(bs.length > 1 && bs.every((u, i) => bs.every((w, j) => i === j || Math.hypot(u.x - w.x, u.y - w.y) > .7)), 'строители не стоят друг в друге');
    run(s, 25); assert.equal(eco.prog, 1);
    const f0 = s.food[o]; run(s, 40); assert(s.food[o] > f0 + 40, 'добыча у ларька идёт');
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
// ларёк сам приносит добычу, без рабочих; недостроенный — нет
{
  const s = new Sim({ ...genMap(5), posts: [], tram: null }), home = mine(s, 1, 'base')[0]; hire(s, 1); s.food[1] = 1000;
  const eco = spot(s, 'goth_eco', 1, home); for (const u of [...s.all('unit')]) s.remove(u);
  const f0 = s.food[1]; run(s, INCOME.every + 1); assert.equal(s.food[1], f0);
  s.finish(eco); run(s, INCOME.every * 3 + 1); assert.equal(s.food[1], f0 + INCOME.give * 3); assert.equal(DUMP.home, 1250);
}
// сдаться: партия кончается сразу, снимок говорит, кто сдался
{
  const s = new Sim(genMap(5)); assert.equal(s.snapshot().g, -1);
  s.command(1, { c: 'surrender' }); assert.equal(s.over, 0); assert.equal(s.snapshot().g, 1);
  s.command(0, { c: 'surrender' }); assert.equal(s.over, 0); assert.equal(s.gaveUp, 1);
}
// дошик: один на карте, путь до него примерно равный, новый через 3 минуты и в другом месте
{
  const walk = (s, o, b) => { const p = s.map.starts[o]; let [x, y] = s.path.nearestFree(p[0] + 1.5, p[1] + 3.5), d = 0; for (const q of s.path.find(x, y, b.x | 0, b.y | 0, b.x | 0, b.y | 0, 0)) { d += Math.hypot(q[0] - x, q[1] - y); [x, y] = q; } assert(Math.hypot(x - b.x, y - b.y) < .1); return d; };
  for (let seed = 1; seed <= 40; seed++) {
    const m = genMap(seed), s = new Sim({ ...m, posts: m.posts.filter(p => p.k !== 'gadalka') }), list = () => [...s.all('bonus')], home = mine(s, 0, 'base')[0];
    const wait = () => { for (let k = 0; k < 180 && !list().length; k++) run(s, 1); }; // место ищут наугад раз в секунду, а на речке подходящих мест бывает мало
    run(s, BONUS.first - 1); assert.equal(list().length, 0);
    run(s, 4); wait(); assert.equal(list().length, 1, 'место нашлось, карта ' + seed);
    run(s, BONUS.every + 20); assert.equal(list().length, 1, 'пока не забрали, второго нет');
    const b = list()[0], l = [walk(s, 0, b), walk(s, 1, b)]; assert(Math.min(...l) / Math.max(...l) >= BONUS.fair - .001 && Math.min(...l) > 14);
    const u = s.spawn('goth_worker', home); [u.x, u.y] = [b.x, b.y]; s.step();
    assert.equal(list().length, 0); assert.deepEqual(s.food, [100 + BONUS.give, 100]);
    s.remove(u); run(s, BONUS.every - 1); assert.equal(list().length, 0, 'раньше трёх минут нового нет');
    run(s, 4); wait(); const n = list()[0]; assert(n, 'новый появился'); assert(Math.hypot(n.x - b.x, n.y - b.y) >= 14, 'в другом месте');
  }
}
}
if (part('local')) {
// местные: стоят поровну, базы не трогают, со своих мест не уходят, от полиции можно убежать
{
  const n = { cop: [], builder: [], granny: [], priest: [] };
  for (let seed = 1; seed <= 25; seed++) {
    const m = genMap(seed), s = new Sim(m), all = [...s.all('unit')], by = k => all.filter(u => u.type === k);
    for (const k in n) n[k].push(by(k).length);
    assert.equal(by('cop').length, 4); 
    assert.equal(by('builder').length, m.posts.filter(p => p.k === 'builder').length * 2);
    assert.equal(by('priest').length, m.props.filter(p => p[0] === 'church').length, 'у каждой церкви поп');
    const from = by('cop').map(u => [u.x, u.y]), far = by('cop').map(() => 0);
    hire(s, 2);
    for (let i = 0; i < 1200; i++) {
      s.step(); by('cop').forEach((u, j) => { far[j] = Math.max(far[j], Math.hypot(u.x - from[j][0], u.y - from[j][1])); });
      if (i % 20 === 0) for (const u of by('builder')) { const [x, y, w, h] = u.post.zone; assert(u.x > x - .5 && u.y > y - .5 && u.x < x + w + .5 && u.y < y + h + .5, 'рабочий ушёл со стройки, карта ' + seed); }
    }
    assert(far.every((d, j) => d > 8 || !s.ents.has(by('cop')[j].id)), /* кого сбил трамвай, не считаем */ `патруль ходит, карта ${seed}: ${far}`);
    assert.equal(mine(s, 0, 'worker').length + mine(s, 1, 'worker').length, 4, 'у домашней свалки спокойно, карта ' + seed);
  }
  console.log('местных на карте:', Object.entries(n).map(([k, l]) => `${k} ${Math.min(...l)}–${Math.max(...l)}`).join(', '));
  for (const k of ['cop', 'builder', 'granny', 'priest']) {
    let s, u; for (let seed = 1; !u; seed++) { s = new Sim({ ...genMap(seed), tram: null }); u = [...s.all('unit')].find(e => e.type === k && !e.post.say && s.map.starts.every(([x, y]) => Math.hypot(x - e.x, y - e.y) > 16)); }
    const home = mine(s, 0, 'base')[0], v = s.spawn('gop_worker', home);
    [v.x, v.y] = s.path.nearestFree(u.x + .6, u.y); v.path = null; run(s, 3); assert(v.hp < 70, k + ' нападает'); s.snapshot();
    assert(s.fx.some(f => f[1] === 'w' && TALK[k].fight.includes(WORDS[f[3]])), k + ' кричит в драке');
    if (k === 'priest') { // бьёт издалека: отводим цель на 5 клеток, он стреляет, не подходя вплотную
      const goes = q => { const l = s.path.find(...q, home.cx | 0, home.cy + 3 | 0, home.cx | 0, home.cy + 3 | 0, 0).at(-1); return !!l && Math.hypot(l[0] - home.cx, l[1] - home.cy - 3) < 3; }; // не за глухой оградой
      const p = [...Array(24)].map((_, i) => [u.x + Math.cos(i / 24 * 6.28) * 5, u.y + Math.sin(i / 24 * 6.28) * 5]).find(q => s.path.free(...q) && Math.hypot(q[0] - u.post.at[0], q[1] - u.post.at[1]) < 9 && goes(q)); assert(p);
      [v.x, v.y] = p; v.hp = 70; v.ord = v.path = null; v.stun = s.tick + 100; s.fx = []; run(s, 3); assert(v.hp < 70); assert(s.fx.some(f => f[1] === 's' && f[3] === u.id)); assert(Math.hypot(p[0] - u.x, p[1] - u.y) > 3, 'поп не подходит'); // от места, где стояла цель: сама она может пойти на него
    }
    s.command(0, { c: 'attack', ids: [v.id], t: u.id }); assert.equal(v.ord.k, 'attack', 'местных можно бить');
    v.hp = 1e4; s.command(0, { c: 'move', ids: [v.id], x: home.cx, y: home.cy + 3 }); run(s, 40);
    const hp = v.hp; run(s, 5); assert.equal(v.hp, hp, 'отстали: ' + k); assert(u.ord?.k !== 'attack');
  }
}
// местные разговаривают: напарники договаривают диалоги по очереди, все реплики из своего списка
for (const k of ['cop', 'builder', 'priest']) {
  let s; for (let seed = 1; !s; seed++) { const m = genMap(seed); if (m.posts.some(p => p.k === k)) s = new Sim({ ...m, posts: [m.posts.find(p => p.k === k)], tram: null }); }
  const who = new Map([...s.all('unit')].map(u => [u.id, u.type])), said = [], own = new Set([...TALK[k].calm, ...TALK[k].fight].flat());
  for (let i = 0; i < 20 * 600; i++) { s.step(); for (const f of s.fx.splice(0)) if (f[1] === 'w') { assert.equal(who.get(f[2]), k); assert(own.has(WORDS[f[3]])); said.push([f[2], WORDS[f[3]]]); } }
  const full = TALK[k].calm.filter(l => typeof l !== 'string' && said.some((_, i) => l.every((t, j) => said[i + j]?.[1] === t && (!j || k === 'priest' || said[i + j][0] !== said[i + j - 1][0]))));
  console.log(`${k}: реплик за 10 минут ${said.length}, разных разговоров ${full.length}`); assert(said.length > 30 && full.length > 1);
}
// трамвай: ездит по всему кольцу, стоит на остановках, давит стоящих, рабочие с добычей его пропускают
{
  const maps = []; for (let k = 1; maps.length < 20; k++) { const m = genMap(k); if (m.tram?.n === 1 + maps.length % 2) maps.push({ ...m, posts: [] }); }
  const s = new Sim(maps[1]), t = s.tram, seen = new Set(), home = mine(s, 0, 'base')[0]; let holds = 0;
  for (let i = 0; i < 1600; i++) { const h = t.hold; s.step(); if (t.hold > h) holds++; seen.add(Math.floor(t.s / t.L * 20)); }
  assert.equal(seen.size, 20); assert(holds >= t.stops.length);
  const stand = s.spawn('gop_melee', home), safe = s.spawn('gop_melee', home), p = t.pts[(Math.floor(t.s / t.L * t.pts.length) + 60) % t.pts.length];
  [stand.x, stand.y] = p; safe.x = home.cx; safe.y = home.cy + 3; run(s, 40);
  assert(!s.ents.has(stand.id), 'на рельсах сбивает'); assert(s.ents.has(safe.id)); assert(s.events.some(e => /трамвай/.test(e[1])));
  // рабочие ходят через рельсы к дальним свалкам
  let dead = 0, trips = 0, all = 0;
  for (const m of maps) {
    const q = new Sim(m), b = mine(q, 0, 'base')[0], far = [...q.all('resource')].slice(2);
    for (let i = 0; i < 12; i++) { const u = q.spawn('gop_worker', b); q.orderGather(u, far[i % far.length].id); all++; }
    const f0 = q.food[0]; run(q, 150); dead += 12 - mine(q, 0, 'worker').length; trips += (q.food[0] - f0) / 10;
  }
  console.log(`трамвай сбил рабочих: ${dead} из ${all} за 2,5 минуты, ходок ${trips}`); assert(dead <= all * .1 && trips > all);
}
// местного бьют издалека, из-за границы участка: отвечает сразу, и напарник вместе с ним, потом оба возвращаются
for (const k of ['builder', 'cop']) {
  let n = 0;
  for (let seed = 1; n < 12; seed++) {
    const s = new Sim({ ...genMap(seed), tram: null }), u = [...s.all('unit')].find(e => e.type === k); if (!u) continue;
    const p = [...Array(24)].map((_, i) => [u.x + Math.cos(i / 24 * 6.28) * 6.3, u.y + Math.sin(i / 24 * 6.28) * 6.3]).find(q => s.path.free(...q) && !s.within(u, { x: q[0], y: q[1] })); if (!p) continue;
    const v = s.addUnit('gop_ranged', 0, ...p), mate = u.post.us.find(m => m !== u); v.hp = 1e5; n++;
    s.command(0, { c: 'attack', ids: [v.id], t: u.id }); while (!s.shots.length && s.tick < 200) s.step();
    assert(s.shots.length); assert.equal(u.hp, DEF[k].hp); assert.equal(u.ord?.t, v.id, k + ' отвечает, пока кирпич ещё летит, карта ' + seed); assert.equal(mate.ord?.t, v.id, 'напарник вступился');
    s.remove(v); run(s, 25); if (u.post.zone) { const [x, y, w, h] = u.post.zone; for (const m of u.post.us) assert(m.x > x - .5 && m.y > y - .5 && m.x < x + w + .5 && m.y < y + h + .5, 'вернулся на стройку, карта ' + seed); }
  }
}
// вместо убитых местных приходят новые: бабки, строители, полиция. Рядом с игроком не появляются
{
  const w = NPC.back; assert(w.granny < w.builder && w.builder < w.cop);
  let m; for (let seed = 1; !m; seed++) { const q = genMap(seed); if (['granny', 'builder', 'cop', 'priest'].every(k => q.posts.some(p => p.k === k))) m = { ...q, posts: q.posts.filter(p => w[p.k] && ['granny', 'builder', 'cop', 'priest'].includes(p.k)), tram: null }; }
  const s = new Sim(m), n = () => { const c = {}; for (const u of s.all('unit')) c[u.type] = (c[u.type] || 0) + 1; return c; }, all = n();
  for (const u of [...s.all('unit')]) s.remove(u); assert.deepEqual(n(), {});
  run(s, w.granny + 2); assert.deepEqual(n(), { granny: all.granny }); run(s, w.builder - w.granny); assert.deepEqual(n(), { granny: all.granny, builder: all.builder });
  run(s, w.cop - w.builder + 5); assert.deepEqual(n(), all, 'вернулись все, и лишних нет');
  const from = [...s.all('unit')].filter(u => u.type === 'cop').map(u => [u, u.x, u.y, 0]); for (let i = 0; i < 40; i++) { run(s, 1); for (const q of from) q[3] = Math.max(q[3], Math.hypot(q[0].x - q[1], q[0].y - q[2])); } assert(from.every(q => q[3] > 2), 'новый патруль ходит: ' + from.map(q => q[3].toFixed(1))); // самое дальнее место: через 40 секунд он мог как раз вернуться
  const g = [...s.all('unit')].find(u => u.type === 'granny'), spot = g.post.spots[0]; for (const u of [...s.all('unit')]) if (u !== g && u.o === LOCAL) { s.remove(u); } s.remove(g); s.lost = s.lost.filter(l => l.u === g);
  const v = s.addUnit('gop_melee', 0, ...s.path.nearestFree(...spot)); run(s, w.granny + 20); assert(!s.ents.has(g.post.us[0].id), 'при игроке не появляется');
  s.remove(v); run(s, 3); assert(s.ents.has(g.post.us[0].id), 'ушёл — появилась');
}
}
// бар (не у самой базы: там местные отстают от людей игрока): пьяный сам не лезет; ударили — из двери выходят четверо друзей, потом уходят обратно; перебили всех — бар долго пуст
if (part('local')) {
  const maps = []; for (let seed = 1; maps.length < 10; seed++) { const m = genMap(seed); if (m.posts.some(p => p.door) && m.posts.every(p => !p.door || m.starts.every(([x, y]) => Math.hypot(x - p.door[0], y - p.door[1]) > NPC.home + 4))) maps.push({ ...m, posts: m.posts.filter(p => p.door), tram: null }); }
  // вокруг бара можно пройти: по три свободные клетки со всех сторон, не считая его же ящиков и катушек
  let bars = 0; for (const [N, n] of [[80, 2], [100, 2], [110, 4]]) for (const kind in KINDS) for (let seed = 1; seed <= 12; seed++) {
    const m = genMap(seed, N, kind, n), own = new Set(m.props.filter(p => p[0] === 'crates' || p[0] === 'spool').map(p => p[1] + ',' + p[2]));
    for (const [t, x, y, w, h] of m.props) if (t === 'pub') { bars++; for (let j = y - 3; j < y + h + 3; j++) for (let i = x - 3; i < x + w + 3; i++) if (i < x || j < y || i >= x + w || j >= y + h) assert(own.has(i + ',' + j) || !solid(m.grid[j * m.N + i]), `у бара тесно: ${kind}, ${N}, карта ${seed}, клетка ${i},${j}`); }
  }
  assert(bars > 150, 'баров мало: ' + bars);
  const pals = s => [...s.all('unit')].filter(u => PUB.crew.includes(u.type)), until = (s, sec, ok) => { for (let i = 0; i < sec * 20 && !ok(); i++) s.step(); return ok(); };
  for (const m of maps) {
    const bars = m.props.filter(p => p[0] === 'pub'); assert.equal(bars.length, 2); assert.equal(m.posts.length, 2, 'пьяный у каждого бара, карта ' + m.seed);
    for (const p of m.posts) { assert(bars.some(b => p.door[0] > b[1] && p.door[0] < b[1] + b[3] && p.door[1] > b[2] + b[4] && p.door[1] < b[2] + b[4] + 1), 'дверь спереди'); assert(!solid(m.grid[(p.door[1] | 0) * m.N + (p.door[0] | 0)]), 'дверь свободна'); }
    const s = new Sim(m), q = s.pubs[0], d = [...s.all('unit')].find(u => u.post.pals === q), v = s.addUnit('gop_worker', 0, ...s.path.nearestFree(d.x + .7, d.y)); v.stun = 1e9;
    run(s, 15); assert.equal(v.hp, DEF.gop_worker.hp, 'пьяный сам не нападает'); assert.equal(pals(s).length, 0);
    v.hp = 1e5; s.hurt(d, 1, v); s.hurt(d, 1, v); assert(s.fx.some(f => f[1] === 'w' && TALK.drunk.call.includes(WORDS[f[3]])), 'зовёт друзей');
    assert(until(s, 5, () => pals(s).length === PUB.crew.length), 'вышли четверо, карта ' + m.seed); run(s, 6); assert.equal(pals(s).length, 4, 'и не больше'); assert(v.hp < 1e5 - 60, 'бьют обидчика');
    const l = pals(s); s.remove(v); s.fx = []; assert(until(s, 60, () => !pals(s).length), 'ушли обратно, карта ' + m.seed); assert(!s.fx.some(f => f[1] === 'x' && l.some(u => u.id === f[2])), 'ушли, а не погибли');
    // отдохнули — выходят снова, даже если пьяного убили одним ударом; перебитые возвращаются не скоро
    run(s, PUB.again + 1); const w = s.addUnit('gop_melee', 0, ...s.path.nearestFree(q.at[0], q.at[1])); w.hp = 1e6; s.hurt(d, 1e4, w); assert(!s.ents.has(d.id));
    assert(until(s, 5, () => pals(s).length === 4)); for (const u of pals(s)) s.hurt(u, 1e4, w); s.remove(w); s.lost.forEach(e => { e.at = 0; }); run(s, 3);
    const n = [...s.all('unit')].find(u => u.post?.pals === q); assert(n, 'новый пьяный пришёл'); const z = s.addUnit('gop_melee', 0, ...s.path.nearestFree(n.x + 1, n.y)); z.stun = 1e9; z.hp = 1e6;
    s.hurt(n, 1, z); run(s, 5); assert.equal(pals(s).length, 0, 'в баре пусто'); run(s, PUB.back); s.hurt(n, 1, z); run(s, 4); assert.equal(pals(s).length, 4, 'бар снова полон'); s.snapshot();
  }
  console.log('бар: проверено карт', maps.length);
}
// втроём и вчетвером: карты складываются на всех видах и размерах, у каждого своя домашняя свалка и своя дальняя, до всего можно дойти
if (part('many')) {
  const D = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]), base = p => [p[0] + 1.5, p[1] + 1.5], heap = r => [r[0] + 2, r[1] + 2];
  let slow = 0; const seats = new Set();
  for (const n of [3, 4]) for (const { N: size } of SIZES) for (const kind in KINDS) for (let seed = 1; seed <= 6; seed++) {
    const N = sideOf(size, n), t0 = performance.now(), m = genMap(seed * 131 + n, N, kind, n), at = `${n} игрока, ${kind}, ${N}, карта ${seed}`; slow = Math.max(slow, performance.now() - t0);
    assert.equal(m.starts.length, n); assert(N > size); if (n === 4) mirrored(m, m.grid, 'карта симметрична');
    for (const p of m.props) assert(MODELS[p[0]]); assert.equal(m.posts.filter(p => p.k === 'cop').length, NPC.patrols[N]);
    const b = m.starts.map(base); for (const p of b) for (const q of b) assert(p === q || D(p, q) > 60, 'базы далеко друг от друга, ' + at); seats.add(b.map(([x, y]) => (x > N / 2 ? 1 : 0) + (y > N / 2 ? 2 : 0)).join(''));
    assert.equal(m.res.filter(r => r[2] === DUMP.home).length, n, 'домашних свалок по числу игроков, ' + at);
    const near = b.map(p => m.res.filter(r => r[2] === DUMP.home && D(p, heap(r)) < 9).length), own = b.map(p => m.res.filter(r => r[2] !== DUMP.home && D(p, heap(r)) < 27.5 && b.every(q => q === p || D(q, heap(r)) > D(p, heap(r)) * 1.5)).map(r => D(p, heap(r))));
    assert(near.every(k => k === 1), 'домашняя свалка у каждого, ' + at); assert(own.every(l => l.length === 1) && Math.max(...own.flat()) - Math.min(...own.flat()) < 3.1, `своя дальняя свалка у каждого на равном расстоянии, ${at}: ${own}`);
    const rich = m.res.filter(r => r[2] === DUMP.center); assert(rich.length === 2 && rich.every(r => { const l = b.map(p => D(p, heap(r))); return Math.min(...l) / Math.max(...l) > .6; }), 'в центре поровну, ' + at);
    if (seed > 2) continue;
    const s = new Game(m, Array(n).fill('gop'), true), p = s.path; assert.equal(s.food.length, n); for (let o = 0; o < n; o++) assert(mine(s, o, 'worker').every(u => u.ord?.t === mine(s, o, 'base')[0].rally.f), 'рабочие при деле');
    for (const [x, y] of m.starts) for (const r of m.res) { const q = p.find(...p.nearestFree(x + 1.5, y + 3.5), r[0] + 2, r[1] + 2, r[0] + 2, r[1] + 2, 0).at(-1); assert(q && D(q, heap(r)) < 1.5, 'до свалки можно дойти, ' + at); }
    if (seed > 1) continue;
    run(s, 40); assert([...s.all('bonus')].length === 1, 'дошик нашёл место, ' + at); assert(s.food.every(f => f > 100), 'все носят добычу, ' + at + ': ' + s.food);
  }
  console.log('карта на 3–4 игроков, самая долгая:', slow.toFixed(0), 'мс, раскладов по углам:', seats.size); assert(seats.size > 12);
  // выбывание: партия идёт, пока не останется один
  const game = (n, names) => new Game({ ...genMap(4, 100, 'day', n), posts: [], tram: null }, Array(n).fill('goth'), true, 2, names), wipe = (s, o) => { for (const e of [...s.all('building')]) if (e.o === o) s.remove(e); s.step(); };
  { const s = game(4, ['Лёха', 'Толик', 'Вова', 'Жора']); s.step(); assert.equal(s.over, -1); wipe(s, 2);
    assert.deepEqual(s.out, [0, 0, 1, 0]); assert.equal(s.over, -1); assert(![...s.ents.values()].some(e => e.o === 2), 'людей выбывшего нет'); assert.equal(s.events.filter(e => /^Вова теряет все здания/.test(e[1])).length, 3);
    const all = s.snapshot().e.length; assert.equal(s.snapFor(2).e.length, all, 'выбывший видит всё'); assert(s.snapFor(0).e.length < all, 'остальные в тумане');
    const n = s.ents.size; s.command(2, { c: 'surrender' }); assert.equal(s.ents.size, n);
    s.command(0, { c: 'surrender' }); assert.equal(s.over, -1); assert.equal(s.out[0], 2); s.knock(0, 3); assert.equal(s.out[0], 2);
    wipe(s, 1); assert.equal(s.over, 3); assert.equal(s.snapshot().g, -1, 'последнего снесли, а не он сдался'); assert.deepEqual(s.snapshot().d, [2, 1, 1, 0]); }
  { const s = game(3); s.knock(1, 3); s.command(0, { c: 'surrender' }); assert.equal(s.over, 2); assert.equal(s.gaveUp, 0); }
  // дома выбывшего исчезают и из памяти, соперники видят и бьют друг друга, а не только первых двух
  { const s = game(4), foe = mine(s, 3, 'base')[0], u = s.addUnit('goth_melee', 2, ...s.path.nearestFree(foe.cx, foe.cy + 3)); s.stepFog(); assert(s.snapFor(2).e.some(q => q[0] === foe.id));
    s.command(2, { c: 'attack', ids: [u.id], t: foe.id }); run(s, 6); assert(foe.hp < DEF.goth_base.hp, 'третий бьёт четвёртого'); s.remove(u); s.stepFog(); assert(s.snapFor(2).e.some(q => q[0] === foe.id), 'дом запомнился');
    s.knock(3, 2); assert(!s.snapFor(2).e.some(q => q[0] === foe.id)); assert.equal(s.snapFor(1).f.filter(Boolean).length, 1, 'чужие запасы не видно'); }
  // командами: союзники сидят рядом, напротив каждого соперник, и это не ломает расстановку углов
  for (const teams of [[0, 1, 0, 1], [0, 0, 1, 1], [1, 0, 0, 1], [0, 1, 0], [0, 1, 1], [0, 0, 1]]) for (let seed = 1; seed <= 12; seed++) {
    const n = teams.length, m = genMap(seed, 100, 'day', n), l = seatAllies(m.starts, 100, teams), far = (a, b) => l[a][0] + l[b][0] === 97 && l[a][1] + l[b][1] === 97;
    assert.deepEqual([...l].sort(), [...m.starts].sort(), 'углы те же'); for (let a = 0; a < n; a++) for (let b = 0; b < a; b++) if (teams[a] === teams[b]) assert(!far(a, b), 'союзники не напротив друг друга');
  }
  const pair = (fog = true, crew = 0) => { const m = { ...genMap(4, 100, 'day', 4), posts: [], tram: null }, t = [0, 1, 0, 1]; m.starts = seatAllies(m.starts, m.N, t); const s = new Game(m, Array(4).fill('goth'), fog, crew, ['Лёха', 'Толик', 'Вова', 'Жора'], t); s.trains = []; s.cars.all = []; return s; };
  { const s = pair(), at = mine(s, 0, 'base')[0], put = (o, d, t = 'goth_melee') => s.addUnit(t, o, ...s.path.nearestFree(at.cx + d, at.cy + 4)), a = put(0, 0), b = put(2, 1), has = (o, e) => s.snapFor(o).e.some(q => q[0] === e.id);
    assert(s.allied(0, 2) && s.allied(1, 3) && !s.allied(0, 1) && !s.allied(4, 0) && s.allied(5, 5));
    s.stepFog(); assert(has(0, mine(s, 2, 'base')[0]) && has(2, a), 'союзника видно в тумане'); assert(!has(0, mine(s, 1, 'base')[0]) && !has(1, a), 'соперника нет');
    const scout = s.addUnit('goth_melee', 2, ...s.path.nearestFree(mine(s, 1, 'base')[0].cx, mine(s, 1, 'base')[0].cy + 4)); s.stepFog(); assert(has(0, mine(s, 1, 'base')[0]), 'видно то, что видит союзник'); s.remove(scout);
    s.command(0, { c: 'attack', ids: [a.id], t: b.id }); assert(!a.ord, 'своих не бьём'); s.command(0, { c: 'move', ids: [b.id], x: 5, y: 5 }); s.command(0, { c: 'train', t: mine(s, 2, 'base')[0].id, u: 'goth_worker' }); assert(!b.ord && !mine(s, 2, 'base')[0].q.length, 'союзником не управляем');
    run(s, 3); assert.equal(a.hp, DEF.goth_melee.hp); assert.equal(b.hp, DEF.goth_melee.hp);
    s.land({ t: 0, x: b.x, y: b.y, u: a, dmg: 30, card: 0 }); assert.equal(b.hp, DEF.goth_melee.hp, '«Башня» союзника не задевает');
    const foe = put(1, 3); foe.ord = null; s.hurt(b, 5, foe); assert.equal(a.ord?.t, foe.id, 'боец заступается за союзника'); assert.equal(s.snapFor(0).f.filter(Boolean).length, 1); }
  // один выбыл, союзник играет: выбывший видит только то же, что он; победа общая
  { const s = pair(); s.knock(0, 2); assert.equal(s.over, -1); assert(!s.snapFor(0).e.some(q => q[2] === 1), 'всю карту выбывшему не показываем'); assert.deepEqual(s.snapFor(0).e.map(q => q[0]).sort(), s.snapFor(2).e.map(q => q[0]).sort());
    s.knock(1, 1); assert.equal(s.over, -1); s.knock(3, 1); assert.equal(s.over, 2); assert(s.allied(s.over, 0)); }
  { const s = pair(); s.knock(1, 1); s.knock(3, 3); assert(s.allied(s.over, 0), 'обе пары живы, пока жив хоть один'); assert(!s.out[0] && !s.out[2]); }
  // целая минута с рабочими: союзники развиваются рядом и не трогают друг друга
  { const s = pair(true, 3); run(s, 60); assert.equal(s.over, -1); assert(s.food.every(f => f > 100)); assert.equal(s.events.filter(e => /напали/.test(e[1])).length, 0); }
}
if (part('police')) {
const clean = (N = 80, ok = () => true) => { for (let seed = 1; ; seed++) { const m = genMap(seed, N); if (ok(m)) return { ...m, tram: null }; } };
const cops = s => [...s.all('unit')].filter(u => u.type === 'cop'), gone = s => cops(s).every(u => !u.post.call);
// на больших картах патрулей больше, всем игрокам поровну; памятники не стоят на дороге
for (const { N } of SIZES) for (let seed = 1; seed <= 25; seed++) {
  const m = genMap(seed, N), l = m.posts.filter(p => p.k === 'cop'); assert.equal(l.length, NPC.patrols[N]);
  l.forEach((p, i) => { if (i % 2) p.route.forEach(([x, y], j) => assert(Math.hypot(N - x - l[i - 1].route[j][0], N - y - l[i - 1].route[j][1]) < .01, 'патрули зеркальны')); });
  for (const [t, x, y, w, h] of m.props) if (STATUES.includes(t)) for (let j = y - 2; j < y + h + 2; j++) for (let i = x - 2; i < x + w + 2; i++) assert(m.surf[j * N + i] !== 9 && !m.roads.some(r => r.some(p => Math.hypot(p[0] - i - .5, p[1] - j - .5) < 1.5)), `${t} не на дороге, карта ${seed}, ${N}`);
}
// рушат здание: ближайший патруль бежит откуда угодно, бьёт и потом уходит
for (let seed = 1, n = 0; n < 8; seed++) {
  const s = new Sim({ ...genMap(seed), tram: null, posts: genMap(seed).posts.filter(p => p.k === 'cop') }), b = mine(s, 0, 'base')[0], v = s.addUnit('goth_melee', 1, ...s.path.nearestFree(b.cx, b.y + 3.6)); n++;
  const d = cops(s).map(u => Math.hypot(u.x - v.x, u.y - v.y)), first = cops(s)[d.indexOf(Math.min(...d))].post; b.hp = 1e6; v.hp = 1e6;
  s.command(1, { c: 'attack', ids: [v.id], t: b.id }); run(s, 3);
  assert(first.call, 'ближайший патруль вызван, карта ' + seed);
  run(s, 45); assert(v.hp < 1e6, 'прибежал и бьёт, карта ' + seed);
  assert(!s.events.some(e => /Мент/.test(e[1])), 'о вызове не предупреждают');
  s.command(1, { c: 'move', ids: [v.id], x: s.N / 2, y: s.N / 2 }); s.remove(v); run(s, NPC.stay + 3); assert(gone(s), 'успокоились'); run(s, 60);
  assert(first.us.every(u => s.inArea(first, u, 6)), 'вернулись на маршрут, карта ' + seed);
}
// простая драка: слышно в 2 раза дальше обычного, дальше — нет; бьют обе стороны
{
  const s = new Sim(clean(80, m => m.posts.some(p => p.k === 'cop'))); for (const u of [...s.all('unit')]) if (u.type !== 'cop') s.ents.delete(u.id);
  const [c] = cops(s), R = DEF.cop.sight * NPC.hear.fight, at = r => { for (let i = 0; i < 48; i++) { const q = [c.x + Math.cos(i / 48 * 6.28) * r, c.y + Math.sin(i / 48 * 6.28) * r]; if (s.path.free(...q) && Math.min(...cops(s).map(u => Math.hypot(u.x - q[0], u.y - q[1]))) > r - 1) return q; } };
  const duo = q => [s.addUnit('gop_melee', 0, ...q), s.addUnit('goth_melee', 1, ...s.path.nearestFree(q[0] + .8, q[1]))].map(u => Object.assign(u, { hp: 1e6 }));
  const far = duo(at(R + 3)); s.hurt(far[0], 1, far[1]); assert(gone(s), 'далёкую драку не слышно'); for (const u of far) s.remove(u);
  const l = duo(at(R - 2)); s.hurt(l[0], 1, l[1]); assert(c.post.call, 'близкую слышно'); s.command(0, { c: 'attack', ids: [l[0].id], t: l[1].id }); s.command(1, { c: 'attack', ids: [l[1].id], t: l[0].id });
  const hit = new Set(), hurt = s.hurt; s.hurt = function (t, d, by) { if (by.type === 'cop') hit.add(t.o); return hurt.call(this, t, d, by); }; run(s, 15); assert(hit.size, 'бьют дерущихся');
  for (const u of [l[0]]) s.remove(u); run(s, 6); assert(hit.has(1) || hit.has(0));
}
// игрок первым бьёт местного — патруль слышит дальше обычной драки, но не откуда угодно; если местный полез сам, это обычная драка
{
  const H = DEF.cop.sight * NPC.hear.help, F = DEF.cop.sight * NPC.hear.fight; assert(H > F);
  for (const [r, first, want] of [[H + 2, false, false], [(H + F) / 2, false, true], [(H + F) / 2, true, false]]) for (let seed = 1, n = 0; n < 5; seed++) {
    const m = genMap(seed), s = new Sim({ ...m, tram: null, posts: m.posts.filter(p => p.k === 'cop' || p.k === 'granny') }), g = [...s.all('unit')].find(u => u.type === 'granny');
    const v = s.addUnit('gop_melee', 0, ...s.path.nearestFree(g.x + .8, g.y)), near = cops(s)[0].post; v.hp = 1e6; if (first) { v.stun = 1e9; s.engage(g, v); } g.hp = 1e6;
    for (const p of s.patrols) if (p !== near) for (const u of p.us) s.ents.delete(u.id);
    const q = [...Array(48)].map((_, i) => [v.x + Math.cos(i / 48 * 6.28) * r, v.y + Math.sin(i / 48 * 6.28) * r]).find(q => s.path.free(...q) && s.path.find(...q, v.x | 0, v.y | 0, v.x | 0, v.y | 0, 1).length); if (!q) continue; n++;
    for (const u of near.us) { [u.x, u.y] = q; u.ord = u.path = null; }
    s.hurt(g, 1, v); assert.equal(!!near.call, want, `расстояние ${r}, карта ${seed}`); if (!want) continue;
    assert(!s.events.some(e => /Мент/.test(e[1]))); s.command(0, { c: 'attack', ids: [v.id], t: g.id });
    let hit = false; const hurt = s.hurt; s.hurt = function (t, d, by) { if (by.type === 'cop') { hit = true; assert.equal(t.o, 0, 'местных полиция не бьёт'); } return hurt.call(this, t, d, by); }; run(s, 30); assert(hit, 'патруль помог, карта ' + seed);
  }
}
// дед не плетётся за патрулём и не ездит сквозь полицейских
{
  let slow = 0, over = 0, T = 0;
  for (let seed = 1, n = 0; n < 20; seed++) {
    const m = genMap(seed); if (!m.posts.some(p => p.k === 'ded')) continue; n++;
    const s = new Sim({ ...m, tram: null }), d = [...s.all('unit')].find(u => u.type === 'ded'), l = cops(s); for (let i = 0; i < 20 * 120; i++) { s.step(); T++; const q = Math.min(...l.map(u => Math.hypot(u.x - d.x, u.y - d.y))); if (q < 3 && d.v < 2) slow++; if (q < .9) over++; }
  }
  console.log('дед застрял за патрулём, % времени:', (slow / T * 100).toFixed(1), 'проехал сквозь:', (over / T * 100).toFixed(2)); assert(slow / T < .03 && over / T < .005); // в среднем около 2–2.5%, на шести картах гуляло до 3.3, поэтому карт двадцать
}
// дед пропускает трамвай
for (let seed = 1, n = 0; n < 6; seed++) {
  const m = genMap(seed); if (!m.tram || !m.posts.some(p => p.k === 'ded')) continue; n++;
  const s = new Sim({ ...m, posts: m.posts.filter(p => p.k === 'ded') }), d = [...s.all('unit')][0]; run(s, 180); assert(s.ents.has(d.id), 'дед цел, карта ' + seed);
}
// гадалку ударили — убегает сразу и далеко
for (let seed = 1, n = 0; n < 6; seed++) {
  const m = genMap(seed), p = m.posts.find(p => p.k === 'gadalka'); if (!p) continue; n++;
  const s = new Sim({ ...m, posts: [p], tram: null }), u = [...s.all('unit')][0], v = s.addUnit('gop_melee', 0, ...s.path.nearestFree(u.x + .8, u.y)); v.stun = 1e9;
  s.hurt(u, 5, v); const d0 = Math.hypot(u.x - v.x, u.y - v.y); run(s, 3); assert(Math.hypot(u.x - v.x, u.y - v.y) > d0 + 3, 'убежала, карта ' + seed); s.remove(v); run(s, 40); assert(!u.flee && s.inArea(p, u, DEF.gadalka.leash), 'вернулась');
}
// строителя и бабку перестали бить или ушли — возвращаются к себе. Обидчик стоит на месте: иначе его заталкивают на участок, и бьют уже за это
for (const k of ['builder', 'granny']) for (const leave of [false, true]) {
  const s = new Sim(clean(80, m => m.posts.some(p => p.k === k))); for (const u of [...s.all('unit')]) if (u.type !== k) s.ents.delete(u.id); s.patrols = [];
  const u = [...s.all('unit')][0], p = u.post, l = DEF[k].leash, q = [...Array(400)].map((_, i) => [u.x + Math.cos(i) * i / 30, u.y + Math.sin(i) * i / 30]).find(q => s.path.free(...q) && !s.within(u, { x: q[0], y: q[1] }) && s.within(u, { x: q[0], y: q[1] }, true)); 
  const v = s.addUnit('gop_ranged', 0, ...(q || s.path.nearestFree(u.x + 1, u.y))); v.hp = 1e6; v.stun = 1e9; s.hurt(u, 1, v); assert.equal(u.ord?.t, v.id, k + ' отвечает');
  if (leave) [v.x, v.y] = s.path.nearestFree(...s.map.starts[0].map(c => c + 4)); else if (!q) continue;
  for (let i = 0, x = v.x, y = v.y; i < (NPC.cool + 1.5) * 20; i++) { s.step(); [v.x, v.y] = [x, y]; } assert(u.ord?.k !== 'attack', k + ' простил'); run(s, 20); assert(s.inArea(p, u, l + .5), k + ' вернулся');
}
// на занятое место новые не приходят, пока здание стоит
{
  const s = new Sim(clean(80, m => m.posts.some(p => p.say === 'grave'))), p = [...s.all('unit')].find(u => u.post.say === 'grave').post; s.lost = [];
  for (const u of [...s.all('unit')]) if (u.post !== p) s.ents.delete(u.id); s.patrols = [];
  const n = s.N, S = DEF.gop_eco.size; let at; for (let y = 2; y < n - 5 && !at; y++) for (let x = 2; x < n - 5 && !at; x++) if ([...Array(S * S)].every((_, i) => !s.blocked[(y + (i / S | 0)) * n + x + i % S]) && p.spots.some(([a, b]) => s.distPlace({ x: a, y: b }, { x, y, s: S }) < 2)) at = [x, y];
  const b = s.finish(s.addPlace('gop_eco', 0, ...at)); for (const u of p.us) s.remove(u);
  const alive = () => p.us.filter(u => s.ents.has(u.id)).length; run(s, NPC.back.granny * 3); assert.equal(alive(), 0, 'место занято');
  s.remove(b); run(s, 5); assert.equal(alive(), p.n, 'здание снесли — вернулись');
}
}
if (part('backup')) {
// раненый патрульный: уходит вдвое медленнее, звонит, приезжает бобик с четвёркой, стреляют, потом уезжают
const only = seed => { const m = genMap(seed), s = new Sim({ ...m, tram: null, posts: m.posts.filter(p => p.k === 'cop').slice(0, 1) }); return s; };
const wound = s => { const c = [...s.all('unit')].find(u => u.type === 'cop'), v = s.addUnit('gop_melee', 0, ...s.path.nearestFree(c.x + .8, c.y)); c.hp = 60; s.hurt(c, 5, v); return [c, v]; };
const swat = s => [...s.all('unit')].filter(u => u.type === 'swat'), car = s => [...s.all('unit')].find(u => u.type === 'bobik');
const until = (s, sec, f) => { let i = 0; while (!f() && i++ < sec * 20) s.step(); return i / 20; };
let far = 0, slowest = 0;
for (let n = 0; n < 40; n++) {
  const s = only(1 + n), [c, v] = wound(s); assert(c.limp, 'ранен'); assert.equal(s.speed(c), DEF.cop.speed * SWAT.slow); assert(!s.events.some(e => /ранен/.test(e[1])), 'без подсказки');
  v.stun = 1e9; until(s, 15, () => c.limp?.talk); assert(c.limp.talk, 'звонит, карта ' + n); s.hurt(c, 1, v); const told = c.limp.i, hush = s.tick; s.step(); assert(c.st !== 5, 'ударили — замолчал'); until(s, 15, () => c.st === 5); assert((s.tick - hush) / 20 >= SWAT.quiet && c.limp.i >= told, 'оторвался — договаривает');
  until(s, 30, () => s.squads.length); assert(s.squads.length, 'дозвонился, карта ' + n); assert(!s.events.some(e => /Мент|бобик/.test(e[1])), 'о подмоге не предупреждают'); assert(s.fx.some(f => f[1] === 'w' && TALK.cop.call.flat().includes(WORDS[f[3]]))); const b = car(s), at = [b.x, b.y]; assert(Math.min(at[0], at[1], s.N - at[0], s.N - at[1]) < 3, 'въезжает с края');
  const t = until(s, 60, () => swat(s).length); assert.equal(swat(s).length, SWAT.crew, 'приехали, карта ' + n); slowest = Math.max(slowest, t); assert(!s.onRail(b.x, b.y) || !b.path.length); const d = Math.hypot(b.x - v.x, b.y - v.y); far = Math.max(far, d);
  assert.equal(s.hostile(v, b), false); s.hurt(b, 1e5, v); assert(s.ents.has(b.id), 'бобик не ломается');
  const w = s.addUnit('gop_worker', 0, ...s.path.nearestFree(v.x + 1, v.y + 1)); w.stun = 1e9; until(s, 40, () => !s.ents.has(v.id)); assert(!s.ents.has(v.id), 'обидчика застрелили, карта ' + n); assert.equal(w.hp, DEF.gop_worker.hp, 'рабочего не тронули');
  until(s, 90, () => !s.squads.length); assert(!s.squads.length && !car(s) && !swat(s).length, 'уехали, карта ' + n); assert(!s.fx.some(f => f[1] === 'x' && f[2] === b.id));
}
console.log('бобик: самая долгая дорога', slowest.toFixed(1), 'с, дальше всего от места', far.toFixed(1)); assert(far < 14 && slowest < 45);
// каждый патрульный вызывает свой бобик: двое — два, четверо — четыре; второй раз тот же не звонит, а новый может
for (const N of [2, 4]) for (let n = 1; n <= 12; n++) {
  const m = genMap(n), s = new Sim({ ...m, tram: n % 2 ? null : m.tram, posts: m.posts.filter(p => p.k === 'cop').slice(0, N / 2) }), cs = [...s.all('unit')].filter(u => u.type === 'cop'), v = s.addUnit('gop_melee', 0, ...s.path.nearestFree(cs[0].x + .8, cs[0].y)); v.stun = 1e9; v.hp = 1e6; assert.equal(cs.length, N);
  for (const c of cs) { [c.x, c.y] = s.path.nearestFree(v.x + 1, v.y + 1); c.hp = 40; s.hurt(c, 1, v); } let cars = 0, crew = new Set();
  until(s, 60, () => { cars = Math.max(cars, s.squads.length); for (const u of swat(s)) crew.add(u.id); return crew.size === N * SWAT.crew; }); const K = cs.filter(c => c.called).length; if (n % 2) assert.equal(K, N, 'дозвонились все, карта ' + n); if (!K) continue; // на картах с трамваем кого-то может переехать до звонка
  assert.equal(cars, K, 'бобиков сразу, карта ' + n); assert.equal(crew.size, K * SWAT.crew, 'все приехали, карта ' + n);
  const l = s.squads.filter(q => !q.wreck).map(q => q.car); /* снесённую трамваем не считаем: на её место можно встать */ for (const a of l) for (const b of l) if (a !== b) assert(Math.hypot(a.x - b.x, a.y - b.y) > 1.5, 'не стоят друг в друге, карта ' + n);
  for (const c of cs) if (c.called && s.ents.has(c.id)) { c.limp = null; c.hp = 40; s.hurt(c, 1, v); assert(!c.limp, 'второй раз не звонит'); }
  s.remove(v); until(s, 120, () => !s.squads.length); assert(!s.squads.length && !car(s) && !swat(s).length, 'все уехали, карта ' + n);
  const w = s.addUnit('gop_melee', 0, cs[0].x, cs[0].y), c = s.addUnit('cop', LOCAL, cs[0].x, cs[0].y); c.post = cs[0].post; c.shout = c.calm = 0; w.stun = 1e9; c.hp = 40; s.hurt(c, 1, w); until(s, 15, () => s.squads.length); assert(s.squads.length === 1 || n % 2 === 0 && !s.ents.has(c.id), 'новый патрульный дозвонился сразу после отъезда'); // или его переехал трамвай
}
// бобик иногда встаёт на рельсы: стоящего сносит трамвай, экипаж воюет дальше и уходит пешком
{ let m; for (let seed = 1; !m; seed++) { const q = genMap(seed); if (q.tram) m = q; } const s = new Sim({ ...m, posts: [] }), by = s.addUnit('gop_melee', 0, ...s.path.nearestFree(...m.tram.pts[5])); by.hp = 1e6; by.stun = 1e9; const q = s.dispatch({ by }), b = q.car;
  s.remove(by); q.bold = true; until(s, 60, () => q.k === 'fight'); [b.x, b.y] = m.tram.pts[5]; [q.x, q.y] = s.path.nearestFree(...m.starts[0].map(v => v + 5)); s.tram.s = (5 / m.tram.pts.length * s.tram.L - 6 + s.tram.L) % s.tram.L; /* он мог стоять на остановке */ until(s, 10, () => q.wreck); assert(q.wreck && !s.ents.has(b.id), 'трамвай снёс бобик'); assert(s.fx.some(f => f[1] === 'x' && f[2] === b.id));
  q.seen = q.end = 0; assert(swat(s).length); until(s, 100, () => !s.squads.length); assert(!s.squads.length && !swat(s).length, 'ушли пешком'); }
// встал звонить на рельсах — трамвай не ждёт
{ let m; for (let seed = 1; !m; seed++) { const q = genMap(seed); if (q.tram) m = q; } const s = new Sim({ ...m, posts: m.posts.filter(p => p.k === 'cop').slice(0, 1) }), c = [...s.all('unit')].find(u => u.type === 'cop'), v = { x: 0, y: 0, o: 0, id: -1 };
  [c.x, c.y] = s.path.nearestFree(...m.tram.pts[5]); c.limp = { by: v, hit: -1e9, end: 1e9 }; c.limp.talk = ['']; assert(s.onRail(c.x, c.y)); c.stun = 1e9; until(s, 90, () => !s.ents.has(c.id)); assert(!s.ents.has(c.id), 'трамвай переехал'); }
// по кругу не вызывают: приехавшие не звонят, а патрульный звонит один раз
{ const s = only(3), [c, v] = wound(s); v.stun = 1e9; v.hp = 1e6; until(s, 60, () => swat(s).length); const l = swat(s); for (const u of l) { u.hp = 20; s.hurt(u, 1, v); } run(s, 5); assert(l.every(u => !u.limp && u.st !== 5), 'подмога не хромает и не звонит');
  assert(c.called); c.limp = null; c.hp = 20; s.hurt(c, 1, v); assert(!c.limp, 'второй раз не звонит'); }
// подмогу перебили — бобик уезжает пустым
{ const s = only(3), [, v] = wound(s); v.stun = 1e9; until(s, 60, () => swat(s).length); for (const u of swat(s)) s.hurt(u, 1e4, v); s.step(); assert.equal(s.squads[0].k, 'leave'); assert(s.events.some(e => /разбита/.test(e[1]))); until(s, 60, () => !s.squads.length); assert(!s.squads.length); }
}
if (part('guard')) {
// рабочие защищают здание и возвращаются к делу; кому приказали другое, тот слушается
const start = () => { const s = new Sim({ ...genMap(5), posts: [], tram: null }), b = mine(s, 0, 'base')[0]; hire(s, 5); run(s, 12); const v = s.addUnit('goth_melee', 1, ...s.path.nearestFree(b.cx, b.y + 3.6)); s.command(1, { c: 'attack', ids: [v.id], t: b.id }); return [s, b, v, mine(s, 0, 'worker')]; };
{ const [s, b, v, ws] = start(); run(s, 3); assert(ws.every(u => u.ord?.t === v.id && u.ord.guard), 'все защищают'); run(s, 25); assert(!s.ents.has(v.id), 'отбились'); run(s, 3); const l = ws.filter(u => s.ents.has(u.id)); assert(l.length && l.every(u => u.ord?.k === 'gather'), 'вернулись к добыче'); }
{ const [s, b, v, ws] = start(); v.hp = 1e6; run(s, 3); const u = ws[0], f = b.rally.f; s.command(0, { c: 'gather', ids: [u.id], t: f }); s.command(0, { c: 'move', ids: [ws[1].id], x: b.cx + 5, y: b.cy }); run(s, 5); assert.equal(u.ord?.k, 'gather', 'послушался'); assert(!ws[1].ord?.guard); assert(ws.slice(2).some(q => q.ord?.guard)); }
{ const [s, b, v, ws] = start(); v.hp = 1e6; run(s, 3); s.command(1, { c: 'move', ids: [v.id], x: s.N / 2, y: s.N / 2 }); run(s, 25); assert(ws.every(u => !u.ord?.guard), 'далеко не гонятся'); }
{ const [s, b, v, ws] = start(); s.remove(v); s.food[0] = 1e3; const h = spot(s, 'gop_eco', 0, b), u = ws.find(u => u.ord?.k === 'build'); run(s, 4); const w = s.addUnit('goth_worker', 1, ...s.path.nearestFree(b.cx, b.y + 3.6)); w.hp = 60; s.command(1, { c: 'attack', ids: [w.id], t: b.id }); run(s, 40); assert(h.prog >= 1, 'строитель вернулся и достроил'); }
}
if (part('fight')) {
// снесли здание — бойцы сами берутся за следующее; рабочие, далёкие здания и невиданные в тумане не в счёт
{
  const base = fog => { const s = new Sim(arena(), ['gop', 'goth'], fog), c = s.N / 2; const put = (x, y) => { const b = s.addPlace('goth_eco', 1, c + x, c + y); s.finish(b); b.hp = 60; return b; }; return [s, c, put, (t, x, y) => s.addUnit(t, 0, c + x, c + y)]; };
  { // приказ «бить это здание»: сносят всю базу, до дальнего не идут, рабочий остаётся
    const [s, c, put, add] = base(false), hs = [put(0, 0), put(9, 0), put(9, 10), put(0, 12)], far = put(-RAID - 14, 0), us = [add('gop_melee', -2, 0), add('gop_ranged', -4, 1), add('gop_melee', -3, 3)], idle = add('gop_melee', -5, 4), w = add('gop_worker', -2, 2);
    s.command(0, { c: 'attack', ids: [...ids(us), w.id], t: hs[0].id }); run(s, 4); assert(!s.ents.has(hs[0].id)); assert([...us, idle].every(u => u.ord), 'не стоят, и сосед тоже'); assert(!w.ord?.raid, 'рабочий сам не идёт');
    run(s, 60); assert(hs.every(b => !s.ents.has(b.id)), 'снесли все'); assert(s.ents.has(far.id)); assert([...us, idle].every(u => !u.ord), 'закончили и встали');
  }
  { // «В атаку» в глубину базы: сначала доходят, потом сносят остальное; приказ игрока важнее
    const [s, c, put, add] = base(false), hs = [put(0, 0), put(18, 0), put(18, 12)], u = add('gop_melee', -3, 0), v = add('gop_melee', -3, 1); s.command(0, { c: 'amove', ids: ids([u, v]), x: c + 12, y: c });
    for (let i = 0; i < 400 && s.ents.has(hs[0].id); i++) s.step(); assert(!s.ents.has(hs[0].id)); s.command(0, { c: 'move', ids: [v.id], x: c - 8, y: c }); run(s, 60); assert(!s.ents.has(hs[1].id) && !s.ents.has(hs[2].id), 'снёс остальное'); assert(Math.hypot(v.x - c + 8, v.y - c) < 2 && !v.ord, 'послушался');
  }
  { // защитник отвлёк — после драки идут дальше
    const [s, c, put, add] = base(false), hs = [put(0, 0), put(10, 0)], us = [add('gop_melee', -2, 0), add('gop_melee', -2, 1), add('gop_melee', -2, 2)]; s.command(0, { c: 'attack', ids: ids(us), t: hs[0].id });
    s.addUnit('goth_melee', 1, c - 2, c + 6); run(s, 45); assert(!s.ents.has(hs[1].id), 'после драки снесли и второе');
  }
  { // туман: о здании, которого не видели, бойцы не знают, а виденное помнят
    const [s, c, put, add] = base(true), h = put(0, 0), next = put(RAID - 2, 0), u = add('gop_melee', -3, 0); s.stepFog(); assert(!s.sees(0, next)); s.command(0, { c: 'attack', ids: [u.id], t: h.id }); assert.equal(s.nextHouse(0, h.cx, h.cy)?.raid, h.id);
    s.remove(h); assert.equal(s.nextHouse(0, h.cx, h.cy), null); s.mem[0].set(next.id, []); assert.equal(s.nextHouse(0, h.cx, h.cy).raid, next.id);
  }
}
// послали снести здание, а там защитники: отбиваются и сносят; за убежавшим не гонятся; «идти» на удары не отвечает; рабочие не отвлекаются
{
  const make = () => { const s = new Sim(arena(), ['gop', 'alco']), c = s.N / 2, h = s.addPlace('alco_army', 1, c, c); s.finish(h); return [s, c, h, (t, o, x, y) => s.addUnit(t, o, c + x, c + y)]; };
  { const [s, c, h, add] = make(), us = [0, 1, 2, 3, 4, 5].map(i => add(i < 4 ? 'gop_melee' : 'gop_ranged', 0, -12, i)), foes = [0, 1, 2, 3].map(i => add(i < 3 ? 'alco_melee' : 'alco_ranged', 1, -3, i)); s.command(0, { c: 'attack', ids: ids(us), t: h.id });
    run(s, 15); assert(foes.every(u => !s.ents.has(u.id)), 'отбились'); const l = us.filter(u => s.ents.has(u.id)); assert(l.length >= 3 && l.every(u => u.ord?.t === h.id), 'вернулись к зданию'); run(s, 60); assert(!s.ents.has(h.id), 'снесли'); }
  { const [s, c, h, add] = make(), u = add('gop_melee', 0, -2, 1), w = add('gop_worker', 0, -2, 3), v = add('alco_ranged', 1, -12, 1); u.hp = v.hp = w.hp = 1e5; s.command(0, { c: 'attack', ids: ids([u, w]), t: h.id }); run(s, 2); assert.equal(u.ord.t, h.id, 'кто не бьёт, не мешает');
    s.command(1, { c: 'attack', ids: [v.id], t: u.id }); run(s, 3); assert.equal(u.ord.t, v.id, 'отбивается'); assert.equal(w.ord.t, h.id); s.command(1, { c: 'move', ids: [v.id], x: c - 30, y: c }); run(s, 3); assert.equal(u.ord.t, h.id, 'не гонится');
    s.command(0, { c: 'move', ids: [u.id], x: c - 2, y: c + 20 }); s.command(1, { c: 'attack', ids: [v.id], t: u.id }); run(s, 3); assert.equal(u.ord?.k, 'move', 'уходит, не отвечая'); }
  { // чужой снос не отменяет приказ игрока, а снесли то самое — идёт к следующему
    const [s, c, h, add] = make(), h2 = s.addPlace('alco_eco', 1, c + 8, c); s.finish(h2); const u = add('gop_melee', 0, -2, 1), by = add('gop_melee', 0, 5, 1), v = add('alco_melee', 1, -3, 1); v.hp = 1e5; u.hp = 1e5; s.command(0, { c: 'attack', ids: [u.id], t: h.id }); s.command(1, { c: 'attack', ids: [v.id], t: u.id }); run(s, 1); assert.equal(u.ord.back?.t, h.id);
    s.hurt(h2, 1e5, by); assert.equal(u.ord.back.t, h.id); const h3 = s.addPlace('alco_eco', 1, c, c + 9); s.finish(h3); s.hurt(h, 1e5, by); assert.equal(u.ord.back.raid, h3.id); }
}
// мирных местных по «В атаку» не трогают, кто напал сам — получает; щелчком можно любого
{
  const go = (k, c, f) => { const s = new Sim(arena()), m = s.N / 2; s.addPost({ k, n: 1, at: [m, m], spots: [[m, m]] }); const l = [...s.all('unit')][0], us = [0, 1, 2, 3].map(i => s.addUnit('gop_melee', 0, m - 9, m + i)); s.command(0, c === 'attack' ? { c, ids: ids(us), t: l.id } : { c, ids: ids(us), x: m + 9, y: m + 2 }); run(s, 12); f(s, l); };
  go('drunk', 'amove', (s, l) => assert.equal(l.hp, DEF.drunk.hp, 'пьяного не трогают')); go('drunk', 'attack', (s, l) => assert(l.hp < DEF.drunk.hp)); go('fizruk', 'amove', (s, l) => assert(l.hp < DEF.fizruk.hp, 'напал сам — получил'));
}
// бьют своего — свободные бойцы рядом вступаются, даже если обидчик дальше AGGRO; дальние, рабочие и посланные игроком нет
{
  const s = new Sim(arena()), c = s.N / 2, add = (t, o, x, y = 0) => s.addUnit(t, o, c + x, c + y), v = add('gop_melee', 0, 0), near = [add('gop_melee', 0, -3), add('gop_ranged', 0, -4, 2)], far = add('gop_melee', 0, -MATES - 3), w = add('gop_worker', 0, -2, 2), sent = add('gop_melee', 0, -3, 3), foe = add('alco_ranged', 1, 6.4);
  assert(near.every(u => Math.hypot(u.x - foe.x, u.y - foe.y) > AGGRO)); s.command(0, { c: 'move', ids: [sent.id], x: c - 3, y: c + 15 });
  s.hurt(v, 5, foe); assert(near.every(u => u.ord?.k === 'attack' && u.ord.t === foe.id), 'вступились'); assert(!far.ord && !w.ord && sent.ord.k === 'move'); run(s, 10); assert(!s.ents.has(foe.id), 'обидчик наказан');
}
// новые местные: нападают на подошедших, кричат своё и отстают
for (const k of ['guard', 'fizruk', 'fan', 'mechanic', 'loader', 'groom', 'bride', 'seller', 'railman']) {
  let s, u; for (let seed = 1; !u; seed++) { s = new Sim({ ...genMap(seed), tram: null }); u = [...s.all('unit')].find(e => e.type === k && !e.post.say && s.map.starts.every(([x, y]) => Math.hypot(x - e.x, y - e.y) > 16)); }
  const v = s.addUnit('gop_worker', 0, ...s.path.nearestFree(u.x + .6, u.y)); v.stun = 1e9; run(s, 3); assert(v.hp < 70, k + ' нападает'); assert(s.fx.some(f => f[1] === 'w' && TALK[k].fight.includes(WORDS[f[3]])), k + ' кричит');
}
// лесник: сам нападает на тех, кто зашёл в лес, а кто стоит рядом с лесом, того не трогает; подрались в лесу — гонит всех игроков, пока не выйдут; ушли — снова любуется
{
  const make = () => { for (let seed = 1; ; seed++) { const m = genMap(seed), p = m.posts.find(p => p.k === 'lesnik'); if (!p || m.starts.some(([x, y]) => Math.hypot(x - p.at[0], y - p.at[1]) < 26)) continue; const s = new Sim({ ...m, posts: [p], tram: null, rails: [] }); return [s, [...s.all('unit')][0], p]; } };
  { const [s, u, p] = make(), v = s.addUnit('gop_worker', 0, ...s.path.nearestFree(u.x + 3, u.y)); v.stun = 1e9; v.hp = 1e4; run(s, 5); assert(v.hp < 1e4, 'стреляет первым'); assert(s.fx.some(q => q[1] === 'w' && q[2] === u.id && TALK.lesnik.fight.includes(WORDS[q[3]])), 'ругается'); }
  { const [s, u, p] = make(), [x, y, w, h] = p.box; let c; for (let j = y - 4; j < y + h + 4 && !c; j++) for (const i of [x - 3.5, x + w + 3.5]) if (s.path.free(i, j + .5)) { c = [i, j + .5]; break; } assert(c);
    const v = s.addUnit('gop_worker', 0, ...c); v.stun = 1e9; run(s, 40); assert.equal(v.hp, DEF.gop_worker.hp, 'рядом с лесом не трогает'); assert.equal(u.hp, DEF.lesnik.hp); assert(p.spots.some(([x, y]) => Math.hypot(x - u.x, y - u.y) < 3), 'гуляет у деревьев'); }
  { const [s, u, p] = make(), a = s.addUnit('gop_worker', 0, ...p.spots[0]), b = s.addUnit('goth_worker', 1, ...p.spots.at(-1)), f = s.addUnit('goth_melee', 1, a.x + 1, a.y); for (const v of [a, b, f]) { v.stun = 1e9; v.hp = 1e4; }
    s.hurt(a, 1, f); assert(s.fx.some(q => q[1] === 'w' && TALK.lesnik.out.includes(WORDS[q[3]])), 'кричит'); assert(s.events.filter(q => q[1].includes('Лесник')).length === 2, 'обоим сказали');
    run(s, 5); assert(1e4 - a.hp > 10 || 1e4 - f.hp > 10 || 1e4 - b.hp > 10, 'стреляет'); const [x, y] = s.path.nearestFree(s.map.starts[0][0] + 1.5, s.map.starts[0][1] + 4); for (const v of [a, b, f]) { v.x = x; v.y = y; } run(s, RANGER.mad + 3); const hp = [a.hp, b.hp, f.hp];
    run(s, 10); assert.deepEqual([a.hp, b.hp, f.hp], hp, 'за лесом не гонится'); assert(u.ord?.k !== 'attack'); }
  { const [s, u] = make(), n = DEF.lesnik.hp, vs = [0, 1, 2, 3].map(i => s.addUnit('gop_melee', 0, ...s.path.nearestFree(u.x + 1 + i % 2, u.y + (i >> 1)))); s.command(0, { c: 'attack', ids: ids(vs), t: u.id }); run(s, 12); assert(!s.ents.has(u.id), 'четверо гопников его бьют: ' + u.hp + ' из ' + n); assert(vs.some(v => s.ents.has(v.id))); }
}
// гадалка: крадёт у рабочих, не дерётся, побитая отдаёт украденное
{
  let s, u; for (let seed = 1; !u; seed++) { const m = genMap(seed), p = m.posts.find(p => p.k === 'gadalka'); if (!p) continue; s = new Sim({ ...m, posts: [p], tram: null }); u = [...s.all('unit')][0]; if (s.map.starts.some(([x, y]) => Math.hypot(x - u.x, y - u.y) < 20)) u = null; }
  const v = s.addUnit('gop_worker', 0, ...s.path.nearestFree(u.x + 4, u.y)); v.stun = 1e9; s.food[0] = 100; s.food[1] = 7;
  run(s, 6); assert.equal(s.food[0], 100 - STEAL.take, 'украла один раз'); assert.equal(v.hp, 70, 'но не бьёт'); assert.equal(u.loot, STEAL.take);
  assert.equal(s.fxFor(1, s.fx.filter(f => f[1] === 'z')).length, s.fog ? 0 : 1); const b = s.addUnit('goth_melee', 1, u.x, u.y); s.hurt(u, 1e4, b); assert.equal(s.food[1], 7 + STEAL.take, 'украденное досталось тому, кто побил');
  s.food[0] = 0; run(s, NPC.back.gadalka + 30); assert.equal(s.food[0], 0, 'в минус не уводит');
}
// жених и невеста: грабят на 50 или на сколько есть, оба вместе раз в ROB.rest секунд; деньги достаются тому, кто побил
for (const have of [200, 30]) {
  let s, us; for (let seed = 1; !us; seed++) { const m = genMap(seed), p = m.posts.find(p => p.mix?.includes('bride')); if (!p || m.starts.some(([x, y]) => Math.hypot(x - p.at[0], y - p.at[1]) < 22)) continue; s = new Sim({ ...m, posts: [p], tram: null }); us = [...s.all('unit')]; }
  const v = s.addUnit('gop_melee', 0, ...s.path.nearestFree(us[0].x + .6, us[0].y)); v.stun = 1e9; v.hp = 1e6; s.food[0] = have; s.food[1] = 0; const n = Math.min(have, ROB.take);
  run(s, 6); assert.equal(s.food[0], have - n); assert(v.hp < 1e6); assert.equal(us.reduce((a, u) => a + (u.loot || 0), 0), n); assert(s.events.some(e => e[0] === 0 && e[1].endsWith(`у вас ${n}`)));
  const b = s.addUnit('goth_melee', 1, us[0].x, us[0].y); for (const u of us) s.hurt(u, 1e4, b); assert.equal(s.food[1], n, 'добыча победителю');
}
// поп: огненный дождь бьёт людей игроков рядом, но не местных и не здания; от него можно отойти; оглушённый поп не колдует
{
  const make = (n, stun = true) => { let s, u; for (let seed = 1; !u; seed++) { const m = genMap(seed), p = m.posts.find(p => p.k === 'priest'); if (!p || m.starts.some(([x, y]) => Math.hypot(x - p.at[0], y - p.at[1]) < 24)) continue; s = new Sim({ ...m, posts: [p], tram: null }); u = [...s.all('unit')][0]; } const vs = Array.from({ length: n }, (_, i) => { const v = s.addUnit('gop_worker', 0, ...s.path.nearestFree(u.x + 3 + i % 2, u.y + (i >> 1))); if (stun) v.stun = 1e9; v.hp = 1e6; return v; }); return [s, u, vs]; };
  { const [s, u, vs] = make(4), g = s.addUnit('granny', LOCAL, vs[0].x, vs[0].y); run(s, 8); const k = s.fx.filter(f => f[1] === 'k'); assert.equal(k.length, STORM.n); assert(s.fx.some(f => f[1] === 'w' && TALK.priest.storm.includes(WORDS[f[3]]))); assert(vs.filter(v => 1e6 - v.hp >= STORM.dmg).length >= 3, 'достаёт толпу'); assert.equal(g.hp, DEF.granny.hp); assert.equal(u.hp, DEF.priest.hp); }
  { const [s, u] = make(2); run(s, STORM.first + 1.5); const n = s.fx.filter(f => f[1] === 'k').length; assert(n > 0 && n < STORM.n); u.stun = 1e9; run(s, 5); assert.equal(s.fx.filter(f => f[1] === 'k').length, n); }
}
// дед: проезжает весь круг, местных не давит, людей игрока сбивает
{
  let m; for (let seed = 1; !m; seed++) { const q = genMap(seed); if (q.posts.some(p => p.k === 'ded')) m = { ...q, tram: null }; }
  const s = new Sim(m), d = [...s.all('unit')].find(u => u.type === 'ded'), far = new Set(), hp = [...s.all('unit')].filter(u => u.o === LOCAL).map(u => [u, u.hp]);
  for (let i = 0; i < 20 * 150; i++) { s.step(); far.add(Math.floor(d.at / d.post.L * 12)); } assert.equal(far.size, 12, 'весь круг'); assert(hp.every(([u, h]) => u.hp === h));
  const p = d.post.route[(Math.floor(d.at / d.post.L * d.post.route.length) + 14) % d.post.route.length], v = s.addUnit('gop_melee', 0, ...p); for (const [u] of hp) if (u !== d) s.remove(u); v.stun = 1e9; run(s, 5); assert(v.hp < DEF.gop_melee.hp && v.hp >= DEF.gop_melee.hp - DEF.ded.dmg * 2, 'сбил, но не насмерть');
}
// ночью видно хуже; у фонаря видно далеко, но только если к нему подошёл свой
assert(SIGHT.night.unit < SIGHT.unit && SIGHT.night.unit < LAMP.near + LAMP.r, 'ночью видно хуже, чем днём и у фонаря');
// ночью все стороны видят одинаково и дальше любого броска: стрелок кидает с места, а тот, в кого кидают, его видит
for (const f of FACS) for (let i = 0; i < 40; i++) {
  const w = i / 40 * Math.PI * 2, dx = Math.cos(w), dy = Math.sin(w), x = 40 + i % 7 / 7, y = 40 + i % 5 / 5, s = new Sim({ ...arena(), kind: 'night', props: [] }, [f, 'gop'], true), R = DEF[`${f}_ranged`].range + .49;
  const u = s.addUnit(`${f}_ranged`, 0, x, y), foe = s.addUnit('goth_worker', 1, x + dx * R, y + dy * R), far = s.addUnit('goth_worker', 1, x - dx * 9.2, y - dy * 9.2);
  foe.stun = far.stun = 1e9; foe.hp = 1e6; s.stepFog(); assert(s.sees(0, foe), `${f}: видит на бросок`); assert(s.sees(1, u), `${f}: кто кидает, того видно`); assert(!s.sees(0, far), `${f}: дальше не видит`);
  s.command(0, { c: 'attack', ids: [u.id], t: foe.id }); for (let k = 0; k < 20 && !s.shots.length; k++) s.step(); // первый бросок: дальше двойник таролога может его подвинуть
  assert(s.shots.some(p => p.t === foe.id) && Math.hypot(u.x - x, u.y - y) < .1, `${f}: достаёт с места`);
}
// алкоголики приходят в себя, если их не трогают, остальные нет
{
  const s = new Sim(arena()), a = s.addUnit('alco_melee', 0, 40.5, 40.5), g = s.addUnit('gop_melee', 0, 44.5, 40.5), foe = s.addUnit('goth_worker', 1, 20.5, 20.5);
  s.hurt(a, 40, foe); s.hurt(g, 40, foe); a.ord = g.ord = null; for (const u of [a, g]) u.stun = 1e9; const h = a.hp;
  run(s, SOBER - 1); assert.equal(a.hp, h, 'сразу после драки не лечится'); run(s, 5); assert(a.hp > h && a.hp < DEF.alco_melee.hp); run(s, 30); assert.equal(a.hp, DEF.alco_melee.hp, 'не больше полного'); assert.equal(g.hp, DEF.gop_melee.hp - 40);
}
{
  const at = [40, 40], make = (kind, lamp = true) => new Sim({ ...arena(), kind, props: lamp ? [['lamp', ...at, 1, 1, 0]] : [] }, ['gop', 'goth'], true);
  const seen = (s, x, y) => { s.stepFog(); return s.lit(0, x, y); };
  { const s = make('night'), foe = s.addUnit('goth_melee', 1, 41, 40), u = s.addUnit('gop_melee', 0, 40.5, 40.5 + LAMP.near + .5);
    assert(!seen(s, 40.5, 40.5 - 7.5), 'издалека фонарь не помогает'); assert(seen(s, foe.x, foe.y), 'своими глазами видно и так');
    u.y -= 1; assert(seen(s, 40.5, 40.5 - 7), 'подошёл — видно шире'); assert(seen(s, 40.5 + 7, 40.5)); assert(!seen(s, 40.5 + LAMP.r + 1, 40.5));
    s.remove(u); assert(!seen(s, foe.x, foe.y), 'чужой у фонаря себя не выдаёт'); assert(!s.snapFor(0).e.some(q => q[0] === foe.id)); assert(s.lit(1, 40.5, 40.5 - 7), 'а сам видит'); }
  { const s = make('night', false), u = s.addUnit('gop_ranged', 0, 40.5, 40.5), foe = s.addUnit('goth_worker', 1, 40.5, 48.5); foe.stun = 1e9; foe.hp = 1e6; s.command(0, { c: 'amove', ids: [u.id], x: 40.5, y: 50 }); run(s, 12); assert(foe.hp < 1e6, 'стрелок подходит и стреляет'); assert(Math.hypot(foe.x - u.x, foe.y - u.y) < SIGHT.night.unit + .8, 'и бьёт только то, что видно'); }
  for (const [kind, lamp] of [['night', false], ['day', true]]) { const s = make(kind, lamp); s.addUnit('gop_melee', 0, 40.5, 44.5); assert(!seen(s, 40.5, 40.5 - 7)); }
  { const s = make('night', false), u = s.addUnit('gop_melee', 0, 40.5, 40.5), foe = s.addUnit('goth_worker', 1, 40.5, 49.5); u.hx = u.x; s.stepFog(); assert(!s.sees(0, foe)); assert(!s.acquire(u, 99), 'на невидимого не бросается'); foe.y = 45; s.stepFog(); assert.equal(s.acquire(u, 99), foe); }
}
// туман войны: чужих видно только рядом со своими, увиденный дом запоминается, без тумана видно всё
{
  assert(SIGHT.unit > AGGRO && SIGHT.unit > DEF.gop_ranged.range + 1);
  const m = { ...genMap(5), tram: null }, s = new Sim(m, ['gop', 'goth'], true), foe = mine(s, 1, 'base')[0], has = (o, e) => s.snapFor(o).e.some(q => q[0] === e.id);
  const u = s.addUnit('goth_melee', 1, ...s.path.nearestFree(foe.cx, foe.cy + 4));
  assert(!has(0, foe) && !has(0, u) && has(1, foe) && has(1, u)); assert([...s.all('unit')].filter(e => e.o === LOCAL).some(e => !has(0, e)), 'местные тоже в тумане');
  assert.equal(s.snapFor(0).e.filter(q => q[2] === NONE).length, m.res.length, 'свалки видно всегда'); assert.equal(s.snapFor(0).f[1], 0);
  s.command(0, { c: 'attack', ids: [], t: u.id });
  const spy = s.addUnit('gop_worker', 0, ...s.path.nearestFree(foe.cx, foe.cy + 7)); s.stepFog(); assert(has(0, foe) && has(0, u));
  const c = s.path.nearestFree(...m.starts[0].map(v => v + 5)); [spy.x, spy.y] = c; s.stepFog(); assert(has(0, foe), 'дом запомнился'); assert(!has(0, u));
  foe.hp = 7; assert.notEqual(s.snapFor(0).e.find(q => q[0] === foe.id)[10], 7, 'но таким, каким его видели');
  s.addPlace('goth_eco', 1, ...(() => { for (let y = 5; ; y++) for (let x = 5; x < 70; x++) if (Math.hypot(x - foe.x, y - foe.y) > 20 && [0, 1, 2].every(j => [0, 1, 2].every(i => !s.blocked[(y + j) * s.N + x + i]))) return [x, y]; })()); // чтобы партия не кончилась
  s.fx = []; s.remove(foe); assert.equal(s.fxFor(0, s.fx).length, 0); assert.equal(s.fxFor(1, s.fx).length, 1); assert(has(0, foe), 'о сносе в тумане не узнал');
  [spy.x, spy.y] = [foe.cx, foe.cy]; s.stepFog(); assert(!has(0, foe), 'пришёл и увидел, что дома нет');
  // цель ушла в туман — преследователь теряет её
  const a = s.addUnit('gop_melee', 0, ...c), far = s.addUnit('goth_melee', 1, ...s.path.nearestFree(c[0] + 5, c[1] + 2)); s.stepFog(); s.command(0, { c: 'attack', ids: [a.id], t: far.id }); assert.equal(a.ord.k, 'attack');
  [far.x, far.y] = s.path.nearestFree(foe.cx, foe.cy + 5); s.remove(spy); s.stepFog(); s.stepUnit(a); assert.equal(a.ord.k, 'amove');
  s.over = 0; assert.equal(s.snapFor(1).e.length, s.snapshot().e.length, 'после конца видно всё');
  const open = new Sim(m); assert.equal(open.snapFor(0).e.length, open.snapshot().e.length, 'в тренировке тумана нет');
}
// недостроенное здание: никого не нанимает, здоровье растёт со стройкой, туман не открывает
{
  const s = new Sim(arena(), ['gop', 'goth'], true), h = mine(s, 0, 'base')[0], x = 40, y = 40, m = DEF.gop_army.hp, seen = () => { s.stepFog(); return s.lit(0, x + 2, y + 9); };
  s.food[0] = 1e4; const w = s.addUnit('gop_worker', 0, x + 2, y - 1); s.command(0, { c: 'build', ids: [w.id], b: 'gop_army', x, y }); const b = mine(s, 0, 'army')[0], food = s.food[0], row = () => s.snapshot().e.find(q => q[0] === b.id);
  const hireAll = () => { s.command(0, { c: 'train', t: b.id, u: 'gop_melee' }); s.command(0, { c: 'train', ts: [b.id], u: 'gop_ranged' }); };
  assert.equal(b.hp, m * START_HP, 'у фундамента здоровья мало'); w.x = h.cx; w.y = h.cy; assert(!seen(), 'стройка туман не открывает'); assert(s.snapFor(0).e.some(q => q[0] === b.id), 'но хозяин её видит');
  [w.x, w.y] = [x + 2, y - .6]; w.path = null; while (b.prog < .5) { hireAll(); s.step(); } assert(!b.q.length && s.food[0] === food, 'найма до конца стройки нет'); assert(Math.abs(b.hp - builtHp(b.type, b.prog)) < 1e-6 && b.hp < m * .6, 'половина стройки — половина здоровья');
  const foe = s.addUnit('goth_melee', 1, h.cx, h.cy + 4), hp = b.hp; s.hurt(b, 300, foe); assert.equal(b.hp, hp - 300); assert.equal(row()[11], 300, 'экран узнаёт об уроне'); s.remove(foe);
  s.command(0, { c: 'help', ids: [w.id], t: b.id }); for (let i = 0; i < 600 && b.prog < 1; i++) s.step(); assert.equal(b.prog, 1); assert(Math.abs(b.hp - (m - 300)) < 1e-6, 'урон остался'); assert(!mine(s, 0, 'melee').length);
  s.remove(w); assert(seen(), 'готовое открывает туман'); hireAll(); assert.equal(b.q.length, 2, 'готовое нанимает');
}
// снимок говорит, к какой стройке идёт рабочий
{
  const s = new Sim(genMap(5)), home = mine(s, 0, 'base')[0]; hire(s, 1); s.food[0] = 1000;
  const b = spot(s, 'gop_eco', 0, home), w = mine(s, 0, 'worker')[0];
  [w.x, w.y] = s.path.nearestFree(home.cx + (home.cx > 40 ? -9 : 9), home.cy); w.path = null; run(s, .2);
  assert.equal(s.snapshot().e.find(q => q[0] === w.id)[12], -b.id);
}
// кого бьют: ближнего, но сначала тех, кто бьёт наших
{
  const s = new Sim({ ...arena(), posts: [], tram: null }), at = (t, o, x, y) => { const u = s.addUnit(t, o, x, y); u.stun = 1e9; return u; }; for (const e of [...s.all('unit')]) s.remove(e);
  const u = s.addUnit('gop_melee', 0, 40, 40), w = at('goth_worker', 1, 41.5, 40), a = at('goth_melee', 1, 45, 40), b = at('goth_ranged', 1, 40, 46), hit = (e, t) => { e.ord = t && { k: 'attack', t: t.id }; };
  assert.equal(s.acquire(u, AGGRO), w, 'рабочий рядом важнее бойца подальше'); hit(b, u); assert.equal(s.acquire(u, AGGRO), b, 'сначала тот, кто бьёт'); hit(a, u); assert.equal(s.acquire(u, AGGRO), a, 'стенка на стенку — ближний');
  hit(a); hit(b); w.x = 44; hit(w, u); a.x = 43; assert.equal(s.acquire(u, AGGRO), a, 'рабочий, который ещё не достаёт, не в счёт'); s.remove(a); s.remove(b); hit(w); w.x = 46;
  const h = s.finish(s.addPlace('goth_eco', 1, 36, 39)); assert.equal(s.acquire(u, AGGRO), h); assert.equal(s.acquire(u, AGGRO, true), w); s.remove(w);
  s.command(0, { c: 'amove', ids: [u.id], x: 40, y: 41 }); run(s, 2); assert.equal(u.ord.t, h.id); const c = at('goth_melee', 1, 43, 42); hit(c, u); run(s, 1); assert.equal(u.ord.t, c.id, 'начали бить — здание подождёт'); s.remove(c);
  s.command(0, { c: 'attack', ids: [u.id], t: h.id }); const d = at('goth_melee', 1, 42, 42); hit(d, u); run(s, 2); assert.equal(u.ord.t, d.id, 'указали здание — сначала отбивается'); s.remove(d); run(s, 1); assert.equal(u.ord.t, h.id, 'и возвращается к зданию'); s.remove(h);
  const e = at('goth_melee', 1, 44, 41), g = at('goth_melee', 1, 42, 42); g.hp = e.hp = 1e5; hit(g, u); s.command(0, { c: 'attack', ids: [u.id], t: e.id }); run(s, 2); assert.equal(u.ord.t, e.id, 'указали человека — бьёт его'); s.remove(e); run(s, 1); assert.equal(u.ord.t, g.id, 'потом выбирает сам'); s.remove(g);
  // раненого мента сами бросают, по щелчку добивают
  const cop = at('cop', LOCAL, 41, 40); [u.x, u.y] = [40, 40]; cop.post = { us: [cop], k: 'cop', at: [41, 40] }; u.ord = { k: 'attack', t: cop.id, auto: true, hx: 40, hy: 40 }; cop.hp = 40; s.hurt(cop, 1, u); assert(cop.limp); assert.notEqual(u.ord?.t, cop.id, 'бросил'); assert.equal(s.acquire(u, AGGRO), null);
  s.command(0, { c: 'attack', ids: [u.id], t: cop.id }); run(s, 5); assert(!s.ents.has(cop.id), 'по щелчку добил');
}
// толпа через весь посёлок
{
  const s = new Sim({ ...genMap(11), posts: [], tram: null }), foe = mine(s, 1, 'base')[0], [tx, ty] = s.path.nearestFree(foe.cx + (foe.cx > 40 ? -8 : 8), foe.cy - 8), home = mine(s, 0, 'base')[0], crowd = [];
  for (const e of [...s.ents.values()]) if (e.o === 1 && e.kind === 'unit') s.remove(e);
  for (let i = 0; i < 46; i++) crowd.push(s.spawn('gop_melee', home));
  s.command(0, { c: 'move', ids: ids(crowd), x: tx, y: ty }); run(s, 60);
  const far = crowd.filter(u => Math.hypot(u.x - tx, u.y - ty) > 11).length;
  console.log('не дошли', far, 'из', crowd.length); assert.equal(far, 0);
  for (const u of s.all('unit')) assert(s.path.free(u.x, u.y));
  // и сносит базу
  s.command(0, { c: 'amove', ids: ids(crowd), x: foe.cx, y: foe.cy });
  const t0 = performance.now(); let n = 0; while (s.over < 0 && n++ < 1200) s.step();
  assert.equal(s.over, 0, 'победа за снос всех зданий'); console.log('база снесена за', n / 20, 'с, шаг', ((performance.now() - t0) / n).toFixed(2), 'мс');
}
// бой: ближний сильнее вблизи, стрелок бьёт издалека, эффекты работают
{
  const seen = new Set();
  const fight = (A, B, budget = 900) => {
    let w = 0; const G = 12;
    for (let g = 0; g < G; g++) {
      const s = new Sim(arena(), [A, B]);
      for (const e of [...s.all('unit')]) s.remove(e);
      [A, B].forEach((f, o) => {
        let m = budget; const l = [];
        for (let i = 0; m >= 70; i++) { const t = `${f}_${i % 2 ? 'ranged' : 'melee'}`; m -= DEF[t].cost; if (m < 0) break; const u = s.spawn(t, mine(s, 0, 'base')[0]); u.o = o; u.x = 38 + (i % 5) * .8; u.y = o ? 44.5 : 36.5; if (!s.path.free(u.x, u.y)) [u.x, u.y] = s.path.nearestFree(u.x, u.y); l.push(u); }
        s.command(o, { c: 'amove', ids: ids(l), x: 40, y: o ? 37 : 43 });
      });
      let n = 0; const al = o => [...s.all('unit')].filter(u => u.o === o && !u.ghost).length;
      while (al(0) && al(1) && n++ < 2400) { s.step(); for (const u of s.all('unit')) { if (u.stun > s.tick) seen.add('stun'); if (u.slow > s.tick) seen.add('slow'); if (u.weak > s.tick) seen.add('weak'); if (u.charmed) seen.add('charm'); if (u.ghost) seen.add('ghost'); if (u.rush) seen.add('rush'); } }
      assert(n < 2400, 'бой заканчивается'); w += al(0) ? 1 : 0;
    }
    return `${w}:${G - w}`;
  };
  console.log('бои на равную сумму: гопники–готы', fight('gop', 'goth'), ' готы–алкоголики', fight('goth', 'alco'), ' алкоголики–гопники', fight('alco', 'gop'));
  assert.deepEqual([...seen].sort(), ['charm', 'ghost', 'rush', 'slow', 'stun', 'weak']);
  { const s = new Sim(genMap(5), ['goth', 'gop'], true, 0), u = s.addUnit('goth_ranged', 0, ...s.path.nearestFree(...s.map.starts[0])); s.stepFog(); s.fx = []; s.illusion(u);
    const f = s.fxFor(0, s.fx).find(q => q[1] === 'm'); assert(f && f[5] === u.id && s.ents.get(f[4]).ghost, 'хозяин узнаёт, чей двойник'); }
}
}
console.log('OK');
// поезд: шлагбаумы у каждой дороги, все ждут, кто остался на рельсах — сбит
if (part('train')) {
  const maps = []; for (let seed = 1; maps.length < 40; seed++) for (const [N, players] of [[80, 2], [100, 2], [110, 3]]) { const m = genMap(seed, N, ['prom', 'winter', 'night', 'day'][seed % 4], players); if (m.rails.length) maps.push([m, `карта ${seed}, ${N}`]); }
  const base = (m, posts = []) => { const s = new Game({ ...m, posts }, ['gop', 'goth', 'alco'], false, 0); for (const t of s.trains) t.at = 1e9; s.cars.next = 1e9; return s; }, call = (s, t, dir) => { s.launch(t); if (dir) t.dir = dir; t.at = 1e9; };
  for (const [m, id] of maps) {
    const { N, surf, gates } = m; assert(gates.length >= 4 && gates.length % 4 === 0, id); assert(!m.props.some(p => p[0] === 'wagon' || p[0] === 'loco'), 'на путях никто не стоит');
    m.rails.forEach((l, i) => { const { h, q } = lineOf(l), at = (a, b) => surf[h ? b * N + a : a * N + b];
      for (let a = 0; a < N; a++) if (at(a, q) === 9 || at(a, q - 1) === 9) assert(gates.some(g => g[4] === i && Math.abs((h ? g[0] : g[1]) - a) < 14), 'переезд без шлагбаума, ' + id);
      for (const [x, y, r, n, k] of gates) if (k === i) { const C = Math.cos(r * Math.PI / 2), S = -Math.sin(r * Math.PI / 2); assert(Math.abs(Math.abs((h ? y : x) - q) - 2.5) < .01); for (let d = 1; d < n - .7; d++) assert.equal(surf[Math.floor(y + S * d) * N + Math.floor(x + C * d)], 9, 'стрела над дорогой, ' + id); assert.notEqual(surf[Math.floor(y) * N + Math.floor(x)], 9); } });
  }
  // промежутки: на каждом пути от минуты до трёх, на промзоне от минуты до двух. Там состав идёт через переезд 30–45 секунд, и между составами переезд успевает открыться
  for (const prom of [false, true]) { const m = maps.find(([m]) => (m.kind === 'prom') === prom)[0], T = trainOf(m.kind), g = m.gates.find(g => g[4] === 0), pass = [], open = []; let shut = 0, free = 0, body = 0;
    const s = new Game({ ...m, posts: [] }, ['gop', 'goth', 'alco'], false, 0), at = [[], []], run = [false, false]; for (let i = 0; i < 20 * 60 * 40; i++) { s.tick++; s.stepTrains(); s.fx.length = 0; s.trains.forEach((t, k) => { if (t.s !== null && !run[k]) at[k].push(s.tick / 20); run[k] = t.s !== null; });
      const t = s.trains[0], on = t.s !== null && nearing(t, m.N, t.h ? g[0] : g[1]), over = on && nearing(t, m.N, t.h ? g[0] : g[1], 0); if (over) body++; else if (body) { pass.push(body / 20); body = 0; } if (on) { if (free && shut) open.push(free / 20); shut = 1; free = 0; } else free++; }
    if (prom) { assert(pass.length > 15 && pass.every(v => v > 29.5 && v < 46), 'идёт через переезд ' + pass.map(v => v | 0)); assert(Math.min(...open) > 15, 'открыт ' + Math.min(...open)); console.log('товарняк идёт, с:', Math.min(...pass) | 0, '–', Math.max(...pass) | 0, 'переезд открыт, с:', Math.min(...open) | 0, '–', Math.max(...open) | 0); }
    for (const l of at) { assert(l[0] >= T.first[0] && l[0] <= T.first[1] + 1); const d = l.slice(1).map((v, i) => v - l[i]); assert(d.every(v => v >= 59 && v <= T.every[1] + 1), d.join()); assert(Math.max(...d) - Math.min(...d) > 25, 'время случайное'); } }
  // приказ перейти: пока шлагбаум закрыт, на рельсы никто не выходит, потом все доходят живыми
  let held = 0;
  for (const [m, id] of maps) for (const dir of [1, -1]) {
    const s = base(m), t = s.trains[0], g = m.gates.find(g => g[4] === 0), { h, q } = t, C = Math.cos(g[2] * Math.PI / 2), S = -Math.sin(g[2] * Math.PI / 2), x = g[0] + C * 2.5, y = g[1] + S * 2.5, side = Math.sign((h ? y : x) - q), us = [];
    const put = (a, b) => h ? [x + a, q + side * b] : [q + side * b, y + a]; for (const [k, u] of [['worker', -1], ['melee', 0], ['ranged', 1], ['melee', 2]]) { const v = s.addUnit('gop_' + k, 0, ...s.path.nearestFree(...put(u, 6))); us.push(v); }
    const [tx, ty] = s.path.nearestFree(...put(0, -6)); call(s, t, dir); s.command(0, { c: 'move', ids: ids(us), x: tx, y: ty });
    const a = h ? x : y, over = new Set(); t.s = (dir > 0 ? a : m.N - a) - TRAIN.look * t.speed + 1; // шлагбаум только что закрылся
    for (let i = 0; i < 20 * (t.len / t.speed + 25); i++) { const was = us.map(u => s.trackAt(u.x, u.y)); s.step(); us.forEach((u, k) => { assert(s.ents.has(u.id), 'все живы, ' + id); if (was[k] !== 1 && s.trackAt(u.x, u.y) === 1) assert(!s.trainNear(u.x, u.y, TRAIN.edge), 'не лезут под поезд, ' + id); }); for (const u of us) if (((h ? u.y : u.x) - q) * side < -1) over.add(u.id); if (s.trainNear(x, y) && us.every(u => !u.st)) held++; }
    assert.equal(over.size, us.length, 'перешли все, ' + id);
  }
  assert(held > 5000, 'стояли у шлагбаума ' + held);
  // на рельсах: рабочий сходит, боец без дела и драка остаются под поездом, игрока предупредили
  for (const [m, id] of maps.slice(0, 12)) {
    const s = base(m), t = s.trains[0], c = [...Array(m.N).keys()].find(a => a > 25 && [-3, -2, -1, 0, 1, 2].every(b => [0, 1, 2, 3, 4, 5].every(k => s.path.free(...(t.h ? [a + k + .5, t.q + b + .5] : [t.q + b + .5, a + k + .5]))))); if (c === undefined) continue;
    const at = (k, b = .5) => t.h ? [c + k + .5, t.q + b] : [t.q + b, c + k + .5], w = s.addUnit('gop_worker', 0, ...at(0)), f = s.addUnit('gop_melee', 0, ...at(4)), l = s.addUnit('railman', LOCAL, ...at(2)); f.hp = 1e6; Object.assign(l, { post: { k: 'railman', us: [l], spots: [at(2)], at: at(2) }, wait: 0, calm: 1e9, shout: 1e9 }); w.rest = 1e9;
    call(s, t, 1); run(s, 8 + (m.N + 10) / t.speed + 4); assert(s.ents.has(w.id) && s.ents.has(l.id), 'рабочий и обходчик сошли, ' + id); assert(!s.ents.has(f.id), 'боец сбит, ' + id); assert(!s.events.some(e => /^Идёт поезд/.test(e[1])) && s.events.some(e => /сбил поезд/.test(e[1])));
  }
  // машины: дед и бобик ждут за шлагбаумом и целы, потом едут дальше
  let waits = 0; for (const [m, id] of maps) {
    const p = m.posts.find(p => p.k === 'ded'); if (!p) continue; const s = base(m, [p]), d = [...s.all('unit')][0]; for (const t of s.trains) t.at = 1 + Math.random() * 400;
    for (let i = 0; i < 20 * 240; i++) { s.step(); if (d.held === s.tick) { waits++; assert(!s.trackAt(d.x, d.y) || s.trackAt(d.x, d.y) === 2, id); } } assert(s.ents.has(d.id), 'дед цел, ' + id); assert(d.at > 0);
  }
  assert(waits > 200, 'дед ждал ' + waits);
  let cars = 0; for (const [m, id] of maps.slice(0, 20)) {
    const s = base(m), by = s.addUnit('gop_worker', 0, ...s.path.nearestFree(m.N / 2, m.N / 2)); by.stun = 1e9; by.hp = 1e9; const sq = s.dispatch({ by }); sq.bold = false; for (const t of s.trains) call(s, t);
    for (let i = 0; i < 20 * 130 && s.squads.length; i++) { s.step(); if (sq.car.held === s.tick) cars++; } assert(!sq.wreck, 'бобик цел, ' + id);
  }
  assert(cars > 50, 'бобик ждал ' + cars);
  // обычная жизнь посёлка с поездами: местные сами под поезд не лезут
  let dead = 0, trains = 0; for (const [m] of maps.slice(0, 10)) { const s = new Game(m, ['gop', 'goth', 'alco']), was = new Map(); for (const u of s.all('unit')) was.set(u.id, u); const under = s.underTrain; s.underTrain = function (t) { const l = under.call(this, t); dead += l.length; return l; }; let on = [0, 0]; for (let i = 0; i < 20 * 240; i++) { s.step(); s.trains.forEach((t, k) => { if (t.s !== null && !on[k]) trains++; on[k] = t.s !== null; }); } }
  console.log('поезда:', trains, 'сбитых за обычную жизнь:', dead); assert(dead <= trains * .15);
}
// ледяной пруд: есть на каждой зимней карте, ломается только от драки в толпе, топит всех, кто на нём, и замерзает снова
if (part('ice')) {
  let rivers = 0;
  for (const [N, players] of [[80, 2], [90, 2], [100, 2], [100, 3], [120, 4]]) for (let seed = 1; seed <= 25; seed++) {
    const m = genMap(seed, N, 'winter', players), id = `карта ${seed}, ${N}, игроков ${players}`; assert.equal(m.ponds.length, 2, id); assert.equal(genMap(seed, N, 'day', players).ponds.length, 0);
    for (let c = 0; c < N * N; c++) { const x = c % N + .5, y = (c / N | 0) + .5, on = m.ponds.some(p => shoreK(p, x, y) < 1), ice = m.surf[c] === ICE_SURF; if (on) assert(ice, id); if (ice) { if (Math.min(x, y, N - x, N - y) > 2) assert.equal(m.grid[c], 3, 'лёд свободен, ' + id); assert(on || m.water.some(l => { const [p, d] = nearest(l, x, y); return d < p[2] + .5; }), 'лёд только на пруду и на речке, ' + id); } }
    if (m.water.length) { rivers++; assert(!m.tram && !m.rails.length, 'рельсов через лёд нет, ' + id); assert(m.surf.some(v => v === 10), 'есть пешеходные мосты, ' + id); }
    const s = new Sim({ ...m, posts: [] }, ['gop', 'goth', 'alco', 'gop']); assert.equal(s.ice.length > 2, m.water.length > 0); for (const q of s.ice) { if (!q.river) assert(q.cells.length > 70); for (const c of q.cells) s.blocked[c] = 1; } // и с полыньями до всех свалок можно дойти
    assert.equal(s.ice.reduce((n, q) => n + q.cells.length, 0), m.surf.filter((v, c) => v === ICE_SURF && m.grid[c] === 3).length, 'каждая клетка льда чья-то, ' + id);
    for (const [x, y] of m.starts) for (const r of m.res) { const q = s.path.find(...s.path.nearestFree(x + 1.5, y + 3.5), r[0] + 2, r[1] + 2, r[0] + 2, r[1] + 2, 0).at(-1); assert(q && Math.hypot(q[0] - r[0] - 2, q[1] - r[1] - 2) < 1.5, 'полынья не отрезает свалку, ' + id); }
  }
  // a и b — сколько бойцов у игроков на льду, fight — бьются ли; стоят на месте, здоровья много
  const pond = (a, b, fight) => {
    const s = new Sim({ ...genMap(4, 80, 'winter'), posts: [], tram: null }), [x, y] = s.map.ponds[0], l = []; assert(s.ice.every(q => q.hold >= ICE.hold[0] && q.hold <= ICE.hold[1])); s.ice[0].hold = 14;
    for (let i = 0; i < a + b; i++) { const o = i < a ? 0 : 1, u = s.addUnit(o ? 'goth_melee' : 'gop_melee', o, x + (i % 5 - 2) * .9, y + (Math.floor(i / 5) - 1) * .9); u.hp = 1e6; u.stun = 1e9; l.push(u); }
    s.hit = () => { if (fight) s.hurt(l[0], 1, l.at(-1)); }; return { s, l, x, y };
  }, go = (s, sec) => { for (let i = 0; i < sec * 20; i++) { if (i % 20 === 0) s.hit(); s.step(); } }, said = s => s.events.map(e => e[1]).join('|');
  { const { s, l } = pond(5, 4, true); go(s, 15); assert(l.every(u => s.ents.has(u.id)), 'девятерых лёд держит'); assert(!/Лёд/.test(said(s))); assert.equal(s.snapshot().i[0], 0); }
  { const { s, l } = pond(13, 0, false); go(s, 15); assert(l.every(u => s.ents.has(u.id)) && s.snapshot().i[0] === 0, 'без драки тринадцать человек лёд держит'); }
  { const { s, l } = pond(14, 0, false); go(s, 1); assert(s.snapshot().i[0] > 0 && !/Лёд/.test(said(s))); go(s, 3); assert(l.every(u => !s.ents.has(u.id)), 'толпа проваливается и без драки'); }
  { // то же приказом, как у игрока: послал 14 человек на середину пруда
    const { s, x, y } = pond(0, 0, false), ids = Array.from({ length: 14 }, (_, i) => s.addUnit('gop_melee', 0, ...s.path.nearestFree(x + 10 + i % 4, y - 1 + (i >> 2))).id); s.command(0, { c: 'move', ids, x, y }); run(s, 15); assert(s.snapshot().i[0] < 0 && ids.some(i => !s.ents.has(i)), 'послали 14 человек на пруд'); }
  { const { s, l, x, y } = pond(6, 6, true), dry = s.addUnit('gop_melee', 0, ...s.path.nearestFree(x + 8, y)), cop = s.addUnit('cop', LOCAL, x, y + 2); cop.stun = dry.stun = 1e9;
    go(s, 1); assert(!/Лёд/.test(said(s)), 'о трещинах не предупреждают'); assert(s.snapshot().i[0] > 0); assert(l.every(u => s.ents.has(u.id)));
    go(s, 3); assert(l.every(u => !s.ents.has(u.id)) && !s.ents.has(cop.id), 'утонули все'); assert(s.ents.has(dry.id), 'на берегу живы'); assert(/Утонули ваши люди: 6/.test(said(s))); assert(s.fx.some(f => f[1] === 'i'));
    assert(!s.path.free(x, y) && s.snapshot().i[0] < 0 && s.snapshot().i[1] === 0); dry.stun = 0; s.command(0, { c: 'move', ids: [dry.id], x, y }); run(s, 10); assert(s.iceAt(dry.x, dry.y) < 0, 'в воду не идут');
    run(s, ICE.back); assert(s.path.free(x, y) && s.snapshot().i[0] === 0, 'замёрз'); assert(s.ice[0].hold !== 14 && s.ice[0].hold >= ICE.hold[0], 'у нового льда новый запас'); s.command(0, { c: 'move', ids: [dry.id], x, y }); run(s, 10); assert.equal(s.iceAt(dry.x, dry.y), 0, 'и снова держит'); }
  { const { s, l } = pond(6, 6, true); go(s, 1.5); assert(s.snapshot().i[0] > 0 && !/Лёд/.test(said(s))); const [x, y] = s.path.nearestFree(s.map.ponds[0][0] + 9, s.map.ponds[0][1]); for (const u of l.slice(1, 5)) { u.x = x; u.y = y; } go(s, 20); assert(l.every(u => s.ents.has(u.id)), 'увели лишних — лёд выдержал'); assert.equal(s.snapshot().i[0], 0, 'трещины заросли'); }
  { // в тумане трещин не видно, полынью видно всем
    const { s } = pond(6, 6, true); s.fog = true; for (const u of [...s.all('unit')]) if (u.o === 1) u.o = 0; s.stepFog(); s.ice[0].crack = .5; assert(s.snapFor(0).i[0] > 0); assert.equal(s.snapFor(1).i[0], 0); s.breakIce(s.ice[0], 0, []); assert(s.snapFor(1).i[0] < 0); }
  { // бобик на льду тонет вместе со всеми
    const { s, x, y } = pond(4, 4, true), v = [...s.all('unit')][0], q = s.dispatch({ by: v }); q.k = 'fight'; q.car.x = x; q.car.y = y + 1.5; s.breakIce(s.ice[0], 0, []); assert(q.wreck && !s.ents.has(q.car.id)); run(s, 100); assert(!s.squads.length); }
  assert(rivers > 30 && rivers < 95, `речка подо льдом бывает не всегда: ${rivers} из 125`);
  { // речка: хватает числа людей, драка не нужна; проламывается один кусок, соседние держат
    // нужна карта, где середина речки разрезана на куски, которые касаются друг друга: бывает, что куски разделяет мост
    const mid = s => s.ice.findIndex(q => q.river && q.cells.length > 35 && Math.min(q.x, q.y, 80 - q.x, 80 - q.y) > 10), next = (s, i) => s.ice.findIndex((o, j) => j !== i && o.cells.some(c => [1, -1, 80, -80].some(d => s.ice[i].cells.includes(c + d))));
    const fit = q => { const g = genMap(q, 80, 'winter'); if (!g.water.length) return false; const s = new Sim(g), i = mid(s); return i >= 0 && next(s, i) >= 0; }; let seed = 1; while (!fit(seed)) assert(++seed < 40);
    const m = { ...genMap(seed, 80, 'winter'), posts: [] }, list = iceList(m, FROST.len);
    const river = (n, hold) => {
      const s = new Sim(m), i = mid(s), q = s.ice[i], l = []; assert(q.hold >= ICE.hold[0] && q.hold <= ICE.hold[1]); q.hold = hold;
      const near = [...q.cells].sort((a, b) => Math.hypot(a % 80 + .5 - q.x, (a / 80 | 0) + .5 - q.y) - Math.hypot(b % 80 + .5 - q.x, (b / 80 | 0) + .5 - q.y));
      for (let k = 0; k < n; k++) { const u = s.addUnit('gop_melee', k % 2, near[k] % 80 + .5, (near[k] / 80 | 0) + .5); u.hp = 1e6; u.stun = 1e9; l.push(u); } return { s, i, q, l };
    };
    { const { s, i, l } = river(9, 10); run(s, 10); assert(l.every(u => s.ents.has(u.id)) && s.snapshot().i[i] === 0, 'меньше запаса — держит'); }
    { const { s, i, q, l } = river(12, 10), k = next(s, i);
      const c = s.ice[k].cells.find(c => !q.cells.includes(c)), dry = s.addUnit('goth_worker', 1, c % 80 + .5, (c / 80 | 0) + .5); dry.stun = 1e9; run(s, 2);
      assert(l.every(u => !s.ents.has(u.id)) && s.ents.has(dry.id), 'тонут только на своём куске'); const st = s.snapshot().i; assert(st[i] < 0 && st.every((v, j) => j === i || v === 0)); assert(/Утонули ваши люди: 6/.test(s.events.map(e => e[1]).join()));
      assert(q.cells.every(c => s.blocked[c])); run(s, ICE.back + 1); assert(q.cells.every(c => !s.blocked[c]) && q.hold >= ICE.hold[0] && s.snapshot().i[i] === 0, 'снова замёрз'); }
    { const { s, l } = river(11, 18); for (let k = 0; k < 100; k++) { if (k % 20 === 0) s.hurt(l[0], 1, l[1]); s.step(); } assert(l.every(u => !s.ents.has(u.id)), 'в драке речка держит не больше пруда'); }
    { // мало людей переходят всегда, большая толпа почти никогда
      const { x, y, l } = list.find((q, i) => q.l && new Sim(m).ice[i].cells.length > 35 && Math.min(q.x, q.y, 80 - q.x, 80 - q.y) > 10), [, , , a, b] = l[l.length >> 1], sunk = n => { let k = 0; for (let t = 0; t < 12; t++) { const s = new Sim(m), ids = []; for (let j = 0; j < n; j++) ids.push(s.addUnit('gop_melee', 0, ...s.path.nearestFree(x + a * 7 + (j % 5 - 2) * .8, y + b * 7 + ((j / 5 | 0) - 1) * .8)).id); s.command(0, { c: 'move', ids, x: x - a * 8, y: y - b * 8 }); run(s, 12); if (ids.some(id => !s.ents.has(id))) k++; } return k; };
      assert.equal(sunk(7), 0, 'семеро проходят всегда'); assert(sunk(30) >= 9, 'тридцать человек лёд не держит'); }
  }
  console.log(`лёд: проверен, речка на ${rivers} картах из 125`);
}
// машины: перекрёстки со светофорами на каждой карте, маршруты от края до края, на красный стоят, друг в друга не въезжают, людей сбивают
if (part('cars')) {
  const maps = []; let three = 0, dry = 0;
  for (const kind in KINDS) for (const [N, players] of [[80, 2], [90, 2], [100, 2], [100, 3], [120, 4]]) for (let seed = 1; seed <= 5; seed++) {
    const m = genMap(seed * 31, N, kind, players), id = `${kind} ${N}, игроков ${players}, карта ${seed * 31}`; maps.push([m, id]); assert(m.crosses.length === 2 || m.crosses.length === 3, id); if (kind !== 'sea' && !m.water.length) dry++; if (m.crosses.length > 2) { three++; assert(kind !== 'sea' && !m.water.length, 'через речку и у моря третьей улицы нет, ' + id); }
    m.crosses.forEach((c, j) => { const l = armsOf(m.roads, c); assert(l.length === (j < 2 ? 3 : 4), id); assert(l.some(a => a.g === 0) && l.some(a => a.g === 1)); assert.equal(m.lights.filter(q => q[3] === j).length, l.length, 'светофор на каждой улице, ' + id); });
    for (const [x, y] of m.lights) assert.notEqual(m.surf[(y | 0) * N + (x | 0)], 9, 'столб не на дороге, ' + id);
    const rs = routes(m); assert(rs.length >= 12, id); for (const r of rs) for (const [x, y] of r.pts) if (Math.min(x, y, N - x, N - y) > 0) assert.equal(m.surf[(y | 0) * N + (x | 0)], 9, 'полоса на дороге, ' + id);
  }
  assert(three > dry * .15 && three < dry * .8, `третий перекрёсток бывает не всегда: ${three} из ${dry}`);
  // зелёный никогда не горит обеим улицам сразу
  for (let j = 0; j < 3; j++) { const seen = new Set(); for (let t = 0; t < 2000; t++) { const a = signal(j, 0, t), b = signal(j, 1, t); seen.add(a); assert((a === 0 || a === 3) || (b === 0 || b === 3), 'кому-то всегда красный'); } assert.equal(seen.size, 4); }
  const line = new Map(); let queue = 0, most = 0, cars = 0, over = 0, ran = 0, sum = 0, workers = 0, wrecks = 0;
  for (const [m, id] of maps.filter((_, i) => i % 10 === 3)) {
    const s = new Game(m, ['gop', 'goth', 'alco', 'gop'].slice(0, m.starts.length)), hurt = s.hurt, was = new Map(), idle = new Map(), born = new Set();
    s.hurt = function (t, d, by) { if (DEF[by.type].hw) { assert.notEqual(t.o, LOCAL, 'местных машины не давят'); if (t.role === 'worker') workers++; } return hurt.call(this, t, d, by); };
    for (let i = 0; i < 20 * 150; i++) {
      s.step(); s.fx.length = 0; sum += s.cars.list.length;
      for (const u of s.cars.list) {
        if (u.hp <= 0) continue; born.add(u.id); cars++; const n = u.v < .1 && !s.cars.parked(u) ? (idle.get(u.id) || 0) + 1 : 0; if (s.queues(u)) { line.set(u.id, (line.get(u.id) || 0) + 1); idle.set(u.id, 0); queue = Math.max(queue, line.get(u.id)); } else { line.delete(u.id); idle.set(u.id, n); most = Math.max(most, n); } // у шлагбаума стоят дольше
        if (u.box && was.get(u.id) !== u.box) { was.set(u.id, u.box); if (!u.rash && !u.box.yard && signal(u.box.j, u.box.g, s.tick) % 3 === 0) ran++; }
        for (const v of s.cars.list) if (v.id > u.id && Math.hypot(u.x - v.x, u.y - v.y) < 1.05) over++;
      }
    }
    assert(born.size > 12, `машины ездят, ${id}: ${born.size}`); for (const u of s.ents.values()) if (DEF[u.type].hw) assert(s.cars.list.includes(u));
  }
  console.log('машины: шагов', cars, 'дольше всего стояла', most / 20, 'с; въехали друг в друга', over, '; на красный без лихачей', ran, '; сбито рабочих', workers);
  assert(most < 20 * 40, 'никто не застрял'); assert(queue < 20 * 60, 'у шлагбаума стоят, пока идёт поезд: ' + queue / 20); assert(over < cars * .003); assert.equal(ran, 0); assert(workers <= 3, 'рабочие смотрят по сторонам');
  // пусто на дороге: одна машина на прямом участке. rash — лихач
  const lone = (rash, type = 'zhiguli', n = 0) => { const m = { ...maps[n][0], posts: [], tram: null, rails: [] }, s = new Game(m, ['gop', 'goth'], false, 0); s.cars.next = 1e9; const u = s.cars.spawn(type); u.rash = rash; const r = u.r = s.cars.all.reduce((a, b) => a.L > b.L ? a : b); let k = 0; for (let i = 80; i < r.pts.length - 80 && !k; i++) if (r.slow.slice(i - 40, i + 40).every(q => !q) && r.boxes.every(b => Math.abs(b.a - i * .25) > 16) && Math.min(...r.pts[i], m.N - r.pts[i][0], m.N - r.pts[i][1]) > 6) k = i; assert(k); u.d = k * .25 - 9; s.cars.turn(u); return { s, u, at: r.pts[k] }; };
  const live = (s, u, sec, ok) => { for (let i = 0; i < sec * 20; i++) { s.step(); if (ok()) return true; } return false; };
  { const { s, u, at } = lone(false), v = s.addUnit('gop_melee', 0, ...at); v.stun = 1e9; live(s, u, 4, () => false); assert.equal(v.hp, DEF.gop_melee.hp, 'перед стоящим тормозит'); assert(u.v < .1); assert(live(s, u, 4, () => u.st === 6), 'сигналит');
    assert(live(s, u, 15, () => Math.hypot(u.x - at[0], u.y - at[1]) > 5 && u.v > 3), 'постояла и объехала'); assert.equal(v.hp, DEF.gop_melee.hp, 'расталкивает без урона'); }
  { const { s, u, at } = lone(true), v = s.addUnit('gop_melee', 0, ...at); v.stun = 1e9; assert(live(s, u, 4, () => v.hp < DEF.gop_melee.hp), 'лихач сбивает'); assert(v.hp > DEF.gop_melee.hp - DEF.zhiguli.dmg - 1); assert(!s.events.some(e => /напали/.test(e[1])), 'это не нападение'); assert.equal(v.ord, null, 'на машину не бросаются'); }
  { const { s, u, at } = lone(true, 'zil'), v = s.addUnit('gop_ranged', 0, ...at); v.stun = 1e9; v.hp = 20; live(s, u, 4, () => !s.ents.has(v.id)); assert(!s.ents.has(v.id)); assert(s.events.some(e => /сбила машина/.test(e[1]))); }
  { const { s, u, at } = lone(true), v = s.addUnit('cop', LOCAL, ...at); v.stun = 1e9; live(s, u, 6, () => false); assert.equal(v.hp, DEF.cop.hp, 'местных лихач тоже бережёт'); }
  { const { s, u } = lone(false), v = s.addUnit('gop_melee', 0, ...s.path.nearestFree(u.x + 3, u.y + 3)); s.command(0, { c: 'attack', ids: [v.id], t: u.id }); s.step(); assert.equal(u.hp, DEF.zhiguli.hp); assert(!v.ord || v.ord.t !== u.id, 'машину не бьют'); } // и сама она никого не ждёт
  { let hold = 0; for (const n of [0, 1, 2, 3]) { const { s, u, at } = lone(false, 'zhiguli', n), a = Math.atan2(at[1] - u.y, at[0] - u.x), w = s.addUnit('gop_worker', 0, ...s.path.nearestFree(at[0] - Math.sin(a) * 4, at[1] + Math.cos(a) * 4)); w.ord = { k: 'gather' }; w.path = [[at[0] + Math.sin(a) * 4, at[1] - Math.cos(a) * 4]]; u.d += 3; s.cars.turn(u); for (let i = 0; i < 60; i++) { if (s.waitsCar(w)) hold++; s.cars.drive(u); if (w.path?.length) s.walk(w); } assert.equal(w.hp, DEF.gop_worker.hp); } assert(hold > 12, 'рабочий пропускает машину: ' + hold); }
  { // автостанция: съезд до дороги, автобусы стоят на площадке, уезжают за край карты, приезжают новые
    const l = []; for (let seed = 1; l.length < 6; seed++) { const m = genMap(seed * 13, [80, 90, 100][seed % 3], Object.keys(KINDS)[seed % 6]); assert.equal(m.depots.length > 0, m.props.some(p => p[0] === 'station')); if (m.depots.length) l.push(m); assert(seed < 60, 'автостанции бывают'); }
    for (const m of l) {
      const id = `автостанция, ${m.kind} ${m.N}, карта ${m.seed}`, s = new Game({ ...m, posts: [] }, ['gop', 'goth'], false, 0), seen = new Map(); assert.equal(m.depots.length, 2);
      for (const d of m.depots) for (const [x, y] of d.drive) assert.equal(m.grid[(y | 0) * m.N + (x | 0)] % 3, 0, 'съезд свободен, ' + id);
      run(s, .1); const first = s.cars.list.filter(u => u.depot >= 0).map(u => u.id); assert(first.length >= 2, 'автобусы уже стоят, ' + id);
      for (let i = 0; i < 20 * 150; i++) { s.step(); s.fx.length = 0; for (const u of s.cars.list) if (u.r.halt) { if (!seen.has(u.id)) seen.set(u.id, false); if (!first.includes(u.id) && Math.abs(u.d - u.r.halt) < .2) seen.set(u.id, true); if (u.d > u.r.yard[0] && u.d < u.r.yard[1] && s.path.blocked) assert(!solid(m.grid[(u.y | 0) * m.N + (u.x | 0)]), 'автобус не едет сквозь стены, ' + id); } }
      assert(first.every(i => !s.ents.has(i)), 'первые уехали, ' + id); assert([...seen.values()].some(Boolean), 'новые приехали и встали, ' + id);
    }
  }
  // бобик едет по вызову сквозь поток и доезжает
  for (const [m, id] of maps.slice(0, 40).filter((_, i) => i % 4 === 0)) { const s = new Game({ ...m, posts: [], tram: null, rails: [] }, ['gop', 'goth', 'alco', 'gop'], false, 0); run(s, 25); const by = s.addUnit('gop_worker', 0, ...s.path.nearestFree(m.N / 2, m.N / 2)); by.stun = 1e9; const q = s.dispatch({ by }); q.bold = false; assert(live(s, by, 40, () => q.k !== 'ride'), 'бобик доехал, ' + id); }
}
// Уровни соперника: чем отличаются, честно ли играют
if (part('levels')) {
  // три уровня: простой и нормальный живут на одном месте, сложный ставит базы у ничьих свалок. Соперник отдаёт только приказы, сам в партии ничего не меняет
  let far = 0;
  ['day', 'winter', 'river', 'sea'].forEach((kind, n) => { for (const level in RIVAL) {
    const s = new Game(genMap(300 + n, 80, kind), [FACS[n % 3], FACS[(n + 1) % 3]]), r = new Rival(s, 1, level), id = `${level}, ${kind}`, k = RIVAL[level], away = () => mine(s, 1, 'base').filter(b => Math.hypot(b.cx - r.home.x, b.cy - r.home.y) > 16);
    for (let i = 0; i < 540 * 20 && s.over < 0; i++) {
      s.step(); s.fx.length = 0;
      if (s.tick % 400) { r.step(); continue; }
      const real = s.command, todo = [], look = () => JSON.stringify([s.food, [...s.ents.values()].map(e => [e.id, e.o, e.x, e.y, e.hp, e.prog, e.q])]), was = look();
      s.command = (o, c) => { assert.equal(o, 1, 'командует только за себя, ' + id); todo.push(c); }; r.step(); s.command = real;
      assert.equal(look(), was, 'соперник не меняет партию в обход приказов, ' + id); for (const c of todo) s.command(1, c);
    }
    if (level === 'hard') far += away().length > 0; else assert.equal(away().length, 0, 'живёт на одном месте, ' + id);
    if (s.over < 0) assert(mine(s, 1, 'eco').length >= k.eco.filter(q => q < 400).length, 'точки добычи стоят, ' + id);
  } });
  assert(far >= 3, `сложный ставит базы у соседних свалок: ${far} из 4`);

  // без рабочих никто ничего не построит, даже фундамент: ни приказом мимо правил, ни сам соперник
  for (const level in RIVAL) {
    const s = new Sim(genMap(3), ['gop', 'goth']), r = new Rival(s, 1, level), kill = () => { for (const u of mine(s, 1, 'worker')) s.remove(u); }, sites = () => [...s.all('building')].filter(b => b.o === 1 && b.prog < 1).length;
    s.food[1] = 5000; const [x, y] = r.site('eco'), w = (hire(s, 1), mine(s, 1, 'worker')[0]), f = s.addUnit('goth_melee', 1, w.x, w.y), n = [...s.all('building')].length;
    for (const ids of [[], [f.id], [99999], undefined]) s.command(1, { c: 'build', ids, b: 'goth_eco', x, y });
    assert.equal([...s.all('building')].length, n, 'без рабочего фундамент не ставится');
    s.command(1, { c: 'build', ids: [w.id], b: 'goth_eco', x, y }); assert.equal(sites(), 1, 'с рабочим ставится'); const money = s.food[1];
    kill(); r.think(200); assert.equal(sites(), 0, 'рабочих не осталось — фундамент отменён, ' + level); assert(s.food[1] <= money + DEF.goth_eco.cost, 'вернулась только цена стройки');
    for (let now = 201; now < 600; now++) { kill(); r.think(now); for (let i = 0; i < 20; i++) s.step(); assert.equal(sites(), 0, 'без рабочих новых фундаментов нет, ' + level); }
  }
}
// Слабый соперник в тренировке и обучение
if (part('rival')) {
  let reached = 0, games = 0;
  Object.keys(KINDS).forEach((kind, n) => {
    const s = new Game(genMap(100 + n, 80, kind), [FACS[n % 3], FACS[(n + 1) % 3]]), r = new Rival(s, 1), id = `${kind}, ${s.facs[1]}`; let most = 0, came = false;
    for (let i = 0; i < 570 * 20; i++) {
      s.step(); r.step(); const now = s.tick / 20; if (s.over >= 0) break;
      if (r.raid) { most = Math.max(most, r.raid.ids.size); came ||= r.raid.till > 0; assert(now >= RIVAL.easy.late, 'пока у игрока нет бойцов, первая волна ждёт, ' + id); }
      if (now === 240) { assert(mine(s, 1, 'worker').length >= 5, 'соперник завёл рабочих, ' + id); assert(mine(s, 1, 'army').some(b => b.prog >= 1), 'соперник построил здание с бойцами, ' + id); }
      if (now === 300) assert(mine(s, 1, 'eco').some(b => b.prog >= 1), 'соперник построил точку добычи, ' + id);
      if (now === 510) assert.equal(s.over, -1, 'слабый соперник не сносит беззащитного игрока сразу, ' + id);
    }
    assert(r.wave >= 1 && most <= Math.max(...RIVAL.easy.waves.slice(0, r.wave)), 'волны пошли, и они небольшие, ' + id); games++; reached += came;
  });
  assert(reached >= games / 2, `волны доходят до игрока: ${reached} из ${games}`);

  // появились бойцы у игрока — первая волна не ждёт до late; обычный игрок слабого побеждает. Без местных: простой бот на них теряет больше, чем на сопернике
  let won = 0;
  for (const [n, f] of FACS.entries()) {
    const s = new Game({ ...genMap(200 + n, 80, 'day'), posts: [] }, [f, FACS[(n + 1) % 3]]), a = new Bot(s, 0, { ...style(), wave: 600, workers: 11 }), r = new Rival(s, 1); let first = 0;
    for (let i = 0; i < 900 * 20 && s.over < 0; i++) { s.step(); r.step(); if (i % 10 === 0) a.think(); if (r.wave && !first) first = s.tick / 20; }
    assert(!first || first >= RIVAL.easy.first, 'раньше срока волн нет'); won += s.over === 0;
  }
  assert(won >= 2, `обычный игрок побеждает слабого соперника: ${won} из 3`);

  // соперник остался без базы, но с рабочими и деньгами — строит новую
  { const s = new Sim(genMap(3), ['gop', 'goth']), r = new Rival(s, 1); hire(s, 3); const b = mine(s, 1, 'army')[0] || s.finish(s.addPlace('goth_army', 1, ...r.site('army'))); s.food[1] = 500; s.remove(mine(s, 1, 'base')[0]); for (let i = 0; i < 60 * 20; i++) { s.step(); r.step(); } assert(b && mine(s, 1, 'base').some(q => q.prog >= 1), 'соперник отстроил базу'); }

  // справка и описания местных лор не раскрывают
  const help = /id="helpbox"[\s\S]*?<\/dl>/.exec(readFileSync(new URL('../src/index.html', import.meta.url), 'utf8'))[0];
  assert(!/полици|патрул|местны|поезд|трамва|лёд|льд|туман|бабк|гадалк|невест|лесник|бобик/i.test(help), 'справка о порядках мира молчит');
  for (const [t, d] of Object.entries(DEF)) if (d.role === 'local') assert(!/бейте|ударите|разозлите|отнима|добыч|стреля|держитесь|сбива/i.test(d.hint), 'описание не раскрывает лор: ' + t);
  // обучение: каждая подсказка читается у любой фракции, закрывается делом и не выдаёт порядков мира
  for (const f of FACS) {
    const e = (role, o = 0, more = {}) => ({ id: Math.random(), type: `${f}_${role}`, role, o, x: 5, y: 5, s: DEF[`${f}_${role}`].size || 0, kind: DEF[`${f}_${role}`].kind, prog: 100, q: [], ...more });
    const start = [e('base'), e('worker'), e('worker'), { type: 'dump', role: 'dump', o: NONE, x: 9, y: 9, s: 4 }, e('base', 1)], see = (l, food = 999, sel = []) => survey([...start, ...l], 0, f, sel, food);
    const done = [see([e('worker')]), null, see([e('army')]), see([e('army'), e('melee'), e('melee'), e('ranged')]), see([e('army'), e('eco')])];
    STEPS.forEach((p, i) => {
      for (const s of [see([]), see([], 10), see([e('army'), e('eco')], 999, [start[1]]), see([e('army', 0, { prog: 20 }), e('eco', 0, { prog: 20 })])]) {
        const text = p.text(s, FACTIONS[f]); assert(text.length > 20 && text.length < 170 && !/undefined|null|NaN/.test(text), 'подсказка: ' + text); assert(!/мент|полици|местн|поезд|трамва|лёд|дошик|туман|поп|бабк/i.test(text), 'о порядках мира молчим: ' + text); p.aim?.(s); p.press?.(s);
      }
      assert(p.done || p.hold, 'подсказка когда-нибудь закрывается'); if (done[i]) { assert(!p.done(see([]), {}), 'ещё не сделано'); assert(p.done(done[i], {}), 'сделано'); }
    });
  }
}
if (part('net')) {
  // сеть теряет каждый пятый пакет и путает порядок, а гость видит то же, что послал создатель
  const s = new Game(genMap(11), ['gop', 'goth'], true), first = s.snapFor(1), feed = new Feed(first), mir = new Mirror(first), flat = q => JSON.stringify({ ...q, x: 0, e: [...q.e].sort((a, b) => a[0] - b[0]) });
  let seed = 5, got = 0, big = 0, now = 0; const rnd = () => (seed = (seed * 1664525 + 1013904223) >>> 0) / 2 ** 32, sent = new Map(), fx = [], fxGot = [], air = [], view = new View(170, true);
  assert.equal(feed.next(s.snapFor(1), []), null, 'пока первый снимок не подтверждён, разницу слать не от чего'); feed.ack(first.t); view.push(JSON.parse(JSON.stringify(first)), 0);
  for (const o of [0, 1]) s.command(o, { c: 'train', t: mine(s, o, 'base')[0].id, u: `${s.facs[o]}_worker` });
  let last = null, still = 0, worst = 0, hops = 0, shown = null;
  for (let i = 0; i < 20 * 60; i++) {
    if (i === 300) for (const o of [0, 1]) for (let k = 0; k < 5; k++) s.addUnit(`${s.facs[o]}_melee`, o, ...s.path.nearestFree(45 + k, 45 + o * 2));
    if (i === 320) for (const o of [0, 1]) s.command(o, { c: 'amove', ids: ids(mine(s, o, 'melee')), x: 46, y: 46 });
    s.step(); const q = s.snapFor(1), f = s.fxFor(1, s.fx.splice(0)); sent.set(q.t, flat(q)); fx.push(...f.map(v => JSON.stringify(v)));
    const m = JSON.stringify(feed.next(q, f)); big = Math.max(big, m.length); if (rnd() > .2) air.push([i * 50 + 30 + rnd() * 90, m]);
    for (; now < i * 50; now += 16) {
      air.sort((a, b) => a[0] - b[0]);
      while (air.length && air[0][0] <= now) { const g = mir.take(JSON.parse(air.shift()[1])); if (!g) continue; got++; assert.equal(flat(g), sent.get(g.t), 'снимок собран точно'); fxGot.push(...g.x.map(v => JSON.stringify(v))); view.push(g, now); if (rnd() > .2) feed.ack(g.t); }
      const l = view.update(now).filter(e => e.kind === 'unit' && e.st === 1); view.fx.length = view.gone.length = view.drops.length = 0;
      if (now > 5000 && shown) { const go = l.filter(e => shown.has(e.id)), d = go.map(e => Math.hypot(e.x - shown.get(e.id)[0], e.y - shown.get(e.id)[1])); hops += d.filter(v => v > .4).length; still = go.length > 1 && !d.some(v => v > 1e-4) ? still + 16 : 0; worst = Math.max(worst, still); }
      shown = new Map(l.map(e => [e.id, [e.x, e.y]]));
    }
  }
  assert(got > 600, 'снимков дошло ' + got); assert(big < 4000, 'разница маленькая: ' + big); assert(fxGot.length > 20); assert.deepEqual(fxGot, fx.slice(0, fxGot.length), 'события боя дошли все, по порядку и по одному разу');
  assert(worst < 100, 'люди не замирают: ' + worst); assert.equal(hops, 0, 'и не прыгают'); assert.equal(view.stalls, 0);
  // связь пропала на секунду: люди немного идут по инерции и встают, потом без сбоев едем дальше
  const a = s.snapFor(1); s.command(1, { c: 'surrender' }); s.step(); const b = s.snapFor(1); assert.notEqual(diff(a, b).w, undefined, 'конец партии не потерялся'); assert.equal(flat(patch(a, JSON.parse(JSON.stringify(diff(a, b))))), flat(b));
  { const v = new View(170, true), u = x => ({ t: x, f: [0, 0], w: -1, d: [], r: -1, i: [], v: [], e: [[1, TYPES.indexOf('gop_worker'), 1, x * 10, 100, 0, 1, 0, 1, 40, 0, 0, 0]] }); let x = 0, t = 0;
    const at = () => v.update(t)[0].x; for (let k = 0; k < 40; k++) { v.push(u(k), t = k * 50); x = at(); }
    for (; t < 3000; t += 16) { const n = at(); assert(n >= x - 1e-9 && n - x < .1, 'по инерции плавно'); x = n; } assert(x > 3.9 && x < 4.6 && v.stalls === 1, 'дальше инерции не уходит ' + x);
    for (let k = 60; k < 100; k++) { v.push(u(k), k * 50); for (; t < k * 50 + 50; t += 16) { const n = at(); assert(Math.abs(n - x) < .5, 'догоняет без прыжка'); x = n; } } assert(x > 9, 'догнал ' + x); }
}
