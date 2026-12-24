// Простой игрок для проверки баланса: одинаковый для всех фракций, меняется только стиль. В игре не используется.
import { DEF, DUMP } from '../src/defs.js';
const any = l => l[Math.random() * l.length | 0];
// wave — на какую сумму бойцов собрать перед атакой, workers — сколько рабочих, melee — доля ближних бойцов
export const style = () => ({ wave: any([300, 600, 1000, 1600]), workers: any([8, 11, 14]), melee: any([.4, .6, .8]) });

export class Bot {
  constructor(sim, o, st) { Object.assign(this, { s: sim, o, st, f: sim.facs[o], out: false, spent: 0 }); }
  build(role, ws, near) {
    const type = `${this.f}_${role}`, s = this.s;
    if (!ws.length || s.food[this.o] < DEF[type].cost) return;
    for (let r = role === 'base' ? 4 : 5; r < 16; r++) for (let k = 0; k < 14; k++) {
      const a = Math.random() * 6.28, n = s.nextId;
      s.command(this.o, { c: 'build', ids: this.near(ws, near, 3).map(u => u.id), b: type, x: near.cx + Math.cos(a) * r - 1, y: near.cy + Math.sin(a) * r - 1 });
      if (s.nextId > n) return;
    }
  }
  near(l, p, n) { return [...l].sort((a, b) => Math.hypot(a.x - p.cx, a.y - p.cy) - Math.hypot(b.x - p.cx, b.y - p.cy)).slice(0, n); }
  think() {
    const { s, o, f, st } = this, go = c => s.command(o, c), by = r => es.filter(e => e.role === r), es = [], foes = [], dumps = [];
    for (const e of s.ents.values()) if (e.o === o && !e.ghost) es.push(e); else if (e.o === 1 - o && !e.ghost) foes.push(e); else if (e.type === 'dump') dumps.push(e);
    const ws = by('worker'), bases = by('base'), arm = by('army'), eco = by('eco'), army = [...by('melee'), ...by('ranged')], ready = l => l.filter(b => b.prog >= 1);
    const home = bases[0] || arm[0] || eco[0]; if (!home) return;
    const d = (a, b) => Math.hypot((a.cx ?? a.x) - (b.cx ?? b.x), (a.cy ?? a.y) - (b.cy ?? b.y));
    // стройки, про которые забыли
    for (const b of es) if (b.s && b.prog < 1 && !ws.some(u => u.ord?.k === 'build' && u.ord.t === b.id)) go({ c: 'help', t: b.id, ids: this.near(ws, b, 3).map(u => u.id) });
    // рабочие без дела идут на ближайшую к своей базе свалку
    const spots = ready(bases).flatMap(b => dumps.map(t => [d(b, t), t])).sort((a, b) => a[0] - b[0]).map(q => q[1]);
    for (const u of ws) if (!u.ord) for (const t of [...spots.slice(0, 3), ...ready(eco)]) if (s.orderGather(u, t.id)) break;
    const queued = ready(bases).reduce((n, b) => n + b.q.length, 0), saving = !arm.length && ws.length >= 6;
    if (ws.length + queued < st.workers && !saving) { const b = ready(bases).find(b => b.q.length < 2); if (b) go({ c: 'train', t: b.id, u: `${f}_worker` }); }
    const free = ws.filter(u => u.ord?.k !== 'build');
    if (!bases.length) this.build('base', free, home);
    else if (!arm.length) { if (saving) this.build('army', free, home); }
    else if (ws.length >= 7 && !eco.length) this.build('eco', free, home);
    else if (bases.length < 3 && !bases.some(b => b.prog < 1) && dumps.filter(t => bases.some(b => d(b, t) < 12)).reduce((n, t) => n + t.amount, 0) < DUMP.home * .5) { // своя свалка кончается
      const t = dumps.sort((a, b) => d(a, home) - d(b, home)).find(t => !foes.some(e => e.s && d(e, t) < 14)); if (t) this.build('base', free, t);
    } else if (arm.length < 4 && s.food[o] > 350 && ready(arm).every(b => b.q.length)) this.build('army', free, home);
    for (const b of ready(arm)) if (b.q.length < 2) {
      const m = by('melee').length, u = `${f}_${m <= army.length * st.melee ? 'melee' : 'ranged'}`; if (s.food[o] >= DEF[u].cost) { this.spent += DEF[u].cost; go({ c: 'train', t: b.id, u }); }
    }
    // бойцы: защищаем дом, копим волну, атакуем, остатки возвращаем
    const worth = army.reduce((n, u) => n + DEF[u.type].cost, 0), full = es.filter(e => !e.s).length >= 48, idle = army.filter(u => !u.ord);
    const raid = foes.find(e => !e.s && e.role !== 'worker' && es.some(b => b.s && d(b, e) < 13));
    if (worth >= st.wave || full) this.out = true; else if (worth < st.wave * .35) { if (this.out) go({ c: 'move', ids: army.map(u => u.id), x: home.cx, y: home.cy + 4 }); this.out = false; }
    if (raid && !this.out) go({ c: 'amove', ids: idle.map(u => u.id), x: raid.x, y: raid.y });
    else if (this.out) { const t = foes.filter(e => e.s).sort((a, b) => d(a, home) - d(b, home))[0]; if (t) go({ c: 'amove', ids: idle.map(u => u.id), x: t.cx, y: t.cy + 3 }); }
  }
}
