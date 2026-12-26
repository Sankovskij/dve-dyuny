// Машины на дорогах: приезжают из-за края карты, едут по полосам, слушаются светофоров и уезжают с другого края.
// Работает только в симуляции. Числа — TRAFFIC и типы DEF с полем hw в defs.js, маршруты и светофоры — traffic.js.
import { BUS, DEF, LOCAL, NONE, TICK, TRAFFIC } from './defs.js';
import { clash, routes, signal, STEP, trip } from './traffic.js';

const DT = TICK / 1000, any = l => l[Math.random() * l.length | 0], BRAKE = 9;
const KINDS = Object.keys(DEF).filter(k => DEF[k].often), ALL = KINDS.reduce((s, k) => s + DEF[k].often, 0);
const rnd = ([a, b]) => (a + Math.random() * (b - a)) / DT;

export class Cars {
  constructor(sim) {
    this.sim = sim; this.list = []; this.next = rnd(TRAFFIC.first);
    this.all = sim.map.crosses?.length ? routes(sim.map) : [];
    this.gates = [...new Set(this.all.map(r => r.start))];
    this.depots = (sim.map.depots || []).map(d => ({ d, next: 0, fresh: true }));
    this.most = TRAFFIC.most[sim.N] || 5;
  }
  // Где середина машины, когда она проехала d; off — насколько прижалась к обочине
  at(r, d, off = 0) {
    const n = r.pts.length, f = Math.max(0, Math.min(n - 1.001, d / STEP)), i = Math.floor(f), k = f - i, [a, b] = r.pts[i], [c, e] = r.pts[i + 1], L = Math.hypot(c - a, e - b) || 1;
    return [a + (c - a) * k - (e - b) / L * off, b + (e - b) * k + (c - a) / L * off];
  }
  // Три точки кузова: по ним машины и люди понимают, что она здесь
  body(m) { const l = (DEF[m.type].len || 2.2) / 2 - .45, c = Math.cos(m.a) * l, s = Math.sin(m.a) * l; return [[m.x, m.y], [m.x + c, m.y + s], [m.x - c, m.y - s]]; }
  spawn(type) {
    const { sim } = this, r = any(this.all.filter((g => q => q.start === g)(any(this.gates)))), [x, y] = r.pts[0];
    if (this.list.some(m => Math.hypot(m.x - x, m.y - y) < 6)) return null; // на въезде ещё кто-то есть
    if (!type) { let k = Math.random() * ALL; type = KINDS.find(t => (k -= DEF[t].often) < 0) || KINDS[0]; }
    const u = sim.addUnit(type, LOCAL, x, y); Object.assign(u, { r, d: 0, v: DEF[type].speed, off: 0, rash: Math.random() < TRAFFIC.rash, wait: 0, push: 0, box: null }); this.turn(u); this.list.push(u); return u;
  }
  turn(u) { [u.x, u.y] = this.at(u.r, u.d, u.off); const [x, y] = this.at(u.r, u.d + .8, u.off), [a, b] = this.at(u.r, u.d - .8, u.off); u.a = Math.atan2(y - b, x - a); }
  step() {
    const { sim } = this; if (!this.all.length) return;
    this.list = this.list.filter(u => sim.ents.has(u.id)); this.buses();
    if (sim.tick >= this.next) { if (this.list.filter(u => !u.r.halt).length < this.most) this.spawn(); this.next = sim.tick + rnd(TRAFFIC.every); }
    for (const u of this.list) this.drive(u);
  }
  // --- автобусы: на автостанции два места, у каждого свой рейс. Уехал один, через некоторое время приезжает другой ---
  buses() {
    const now = this.sim.tick;
    this.depots.forEach((q, k) => {
      if (q.fresh) { q.fresh = false; for (const bay of Math.random() < BUS.second ? [0, 1] : [0]) { const u = this.bus(k, bay); if (u) { u.d = u.r.halt; u.v = 0; u.leave = now + rnd(BUS.first); this.turn(u); } } q.next = now + rnd(BUS.next); }
      if (now < q.next) return; q.next = now + rnd(BUS.next);
      const free = [0, 1].filter(bay => !this.list.some(u => u.depot === k && u.bay === bay)); if (free.length) this.bus(k, any(free));
    });
  }
  bus(k, bay) {
    const r = trip(this.all, this.depots[k].d, k, bay); if (!r || this.list.some(m => Math.hypot(m.x - r.pts[0][0], m.y - r.pts[0][1]) < 6)) return null;
    const u = this.sim.addUnit('pazik', LOCAL, ...r.pts[0]); Object.assign(u, { r, d: 0, v: DEF.pazik.speed, off: 0, rash: false, wait: 0, push: 0, box: null, depot: k, bay }); this.turn(u); this.list.push(u); return u;
  }
  parked(u) { return !!u.r.halt && Math.abs(u.d - u.r.halt) < .2; }
  // Стоит ли автобусу ещё подождать на своём месте: рано, на площадку уже заезжают, или выезд закрыт тем, кто у платформы
  stays(u) {
    if (!u.leave) u.leave = this.sim.tick + rnd(BUS.stay);
    return this.sim.tick < u.leave || this.list.some(m => m !== u && m.depot === u.depot && (!this.parked(m) && m.d > m.r.yard[0] - BUS.near && m.d < m.r.yard[1] + 3 || u.bay === 1 && m.bay === 0 && m.d > m.r.yard[0] - BUS.near && m.d < m.r.yard[1]));
  }
  // Можно ли автобусу повернуть со съезда или на съезд: никто не едет поперёк. Кто упирается в сам автобус, тот не помеха
  cross(u, b) {
    const mine = this.body(u), hits = (l, x, y, R) => l.some(p => Math.hypot(p[0] - x, p[1] - y) < R);
    return this.list.some(m => {
      if (m === u || Math.hypot(m.x - u.x, m.y - u.y) > 20) return false; const l = DEF[m.type].len / 2;
      if (m.depot === u.depot && !this.parked(m) && m.d > m.r.yard[0] && m.d < m.r.yard[1] + 1 && b.from !== 'out') return true; // оттуда как раз выезжают
      for (let q = -l; q < l + m.v * 2.4 + .5; q += .5) { const p = this.at(m.r, m.d + q, m.off); if (q > 0 && hits(mine, ...p, 1)) return false; if (hits(b.pts, ...p, m.v < .1 ? .95 : 1.15)) return true; }
      return false;
    });
  }
  // Занято ли место, куда машина u выедет, если тронется: от a и дальше на её длину. Чтобы не вставать на перекрёстке и на рельсах. Возвращает того, кто мешает
  full(u, a) { const l = DEF[u.type].len; return this.list.find(m => m !== u && m.v < 1.5 && [.3, .5, .8, 1.1].some(k => { const [x, y] = this.at(u.r, a + l * k); return this.body(m).some(p => Math.hypot(p[0] - x, p[1] - y) < .9); })); }
  drive(u) {
    const { sim } = this, d = DEF[u.type], { r } = u, half = d.len / 2, now = sim.tick, nose = u.d + half, need = u.v * u.v / (2 * BRAKE) + u.v * DT, far = need + 2.2;
    let gap = 1e9, man = false, jam = false, top = d.speed * (u.rash ? 1.25 : 1), near = 0; // gap — сколько можно проехать, near — рядом бобик: прижаться к обочине
    const inside = ([x, y]) => x >= 0 && y >= 0 && x < sim.N && y < sim.N, stop = q => { gap = Math.min(gap, Math.max(0, q)); };
    for (let q = 0; q < 2.5; q += .5) if (r.slow[Math.min(r.slow.length - 1, (nose + q) / STEP | 0)]) top = Math.min(top, TRAFFIC.turn);
    if (r.slow[Math.min(r.slow.length - 1, u.d / STEP | 0)]) top = Math.min(top, TRAFFIC.turn);
    // автостанция: по площадке ползком, на своём месте стоит, пока не пора
    const yard = r.halt && nose > r.yard[0] && u.d - half < r.yard[1]; if (yard) top = Math.min(top, BUS.slow);
    if (r.halt && u.d < r.halt + .1) { if (r.halt - u.d < .1 && !this.stays(u)) u.d = r.halt + .11; else stop(r.halt - u.d); }
    if (r.halt && u.d - half > r.yard[1]) u.bay = -1;
    // светофор. Въехал — перекрёсток за ним, пока не уберёт хвост. Лихач красного не видит, но если поперёк кто-то едет, ждёт и он
    if (u.box && u.d - half > u.box.b) u.box = null;
    const b = r.boxes.find(b => b !== u.box && b.b > nose && b.stop > nose - .8);
    if (b && b.stop - nose < far) {
      const s = b.yard ? 2 : signal(b.j, b.g, now), left = b.stop - nose, red = s === 2 || s === 1 && left < need ? false : !u.rash;
      const m = !red && (this.list.find(m => m.box && m !== u && clash(m.box, b)) || u.push <= now && this.full(u, b.b)); if (m && left < 2.5 && sim.queues(m)) sim.holdAt(u, m.gate); // за перекрёстком очередь к поезду
      if (red || m || u.push <= now && b.yard && this.cross(u, b)) stop(left); else if (left < .3 || left < need) u.box = b;
    }
    // трамвай, поезд и шлагбаум
    const pts = []; for (let q = .3; q < far; q += .4) { const p = this.at(r, nose + q); if (inside(p)) pts.push([q, ...p]); }
    const [x0, y0] = this.at(r, nose), on = inside([x0, y0]) && (sim.onRail(x0, y0) || sim.trackAt(x0, y0));
    if (!on) for (const [q, x, y] of pts) if (sim.onRail(x, y) || sim.trackAt(x, y)) {
      let e = nose + q; for (let k = 0; k < 20; k++) { const p = this.at(r, e); if (!inside(p) || !sim.onRail(...p) && !sim.trackAt(...p)) break; e += .5; } // e — где рельсы кончатся
      if (sim.tram && sim.onRail(x, y) && sim.tramNear((y | 0) * sim.N + (x | 0)) || this.full(u, e)) stop(q - .3); if (sim.trackAt(x, y) && sim.trainNear(x, y)) { stop(q - .3); if (q < 2.5) sim.holdAt(u, [x, y]); } break;
    }
    if (on && inside([u.x, u.y]) && sim.trains.length && sim.trackAt(u.x, u.y) !== 1 && pts.some(([, x, y]) => sim.trackAt(x, y) === 1 && sim.trainNear(x, y, 2.5))) { stop(0); sim.holdAt(u, [u.x, u.y]); } // уже за шлагбаумом, а поезд вот-вот
    // кто впереди: машины и люди
    const way = []; for (let q = 0; q < far + .5; q += .4) way.push([q, ...this.at(r, nose + q, u.off)]);
    const sees = (x, y, R) => { for (const [q, a, b] of way) if (Math.hypot(a - x, b - y) < R) return q; return -1; };
    for (const m of sim.all('unit')) {
      const D = Math.hypot(m.x - u.x, m.y - u.y); if (m === u || D > 11) continue;
      if (DEF[m.type].drives) {
        if (m.type === 'bobik' && D < 9) { near = 1; if (!sim.parked(m) && D < 5) stop(0); }
        if (u.push > now) continue;
        let q = -1; for (const p of this.body(m)) { const k = sees(...p, .92); if (k >= 0 && (q < 0 || k < q)) q = k; }
        if (q >= 0) { stop(q - 1); jam = true; if (q < 2.5 && sim.queues(m)) sim.holdAt(u, m.gate); }
      } else if (!m.ghost && u.push <= now && !(u.rash && m.o < NONE)) { const q = sees(m.x, m.y, d.hw + .4); if (q >= 0) { stop(q - .6); man = true; } }
    }
    // постоял перед людьми — сигналит, потом медленно расталкивает; застрял среди машин — объезжает
    const calm = man && gap < .5 ? TRAFFIC.patience : jam && gap < .5 && !b && !yard ? TRAFFIC.patience + 5 + u.id % 4 : 0;
    u.wait = calm && u.v < .3 ? u.wait + 1 : 0; if (calm && u.wait * DT > calm) { u.push = now + 3 / DT; u.wait = 0; }
    if (u.held === now) u.wait = u.hold = 0; // у шлагбаума очередь стоит спокойно: никто не сигналит и не объезжает
    u.hold = u.v < .1 && !this.parked(u) ? (u.hold || 0) + 1 : 0; if (u.hold * DT > 22 && !man && (jam || b?.yard)) { u.push = now + 4 / DT; u.hold = 0; } // затор, который сам не рассосётся
    if (u.push > now) top = Math.min(top, 1.3);
    // к обочине, если там не стоит ничего твёрдого
    if (near) { const [x, y] = this.at(r, u.d + 1, .75); if (inside([x, y]) && !sim.path.free(x, y)) near = 0; top = Math.min(top, 3); }
    u.off += Math.max(-.05, Math.min(.05, near * .75 - u.off)) * Math.min(1, u.v + .15);
    const v = Math.min(top, Math.sqrt(2 * BRAKE * gap)); u.v = v > u.v ? Math.min(v, u.v + 4 * DT) : Math.max(v, u.v - BRAKE * 1.4 * DT); if (u.v < .05) u.v = 0;
    u.st = man && u.v < .3 && u.wait > 12 && u.wait % 36 < 14 ? 6 : u.v > .1 ? 1 : 0; // 6 — сигналит
    if ((u.d += Math.min(u.v * DT, gap + .02)) >= r.L - 1) { sim.ents.delete(u.id); return; }
    this.turn(u); if (u.v > .5) sim.giveWay(u, 1.4);
    this.hit(u, d);
  }
  // Кто оказался под колёсами: на ходу машина сбивает людей игроков и теряет скорость, на месте только расталкивает
  hit(u, d) {
    const { sim } = this, c = Math.cos(u.a), s = Math.sin(u.a), half = d.len / 2, parked = this.parked(u); if (!u.v && !parked) return; // сквозь стоящий автобус тоже не пройти
    for (const m of [...sim.all('unit')]) {
      if (DEF[m.type].drives) continue; const dx = m.x - u.x, dy = m.y - u.y, along = dx * c + dy * s, off = dy * c - dx * s; if (Math.abs(along) > half + .2 || Math.abs(off) > d.hw + .25) continue;
      const k = Math.sign(off) || 1, w = Math.min(u.v > 2 ? .5 : .12, d.hw + .3 - Math.abs(off)), x = m.x - s * k * w, y = m.y + c * k * w; if (sim.path.free(x, y)) { m.x = x; m.y = y; } // отлетает вбок
      if (m.o >= NONE || u.v < 2 || along < 0 || m.bump > sim.tick) continue;
      m.bump = sim.tick + 40; m.stun = sim.tick + TRAFFIC.stun / DT; sim.fx.push([sim.tick, 'h', +m.x.toFixed(1), +m.y.toFixed(1)]);
      const dmg = d.dmg * Math.min(1, u.v / d.speed), dead = m.hp <= dmg * (m.ghost ? 2 : 1); sim.hurt(m, dmg, u); u.v *= TRAFFIC.lose; if (dead && !m.ghost) sim.say(m.o, 'Вашего человека сбила машина', m.x, m.y);
    }
  }
  // Рабочие с делом и местные смотрят по сторонам: не выходят на полосу, по которой сейчас поедут
  danger(u, x, y) {
    for (const m of this.list) {
      if (m.v < 1 || Math.hypot(m.x - x, m.y - y) > 13) continue; const l = DEF[m.type].len / 2;
      for (let q = -l; q < l + m.v * TRAFFIC.look; q += .5) { const [a, b] = this.at(m.r, m.d + q, m.off), k = Math.hypot(a - x, b - y); if (k < 1.05 && Math.hypot(a - u.x, b - u.y) > Math.max(k, .95)) return true; }
    }
    return false;
  }
}
