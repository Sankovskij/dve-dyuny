// Превращает редкие снимки в плавную картинку: показывает мир с небольшим запаздыванием и подмешивает два соседних снимка.
import { DEF, TYPES, TICK } from './defs.js';
import { trainLen } from './train.js';

export class View {
  constructor(delay) { this.delay = delay; this.buf = []; this.off = null; this.ents = new Map(); this.list = []; this.food = [0, 0]; this.drops = []; this.fxq = []; this.fx = []; this.gone = []; this.died = new Set(); }
  push(s, now) {
    s.at = s.t * TICK;
    const o = s.at - now;
    this.off = this.off === null || Math.abs(o - this.off) > 1500 ? o : this.off + (o - this.off) * .08;
    s.map = new Map(s.e.map(a => [a[0], a]));
    if (this.buf.length && s.t < this.buf.at(-1).t) this.buf.length = 0;
    this.buf.push(s); if (this.buf.length > 30) this.buf.shift();
    this.food = s.f; this.last = s; if (s.x) for (const f of s.x) if (f[1] === 'x') this.died.add(f[2]); else this.fxq.push(f); if (this.fxq.length > 400) this.fxq.splice(0, 200);
  }
  update(now) {
    const b = this.buf; if (!b.length) return this.list;
    const t = now + this.off - this.delay;
    while (b.length > 2 && b[1].at <= t) b.shift();
    while (this.fxq.length && this.fxq[0][0] * TICK <= t) this.fx.push(this.fxq.shift());
    if (this.fx.length > 200) this.fx.length = 0;
    const A = b[0], B = b[1] || A, k = B === A ? 1 : Math.min(1, Math.max(0, (t - A.at) / (B.at - A.at)));
    this.tram = A.r >= 0 && B.r >= 0 ? [A.r / 100, B.r / 100, k] : null;
    this.trains = (B.v || []).map((q, i) => { const p = A.v?.[i]; return q && p && p[1] === q[1] && p[0] <= q[0] ? { s: (p[0] + (q[0] - p[0]) * k) / 100, dir: Math.sign(q[1]), n: Math.abs(q[1]), len: trainLen(Math.abs(q[1])) } : null; }); // поезд на каждом пути или null
    this.tick = Math.min(t, B.at) / TICK; // какой шаг симуляции на экране: по нему горят светофоры
    this.ice = A.i; // лёд на прудах
    const list = [], ents = new Map();
    for (const q of B.e) {
      const type = TYPES[q[1]], d = DEF[type], e = this.ents.get(q[0]) || { id: q[0], type, role: d.role, kind: d.kind, o: q[2], s: d.size || 0, carry: 0 };
      if (d.kind === 'unit') {
        const p = A.map.get(q[0]) || q;
        e.x = (p[3] + (q[3] - p[3]) * k) / 100; e.y = (p[4] + (q[4] - p[4]) * k) / 100;
        e.a = q[5] / 40; e.st = q[6]; e.busy = q[8]; e.hp = q[9]; e.fx = q[10]; e.seq = q[11]; e.to = Math.abs(q[12]); e.build = q[12] < 0;
        if (e.carry && !q[7]) this.drops.push({ o: e.o, n: e.carry, x: e.x, y: e.y });
        e.carry = q[7];
      } else if (d.kind === 'bonus') { e.x = q[3] / 100; e.y = q[4] / 100; }
      else {
        e.x = q[3]; e.y = q[4];
        if (d.kind === 'resource') { e.amount = q[5]; e.workers = q[6]; }
        else { e.prog = q[5]; e.q = q[6].map(i => TYPES[i]); e.tp = q[7]; e.rally = q[8]; e.workers = q[9]; if (q[11] > e.lost) e.hitAt = now; e.hp = q[10]; e.lost = q[11]; } // бьют ли здание, видно по урону: здоровье на стройке растёт и под ударами
      }
      ents.set(e.id, e); list.push(e);
    }
    for (const [id, e] of this.ents) if (!ents.has(id) && this.died.delete(id)) this.gone.push(e); // остальные не погибли, а ушли в туман
    if (this.gone.length > 100) this.gone.length = 0; if (this.died.size > 600) this.died.clear();
    this.ents = ents; return this.list = list;
  }
}
