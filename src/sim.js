// Симуляция. Работает только у создателя сессии; оба игрока видят её через снимки.
import { DEF, TYPES, TI, TICK, UNIT_CAP, BUILDING_CAP, QUEUE_MAX, START_FOOD, CARRY, BUILDABLE, canPlace } from './defs.js';
import { Pather } from './path.js';

const DT = TICK / 1000;
const num = v => typeof v === 'number' && Number.isFinite(v);

export class Sim {
  constructor(map) {
    Object.assign(this, { map, N: map.N, tick: 0, nextId: 1, food: [START_FOOD, START_FOOD], ents: new Map(), events: [] });
    this.blocked = Uint8Array.from(map.grid);
    this.occ = new Uint8Array(this.N * this.N);
    this.path = new Pather(this.N, this.blocked);
    for (const [x, y, n] of map.res) this.addPlace('berries', 2, x, y).amount = n;
    map.starts.forEach(([x, y], o) => {
      const b = this.addPlace('town', o, x, y); b.prog = 1;
      for (let i = 0; i < 4; i++) {
        const u = this.spawn('worker', b);
        this.orderGather(u, this.nearestFood(u, 14)?.id);
      }
    });
  }

  // --- сущности ---
  addPlace(type, o, x, y) {
    const s = DEF[type].size;
    const e = { id: this.nextId++, type, kind: DEF[type].kind, o, x, y, s, cx: x + s / 2, cy: y + s / 2, prog: 0, q: [], tp: 0, rally: null, nb: 0 };
    this.ents.set(e.id, e); this.stampPlace(e, 1);
    return e;
  }
  stampPlace(e, v) {
    for (let j = 0; j < e.s; j++) for (let i = 0; i < e.s; i++) {
      const c = (e.y + j) * this.N + e.x + i;
      this.occ[c] = v; if (!DEF[e.type].walk) this.blocked[c] = v;
    }
  }
  remove(e) { this.ents.delete(e.id); if (e.s) this.stampPlace(e, 0); }
  spawn(type, b) {
    const t = b.rally || { x: this.N / 2, y: this.N / 2 }, a = Math.atan2(t.y - b.cy, t.x - b.cx) + (Math.random() - .5) * .9;
    const r = b.s * .5 + 1;
    const [x, y] = this.path.nearestFree(b.cx + Math.cos(a) * r * 1.15, b.cy + Math.sin(a) * r * 1.15);
    const u = { id: this.nextId++, type, kind: 'unit', o: b.o, x, y, a: Math.PI / 2, carry: 0, st: 0, ord: null, path: null, stuck: 0, lx: x, ly: y };
    this.ents.set(u.id, u);
    return u;
  }
  *all(kind) { for (const e of this.ents.values()) if (e.kind === kind) yield e; }
  count(kind, o) { let n = 0; for (const e of this.all(kind)) if (e.o === o) n++; return n; }
  say(o, m) { this.events.push([o, m]); }

  // --- еда ---
  isFood(e, o) { return !!e && (e.type === 'berries' ? e.amount > 0 : e.type === 'farm' && e.o === o && e.prog >= 1); }
  slotsTaken(t, except) {
    const s = new Set();
    for (const u of this.all('unit')) if (u !== except && u.ord?.k === 'gather' && u.ord.t === t.id) s.add(u.ord.slot);
    return s;
  }
  freeSlot(t, u) {
    const s = this.slotsTaken(t, u);
    for (let i = 0; i < DEF[t.type].slots; i++) if (!s.has(i)) return i;
    return -1;
  }
  slotPos(t, i) {
    if (t.type === 'farm') return [t.cx + (i % 2 ? .75 : -.75), t.cy + (i < 2 ? -.55 : .75)];
    const a = (i + .5) / DEF[t.type].slots * Math.PI * 2;
    return [t.cx + Math.cos(a) * 1.55, t.cy + Math.sin(a) * 1.55];
  }
  nearestFood(u, max) {
    let best = null, bd = max;
    for (const e of this.ents.values()) if (e.s && this.isFood(e, u.o)) {
      const d = Math.hypot(e.cx - u.x, e.cy - u.y);
      if (d < bd && this.freeSlot(e, u) >= 0) { bd = d; best = e; }
    }
    return best;
  }
  orderGather(u, id) {
    if (u.type !== 'worker') return false;
    let t = this.ents.get(id);
    if (!this.isFood(t, u.o)) return false;
    let slot = this.freeSlot(t, u);
    if (slot < 0) {
      t = this.nearestFood({ x: t.cx, y: t.cy, o: u.o }, 14);
      if (!t) return false;
      slot = this.freeSlot(t, u);
    }
    u.ord = { k: 'gather', t: t.id, slot, ph: u.carry ? 'back' : 'go', tm: 0 };
    u.path = null;
    return true;
  }

  // --- приказы игроков (данные из сети, поэтому проверяем всё) ---
  command(o, c) {
    if (!c || typeof c !== 'object') return;
    const own = id => { const e = this.ents.get(id); return e && e.o === o ? e : null; };
    const units = Array.isArray(c.ids) ? [...new Set(c.ids.slice(0, 200))].map(own).filter(e => e?.kind === 'unit') : [];
    const px = num(c.x) ? Math.min(this.N - .01, Math.max(0, c.x)) : null, py = num(c.y) ? Math.min(this.N - .01, Math.max(0, c.y)) : null;
    switch (c.c) {
      case 'move': if (px !== null && py !== null) this.moveGroup(units, px, py); break;
      case 'stop': for (const u of units) { u.ord = null; u.path = null; } break;
      case 'gather': {
        const t = this.ents.get(c.t);
        if (!this.isFood(t, o)) break;
        const rest = [];
        let full = false;
        for (const u of units) if (!this.orderGather(u, t.id)) { rest.push(u); if (u.type === 'worker') full = true; }
        if (full) this.say(o, 'Здесь и рядом уже нет места для рабочих');
        this.moveGroup(rest, t.cx, t.cy + 3);
        break;
      }
      case 'return': for (const u of units) if (u.carry) {
        const g = u.ord?.k === 'gather' ? u.ord : null;
        u.ord = { k: 'gather', t: g?.t, slot: g ? g.slot : -1, ph: 'back', tm: 0 }; u.path = null;
      } break;
      case 'help': {
        const b = own(c.t);
        if (b?.kind === 'building' && b.prog < 1) this.sendBuilders(units, b);
        break;
      }
      case 'build': {
        const ws = units.filter(u => u.type === 'worker');
        if (!ws.length || !BUILDABLE.includes(c.b) || px === null || py === null) break;
        const d = DEF[c.b], x = Math.floor(px), y = Math.floor(py);
        if (this.count('building', o) >= BUILDING_CAP) { this.say(o, 'Построек уже максимум'); break; }
        if (this.food[o] < d.cost) { this.say(o, 'Не хватает еды'); break; }
        if (!canPlace(c.b, x, y, this.N, this.map.grid, (i, j) => this.occ[j * this.N + i])) { this.say(o, 'Здесь строить нельзя'); break; }
        this.food[o] -= d.cost;
        this.sendBuilders(ws, this.addPlace(c.b, o, x, y));
        for (const u of this.all('unit')) if (u.path) u.repath = true;
        break;
      }
      case 'train': {
        const b = own(c.t);
        if (b?.kind !== 'building' || b.prog < 1 || !DEF[b.type].trains.includes(c.u)) break;
        if (b.q.length >= QUEUE_MAX) { this.say(o, 'Очередь заполнена'); break; }
        let n = this.count('unit', o); for (const e of this.all('building')) if (e.o === o) n += e.q.length;
        if (n >= UNIT_CAP) { this.say(o, `Больше ${UNIT_CAP} бойцов и рабочих нельзя`); break; }
        if (this.food[o] < DEF[c.u].cost) { this.say(o, 'Не хватает еды'); break; }
        this.food[o] -= DEF[c.u].cost; b.q.push(c.u);
        break;
      }
      case 'cancel': {
        const b = own(c.t);
        if (b?.kind !== 'building') break;
        if (b.prog < 1) { this.food[o] += DEF[b.type].cost; this.remove(b); }
        else if (b.q.length) { this.food[o] += DEF[b.q.pop()].cost; if (!b.q.length) b.tp = 0; }
        break;
      }
      case 'rally': {
        const b = own(c.t);
        if (b?.kind === 'building' && DEF[b.type].trains.length && px !== null && py !== null) {
          const f = this.ents.get(c.f);
          b.rally = { x: px, y: py, f: this.isFood(f, o) ? f.id : 0 };
        }
      }
    }
  }
  sendBuilders(units, b) {
    for (const u of units) if (u.type === 'worker') {
      const ret = u.ord?.k === 'gather' ? u.ord.t : u.ord?.k === 'build' ? u.ord.ret : 0;
      u.ord = { k: 'build', t: b.id, ret }; u.path = null;
    }
  }
  moveGroup(us, x, y) {
    if (!us.length) return;
    // Раздаём каждому своё место вокруг точки, чтобы толпа не толкалась.
    const [bx, by] = this.path.nearestFree(x, y), spots = us.length === 1 ? [this.path.free(x, y) ? [x, y] : [bx, by]] : [];
    for (let r = 0; spots.length < us.length && r < 14; r++)
      for (let j = -r; j <= r; j++) for (let i = -r; i <= r; i++)
        if (Math.max(Math.abs(i), Math.abs(j)) === r && this.path.free(bx + i, by + j)) spots.push([bx + i, by + j]);
    spots.length = Math.min(spots.length, us.length);
    const left = new Set(us);
    for (const s of spots.reverse()) {
      let best = null, bd = 1e9;
      for (const u of left) { const d = Math.hypot(u.x - s[0], u.y - s[1]); if (d < bd) { bd = d; best = u; } }
      left.delete(best);
      best.ord = { k: 'move', x: s[0], y: s[1] }; best.path = null;
    }
  }

  // --- шаг ---
  goPoint(u, x, y) { u.path = this.path.find(u.x, u.y, x | 0, y | 0, x | 0, y | 0, 0, [x, y]); u.stuck = 0; }
  goPlace(u, b) { u.path = this.path.find(u.x, u.y, b.x, b.y, b.x + b.s - 1, b.y + b.s - 1, 1); u.stuck = 0; }
  distPlace(u, b) { return Math.hypot(Math.max(b.x - u.x, u.x - b.x - b.s, 0), Math.max(b.y - u.y, u.y - b.y - b.s, 0)); }
  face(u, x, y) { u.a = Math.atan2(y - u.y, x - u.x); }

  walk(u) { // true — путь закончен
    if (!u.path.length) return true;
    let left = DEF[u.type].speed * DT;
    u.st = 1;
    while (left > 0 && u.path.length) {
      const [tx, ty] = u.path[0], dx = tx - u.x, dy = ty - u.y, d = Math.hypot(dx, dy);
      if (d <= left) { u.x = tx; u.y = ty; left -= d; u.path.shift(); if (d > .01) u.a = Math.atan2(dy, dx); continue; }
      const nx = u.x + dx / d * left, ny = u.y + dy / d * left;
      u.a = Math.atan2(dy, dx);
      if (this.path.free(nx, ny)) { u.x = nx; u.y = ny; }
      else if (this.path.free(nx, u.y)) u.x = nx;
      else if (this.path.free(u.x, ny)) u.y = ny;
      left = 0;
    }
    return !u.path.length;
  }

  stepUnit(u) {
    u.st = 0;
    if (!this.path.free(u.x, u.y)) { // на этом месте начали стройку — выходим
      const [x, y] = this.path.nearestFree(u.x, u.y), d = Math.hypot(x - u.x, y - u.y), s = Math.min(1, DEF[u.type].speed * DT / d);
      this.face(u, x, y); u.x += (x - u.x) * s; u.y += (y - u.y) * s; u.st = 1; u.path = null;
      return;
    }
    if (u.repath) { u.repath = false; u.path = null; }
    const o = u.ord;
    if (!o) return;
    if (u.path?.length && this.tick % 10 === u.id % 10) { // застрял — ищем путь заново
      if (Math.hypot(u.x - u.lx, u.y - u.ly) < .25) { if (++u.stuck >= 3) { const n = (u.fails = (u.fails || 0) + 1); u.path = null; u.stuck = 0; if (n > 4) { u.fails = 0; u.ord = null; return; } } }
      else { u.stuck = 0; u.fails = 0; }
      u.lx = u.x; u.ly = u.y;
    }
    if (o.k === 'move') {
      if (!u.path) this.goPoint(u, o.x, o.y);
      if (this.walk(u)) { u.ord = null; u.path = null; }
    } else if (o.k === 'build') this.stepBuild(u, o);
    else this.stepGather(u, o);
  }
  stepBuild(u, o) {
    const b = this.ents.get(o.t);
    if (!b || b.prog >= 1) {
      u.ord = null; u.path = null;
      if (b?.type === 'farm' && this.freeSlot(b, u) >= 0 && this.orderGather(u, b.id)) return;
      this.orderGather(u, o.ret);
      return;
    }
    if (o.at) {
      if (this.distPlace(u, b) < 1) { u.path = null; u.st = 3; this.face(u, b.cx, b.cy); b.nb++; return; }
      o.at = false; u.path = null;
    }
    if (!u.path) {
      const p = o.spot = this.buildSpot(u, b);
      if (p) this.goPoint(u, p[0], p[1]); else this.goPlace(u, b);
    }
    if (!this.walk(u)) return;
    if (this.distPlace(u, b) < 1) o.at = true;
    else { u.ord = null; u.path = null; this.say(u.o, 'Рабочий не может дойти до стройки'); }
  }
  // Ближайшая клетка у стены, которую не занял другой строитель.
  buildSpot(u, b) {
    const used = new Set();
    for (const w of this.all('unit')) if (w !== u && w.ord?.k === 'build' && w.ord.t === b.id && w.ord.spot) used.add(w.ord.spot.join());
    let best = null, bd = 1e9;
    for (let j = -1; j <= b.s; j++) for (let i = -1; i <= b.s; i++) {
      if (i >= 0 && j >= 0 && i < b.s && j < b.s) continue;
      const p = [b.x + i + .5, b.y + j + .5], d = Math.hypot(p[0] - u.x, p[1] - u.y);
      if (d < bd && this.path.free(p[0], p[1]) && !used.has(p.join())) { bd = d; best = p; }
    }
    return best;
  }
  stepGather(u, o) {
    if (o.ph === 'back') {
      if (!u.carry) { o.ph = 'go'; u.path = null; return; }
      let b = this.ents.get(o.home);
      if (!b) {
        let bd = 1e9; b = null;
        for (const e of this.all('building')) if (e.type === 'town' && e.o === u.o && e.prog >= 1) {
          const d = Math.hypot(e.cx - u.x, e.cy - u.y); if (d < bd) { bd = d; b = e; }
        }
        if (!b) { u.ord = null; this.say(u.o, 'Некуда нести еду: нужен Дом рабочих'); return; }
        o.home = b.id; u.path = null;
      }
      if (this.distPlace(u, b) < 1) { this.food[u.o] += u.carry; u.carry = 0; o.home = 0; o.ph = 'go'; u.path = null; return; }
      if (!u.path) this.goPlace(u, b);
      if (this.walk(u) && this.distPlace(u, b) >= 1) { u.ord = null; u.path = null; }
      return;
    }
    const t = this.ents.get(o.t);
    if (!this.isFood(t, u.o) || o.slot < 0) {
      const n = this.nearestFood(u, 16);
      u.ord = null; u.path = null;
      if (n) this.orderGather(u, n.id);
      return;
    }
    const [x, y] = this.slotPos(t, o.slot);
    if (Math.hypot(x - u.x, y - u.y) > .35) {
      if (!u.path) this.goPoint(u, x, y);
      if (this.walk(u) && Math.hypot(x - u.x, y - u.y) > .35) {
        u.path = null;
        if ((o.miss = (o.miss || 0) + 1) > 3) { u.ord = null; this.say(u.o, 'Рабочий не может дойти до еды'); }
      }
      return;
    }
    u.path = null; u.st = 2; this.face(u, t.cx, t.cy);
    if ((o.tm += DT) < DEF[t.type].gather) return;
    o.tm = 0;
    if (t.type === 'berries') {
      u.carry = Math.min(CARRY, t.amount); t.amount -= u.carry;
      if (t.amount <= 0) this.remove(t);
    } else u.carry = CARRY;
    o.ph = 'back'; o.home = 0;
  }
  stepBuilding(b) {
    const d = DEF[b.type];
    if (b.prog < 1) {
      if (b.nb) b.prog = Math.min(1, b.prog + DT / d.time * (1 + (b.nb - 1) * .6));
      if (b.prog >= 1) this.say(b.o, `${d.name}: стройка закончена`);
      b.nb = 0; return;
    }
    if (!b.q.length) return;
    b.tp += DT;
    if (b.tp < DEF[b.q[0]].time) return;
    b.tp = 0;
    const u = this.spawn(b.q.shift(), b);
    if (b.rally && !(b.rally.f && this.orderGather(u, b.rally.f))) this.moveGroup([u], b.rally.x, b.rally.y);
  }
  separate() {
    const us = [...this.all('unit')], rad = u => u.type === 'worker' ? .32 : .5;
    for (let i = 0; i < us.length; i++) for (let j = i + 1; j < us.length; j++) {
      const a = us[i], b = us[j];
      // занятые делом стоят на местах, рабочие на маршруте друг друга не задерживают
      if (a.st > 1 || b.st > 1 || a.ord?.k === 'gather' || b.ord?.k === 'gather') continue;
      const R = rad(a) + rad(b);
      let dx = b.x - a.x, dy = b.y - a.y, d = Math.hypot(dx, dy);
      if (d >= R) continue;
      if (d < .01) { const t = Math.random() * 6.28; dx = Math.cos(t); dy = Math.sin(t); d = 1; }
      const k = Math.min(.08, (R - Math.min(d, R)) * .3 + .01) / d;
      if (this.path.free(a.x - dx * k, a.y - dy * k)) { a.x -= dx * k; a.y -= dy * k; }
      if (this.path.free(b.x + dx * k, b.y + dy * k)) { b.x += dx * k; b.y += dy * k; }
    }
  }
  step() {
    this.tick++;
    for (const u of [...this.all('unit')]) this.stepUnit(u);
    for (const b of [...this.all('building')]) this.stepBuilding(b);
    this.separate();
  }

  // --- снимок для показа и сети ---
  snapshot() {
    const w = new Map();
    for (const u of this.all('unit')) if (u.ord?.k === 'gather') w.set(u.ord.t, (w.get(u.ord.t) || 0) + 1);
    const e = [];
    for (const u of this.ents.values()) {
      const t = TI[u.type];
      if (u.kind === 'unit') e.push([u.id, t, u.o, Math.round(u.x * 100), Math.round(u.y * 100), Math.round(u.a * 40), u.st, u.carry, u.ord ? 1 : 0]);
      else if (u.kind === 'resource') e.push([u.id, t, u.o, u.x, u.y, u.amount, w.get(u.id) || 0]);
      else e.push([u.id, t, u.o, u.x, u.y, Math.floor(u.prog * 100), u.q.map(k => TI[k]), u.q.length ? Math.floor(u.tp / DEF[u.q[0]].time * 100) : 0, u.rally ? [+u.rally.x.toFixed(1), +u.rally.y.toFixed(1)] : 0, w.get(u.id) || 0]);
    }
    return { k: 's', t: this.tick, f: this.food, e };
  }
}
export { TYPES };
