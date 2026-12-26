// Слабый соперник для тренировки. Играет по тем же правилам, что и человек: только приказы через sim.command, без лишних денег.
// Развивается не спеша, держит дома пару бойцов и время от времени отправляет небольшую волну. Числа — RIVAL в defs.js.
import { DEF, LOCAL, NONE, RIVAL, TICK, canPlace } from './defs.js';

const SEC = 1000 / TICK, X = e => e.cx ?? e.x, Y = e => e.cy ?? e.y, dist = (a, b) => Math.hypot(X(a) - X(b), Y(a) - Y(b));
const HOME = 15; // боец не дальше стольких клеток от базы считается домашним

export class Bot {
  constructor(sim, o) {
    const [x, y] = sim.map.starts[o]; this.home = { x: x + 1.5, y: y + 1.5 }; // тут была стартовая база: строимся и собираемся вокруг, даже если её снесли
    Object.assign(this, { s: sim, o, f: sim.facs[o], hired: 0, wave: 0, next: RIVAL.first, raid: null, bad: new Set(), sites: new Map() });
  }
  step() { if (this.s.tick % SEC === 0 && this.s.over < 0 && !this.s.out[this.o]) this.think(this.s.tick / SEC); }
  go(c) { this.s.command(this.o, c); }
  mine(role) { return [...this.s.ents.values()].filter(e => e.o === this.o && !e.ghost && (!role || e.role === role)); }
  foes() { return [...this.s.ents.values()].filter(e => e.o < NONE && !this.s.allied(e.o, this.o) && !e.ghost); }

  think(now) {
    const { s, o, f } = this, ws = this.mine('worker'), ready = r => this.mine(r).filter(b => b.prog >= 1), army = [...this.mine('melee'), ...this.mine('ranged')];
    const want = this.plan(now); this.tend(now, ws);
    if (want && s.food[o] >= DEF[want].cost && ws.length) this.build(want, ws);
    const spare = s.food[o] - (want ? DEF[want].cost : 0); // на стройку откладываем, но первых рабочих нанимаем всё равно
    const b = ready('base').find(b => !b.q.length);
    if (b && ws.length < RIVAL.workers && now >= this.hired && (ws.length < 4 ? s.food[o] : spare) >= DEF[`${f}_worker`].cost) { this.go({ c: 'train', t: b.id, u: `${f}_worker` }); this.hired = now + RIVAL.hire; }
    const a = ready('army').find(b => !b.q.length), u = `${f}_${this.mine('ranged').length * 2 < this.mine('melee').length ? 'ranged' : 'melee'}`;
    if (a && army.length < this.size() + RIVAL.guard && spare >= DEF[u].cost) this.go({ c: 'train', t: a.id, u });
    this.fight(now, army);
  }
  size() { return RIVAL.waves[Math.min(this.wave, RIVAL.waves.length - 1)]; }

  // --- стройка ---
  // Чего не хватает к этому времени
  plan(now) {
    const has = r => this.mine(r).length, t = r => `${this.f}_${r}`;
    if (!has('base')) return t('base');
    if (!has('army') && now >= RIVAL.army) return t('army');
    if (has('eco') < RIVAL.eco.filter(q => now >= q).length) return t('eco');
    return null;
  }
  // Забытую стройку доделываем, а если к ней не подойти, отменяем и ставим в другом месте
  tend(now, ws) {
    for (const b of this.mine()) if (b.s && b.prog < 1) {
      if (!this.sites.has(b.id)) this.sites.set(b.id, now);
      if (now - this.sites.get(b.id) > 90) { this.bad.add(`${b.x},${b.y}`); this.go({ c: 'cancel', t: b.id }); }
      else if (!ws.some(u => u.ord?.k === 'build' && (u.ord.t === b.id || u.ord.next.includes(b.id)))) this.go({ c: 'help', t: b.id, ids: this.near(ws, b, 2) });
    }
  }
  near(l, p, n) { return [...l].sort((a, b) => dist(a, p) - dist(b, p)).slice(0, n).map(u => u.id); }
  build(type, ws) {
    const p = this.site(type); if (p) this.go({ c: 'build', ids: this.near(ws, { x: p[0], y: p[1] }, 2), b: type, x: p[0], y: p[1] });
  }
  // Ближайшее к дому место, где вокруг стен можно пройти. Дорогу от базы к свалке не загораживаем
  site(type) {
    const { s, home } = this, { N, grid } = s.map, z = DEF[type].size, taken = (i, j) => s.occ[j * N + i], l = [];
    const dumps = [...s.ents.values()].filter(e => e.type === 'dump' && dist(e, home) < HOME);
    const inWay = (x, y) => dumps.some(d => { const a = X(d) - home.x, b = Y(d) - home.y, k = Math.max(0, Math.min(1, ((x - home.x) * a + (y - home.y) * b) / (a * a + b * b))); return Math.hypot(home.x + a * k - x, home.y + b * k - y) < z / 2 + 2; });
    for (let y = Math.floor(home.y) - 16; y < home.y + 16; y++) for (let x = Math.floor(home.x) - 16; x < home.x + 16; x++) {
      const cx = x + z / 2, cy = y + z / 2, d = Math.hypot(cx - home.x, cy - home.y);
      if (d < 16 && !this.bad.has(`${x},${y}`) && canPlace(type, x, y, N, grid, taken) && !(type !== `${this.f}_base` && inWay(cx, cy))) l.push([d, x, y]);
    }
    for (const [, x, y] of l.sort((a, b) => a[0] - b[0])) {
      let free = true; for (let j = -1; free && j <= z; j++) for (let i = -1; i <= z; i++) if (!s.path.free(x + i, y + j)) { free = false; break; }
      if (free) return [x, y];
    }
    return l[0] && l[0].slice(1);
  }

  // --- бойцы ---
  // Волна идёт в обход местных, иначе она почти никогда не доходит: из нескольких дорог берём ту, где их меньше. Возвращаем точки, последняя — недалеко от цели
  route(from, t) {
    const { s, home } = this, N = s.map.N, tx = X(t), ty = Y(t), L = Math.hypot(tx - home.x, ty - home.y) || 1, nx = (ty - home.y) / L, ny = (home.x - tx) / L, men = [...s.all('unit')].filter(u => u.o === LOCAL && !DEF[u.type].drives);
    const stop = Math.min(.8, 14 / L), end = [tx + (home.x - tx) * stop, ty + (home.y - ty) * stop]; let best = null, bv = 1e9;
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
  fight(now, army) {
    const foes = this.foes(), houses = foes.filter(e => e.s), idle = l => l.filter(u => !u.ord).map(u => u.id), far = e => dist(e, this.home), aim = houses.sort((a, b) => far(a) - far(b))[0];
    if (this.raid) {
      const r = this.raid, l = army.filter(u => r.ids.has(u.id)), way = r.way[0];
      if (aim && !r.till && l.some(u => dist(u, aim) < 12)) r.till = now + RIVAL.stay;
      if (!l.length || !aim || now >= (r.till || r.from + 180)) { // волна кончилась: выжившие уходят домой
        this.raid = null; this.next = now + RIVAL.every; if (l.length) this.go({ c: 'move', ids: l.map(u => u.id), x: this.home.x, y: this.home.y });
      } else if (way) { // в пути: ждём отставших у каждой точки, но недолго
        const late = l.filter(u => Math.hypot(u.x - way[0], u.y - way[1]) > 4); if (late.length < l.length) r.wait ||= now;
        if (!late.length || r.wait && now - r.wait > 6) { r.way.shift(); r.wait = 0; this.march(r, l.map(u => u.id), aim); } else if (idle(late).length) this.march(r, idle(late), aim);
      } else if (idle(l).length) this.march(r, idle(l), aim);
    }
    const rest = army.filter(u => !this.raid?.ids.has(u.id)), at = rest.filter(u => far(u) < HOME), away = rest.filter(u => far(u) >= HOME && !u.ord);
    if (away.length) this.go({ c: 'move', ids: away.map(u => u.id), x: this.home.x, y: this.home.y });
    const own = this.mine().filter(b => b.s), guest = foes.find(e => !e.s && e.role !== 'worker' && own.some(b => dist(b, e) < 12));
    if (guest) return this.go({ c: 'amove', ids: idle(at), x: guest.x, y: guest.y }); // дома враг: сначала отбиваемся
    if (this.raid || !aim || now < this.next || at.length < this.size() || now < RIVAL.late && !foes.some(e => e.role === 'melee' || e.role === 'ranged')) return;
    const go = at.slice(0, this.size()), ids = go.map(u => u.id); this.wave++;
    this.raid = { ids: new Set(ids), way: this.route(go[0], aim), from: now, till: 0, wait: 0 }; this.march(this.raid, ids, aim);
  }
  march(r, ids, aim) { const p = r.way[0]; this.go(p ? { c: 'move', ids, x: p[0], y: p[1] } : { c: 'amove', ids, x: X(aim), y: Y(aim) }); }
}
