// Соперник для тренировки, три уровня. Играет по тем же правилам, что и человек: только приказы через sim.command, без лишних денег.
// Развивается, держит дома несколько бойцов и время от времени отправляет волну, а сложный ещё ставит базы у соседних свалок. Чем уровни отличаются — числа RIVAL в defs.js.
import { DEF, LOCAL, NONE, RIVAL, TICK, canPlace } from './defs.js';

const SEC = 1000 / TICK, X = e => e.cx ?? e.x, Y = e => e.cy ?? e.y, dist = (a, b) => Math.hypot(X(a) - X(b), Y(a) - Y(b));
const OUT = 10; // база не дальше стольких клеток от свалки считается стоящей у неё
const HOME = 15; // боец не дальше стольких клеток от базы считается домашним

export class Bot {
  constructor(sim, o, level = 'easy') {
    const [x, y] = sim.map.starts[o]; this.home = { x: x + 1.5, y: y + 1.5 }; // тут была стартовая база: строимся и собираемся вокруг, даже если её снесли
    const k = this.k = RIVAL[level];
    Object.assign(this, { s: sim, o, f: sim.facs[o], hired: 0, wave: 0, next: k.first, raid: null, trek: null, bad: new Set(), sites: new Map(), full: {}, shun: new Map() }); // full — роль, под которую нет места, shun — свалки, у которых не вышло: до какой секунды о них забыть
  }
  step() { if (this.s.tick % SEC === 0 && this.s.over < 0 && !this.s.out[this.o]) this.think(this.s.tick / SEC); }
  go(c) { this.s.command(this.o, c); }
  mine(role) { return [...this.s.ents.values()].filter(e => e.o === this.o && !e.ghost && (!role || e.role === role)); }
  foes() { return [...this.s.ents.values()].filter(e => e.o < NONE && !this.s.allied(e.o, this.o) && !e.ghost); }

  think(now) {
    const { s, o, f, k } = this, all = this.mine('worker'), ready = r => this.mine(r).filter(b => b.prog >= 1), army = [...this.mine('melee'), ...this.mine('ranged')];
    this.tend(now, all); this.travel(now, all);
    const ws = all.filter(u => !this.trek?.ids.has(u.id)), want = this.trek ? 'base' : this.plan(now, all, army), price = want ? DEF[`${f}_${want}`].cost : 0;
    const camp = ready('army').length > 0, shops = this.mine('eco').length, thin = k.wise && camp && shops >= 2 && army.length < k.guard && want !== 'base'; // дома почти нет бойцов: сначала они, потом новые здания
    if (want && !thin && !this.trek && s.food[o] >= price && ws.length) this.build(want, ws, now);
    const danger = this.guest(this.foes()), spare = s.food[o] - (danger || thin ? camp && !shops ? DEF[`${f}_eco`].cost : 0 : want ? price : 0); // на стройку откладываем, но первых рабочих нанимаем всё равно, а когда дома враг, всё идёт на бойцов. Только на первую точку добычи бережём всегда: своя свалка кончится, и без неё денег больше не будет
    const bases = ready('base'), coming = bases.reduce((n, b) => n + b.q.length, 0), crew = b => all.filter(u => dist(u, b) < 12).length;
    const b = bases.filter(b => !b.q.length).sort((a, b) => crew(a) - crew(b))[0]; // нанимаем там, где рабочих меньше
    if (b && all.length + coming < k.workers && now >= this.hired && (all.length < 4 ? s.food[o] : spare) >= DEF[`${f}_worker`].cost) { this.go({ c: 'train', t: b.id, u: `${f}_worker` }); this.hired = now + k.hire; }
    const camps = ready('army').sort((a, b) => a.q.length - b.q.length); let near = this.mine('melee').length, far = this.mine('ranged').length;
    for (const a of ready('army')) for (const q of a.q) if (q.endsWith('ranged')) far++; else near++;
    let money = spare; // сколько ещё можно потратить на бойцов в эту секунду
    for (const a of camps) {
      const u = `${f}_${far * 2 < near ? 'ranged' : 'melee'}`; if (a.q.length >= k.queue || !k.all && near + far >= this.size() + k.guard || money < DEF[u].cost) break;
      this.go({ c: 'train', t: a.id, u }); money -= DEF[u].cost; if (u.endsWith('ranged')) far++; else near++;
    }
    this.fight(now, army);
  }
  size() { return this.k.waves[Math.min(this.wave, this.k.waves.length - 1)]; }
  // Чужой боец у нашего здания
  guest(foes) { const own = this.mine().filter(b => b.s); return foes.find(e => !e.s && e.role !== 'worker' && own.some(b => dist(b, e) < 12)); }

  // --- стройка ---
  // Чего не хватает к этому времени: роль здания. Нет рабочих — ничего и не затеваем
  plan(now, ws, army) {
    const { k } = this, has = r => this.mine(r).length, due = l => l.filter(q => now >= q).length, room = r => !(this.full[r] > now);
    if (!ws.length) return null;
    if (!has('base')) return 'base';
    if (has('army') < Math.min(1, due(k.army)) && room('army')) return 'army';
    if (this.outposts() < due(k.bases) && army.length >= k.escort && ws.length > 5 && !this.guest(this.foes()) && this.set(now, ws, army)) return 'base';
    if (has('eco') < due(k.eco) && room('eco')) return 'eco';
    if (has('army') < due(k.army) && room('army')) return 'army';
    return null;
  }
  // Забытую стройку доделываем, а если к ней не подойти, отменяем и ставим в другом месте
  tend(now, ws) {
    // Рабочих не осталось — достроить некому: фундамент не бросаем, а отменяем, деньги пойдут на нового рабочего. Не осталось и готовых зданий — нанять некого, это проигрыш, если нет хотя бы бойцов
    const own = this.mine(), raw = own.filter(b => b.s && b.prog < 1);
    if (!ws.length) { if (own.some(b => b.s && b.prog >= 1) || !own.some(u => !u.s)) for (const b of raw) this.go({ c: 'cancel', t: b.id }); return; }
    for (const b of raw) {
      if (!this.sites.has(b.id)) this.sites.set(b.id, now);
      if (now - this.sites.get(b.id) > 90) { this.bad.add(`${b.x},${b.y}`); this.go({ c: 'cancel', t: b.id }); }
      else if (!ws.some(u => u.ord?.k === 'build' && (u.ord.t === b.id || u.ord.next.includes(b.id)))) this.go({ c: 'help', t: b.id, ids: this.near(ws, b, 2) });
    }
  }

  // --- базы у соседних свалок ---
  dumps() { return [...this.s.ents.values()].filter(e => e.type === 'dump'); }
  // Сколько баз стоит у ничьих свалок, где ещё есть что брать
  outposts() { const l = this.dumps().filter(d => d.amount > 200 && dist(d, this.home) >= HOME); return this.mine('base').filter(b => l.some(d => dist(b, d) < OUT)).length; }
  // Выбираем свалку поближе к себе, где нет чужих зданий и своей базы, и отправляем туда двух рабочих с охраной. Фундамент ставят, только когда дойдут
  set(now, ws, army) {
    const { home, k } = this, foes = this.foes().filter(e => e.s), own = this.mine('base'), lair = this.s.map.starts[1 - this.o] || [0, 0];
    const l = this.dumps().filter(d => d.amount > 600 && dist(d, home) >= HOME && !(this.shun.get(d.id) > now) && !own.some(b => dist(b, d) < OUT) && !foes.some(e => dist(e, d) < 16) && dist(d, home) < 1.3 * dist(d, { x: lair[0], y: lair[1] }));
    const t = l.sort((a, b) => dist(a, home) - dist(b, home))[0]; if (!t || !this.site('base', t)) { if (t) this.shun.set(t.id, now + 300); return false; }
    const crew = ws.filter(u => u.ord?.k !== 'build' && dist(u, home) < HOME), ids = this.near(crew, home, 2); if (ids.length < 2) return false;
    const men = army.filter(u => !this.raid?.ids.has(u.id) && this.far(u) < HOME), way = this.route(crew[0], t, 5);
    this.trek = { t: t.id, ids: new Set(ids), men: new Set(this.near(men, home, k.escort)), way, from: now, i: 0 }; this.lead(); return true;
  }
  lead() { const r = this.trek, p = r.way[r.i]; this.go({ c: 'move', ids: [...r.ids], x: p[0], y: p[1] }); this.go({ c: 'amove', ids: [...r.men], x: p[0], y: p[1] }); }
  travel(now, all) {
    const r = this.trek; if (!r) return;
    const t = this.s.ents.get(r.t), l = all.filter(u => r.ids.has(u.id));
    if (!l.length || !t || now - r.from > 150) { this.shun.set(r.t, now + 150); this.trek = null; return; }
    const p = r.way[r.i], u = l[0], last = r.i === r.way.length - 1;
    if (dist(u, t) < 8 || last && Math.hypot(u.x - p[0], u.y - p[1]) < 3) {
      const type = `${this.f}_base`, at = this.site('base', t); if (!at) { this.shun.set(r.t, now + 300); this.trek = null; return; }
      if (this.s.food[this.o] >= DEF[type].cost) { this.go({ c: 'build', ids: l.map(u => u.id), b: type, x: at[0], y: at[1] }); this.trek = null; }
    } else if (Math.hypot(u.x - p[0], u.y - p[1]) < 3) { r.i++; this.lead(); }
    else if (l.some(u => u.ord?.k !== 'move')) this.lead();
  }
  near(l, p, n) { return [...l].sort((a, b) => dist(a, p) - dist(b, p)).slice(0, n).map(u => u.id); }
  // Точки добычи и здания с бойцами ставим у той своей базы, где их меньше, но первые — дома
  build(role, ws, now) {
    const type = `${this.f}_${role}`, same = this.mine(role), spots = [this.home, ...(role === 'base' ? [] : this.mine('base').filter(b => b.prog >= 1 && dist(b, this.home) >= HOME))], n = p => same.filter(b => dist(b, p) < HOME).length - (p === this.home ? 1.5 : 0);
    for (const q of spots.sort((a, b) => n(a) - n(b))) {
      const p = this.site(role, q); if (!p) continue;
      const free = ws.filter(u => u.ord?.k !== 'build'), l = free.length ? free : ws; this.go({ c: 'build', ids: this.near(l, { x: p[0], y: p[1] }, 2), b: type, x: p[0], y: p[1] }); return;
    }
    this.full[role] = now + 60;
  }
  // Ближайшее к точке at (дом, своя база или свалка) место, где вокруг стен можно пройти. Дорогу от базы к свалке не загораживаем
  site(role, at = this.home) {
    const type = `${this.f}_${role}`, { s } = this, home = { x: X(at), y: Y(at) }, R = at.type === 'dump' ? 9 : 16, { N, grid } = s.map, z = DEF[type].size, taken = (i, j) => s.occ[j * N + i], l = [];
    const dumps = this.dumps().filter(e => dist(e, home) < HOME);
    const inWay = (x, y) => dumps.some(d => { const a = X(d) - home.x, b = Y(d) - home.y, k = Math.max(0, Math.min(1, ((x - home.x) * a + (y - home.y) * b) / (a * a + b * b))); return Math.hypot(home.x + a * k - x, home.y + b * k - y) < z / 2 + 2; });
    for (let y = Math.floor(home.y) - R; y < home.y + R; y++) for (let x = Math.floor(home.x) - R; x < home.x + R; x++) {
      const cx = x + z / 2, cy = y + z / 2, d = Math.hypot(cx - home.x, cy - home.y);
      if (d < R && !this.bad.has(`${x},${y}`) && canPlace(type, x, y, N, grid, taken) && !(role !== 'base' && inWay(cx, cy))) l.push([d, x, y]);
    }
    for (const [, x, y] of l.sort((a, b) => a[0] - b[0])) {
      let free = true; for (let j = -1; free && j <= z; j++) for (let i = -1; i <= z; i++) if (!s.path.free(x + i, y + j)) { free = false; break; }
      if (free) return [x, y];
    }
    return l[0] && l[0].slice(1);
  }

  // --- бойцы ---
  // Волна идёт в обход местных, иначе она почти никогда не доходит: из нескольких дорог берём ту, где их меньше. Возвращаем точки, последняя — недалеко от цели, за gap клеток
  route(from, t, gap = 14) {
    const { s, home } = this, N = s.map.N, tx = X(t), ty = Y(t), L = Math.hypot(tx - home.x, ty - home.y) || 1, nx = (ty - home.y) / L, ny = (home.x - tx) / L, men = [...s.all('unit')].filter(u => u.o === LOCAL && !DEF[u.type].drives);
    const stop = Math.min(.8, gap / L), end = [tx + (home.x - tx) * stop, ty + (home.y - ty) * stop]; let best = null, bv = 1e9;
    for (const k of [0, .2, -.2, .4, -.4, .6, -.6]) {
      const at = q => Math.min(N - 3, Math.max(3, q)), pts = [...(k ? [[at((home.x + tx) / 2 + nx * N * k), at((home.y + ty) / 2 + ny * N * k)]] : []), end].map(p => s.path.nearestFree(...p));
      let [x, y] = [from.x, from.y], v = 0; const met = new Set();
      for (const p of pts) for (const [a, b] of s.path.find(x, y, p[0] | 0, p[1] | 0, p[0] | 0, p[1] | 0, 0, p)) {
        const d = Math.hypot(a - x, b - y), n = Math.ceil(d / 2); v += d;
        for (let i = 1; i <= n; i++) for (const u of men) if (Math.hypot(x + (a - x) * i / n - u.x, y + (b - y) * i / n - u.y) < DEF[u.type].sight + 2) met.add(u);
        x = a; y = b;
      }
      if ((v += met.size * 25) < bv) { bv = v; best = pts; }
    }
    return best;
  }
  // Как далеко от ближайшей своей базы
  far(e) { return Math.min(dist(e, this.home), ...this.mine('base').map(b => dist(e, b))); }
  fight(now, army) {
    const { k } = this, foes = this.foes(), houses = foes.filter(e => e.s), idle = l => l.filter(u => !u.ord).map(u => u.id), out = e => dist(e, this.home), aim = houses.sort((a, b) => out(a) - out(b))[0], hot = e => e.role === 'melee' || e.role === 'ranged';
    if (this.raid) {
      const r = this.raid, l = army.filter(u => r.ids.has(u.id)), way = r.way[0];
      if (aim && !r.till && l.some(u => dist(u, aim) < 12)) r.till = now + k.stay;
      if (k.wise && r.till && l.length) { // считаем силы вокруг: проигрываем — уходим, выигрываем — остаёмся
        const cost = q => q.reduce((n, u) => n + DEF[u.type].cost * u.hp / DEF[u.type].hp, 0), us = cost(l), them = cost(foes.filter(e => hot(e) && l.some(u => dist(u, e) < 10)));
        if (them > us * 1.8) r.till = now; else if (them < us * .7) r.till = Math.max(r.till, now + 15);
      }
      if (!l.length || !aim || now >= (r.till || r.from + 180)) { // волна кончилась: выжившие уходят домой
        this.raid = null; this.next = now + k.every; if (l.length) this.go({ c: 'move', ids: l.map(u => u.id), x: this.home.x, y: this.home.y });
      } else if (way) { // в пути: ждём отставших у каждой точки, но недолго
        const late = l.filter(u => Math.hypot(u.x - way[0], u.y - way[1]) > 4); if (late.length < l.length) r.wait ||= now;
        if (!late.length || r.wait && now - r.wait > 6) { r.way.shift(); r.wait = 0; this.march(r, l.map(u => u.id), aim); } else if (idle(late).length) this.march(r, idle(late), aim);
      } else if (idle(l).length) this.march(r, idle(l), aim);
    }
    const rest = army.filter(u => !this.raid?.ids.has(u.id) && !this.trek?.men.has(u.id)), at = rest.filter(u => this.far(u) < HOME), away = rest.filter(u => this.far(u) >= HOME && !u.ord);
    if (away.length) this.go({ c: 'move', ids: away.map(u => u.id), x: this.home.x, y: this.home.y });
    const guest = this.guest(foes);
    if (guest) return this.go({ c: 'amove', ids: idle(at), x: guest.x, y: guest.y }); // дома враг: сначала отбиваемся
    if (this.raid || !aim || now < this.next || at.length < this.size() || now < k.late && !foes.some(hot)) return;
    const go = at.slice(0, k.all ? Math.max(this.size(), at.length - k.guard) : this.size()), ids = go.map(u => u.id); this.wave++;
    this.raid = { ids: new Set(ids), way: this.route(go[0], aim), from: now, till: 0, wait: 0 }; this.march(this.raid, ids, aim);
  }
  march(r, ids, aim) { const p = r.way[0]; this.go(p ? { c: 'move', ids, x: p[0], y: p[1] } : { c: 'amove', ids, x: X(aim), y: Y(aim) }); }
}
