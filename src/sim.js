// Симуляция. Работает только у создателя сессии; все игроки видят её через снимки.
import { DEF, TI, TYPES, TICK, UNIT_CAP, BUILDING_CAP, QUEUE_MAX, START_FOOD, START_CREW, CARRY, INCOME, AGGRO, RUSH, SPLASH, SOBER, BONUS, STEAL, ROB, STORM, REST, builtHp, FACTIONS, FX, LOCAL, NONE, NPC, SWAT, RANGER, TRAIN, FROST, ICE, ICE_SURF, GUARD, MATES, RAID, PUB, TALK, WORDS, TRAM, buildable, canPlace, solid } from './defs.js';
import { Driver, Pather } from './path.js';
import { look, lampsOf } from './fog.js';
import { Cars } from './cars.js';
import { iceList, nearest, shoreK } from './shore.js';
import { lineOf, nearing, trainLen, trainOf } from './train.js';

const DT = TICK / 1000;
export const tune = { rush: RUSH, splash: SPLASH };
const thick = () => ICE.hold[0] + Math.random() * (ICE.hold[1] - ICE.hold[0]); // сколько человек выдержит лёд
const any = l => l[Math.random() * l.length | 0];
const num = v => typeof v === 'number' && Number.isFinite(v);

export class Sim {
  // Сколько углов на карте (map.starts), столько и игроков. teams — номер команды каждого, без него каждый сам за себя
  constructor(map, facs = ['gop', 'goth'], fog = false, crew = START_CREW, names, teams) {
    const n = map.starts.length, each = f => Array.from({ length: n }, f); this.players = [...Array(n).keys()];
    this.teams = teams || [...this.players];
    Object.assign(this, { facs, over: -1, gaveUp: -1, shots: [], fx: [], lost: [], names: names || each(() => 'Соперник'), out: each(() => 0), alarm: each(() => -999), raid: each(() => ({ from: 0, last: -1e9 })), squads: [], map, N: map.N, tick: 0, nextId: 1, bonusAt: BONUS.first / DT, food: each(() => START_FOOD), ents: new Map(), events: [] });
    this.blocked = Uint8Array.from(map.grid, v => solid(v) ? 1 : 0);
    this.occ = new Uint8Array(this.N * this.N);
    this.setTram(map.tram); this.setTrains(map.rails || []); this.setIce(iceList(map, FROST.len)); this.cars = new Cars(this);
    this.path = new Pather(this.N, this.blocked, this.rail);
    for (const [x, y, n] of map.res) this.addPlace('dump', NONE, x, y).amount = n;
    map.starts.forEach(([x, y], o) => {
      const b = this.addPlace(`${facs[o]}_base`, o, x, y); this.finish(b);
      const d = this.nearestFood({ x: b.cx, y: b.cy, o }, 14); // новички сами идут на домашнюю свалку
      if (d) b.rally = { x: d.cx, y: d.cy, f: d.id };
      for (let i = 0; i < crew; i++) { const u = this.spawn(`${facs[o]}_worker`, b); if (d) this.orderGather(u, d.id); }
    });
    this.fog = fog; this.lamps = lampsOf(map); this.vis = []; for (const o of this.players) this.vis[o] = this.vis[this.lead(o)] || new Uint8Array(this.N * this.N); /* у союзников одна таблица на всех */ this.mem = each(() => new Map()); // что видно сейчас и какие чужие здания игрок помнит
    this.stepFog(); this.patrols = []; this.pubs = []; this.woods = [];
    for (const p of map.posts || []) this.addPost(p);
    for (let i = 0; this.tram && i < 50 && this.underTram(4).length; i++) this.tram.s = Math.random() * this.tram.L; // трамвай не появляется на людях
  }

  // --- трамвай ---
  // Одно число s: где нос первого состава. Второй, если есть, ровно на полкольца впереди, остановки зеркальные.
  setTram(t) {
    this.rail = new Uint8Array(this.N * this.N); this.near = new Int32Array(this.N * this.N); this.tram = null;
    if (!t) return;
    const best = new Float32Array(this.N * this.N).fill(1.3);
    t.pts.forEach(([x, y], i) => { for (let j = Math.floor(y) - 2; j <= y + 2; j++) for (let k = Math.floor(x) - 2; k <= x + 2; k++) { const c = j * this.N + k, d = Math.hypot(k + .5 - x, j + .5 - y); if (d < best[c]) { best[c] = d; this.rail[c] = 1; this.near[c] = i; } } });
    this.tram = { ...t, s: Math.random() * t.L, v: 0, hold: 0 };
  }
  stepTram() {
    const t = this.tram; if (!t) return;
    if (t.hold > 0) { t.hold--; return; }
    const H = t.L / 2, d = Math.min(...t.stops.map(q => { const k = ((q + TRAM.len / 2 - t.s) % H + H) % H; return k < .02 || k > H - .02 ? H : k; })); // сколько до остановки
    t.v = Math.min(TRAM.speed, t.v + TRAM.accel * DT, Math.sqrt(2 * TRAM.accel * d) + .2);
    if (t.v * DT >= d - .03) { t.s = (t.s + d) % t.L; t.v = 0; t.hold = TRAM.stop / DT; return; }
    t.s = (t.s + t.v * DT) % t.L;
    for (const u of this.underTram()) {
      this.fx.push([this.tick, 'h', +u.x.toFixed(1), +u.y.toFixed(1)]); this.remove(u);
      if (u.type === 'bobik') { this.squads.find(q => q.car === u).wreck = true; for (const o of this.players) if (!this.out[o] && this.sees(o, u)) this.say(o, 'Трамвай снёс бобик! Менты остались без машины', u.x, u.y); }
      if (u.o < NONE && !u.ghost) this.say(u.o, 'Вашего человека переехал трамвай', u.x, u.y);
    }
  }
  underTram(half = TRAM.half) {
    const t = this.tram, n = t.pts.length, body = [];
    for (const o of t.n > 1 ? [0, t.L / 2] : [0]) for (let q = 0; q <= TRAM.len; q += .5) body.push(t.pts[Math.floor((t.s + o - q + t.L) % t.L / t.L * n) % n]);
    const hit = (a, b) => this.onRail(a, b) && body.some(([x, y]) => Math.hypot(x - a, y - b) < half);
    // бобик сносит, только если он стоит: на ходу он трамвай пропускает
    return [...this.all('unit')].filter(u => u.type === 'bobik' ? this.parked(u) && [0, 1.3, -1.3].some(k => hit(u.x + Math.cos(u.a) * k, u.y + Math.sin(u.a) * k)) : u.x >= 0 && u.x < this.N && hit(u.x, u.y));
  }
  // Рабочие с делом и местные на прогулке смотрят по сторонам и пропускают трамвай, остальные лезут на рельсы
  waitsTram(u) {
    const t = this.tram, p = u.path[0]; if (!t || !p || !(u.ord?.k === 'gather' || u.ord?.k === 'build' || this.strolls(u) || u.post?.call || u.limp || u.squad)) return false;
    const L = Math.hypot(p[0] - u.x, p[1] - u.y) || 1, c = (u.y | 0) * this.N + (u.x | 0), k = Math.floor(u.y + (p[1] - u.y) / L * .7) * this.N + Math.floor(u.x + (p[0] - u.x) / L * .7);
    if (this.rail[c] || !this.rail[k]) return false;
    return this.tramNear(k);
  }
  // Они же пропускают и машины. Бойцы с приказом идут напролом
  waitsCar(u) {
    const p = u.path[0]; if (!this.cars.list.length || !p || !(u.ord?.k === 'gather' || u.ord?.k === 'build' || this.strolls(u) || u.post?.call || u.limp || u.squad)) return false;
    const L = Math.hypot(p[0] - u.x, p[1] - u.y) || 1; return this.cars.danger(u, u.x + (p[0] - u.x) / L * .6, u.y + (p[1] - u.y) / L * .6);
  }
  tramNear(k) { // подходит ли состав к клетке рельсов k
    const t = this.tram, at = this.near[k] / t.pts.length * t.L, M = t.L / t.n, d = ((at - t.s) % M + M) % M;
    return d < TRAM.look || d > M - TRAM.len - 1;
  }
  // --- поезд ---
  // На каждом пути свой: проезжает от края до края раз в 1–3 минуты, на промзоне чаще и длиннее (trainOf). track: 1 — рельсы, 2 — дорога между шлагбаумами, line — номер пути в этих клетках.
  setTrains(l) {
    const { N } = this, T = trainOf(this.map.kind), rnd = ([a, b]) => (a + Math.random() * (b - a)) / DT; this.track = new Uint8Array(N * N); this.line = new Uint8Array(N * N);
    this.trains = l.map((p, i) => {
      const { h, q } = lineOf(p), put = (a, b, v) => { const c = h ? b * N + a : a * N + b; if (a >= 0 && a < N && (v === 1 || this.map.surf[c] === 9 && !this.track[c])) { this.track[c] = v; this.line[c] = i; if (v === 1) this.rail[c] = 1; } };
      for (let a = 0; a < N; a++) { put(a, q - 1, 1); put(a, q, 1); }
      for (let a = 0; a < N; a++) if ([q - 1, q].some(b => this.map.surf[h ? b * N + a : a * N + b] === 9)) for (let k = -2; k <= 2; k++) for (const b of [q - 3, q - 2, q + 1, q + 2]) put(a + k, b, 2);
      return { h, q, at: rnd(T.first), s: null, dir: 1, n: 0, len: 0, speed: T.speed };
    });
  }
  launch(t) {
    const T = trainOf(this.map.kind), [a, b] = T.every, [c, d] = T.cars, n = c + Math.floor(Math.random() * (d - c + 1));
    Object.assign(t, { s: -T.look * t.speed, dir: Math.random() < .5 ? 1 : -1, n, len: trainLen(n), at: this.tick + (a + Math.random() * (b - a)) / DT });
  }
  stepTrains() {
    for (const t of this.trains) {
      if (t.s === null) { if (this.tick >= t.at) this.launch(t); continue; }
      t.s += t.speed * DT; if (t.s > this.N + t.len + 30) { t.s = null; continue; } // скрылся в дымке
      for (const u of this.underTrain(t)) {
        this.fx.push([this.tick, 'h', +u.x.toFixed(1), +u.y.toFixed(1)]); this.remove(u);
        if (u.type === 'bobik') { this.squads.find(q => q.car === u).wreck = true; for (const o of this.players) if (!this.out[o] && this.sees(o, u)) this.say(o, 'Поезд снёс бобик! Менты остались без машины', u.x, u.y); }
        if (u.o < NONE && !u.ghost) this.say(u.o, 'Вашего человека сбил поезд', u.x, u.y);
      }
    }
  }
  underTrain(t) {
    const hit = (x, y) => { const d = (t.h ? x : y), a = (t.dir > 0 ? d : this.N - d) - t.s; return Math.abs((t.h ? y : x) - t.q) < TRAIN.half && a < 0 && a > -t.len; };
    return [...this.all('unit')].filter(u => u.type === 'bobik' ? this.parked(u) && [0, 1.3, -1.3].some(k => hit(u.x + Math.cos(u.a) * k, u.y + Math.sin(u.a) * k)) : u.x >= 0 && u.x < this.N && hit(u.x, u.y));
  }
  cell(u) { return (u.y | 0) * this.N + (u.x | 0); }
  trackAt(x, y) { return this.track[(y | 0) * this.N + (x | 0)] || 0; }
  // Скоро ли поезд в этом месте пути: он будет здесь раньше чем через look секунд или он как раз едет мимо
  trainNear(x, y, look) { const c = (y | 0) * this.N + (x | 0), t = this.track[c] && this.trains[this.line[c]]; return !!t && t.s !== null && nearing(t, this.N, t.h ? x : y, look); }
  // Пешеход ждёт поезда: на дороге — перед шлагбаумом, в других местах — у самых рельсов. Кто уже зашёл за шлагбаум, успевает перейти
  waitsTrain(u) {
    const p = u.path[0]; if (!this.trains.length || !p) return false;
    const L = Math.hypot(p[0] - u.x, p[1] - u.y) || 1, x = u.x + (p[0] - u.x) / L * .7, y = u.y + (p[1] - u.y) / L * .7, here = this.trackAt(u.x, u.y), next = this.trackAt(x, y);
    if (here === 1 || !next) return false;
    if (next === 1) return this.trainNear(x, y, TRAIN.edge);
    return !here && this.trainNear(x, y) && this.crosses(u, 9);
  }
  // Есть ли на ближайших far клетках пути рельсы (want = 1) или место без рельсов (want = 0)
  crosses(u, far, want = 1) {
    let x = u.x, y = u.y;
    for (const [a, b] of u.path) { const L = Math.hypot(a - x, b - y), n = Math.ceil(L * 2); for (let i = 1; i <= n && i / 2 <= far; i++) if ((this.trackAt(x + (a - x) * i / n, y + (b - y) * i / n) === 1) === !!want) return true; if ((far -= L) <= 0) return false; x = a; y = b; }
    return false;
  }
  // Поезд близко, а человек на рельсах: рабочие и местные сходят, и любой, кто идёт вдоль путей. Кто дерётся или стоит бойцом без дела, остаётся. true — сходит
  leavesTrack(u) {
    if (!this.trains.length || this.trackAt(u.x, u.y) !== 1 || !this.trainNear(u.x, u.y, TRAIN.edge)) return false;
    const foe = u.ord?.k === 'attack' && this.ents.get(u.ord.t); if (foe && this.gap(u, foe) <= DEF[u.type].range || u.limp?.talk) return false;
    if (u.path?.length ? this.crosses(u, 2.2, 0) : u.role !== 'worker' && u.o !== LOCAL) return false;
    const t = this.trains[this.line[this.cell(u)]], off = (t.h ? u.y : u.x) - t.q, step = DEF[u.type].speed * DT;
    for (const k of off < 0 ? [-1, 1] : [1, -1]) {
      const [x, y] = t.h ? [u.x, t.q + k * 1.5] : [t.q + k * 1.5, u.y]; if (!this.path.free(x, y)) continue;
      this.face(u, x, y); if (t.h) u.y += k * step; else u.x += k * step; u.st = 1; u.path = null; return true;
    }
    return false;
  }
  // Машина ждёт перед шлагбаумом, а за ней та, что подъехала следом. ahead — точки впереди неё. Уже на переезде — проезжает
  carWaits(c, ahead) {
    if (!this.trains.length) return false;
    const here = this.trackAt(c.x, c.y), near = look => ahead.find(([x, y]) => this.trackAt(x, y) && (look || this.trackAt(x, y) === 1) && this.trainNear(x, y, look || 2.5));
    let wait = here === 1 ? null : here ? near(0) : near(TRAIN.look);
    if (!wait && !here) for (const m of this.all('unit')) if (m !== c && this.queues(m) && Math.hypot(m.x - c.x, m.y - c.y) < 3.4 && (m.x - c.x) * Math.cos(c.a) + (m.y - c.y) * Math.sin(c.a) > 1 && Math.cos(m.a - c.a) > 0) wait = m.gate;
    if (wait) this.holdAt(c, wait); return !!wait;
  }
  // Машина стоит в очереди к поезду: held — когда последний раз ждала, gate — у какого места пути. Поезд ушёл — очереди больше нет, даже если двое смотрят друг на друга
  holdAt(c, gate) { c.held = this.tick; c.gate = gate; }
  queues(m) { return m.held >= this.tick - 1 && this.trainNear(...m.gate); }
  parked(c) { return this.squads.some(q => q.car === c && (q.k === 'fight' || q.k === 'back')); }
  // --- лёд: пруды и речка зимой ---
  // l — список из iceList. crack — насколько лёд треснул (1 — проломился), hit — когда на нём последний раз дрались, back — на каком шаге полынья замёрзнет,
  // hold — сколько человек держит этот лёд, river — кусок речки, а не пруд: он ломается быстрее
  setIce(l) {
    const { N } = this; this.iceOf = new Int8Array(N * N).fill(-1); this.ice = l.map(q => ({ x: q.x, y: q.y, cells: [], crack: 0, hit: -1e9, back: 0, river: !!q.l, hold: thick() }));
    if (l.length) for (let c = 0; c < N * N; c++) if (this.map.surf[c] === ICE_SURF && this.map.grid[c] === 3) {
      const x = c % N + .5, y = (c / N | 0) + .5; let b = l.findIndex(q => q.pond && shoreK(q.pond, x, y) < 1), d = 1e9;
      if (b < 0) l.forEach((q, i) => { const e = q.l ? nearest(q.l, x, y)[1] : 1e9; if (e < d) { d = e; b = i; } });
      if (b >= 0) { this.iceOf[c] = b; this.ice[b].cells.push(c); }
    }
  }
  iceAt(x, y) { return x < 0 || x >= this.N ? -1 : this.iceOf[(y | 0) * this.N + (x | 0)] ?? -1; } // номер пруда или -1
  stepIce() { // зовётся раз в 5 шагов
    if (!this.ice.length) return;
    const crowd = this.ice.map(() => 0), dt = DT * 5; for (const u of this.all('unit')) { const i = u.ghost ? -1 : this.iceAt(u.x, u.y); if (i >= 0) crowd[i] += u.type === 'bobik' ? ICE.car : 1; }
    this.ice.forEach((q, i) => {
      if (q.back) { if (this.tick >= q.back) { q.back = 0; q.crack = 0; q.hold = thick(); for (const c of q.cells) this.blocked[c] = 0; } return; }
      const fight = this.tick - q.hit < ICE.calm / DT, limit = Math.min(fight ? ICE.limit : 1e9, q.hold), n = crowd[i];
      if (n < limit) { q.crack = Math.max(0, q.crack - dt / ICE.heal); return; }
      if ((q.crack += dt / (q.river ? FROST.time : ICE.time) * Math.min(2, n / limit)) >= 1) this.breakIce(q, i);
    });
  }
  // Тонут все, кто на льду, и свои, и чужие. Дальше тут вода, пока не замёрзнет
  breakIce(q, i) {
    const { x, y } = q, dead = this.players.map(() => 0); q.back = this.tick + ICE.back / DT; q.crack = 0; q.hit = -1e9;
    this.fx.push([this.tick, 'i', x, y]);
    for (const c of q.cells) this.blocked[c] = 1;
    for (const u of [...this.all('unit')]) if (this.iceAt(u.x, u.y) === i) {
      if (u.o < NONE && !u.ghost) dead[u.o]++;
      if (u.type === 'bobik') { const s = this.squads.find(s => s.car === u); if (s.k === 'fight' || s.k === 'back') s.wreck = true; else this.squads.splice(this.squads.indexOf(s), 1); } // экипаж снаружи довоюет и уйдёт пешком
      this.remove(u);
    }
    for (const u of this.all('unit')) if (u.path && !DEF[u.type].drives) u.repath = true;
    for (const s of this.squads) if (!s.wreck && (s.k === 'ride' || s.k === 'leave')) { // едущему — новая дорога, в обход
      if (s.k === 'ride') { [s.x, s.y] = this.path.nearestFree(s.x, s.y); s.slot = null; } this.drivePath.survey(this.map.grid, this.rail, this.iceOf, this.map.surf);
      s.car.path = this.route([s.car.x, s.car.y], ...(s.k === 'ride' ? [s.x, s.y] : s.gate)).path;
    }
    dead.forEach((n, o) => { if (n) this.say(o, `Лёд проломился! Утонули ваши люди: ${n}`, x, y); });
  }
  iceState() { return this.ice.map(q => q.back ? -Math.max(1, Math.ceil((q.back - this.tick) * DT / ICE.back * 100)) : Math.round(q.crack * 99)); } // 0 целый, до 99 трещит, от -100 до -1 полынья
  // --- сущности ---
  addPlace(type, o, x, y) {
    const s = DEF[type].size;
    const e = { id: this.nextId++, type, role: DEF[type].role, hp: DEF[type].kind === 'building' ? builtHp(type, 0) : DEF[type].hp, lost: 0, kind: DEF[type].kind, o, x, y, s, cx: x + s / 2, cy: y + s / 2, prog: 0, q: [], tp: 0, rally: null, nb: 0 };
    this.ents.set(e.id, e); this.stampPlace(e, 1);
    return e;
  }
  // Стройка продвинулась до доли k: здоровья прибавляется столько же, а полученный урон остаётся
  raise(b, k) { b.hp = Math.min(DEF[b.type].hp, b.hp + builtHp(b.type, k) - builtHp(b.type, b.prog)); b.prog = k; }
  finish(b) { this.raise(b, 1); return b; }
  stampPlace(e, v) {
    for (let j = 0; j < e.s; j++) for (let i = 0; i < e.s; i++) {
      const c = (e.y + j) * this.N + e.x + i;
      this.occ[c] = v; if (!DEF[e.type].walk) this.blocked[c] = v;
    }
  }
  remove(e) { if (e.post?.pub) e.post.fell = true; else if (e.post) this.lost.push({ u: e, at: this.tick + NPC.back[e.type] / DT });
    if (e.o !== NONE) this.fx.push([this.tick, 'x', e.id, +(e.cx ?? e.x).toFixed(1), +(e.cy ?? e.y).toFixed(1), e.o]); this.ents.delete(e.id); if (e.s) this.stampPlace(e, 0); }
  spawn(type, b) {
    const t = b.rally || { x: this.N / 2, y: this.N / 2 }, a = Math.atan2(t.y - b.cy, t.x - b.cx) + (Math.random() - .5) * .9;
    const r = b.s * .5 + 1;
    const [x, y] = this.path.nearestFree(b.cx + Math.cos(a) * r * 1.15, b.cy + Math.sin(a) * r * 1.15);
    return this.addUnit(type, b.o, x, y);
  }
  addUnit(type, o, x, y) {
    const u = { id: this.nextId++, type, role: DEF[type].role, hp: DEF[type].hp, kind: 'unit', o, x, y, a: Math.PI / 2, next: 0, seq: 0, hits: 0, stun: 0, slow: 0, weak: 0, charm: 0, rush: false, carry: 0, st: 0, ord: null, path: null, stuck: 0, lx: x, ly: y };
    this.ents.set(u.id, u);
    return u;
  }
  *all(kind) { for (const e of this.ents.values()) if (e.kind === kind) yield e; }
  count(kind, o) { let n = 0; for (const e of this.all(kind)) if (e.o === o && !e.ghost) n++; return n; }
  say(o, m, x, y) { this.events.push([o, m, x, y]); }

  // --- еда ---
  isFood(e, o) { return !!e && (e.type === 'dump' ? e.amount > 0 : e.role === 'eco' && e.o === o && e.prog >= 1); }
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
    if (t.role === 'eco') return [t.x + .3 + i * .8, t.y + t.s + .45]; // очередь к окошку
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
  // Куда идти рабочему без дела: ближайшая добыча со свободным местом возле своей базы или рядом с ним самим.
  // Дальше не ходит: по дороге к чужим свалкам лишних рабочих убивают местные.
  freeWork(u) {
    const bases = [...this.all('building')].filter(b => b.role === 'base' && b.o === u.o && b.prog >= 1);
    let best = null, bd = 1e9;
    if (bases.length) for (const e of this.ents.values()) if (e.s && this.isFood(e, u.o)) {
      const d = Math.hypot(e.cx - u.x, e.cy - u.y);
      if (d < bd && (d < REST.near || bases.some(b => Math.hypot(b.cx - e.cx, b.cy - e.cy) < REST.home)) && this.freeSlot(e, u) >= 0) { bd = d; best = e; }
    }
    return best;
  }
  orderGather(u, id) {
    if (u.role !== 'worker' || u.ghost) return false;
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
    if (!c || typeof c !== 'object' || this.over >= 0 || this.out[o]) return;
    const poor = `Не хватает ${FACTIONS[this.facs[o]].need}`;
    const own = id => { const e = this.ents.get(id); return e && e.o === o ? e : null; };
    const units = Array.isArray(c.ids) ? [...new Set(c.ids.slice(0, 200))].map(own).filter(e => e?.kind === 'unit' && e.charm <= this.tick) : [];
    const px = num(c.x) ? Math.min(this.N - .01, Math.max(0, c.x)) : null, py = num(c.y) ? Math.min(this.N - .01, Math.max(0, c.y)) : null;
    if (['move', 'amove', 'attack', 'stop', 'gather', 'return', 'help', 'build'].includes(c.c)) for (const u of units) u.told = this.tick; // игрок распорядился сам: защищать здание больше не зовём
    switch (c.c) {
      case 'surrender': this.knock(o, 2); break; // вдвоём партия кончается сразу
      case 'move': if (px !== null && py !== null) this.moveGroup(units, px, py); break;
      case 'amove': if (px !== null && py !== null) this.moveGroup(units, px, py, 'amove'); break;
      case 'attack': {
        const t = this.ents.get(c.t), old = this.mem[o].get(c.t);
        if (!t && old) this.moveGroup(units, old[3] + 2, old[4] + 2, 'amove'); // дом снесли, а игрок ещё не знает
        else if (t && !this.allied(o, t.o) && t.o !== NONE && (t.s ? old || this.sees(o, t) : this.sees(o, t))) for (const u of units) { u.ord = { k: 'attack', t: t.id }; u.path = null; }
        break;
      }
      case 'stop': for (const u of units) { u.ord = null; u.path = null; u.rest = this.tick + REST.told / DT; } break;
      case 'gather': {
        const t = this.ents.get(c.t);
        if (!this.isFood(t, o)) break;
        const rest = [];
        let full = false;
        for (const u of units) if (!this.orderGather(u, t.id)) { rest.push(u); if (u.role === 'worker') full = true; }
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
        if (b?.kind === 'building' && b.prog < 1) this.sendBuilders(units, b, true);
        break;
      }
      case 'build': {
        const ws = units.filter(u => u.role === 'worker' && !u.ghost);
        if (!ws.length || !buildable(this.facs[o]).includes(c.b) || px === null || py === null) break;
        const d = DEF[c.b], x = Math.floor(px), y = Math.floor(py);
        if (this.count('building', o) >= BUILDING_CAP) { this.say(o, 'Построек уже максимум'); break; }
        if (this.food[o] < d.cost) { this.say(o, poor); break; }
        if (!canPlace(c.b, x, y, this.N, this.map.grid, (i, j) => this.occ[j * this.N + i])) { this.say(o, 'Здесь строить нельзя'); break; }
        this.food[o] -= d.cost;
        this.sendBuilders(ws, this.addPlace(c.b, o, x, y));
        for (const u of this.all('unit')) if (u.path) u.repath = true;
        break;
      }
      case 'train': {
        // t — одно здание, ts — несколько выделенных: по одному бойцу в каждое, а если денег на всех не хватает, то туда, где очередь короче
        const bs = [...new Set(Array.isArray(c.ts) ? c.ts.slice(0, BUILDING_CAP) : [c.t])].map(own).filter(b => b?.kind === 'building' && b.prog >= 1 && DEF[b.type].trains.includes(c.u));
        if (!bs.length) break;
        const open = bs.filter(b => b.q.length < QUEUE_MAX).sort((a, b) => a.q.length - b.q.length || b.tp - a.tp);
        if (!open.length) { this.say(o, 'Очередь заполнена'); break; }
        let n = this.count('unit', o); for (const e of this.all('building')) if (e.o === o) n += e.q.length;
        if (n >= UNIT_CAP) { this.say(o, `Больше ${UNIT_CAP} бойцов и рабочих нельзя`); break; }
        if (this.food[o] < DEF[c.u].cost) { this.say(o, poor); break; }
        for (const b of open) if (n < UNIT_CAP && this.food[o] >= DEF[c.u].cost) { n++; this.food[o] -= DEF[c.u].cost; b.q.push(c.u); }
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
          const f = this.ents.get(c.f), house = f?.kind === 'building' && f.o === o; // у своего здания флажок ставим к углу: внутри стен его не видно
          b.rally = { x: house ? f.x + f.s + .3 : px, y: house ? f.y + f.s + .3 : py, f: house || this.isFood(f, o) ? f.id : 0 };
        }
      }
    }
  }
  // Кто уже строит, ставит новую стройку в очередь (ord.next). first — бросить всё и сначала сюда, остальное потом.
  sendBuilders(units, b, first) {
    for (const u of units) if (u.role === 'worker' && !u.ghost) {
      const o = u.ord?.k === 'build' ? u.ord : null;
      if (o?.t === b.id) continue;
      if (o && !first) { if (!o.next.includes(b.id)) o.next.push(b.id); continue; }
      const ret = u.ord?.k === 'gather' ? u.ord.t : u.ord?.k === 'build' ? u.ord.ret : 0;
      u.ord = { k: 'build', t: b.id, ret, next: o ? [o.t, ...o.next].filter(i => i !== b.id) : [] }; u.path = null;
    }
  }
  nextBuild(u, o) { // следующая недостроенная стройка из очереди рабочего
    const next = o.next.filter(i => this.ents.get(i)?.prog < 1); if (!next.length) return false;
    u.ord = { k: 'build', t: next[0], ret: o.ret, next: next.slice(1) }; u.path = null; return true;
  }
  moveGroup(us, x, y, k = 'move') {
    if (!us.length) return;
    // Раздаём каждому своё место вокруг точки, чтобы толпа не толкалась.
    const [bx, by] = this.path.nearestFree(x, y), spots = us.length === 1 ? [this.path.free(x, y) ? [x, y] : [bx, by]] : [];
    for (let r = 0; spots.length < us.length && r < 14; r++)
      for (let j = -r; j <= r; j++) for (let i = -r; i <= r; i++)
        if (Math.max(Math.abs(i), Math.abs(j)) === r && this.path.free(bx + i, by + j) && !this.rail[Math.floor(by + j) * this.N + Math.floor(bx + i)]) spots.push([bx + i, by + j]);
    spots.length = Math.min(spots.length, us.length);
    const left = new Set(us);
    for (const s of spots.reverse()) {
      let best = null, bd = 1e9;
      for (const u of left) { const d = Math.hypot(u.x - s[0], u.y - s[1]); if (d < bd) { bd = d; best = u; } }
      left.delete(best);
      best.ord = { k, x: s[0], y: s[1] }; best.path = null;
    }
  }

  // --- шаг ---
  goPoint(u, x, y) {
    u.path = this.path.find(u.x, u.y, x | 0, y | 0, x | 0, y | 0, 0, [x, y]); u.stuck = 0;
    const q = !u.charmed && !u.ord?.hit && u.post?.zone, z = q && u.x >= q[0] && u.y >= q[1] && u.x <= q[0] + q[2] && u.y <= q[1] + q[3] && q; // рабочий не обходит препятствия снаружи стройки, лучше постоит; обидчика догоняет и там, потом возвращается
    if (z && u.path.some(([a, b]) => a < z[0] || b < z[1] || a > z[0] + z[2] || b > z[1] + z[3])) u.path = [];
  }
  goPlace(u, b) { u.path = this.path.find(u.x, u.y, b.x, b.y, b.x + b.s - 1, b.y + b.s - 1, 1); u.stuck = 0; }
  distPlace(u, b) { return Math.hypot(Math.max(b.x - u.x, u.x - b.x - b.s, 0), Math.max(b.y - u.y, u.y - b.y - b.s, 0)); }
  face(u, x, y) { u.a = Math.atan2(y - u.y, x - u.x); }

  speed(u) { return DEF[u.type].speed * (u.slow > this.tick ? .6 : 1) * (u.rush ? 1.25 : 1) * (this.ambles(u) ? .5 : 1) * (u.limp ? SWAT.slow : 1); }
  walk(u) { // true — путь закончен
    if (!u.path.length) return true;
    if (u.yield > this.tick && this.strolls(u) || this.waitsTram(u) || this.waitsTrain(u) || this.waitsCar(u)) { u.lx = -9; return false; }
    let left = this.speed(u) * DT;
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
    if (u.type === 'ded') { this.stepDed(u); return; }
    if (DEF[u.type].drives) return; // бобик ведёт stepSquad, остальные машины — cars.js
    if (u.ghost && this.tick >= u.ghost) { this.remove(u); return; }
    if (u.stun > this.tick) { u.wind = null; return; }
    if (u.wind && --u.wind.n <= 0) { const t = this.ents.get(u.wind.t); u.wind = null; if (t && this.gap(u, t) < 1.6) this.strike(u, t); }
    if (u.charmed && u.charm <= this.tick) { u.charmed = false; u.ord = null; u.path = null; }
    if (!this.path.free(u.x, u.y)) { // на этом месте начали стройку — выходим
      const [x, y] = this.path.nearestFree(u.x, u.y), d = Math.hypot(x - u.x, y - u.y), s = Math.min(1, DEF[u.type].speed * DT / d);
      this.face(u, x, y); u.x += (x - u.x) * s; u.y += (y - u.y) * s; u.st = 1; u.path = null;
      return;
    }
    if (u.repath) { u.repath = false; u.path = null; }
    if (!u.charmed && this.leavesTrack(u)) return;
    if (u.post && !u.charmed && this.stepLocal(u) || u.squad && !u.charmed && this.stepSwat(u)) return;
    if (!u.ord) {
      // без приказа бойцы сами встречают врага, рабочие — только если их одурманили
      if ((u.role !== 'worker' || u.charmed) && this.tick % 5 === u.id % 5) {
        const t = this.acquire(u, AGGRO);
        if (t) u.ord = { k: 'attack', t: t.id, auto: true, hx: u.x, hy: u.y };
      }
      if (!u.ord && u.role === 'worker' && !u.charmed && !u.ghost) { // рабочий без дела сам идёт за добычей
        if (!u.rest) u.rest = this.tick + REST.free / DT;
        else if (this.tick >= u.rest) { const t = this.freeWork(u); u.rest = this.tick + REST.again / DT; if (t) this.orderGather(u, t.id); }
      }
      if (!u.ord) return;
    }
    u.rest = 0;
    const o = u.ord;
    if (u.path?.length && this.tick % 10 === u.id % 10) { // застрял — ищем путь заново
      if (Math.hypot(u.x - u.lx, u.y - u.ly) < .25) { if (++u.stuck >= 3) { const n = (u.fails = (u.fails || 0) + 1); u.path = null; u.stuck = 0; if (n > 4) { u.fails = 0; if (o.k !== 'build' || !this.nextBuild(u, o)) u.ord = o.back || o.razed && this.nextHouse(u.o, u.x, u.y) || null; return; } } }
      else { u.stuck = 0; u.fails = 0; }
      u.lx = u.x; u.ly = u.y;
    }
    if (o.k === 'move') {
      if (!u.path) this.goPoint(u, o.x, o.y);
      if (this.walk(u)) { u.ord = null; u.path = null; u.rest = this.tick + REST.told / DT; }
    } else if (o.k === 'amove') {
      if (o.raid && !this.ents.has(o.raid)) { u.ord = this.nextHouse(u.o, o.x, o.y); u.path = null; return; } // пока шли, его уже снесли
      const t = this.tick % 5 === u.id % 5 && this.acquire(u, AGGRO);
      if (t) { u.ord = { k: 'attack', t: t.id, auto: true, back: o }; u.path = null; return; }
      if (!u.path) this.goPoint(u, o.x, o.y);
      if (this.walk(u)) {
        const h = o.raid && this.ents.get(o.raid); u.path = null;
        u.ord = h && this.gap(u, h) < AGGRO ? { k: 'attack', t: h.id, auto: true, hx: u.x, hy: u.y } : o.razed ? this.nextHouse(u.o, u.x, u.y) : null;
      }
    } else if (o.k === 'attack') this.stepAttack(u, o);
    else if (o.k === 'build') this.stepBuild(u, o);
    else this.stepGather(u, o);
  }
  stepBuild(u, o) {
    const b = this.ents.get(o.t);
    if (!b || b.prog >= 1) {
      if (this.nextBuild(u, o)) return;
      u.ord = null; u.path = null;
      if (b?.role === 'eco' && this.freeSlot(b, u) >= 0 && this.orderGather(u, b.id)) return;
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
    else { this.say(u.o, 'Рабочий не может дойти до стройки'); if (!this.nextBuild(u, o)) { u.ord = null; u.path = null; } }
  }
  // Ближайшая клетка у стены, которую не занял другой строитель.
  buildSpot(u, b) {
    const used = new Set();
    for (const w of this.all('unit')) if (w !== u && w.ord && w.ord.t === b.id && w.ord.spot) used.add(w.ord.spot.join());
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
        for (const e of this.all('building')) if (e.role === 'base' && e.o === u.o && e.prog >= 1) {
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
        if ((o.miss = (o.miss || 0) + 1) > 3) { u.ord = null; u.rest = this.tick + REST.lost / DT; this.say(u.o, 'Рабочий не может дойти до еды'); }
      }
      return;
    }
    u.path = null; u.st = 2; this.face(u, t.cx, t.cy);
    if ((o.tm += DT) < DEF[t.type].gather) return;
    o.tm = 0;
    if (t.type === 'dump') {
      u.carry = Math.min(CARRY, t.amount); t.amount -= u.carry;
      if (t.amount <= 0) this.remove(t);
    } else u.carry = CARRY;
    o.ph = 'back'; o.home = 0;
  }
  stepBuilding(b) {
    const d = DEF[b.type];
    if (b.prog < 1) {
      if (b.nb) this.raise(b, Math.min(1, b.prog + DT / d.time * (1 + (b.nb - 1) * .6)));
      if (b.prog >= 1) this.say(b.o, `${d.name}: стройка закончена`);
      b.nb = 0; return;
    }
    if (b.role === 'eco' && this.over < 0 && (b.tm = (b.tm || 0) + 1) >= INCOME.every / DT) {
      b.tm = 0; this.food[b.o] += INCOME.give; this.fx.push([this.tick, 'e', b.cx, b.cy, b.o]);
    }
    if (!b.q.length) return;
    b.tp += DT;
    if (b.tp < DEF[b.q[0]].time) return;
    b.tp = 0;
    const u = this.spawn(b.q.shift(), b);
    if (b.rally) this.muster(u, b.rally);
  }
  // Новичок идёт к точке сбора: рабочий сразу добывает или достраивает, остальные встают вокруг своего здания
  muster(u, { x, y, f }) {
    if (f && this.orderGather(u, f)) return;
    const b = this.ents.get(f);
    if (b?.kind !== 'building') return this.moveGroup([u], x, y);
    if (u.role === 'worker' && b.prog < 1) return this.sendBuilders([u], b);
    const p = this.spotBy(u, b);
    if (p) { u.ord = { k: 'move', x: p[0], y: p[1] }; u.path = null; } else this.moveGroup([u], x, y);
  }
  // Свободное место у стен здания, подальше от тех, кто уже стоит или идёт туда. Дороги, рельсы и очередь к окошку не занимаем.
  spotBy(u, b) {
    const busy = [];
    for (const w of this.all('unit')) if (w !== u && w.o === u.o && w.ord?.k !== 'gather') busy.push(w.ord?.k === 'move' ? [w.ord.x, w.ord.y] : [w.x, w.y]);
    for (let r = 1; r <= 5; r++) {
      const l = [];
      for (let j = -r; j < b.s + r; j++) for (let i = -r; i < b.s + r; i++) {
        if (Math.max(-i, -j, i - b.s + 1, j - b.s + 1) !== r) continue;
        const x = b.x + i + .5, y = b.y + j + .5, c = (b.y + j) * this.N + b.x + i;
        if (!this.path.free(x, y) || this.rail[c] || this.map.grid[c] === 3 || b.role === 'eco' && r === 1 && j === b.s) continue;
        const room = Math.min(4, ...busy.map(q => Math.hypot(q[0] - x, q[1] - y)));
        if (room >= 1.3) l.push([x, y, room, Math.hypot(u.x - x, u.y - y)]);
      }
      l.sort((p, q) => q[2] - p[2] || p[3] - q[3]);
      for (const [x, y] of l.slice(0, 6)) { // за глухим забором места не берём: туда не дойти
        const e = this.path.find(u.x, u.y, x | 0, y | 0, x | 0, y | 0, 0).at(-1);
        if (e && Math.hypot(e[0] - x, e[1] - y) < .1) return [x, y];
      }
    }
    return null;
  }
  // --- дошик ---
  bonusSpot() {
    const from = this.map.starts.map(([x, y]) => this.path.nearestFree(x + 1.5, y + 3.5)), last = this.bonusLast, many = from.length > 2, fair = many ? BONUS.fairMany : BONUS.fair;
    for (let k = 0; k < 80; k++) {
      const x = 3 + Math.random() * (this.N - 6) | 0, y = 3 + Math.random() * (this.N - 6) | 0, c = y * this.N + x;
      if (this.blocked[c] || this.occ[c] || this.rail[c] || last && Math.hypot(last[0] - x, last[1] - y) < (many ? 8 : 15)) continue; // каждый раз в другом месте
      // длина пути пешком от каждой базы
      const flat = from.map(([a, b]) => Math.hypot(a - x, b - y)); if (many && Math.min(...flat) / Math.max(...flat) < fair - .15) continue; // явно неровно: путь можно не считать
      const l = from.map(p => {
        let [px, py] = p, d = 0;
        for (const q of this.path.find(px, py, x, y, x, y, 0)) { d += Math.hypot(q[0] - px, q[1] - py); [px, py] = q; }
        return Math.hypot(px - x - .5, py - y - .5) < .1 ? d : 0;
      });
      if (Math.min(...l) > 14 && Math.min(...l) / Math.max(...l) >= fair) return this.bonusLast = [x + .5, y + .5];
    }
    return null; // места не нашлось, попробуем через секунду
  }
  stepBonus() {
    const l = [...this.all('bonus')];
    if (l.length) this.bonusAt = this.tick + BONUS.every / DT; // отсчёт до нового пойдёт, когда этот заберут
    else if (this.tick >= this.bonusAt) {
      const p = this.bonusSpot();
      if (p) {
        const e = { id: this.nextId++, type: 'bonus', role: 'bonus', kind: 'bonus', hp: 1, o: NONE, x: p[0], y: p[1] }; this.ents.set(e.id, e);
        for (const o of this.players) this.say(o, `На районе появился дошик. Кто первый дойдёт, тому +${BONUS.give}`, e.x, e.y);
      } else this.bonusAt = this.tick + 20;
    }
    for (const e of l) {
      if (!this.path.free(e.x, e.y)) [e.x, e.y] = this.path.nearestFree(e.x, e.y); // сверху построили здание
      for (const u of this.all('unit')) if (u.o < NONE && !u.ghost && !u.charmed && Math.hypot(u.x - e.x, u.y - e.y) < .9) {
        this.food[u.o] += BONUS.give; this.remove(e);
        this.say(u.o, `Дошик ваш: +${BONUS.give}. Новый появится через ${BONUS.every / 60} минуты`); for (const o of this.players) if (o !== u.o) this.say(o, `Дошик достался другому: ${this.names[u.o]}. Новый появится через ${BONUS.every / 60} минуты`);
        this.fx.push([this.tick, 'b', +e.x.toFixed(1), +e.y.toFixed(1), u.o]); break;
      }
    }
  }
  // --- местные: патрули, рабочие на стройках, бабки в огородах ---
  addPost(p) {
    const post = { ...p, us: [] }; if (p.k === 'cop') this.patrols.push(post); if (p.k === 'lesnik') this.woods.push(post);
    if (p.door) { post.pals = { k: 'pal', say: 'pal', pub: true, us: [], spots: p.spots, at: p.at, box: p.box, door: p.door, left: 0, ready: 0, fell: false }; this.pubs.push(post.pals); }
    for (let i = 0; i < p.n; i++) {
      const [x, y] = p.route ? this.path.nearestFree(p.route[0][0] + i * .6, p.route[0][1]) : p.spots[Math.random() * p.spots.length | 0];
      const u = this.addUnit(p.mix ? p.mix[i % p.mix.length] : p.k, LOCAL, x, y);
      Object.assign(u, { post, side: i % 2 ? .5 : -.5, leg: 0, wait: 0, calm: 0, shout: Math.random() * 200 | 0 }); post.us.push(u);
    }
  }
  // --- дед на «Запорожце» ---
  // Едет по кругу route, перед местными тормозит, но терпение не вечное. Людей игроков бьёт бампером.
  stepDed(u) {
    const p = u.post.route, n = p.length, L = u.post.L, d = DEF.ded, pos = q => { const f = ((q % L + L) % L) / L * n, i = Math.floor(f) % n, j = (i + 1) % n, k = f - Math.floor(f); return [p[i][0] + (p[j][0] - p[i][0]) * k, p[i][1] + (p[j][1] - p[i][1]) * k]; };
    if (u.at === undefined) { let b = 1e9; p.forEach(([x, y], i) => { const q = Math.hypot(x - u.x, y - u.y); if (q < b) { b = q; u.at = i * L / n; } }); u.v = 0; u.wait = 0; }
    this.chat(u);
    if (u.ord && (u.rage = (u.rage || 0) + 1) > 120) { u.ord = null; u.rage = 0; }
    if (u.stun > this.tick) { u.v = 0; return; }
    const [ax, ay] = pos(u.at + 2); let stop = false;
    if (u.wait >= 0) for (const m of this.all('unit')) if (m !== u && m.o === LOCAL && Math.hypot(m.x - ax, m.y - ay) < 1.1) { stop = true; if (DEF[m.type].drives && u.wait > 0 && this.tick % 4) u.wait--; break; } // за машиной на красном стоит дольше
    this.giveWay(u);
    const train = this.tram && !this.onRail(u.x, u.y) && [1, 1.6, 2.2, 2.8].some(q => { const [x, y] = pos(u.at + q); return this.onRail(x, y) && this.tramNear((y | 0) * this.N + (x | 0)); }); // пропускает трамвай
    const gate = this.carWaits(u, [1.2, 1.8, 2.2].map(q => pos(u.at + q))); if (this.trackAt(u.x, u.y) && this.trainNear(u.x, u.y)) stop = false; // на самом переезде перед поездом не мешкает
    if (stop) { if (++u.wait > 60) u.wait = -40; } else if (u.wait) u.wait += u.wait > 0 ? -1 : 1; // постоял три секунды — объезжает
    u.v = stop || train || gate ? Math.max(0, u.v - .5) : Math.min(d.speed * (u.slow > this.tick ? .6 : 1), u.v + .15);
    u.at = (u.at + u.v * DT) % L; [u.x, u.y] = pos(u.at); const [bx, by] = pos(u.at + .9); u.a = Math.atan2(by - u.y, bx - u.x); if (u.v > .3) u.st = 1;
    if (u.v > 1.5) for (const t of [...this.all('unit')]) if (t.o < NONE && !(t.bump > this.tick) && Math.hypot(t.x - u.x, t.y - u.y) < 1) {
      t.bump = this.tick + 50; t.stun = this.tick + d.stun / DT; this.fx.push([this.tick, 'h', +t.x.toFixed(1), +t.y.toFixed(1)]); this.hurt(t, d.dmg, u);
    }
  }
  // Местные на пути у деда отходят вбок, туда, где есть место, и ждут, пока проедет. Рабочие за границу стройки не выходят. Кто дерётся или бежит на вызов, тому не до машины
  giveWay(u, wide = 2.2) { // wide — с какого расстояния вбок уже пережидают
    const c = Math.cos(u.a), s = Math.sin(u.a);
    for (const m of this.all('unit')) {
      if (m === u || !this.strolls(m)) continue;
      const dx = m.x - u.x, dy = m.y - u.y, along = dx * c + dy * s, off = dy * c - dx * s; // off — насколько человек сбоку от машины
      if (along < -1 || along > 5 || Math.abs(off) > wide) continue;
      if (!this.onRail(m.x, m.y)) m.yield = this.tick + 2; // на рельсах не ждём: там трамвай
      if (Math.abs(off) > 1.3) continue; // уже в стороне — просто стоит
      const step = DEF[m.type].speed * DT, side = Math.sign(off) || 1, z = m.post.zone, ok = (x, y) => this.path.free(x, y) && !this.onRail(x, y) && (!z || x > z[0] && y > z[1] && x < z[0] + z[2] && y < z[1] + z[3]);
      const room = k => { const w = 1.35 - off * k; return ok(m.x - s * k * w, m.y + c * k * w); }; // поместится ли на той стороне
      { const k = room(side) || !room(-side) ? side : -side, x = m.x - s * k * step, y = m.y + c * k * step; if (ok(x, y)) { m.x = x; m.y = y; m.st = 1; m.lx = -9; } }
    }
  }
  // --- гадалка ---
  // Не дерётся: бежит к ближайшему рабочему, забирает часть добычи со склада и уходит отдыхать
  stepThief(u) {
    const d = DEF[u.type], now = this.tick;
    if (u.flee) { // получила — убегает со всех ног
      if (now >= u.flee.end) { u.flee = null; u.path = null; u.calm = Math.max(u.calm, now + 100); return false; }
      if (!u.path?.length || now % 20 === u.id % 20) { const p = this.fleeSpot(u, u.flee.by); if (p) this.goPoint(u, ...p); }
      if (u.path) this.walk(u);
      return true;
    }
    let t = u.mark && this.ents.get(u.mark);
    if (t && (t.ghost || !this.within(u, t))) t = null;
    if (!t && now >= u.calm && now % 5 === u.id % 5) {
      let b = d.sight; for (const w of this.all('unit')) if (w.o < NONE && w.role === 'worker' && !w.ghost && this.food[w.o] > 0 && this.within(u, w)) { const q = this.gap(u, w); if (q < b) { b = q; t = w; } }
      if (t) { u.path = null; u.ord = null; u.shout = Math.min(u.shout, now); }
    }
    if (!t) { if (u.mark) { u.mark = 0; u.path = null; } return false; }
    u.mark = t.id;
    if (this.gap(u, t) < .6) {
      const n = Math.min(STEAL.take, this.food[t.o]); this.food[t.o] -= n; u.loot = (u.loot || 0) + n;
      this.fx.push([now, 'z', +t.x.toFixed(1), +t.y.toFixed(1), t.o, -n]); this.say(t.o, 'Гадалка обчистила вашего рабочего', t.x, t.y);
      u.mark = 0; u.path = null; u.calm = now + STEAL.rest / DT; return false;
    }
    if (!u.path || now % 10 === u.id % 10) this.goPoint(u, t.x, t.y);
    this.walk(u); return true;
  }
  // --- жених и невеста ---
  // Ударили человека игрока — заодно отняли деньги со склада. Отдых общий на двоих
  rob(u, t) {
    if (u.o !== LOCAL || u.charmed || t.o >= NONE || t.ghost || u.post?.robbed > this.tick) return;
    const n = Math.min(ROB.take, this.food[t.o]); if (!n) return;
    this.food[t.o] -= n; u.loot = (u.loot || 0) + n; if (u.post) u.post.robbed = this.tick + ROB.rest / DT;
    this.fx.push([this.tick, 'z', +t.x.toFixed(1), +t.y.toFixed(1), t.o, -n]);
    this.say(t.o, u.type === 'bride' ? `Невеста отняла у вас ${n}` : `Жених отнял у вас ${n}`, t.x, t.y);
  }
  // --- огненный дождь попа ---
  // Пока он жив и не оглушён, камни падают туда, где гуще всего стояли враги. Место каждого камня видно заранее (событие k)
  stepStorm(u) {
    const q = u.storm, now = this.tick, foes = (x, y, r) => [...this.all('unit')].filter(e => e.o < NONE && Math.hypot(e.x - x, e.y - y) < r);
    if (q) {
      if (now < q.at) return;
      const v = q.n % 3 && any(foes(q.x, q.y, STORM.r)), a = Math.random() * 6.283, r = v ? Math.random() * .6 : Math.sqrt(Math.random()) * STORM.r; // два из трёх метят в людей, третий куда попало
      const x = (v || q).x + Math.cos(a) * r, y = (v || q).y + Math.sin(a) * r, n = STORM.fall / DT;
      this.shots.push({ at: now + n, x, y, u, sky: true }); this.fx.push([now, 'k', +x.toFixed(1), +y.toFixed(1), n]);
      q.at = now + STORM.gap / DT; if (!--q.n) u.storm = null;
      return;
    }
    const t = u.ord?.k === 'attack' && this.ents.get(u.ord.t);
    if (!t) { u.cast = Math.max(u.cast || 0, now + STORM.first / DT); return; }
    if (now < (u.cast ??= now + STORM.first / DT) || this.gap(u, t) > STORM.range) return;
    let c = t, best = 0; for (const e of foes(u.x, u.y, STORM.range)) { const n = foes(e.x, e.y, STORM.r).length; if (n > best) { best = n; c = e; } }
    u.storm = { x: c.x, y: c.y, n: STORM.n, at: now + 6 }; u.cast = now + STORM.every / DT;
    u.next = Math.max(u.next, now + 20); u.seq = (u.seq + 1) % 100; this.face(u, c.x, c.y); this.speak(u, any(TALK.priest.storm)); u.shout = now + 60;
  }
  // Куда бежать: из восьми сторон та, что дальше всего уводит от обидчика
  fleeSpot(u, by) {
    let best = null, bd = -1;
    for (let k = 0; k < 8; k++) for (const r of [7, 3.5]) {
      const x = u.x + Math.cos(k * Math.PI / 4) * r, y = u.y + Math.sin(k * Math.PI / 4) * r; if (!this.path.free(x, y)) continue;
      const d = Math.hypot(x - by.x, y - by.y) + (this.path.clear(u.x, u.y, x, y) ? 3 : 0); if (d > bd) { bd = d; best = [x, y]; }
      break;
    }
    return best;
  }
  // Место занято, если игрок построился на нём или вплотную. Дорогу патруля занять нельзя.
  claimed(p) {
    if (p.route) return false;
    for (const b of this.all('building')) if (p.spots.some(([x, y]) => this.distPlace({ x, y }, b) < NPC.claim)) return true;
    return false;
  }
  // Вместо убитых приходят новые, но не на глазах у игроков и не к их зданиям
  stepLost() {
    for (const l of this.lost) if (this.tick >= l.at) {
      if (this.claimed(l.u.post)) continue; // снесут здание — вернутся
      const { post, side } = l.u, k = post.us.indexOf(l.u), mate = post.us.find(m => this.ents.has(m.id));
      const spots = post.route ? [post.route[0], post.route.at(-1)] : post.spots, p = spots[Math.random() * spots.length | 0], [x, y] = this.path.nearestFree(...p);
      if (this.rail[(y | 0) * this.N + (x | 0)]) continue;
      let busy = false; for (const e of this.ents.values()) if (e.o < NONE && Math.hypot((e.cx ?? e.x) - x, (e.cy ?? e.y) - y) < NPC.clear) { busy = true; break; }
      if (busy) continue;
      const u = this.addUnit(l.u.type, LOCAL, x, y); l.done = true; post.us[k] = u; post.talk = null;
      Object.assign(u, { post, side, leg: mate?.leg ?? (p === post.route?.[0] ? 0 : post.route ? post.route.length - 1 : 0), wait: 0, calm: 0, shout: this.tick + 100 });
    }
    this.lost = this.lost.filter(l => !l.done);
  }
  strolls(u) { return !!u.post && !u.limp && !u.charmed && u.ord?.k !== 'attack' && !u.mark && !u.flee && !u.post.call; } // мирный: ни с кем не дерётся и ни за кем не бежит
  onRail(x, y) { return !!this.rail[(y | 0) * this.N + (x | 0)]; }
  ambles(u) { return this.strolls(u) && !this.onRail(u.x, u.y) && this.inArea(u.post, u, DEF[u.type].leash + 1); } // идёт прогулочным шагом; к себе издалека возвращается бегом, рельсы тоже перебегает
  // Можно ли гнаться за целью: у каждого свой участок, а у стартовых баз местные никого не трогают (если их самих не били)
  within(u, t, hit) {
    const p = u.post, d = DEF[u.type], L = hit ? Math.max(d.leash, d.rage ?? NPC.rage) : d.leash;
    if (t.s) return false;
    if (p.call && Math.hypot(p.call.x - t.x, p.call.y - t.y) < NPC.scene) return true; // на вызове патруль бьёт всех, кто рядом, даже у базы
    if (!hit && this.map.starts.some(([x, y]) => Math.hypot(x + 1.5 - t.x, y + 1.5 - t.y) < NPC.home)) return false;
    return this.inArea(p, t, L, hit);
  }
  inArea(p, t, L, hit = true) {
    if (p.route) return p.route.some(([x, y]) => Math.hypot(x - t.x, y - t.y) < L);
    if (p.zone) { const [x, y, w, h] = p.zone; return t.x > x - L && t.y > y - L && t.x < x + w + L && t.y < y + h + L; }
    if (p.box) { const [x, y, w, h] = p.box, m = hit ? L : L / 2; return t.x > x - m && t.y > y - m && t.x < x + w + m && t.y < y + h + m; } // большое место: считаем от его края
    return Math.hypot(p.at[0] - t.x, p.at[1] - t.y) < L;
  }
  engage(u, t, hit = false) {
    if (u.ord?.k !== 'attack') u.from = [u.x, u.y];
    u.ord = { k: 'attack', t: t.id, auto: true, hx: u.x, hy: u.y, hit, first: !hit }; u.path = null; // first — полез в драку сам
    u.shout = Math.min(u.shout, this.tick + Math.random() * 10);
  }
  // Полиция слышит шум. На снос здания (raid) зовём ближайший патруль, где бы он ни был. На помощь местным (help) и на драку бегут только те, кто услышал, помощь слышно дальше.
  // Если местный полез первым или обокрал рабочего, это обычная драка: отбиваться можно.
  // Пока шумят, патруль остаётся на месте, потом возвращается на маршрут.
  noise(t, by, raid) {
    const help = !!t.post && t.type !== 'cop' && by.o < NONE && !t.loot && !t.post.us.some(m => m.ord?.first);
    const now = this.tick, x = by.x, y = by.y, stay = NPC.stay / DT, R = DEF.cop.sight * NPC.hear[raid ? 'raid' : help ? 'help' : 'fight'], free = []; let came = false;
    for (const p of this.patrols) {
      const us = p.us.filter(u => this.ents.has(u.id) && !u.charmed); if (!us.length) continue;
      const c = p.call; if (c) { if (Math.hypot(c.x - x, c.y - y) < NPC.scene) { c.x = x; c.y = y; if (c.here) c.end = now + stay; came = true; } continue; }
      free.push([Math.min(...us.map(u => Math.hypot(u.x - x, u.y - y))), p, us]);
    }
    free.sort((a, b) => a[0] - b[0]);
    for (const [d, p, us] of free) {
      if (d > R && !(raid && !came)) break;
      came = true; p.call = { x, y, here: false, end: now + (20 + d) / DT }; p.talk = null; // времени хватит дойти и в обход
      for (const u of us) { u.calm = 0; u.shout = Math.min(u.shout, now + Math.random() * 20); if (u.ord?.k !== 'attack') { u.ord = null; u.path = null; } }
    }
  }
  // Ударили одного — поднимаются напарники, а у бабок и соседки. Гадалка сразу убегает
  provoke(t, by) {
    if (t.post.pals) this.summon(t, by);
    if (DEF[t.type].thief) { if (!t.charmed && this.hostile(t, by)) { if (!t.flee) t.path = null; t.flee = { by, end: this.tick + NPC.flee / DT }; t.mark = 0; t.ord = null; t.shout = Math.min(t.shout, this.tick); } return; }
    for (const u of this.all('unit')) if (u.post && !u.charmed && !u.limp && this.hostile(u, by) && (u.post === t.post || u.type === 'granny' && t.type === 'granny' && Math.hypot(u.x - t.x, u.y - t.y) < 8)) {
      if (u.ord?.k !== 'attack') { if (!this.within(u, by, true)) continue; this.engage(u, by, true); } else if (u.ord.t === by.id) u.ord.hit = true;
      if (u.ord.t === by.id) u.beaten = this.tick;
    }
  }
  // --- лесник ---
  // В лесу подрались: лесник сердится и гонит оттуда людей всех игроков. Его собственные выстрелы не считаются, иначе он не успокоился бы никогда
  rile(t, by) {
    if (by.type === 'lesnik') return;
    for (const p of this.woods) {
      if (!(!t.s && this.inArea(p, t, 0)) && !this.inArea(p, by, 0)) continue;
      const now = this.tick, was = p.mad > now, u = p.us[0]; p.mad = now + RANGER.mad / DT;
      if (was || !this.ents.has(u.id) || u.charmed || u.ord?.first) continue; // уже гонит сам
      p.talk = null; u.calm = 0; u.shout = now + 40; this.speak(u, any(TALK.lesnik.out)); if (u.ord?.k === 'move') { u.ord = null; u.path = null; }
      for (const o of this.players) if (!this.out[o] && (o === t.o || o === by.o)) this.say(o, 'Лесник услышал драку и выгоняет всех из леса', ...p.at);
    }
  }
  admire(u) { let b = null, bd = 1e9; for (const t of u.post.trees) { const d = Math.hypot(t[0] - u.x, t[1] - u.y); if (d < bd) { bd = d; b = t; } } this.face(u, ...b); }
  // --- бар ---
  // Пьяного ударили: он кричит, и из двери по одному выходят друзья. Уже вышли — бросаются на нового обидчика. pals — их общее место, как у напарников
  summon(t, by) {
    const q = t.post.pals, now = this.tick; if (by.o >= NONE || t.charmed) return;
    if (q.left || q.us.length) { q.by = by; for (const u of q.us) if (this.ents.has(u.id) && !u.charmed && u.ord?.k !== 'attack' && this.within(u, by, true)) { this.engage(u, by, true); u.beaten = now; } return; }
    if (now < q.ready) return; // в баре пусто
    Object.assign(q, { left: PUB.crew.length, next: now + PUB.wait / DT, by, fell: false });
    this.speak(t, any(TALK.drunk.call)); t.shout = now + 60; this.say(by.o, 'Пьяный позвал друзей, из бара выходит подмога', ...q.door);
  }
  stepPub(q) {
    const now = this.tick;
    if (q.left) {
      if (now < q.next) return;
      const u = this.addUnit(PUB.crew[PUB.crew.length - q.left--], LOCAL, ...this.path.nearestFree(...q.door)); q.next = now + PUB.gap / DT; q.us.push(u);
      Object.assign(u, { post: q, side: 0, leg: 0, wait: 0, calm: 0, shout: now + 5 + Math.random() * 40 | 0, idle: now });
      if (this.ents.has(q.by.id) && this.hostile(u, q.by)) { this.engage(u, q.by, true); u.beaten = now; }
    } else if (q.us.length && !q.us.some(u => this.ents.has(u.id))) { q.us = []; q.ready = now + (q.fell ? PUB.back : PUB.again) / DT; }
  }
  // Драться не с кем: друзья немного ждут и уходят обратно в бар. true — в этом шаге больше делать нечего
  goPub(u) {
    const [x, y] = u.post.door, now = this.tick; if (now - u.idle < PUB.stay / DT) return true;
    if (Math.hypot(x - u.x, y - u.y) < .9 || now - u.idle > 40 / DT) { this.ents.delete(u.id); return true; } // дверь застроили — всё равно уйдёт
    const [a, b] = this.path.nearestFree(x, y); if (Math.hypot(a - u.x, b - u.y) < .3) { this.ents.delete(u.id); return true; }
    u.ord = { k: 'move', x: a, y: b }; return false;
  }
  // --- реплики местных ---
  speak(u, text) { this.fx.push([this.tick, 'w', u.id, WORDS.indexOf(text)]); }
  chat(u) {
    const p = u.post, now = this.tick, fight = u.ord?.k === 'attack' || !!u.mark || !!u.flee || !!p.call;
    const near = m => this.ents.has(m.id) && this.strolls(m) && Math.hypot(m.x - u.x, m.y - u.y) < 7;
    if (p.talk?.who.some(m => !near(m))) p.talk = null; // напарник ушёл, погиб или дерётся
    const k = p.talk;
    if (k) { // разговор идёт: облачко висит чуть больше двух секунд, потом отвечает другой
      if (now < k.at || k.who[k.i % 2] !== u) return;
      this.speak(u, k.lines[k.i++]); k.at = now + 46;
      if (k.i >= k.lines.length) { p.talk = null; for (const m of k.who) m.shout = now + 160 + Math.random() * 320; }
      return;
    }
    if (now < u.shout) return;
    u.shout = now + (fight ? 35 + Math.random() * 35 : u.type === 'granny' ? 120 + Math.random() * 240 : 160 + Math.random() * 320);
    const mate = !fight && (u.type === 'priest' || u.type === 'lesnik' ? u : p.us.find(m => m !== u && near(m))), line = any(TALK[p.say || u.type][fight ? 'fight' : 'calm'].filter(l => mate || typeof l === 'string'));
    if (typeof line === 'string') this.speak(u, line); else p.talk = { lines: line, i: 0, at: now, who: [u, mate] };
  }
  // true — в этом шаге больше делать нечего
  stepLocal(u) {
    const p = u.post, d = DEF[u.type], now = this.tick;
    if (u.limp) { this.stepLimp(u); return true; }
    this.chat(u);
    if (d.thief && this.stepThief(u)) return true;
    if (u.type === 'priest') this.stepStorm(u);
    if (p.call && now >= p.call.end) { p.call = null; for (const m of p.us) if (m.ord?.k === 'move') { m.ord = null; m.path = null; } }
    if (u.ord?.k === 'attack') {
      const t = this.ents.get(u.ord.t); u.idle = now;
      if (u.ord.hit && now - u.beaten > NPC.cool / DT) u.ord.hit = false; // бить перестали — дальше только если стоит на участке
      if (Math.hypot(u.x - u.from[0], u.y - u.from[1]) > d.chase) u.calm = now + 80; // устал гнаться
      else if (this.hostile(u, t) && this.within(u, t, u.ord.hit)) return false;
      u.ord = null; u.path = null; u.wind = null; u.busy = 0;
    }
    if (!d.thief && now >= u.calm && now % 5 === u.id % 5) { const t = this.acquire(u, p.call ? NPC.scene : p.mad > now ? RANGER.see : d.sight); if (t) { if (p.call && !p.call.here) { p.call.here = true; p.call.end = now + NPC.stay / DT; } this.engage(u, t); return false; } }
    if (u.ord) return false;
    if (p.call) { // бежит на шум и осматривается
      const c = p.call; if (Math.hypot(c.x - u.x, c.y - u.y) < 2.5) { if (!c.here) { c.here = true; c.end = now + NPC.stay / DT; } return true; }
      const [x, y] = this.path.nearestFree(c.x + u.side, c.y); u.ord = { k: 'move', x, y }; return false;
    }
    if (p.pub) return this.goPub(u);
    if (p.route) { // туда и обратно по дороге, вдвоём
      const mate = p.us.find(m => m !== u && this.ents.has(m.id) && this.strolls(m));
      if (mate && u.leg > mate.leg && !this.onRail(u.x, u.y) && u.wait++ < 100) return true;
      u.wait = 0; u.leg++;
      const r = p.route, n = r.length - 1, at = k => (k %= 2 * n, k > n ? 2 * n - k : k), i = at(u.leg), a = r[Math.max(0, i - 1)], b = r[Math.min(n, i + 1)], L = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
      // идут по краям дороги, каждый по своему: посередине ездит дед
      let x, y; for (const w of [3.5, 3, 4, 1]) { x = r[i][0] - (b[1] - a[1]) / L * u.side * w; y = r[i][1] + (b[0] - a[0]) / L * u.side * w; if (this.path.free(x, y)) break; }
      if (!this.path.free(x, y)) [x, y] = this.path.nearestFree(...r[i]);
      u.ord = { k: 'move', x, y }; return false;
    }
    if (u.busy > now) { if (p.zone) { u.st = 3; this.face(u, ...p.at); } else if (p.trees) this.admire(u); return true; } // рабочий копает, бабка стоит
    const [x, y] = any(p.spots); u.busy = now + 100 + Math.random() * 140 | 0;
    if (p.us.some(m => m !== u && Math.hypot(m.x - x, m.y - y) < 1.5)) return true;
    u.ord = { k: 'move', x, y }; return false;
  }
  // --- подмога ---
  // Патрульного почти убили: он хромает прочь от обидчика. Дали передышку — звонит, снова ударили — замолкает, а оторвётся — договорит.
  stepLimp(u) {
    const l = u.limp, now = this.tick; u.ord = null; u.wind = null;
    if (l.end) { if (now >= l.end) { u.limp = null; u.hp = Math.max(u.hp, DEF[u.type].hp * SWAT.heal); u.path = null; u.calm = now + 100; return; } } // отлежался — снова на службу
    else if (now - l.hit > SWAT.quiet / DT) { // звонит где встал, хоть на рельсах: переедет трамвай — сам виноват, так задумано
      if (!l.talk) Object.assign(l, { talk: any(TALK.cop.call), i: 0, at: now });
      u.st = 5; u.path = null; if (now < l.at) return;
      if (l.i < l.talk.length) { this.speak(u, l.talk[l.i++]); l.at = now + SWAT.say / DT; return; }
      l.end = now + SWAT.hurt / DT; u.called = true; this.dispatch(l); return;
    } else if (now >= u.shout) { u.shout = now + 50; this.speak(u, any(TALK.cop.limp)); }
    if (l.end && Math.hypot(u.x - l.by.x, u.y - l.by.y) > 12) return; // отошёл и сидит
    if (!u.path?.length || now % 20 === u.id % 20) { const p = this.fleeSpot(u, l.by); if (p) this.goPoint(u, ...p); }
    if (u.path) this.walk(u);
  }
  limp(t, by) {
    if (t.limp) { t.limp.by = by; t.limp.hit = this.tick; return; } // ударили во время звонка — замолкает и хромает дальше, а оторвётся — договорит с того же места
    if (t.called || t.hp >= DEF.cop.hp * SWAT.limp || t.charmed) return; // каждый патрульный звонит один раз в жизни и вызывает свой бобик, подмога не звонит никогда
    Object.assign(t, { limp: { by, hit: this.tick }, ord: null, path: null, wind: null, shout: this.tick }); t.post.talk = null;
    // Кто бил его сам, без приказа, переключается на других или идёт дальше: игрок может и не заметить, что мент уполз звонить
    for (const u of this.all('unit')) if (u.o < NONE && u.ord?.k === 'attack' && u.ord.auto && u.ord.t === t.id) { const n = this.acquire(u, AGGRO); u.path = null; if (n) u.ord.t = n.id; else if (u.ord.job) this.relieve(u); else u.ord = u.ord.back || null; }
  }
  // Бобик заезжает с края карты по дороге и встаёт, немного не доехав до места драки
  dispatch(l) {
    const by = l.by, N = this.N, [x, y] = this.path.nearestFree(by.x, by.y); this.drivePath ||= new Driver(N, this.blocked);
    this.drivePath.survey(this.map.grid, this.rail, this.iceOf, this.map.surf);
    const ends = this.map.roads.flatMap(r => [r[0], r.at(-1)]).filter(([a, b]) => Math.min(a, b, N - a, N - b) < 1).map(([a, b]) => this.path.nearestFree(Math.min(N - .5, Math.max(.5, a)), Math.min(N - .5, Math.max(.5, b))));
    const far = g => { const d = Math.hypot(g[0] - x, g[1] - y); return d < 16 ? 500 - d : d; }; // ближайший въезд, но не вплотную: должно быть видно, как едет
    const gates = (ends.length ? ends : [this.path.nearestFree(.5, y)]).sort((a, b) => far(a) - far(b)), gate = gates.find(g => this.route(g, x, y).ok) || gates[0];
    const car = this.addUnit('bobik', LOCAL, ...gate), q = { k: 'ride', x, y, gate, car, us: [], seen: 0, end: 0, bold: Math.random() < SWAT.rails, wreck: false }; this.squads.push(q);
    car.path = this.route(gate, x, y).path; car.v = 0; if (car.path[0]) this.face(car, ...car.path[0]);
    return q;
  }
  route([a, b], x, y) { const path = this.drivePath.find(a, b, x | 0, y | 0, x | 0, y | 0, 0), e = path.at(-1); return { path, ok: !!e && Math.hypot(e[0] - x, e[1] - y) < 5 }; }
  // Бобиков может быть несколько. Едущий вплотную впереди: ждёт тот, кто выехал позже, иначе встали бы нос к носу
  queued(c) { return this.squads.some(({ k, car: m }) => k === 'ride' && m.id < c.id && Math.hypot(m.x - c.x, m.y - c.y) < 3.4 && (m.x - c.x) * Math.cos(c.a) + (m.y - c.y) * Math.sin(c.a) >= 0); }
  canPark(q, x, y, a) { return q.bold || [0, 1.3, -1.3].every(k => { const i = x + Math.cos(a) * k, j = y + Math.sin(a) * k; return !this.onRail(i, j) && this.iceAt(i, j) < 0; }); } // не на рельсах и не на льду, но кое-кому всё равно (bold)
  taken(q, x, y, r) { return this.squads.some(p => p !== q && !p.wreck && (p.k !== 'ride' || p.slot) && Math.hypot((p.slot?.[0] ?? p.car.x) - x, (p.slot?.[1] ?? p.car.y) - y) < r); } // тут уже стоит или вот-вот встанет другой
  // Ближайший свободный пятачок рядом, куда можно свернуть по прямой
  parking(q) {
    const c = q.car, cars = this.squads.filter(p => p !== q && !p.wreck && p.k !== 'ride').map(p => p.car); let best = null, bd = 13;
    for (let j = -12; j <= 12; j++) for (let i = -12; i <= 12; i++) {
      const x = (c.x | 0) + i + .5, y = (c.y | 0) + j + .5, d = Math.hypot(x - c.x, y - c.y); if (d >= bd || d < 1 || this.taken(q, x, y, 3.2)) continue;
      const a = Math.atan2(y - c.y, x - c.x), C = Math.cos(a), S = Math.sin(a); if (!this.canPark(q, x, y, a)) continue;
      let ok = true; for (let t = 0; ok && t <= d + 1.4; t += .5) for (const w of [-.8, 0, .8]) if (!this.path.free(c.x + C * t - S * w, c.y + S * t + C * w) && t > 1) ok = false; // проедет ли и поместится ли
      if (ok && cars.every(m => { const t = (m.x - c.x) * C + (m.y - c.y) * S; return t < 0 || t > d + 2 || Math.abs((m.y - c.y) * C - (m.x - c.x) * S) > 1.7; })) { bd = d; best = [x, y]; }
    }
    return best;
  }
  // true — приехал
  drive(c, hold) {
    const p = c.path[0]; if (!p) return true;
    const dx = p[0] - c.x, dy = p[1] - c.y, d = Math.hypot(dx, dy) || .01, ux = dx / d, uy = dy / d;
    const wait = this.tram && !this.onRail(c.x, c.y) && [1, 1.8, 2.6].some(q => { const x = c.x + ux * q, y = c.y + uy * q; return this.onRail(x, y) && this.tramNear((y | 0) * this.N + (x | 0)); }); // пропускает трамвай
    const gate = this.carWaits(c, [1.2, 1.8, 2.2].map(q => [c.x + ux * q, c.y + uy * q]));
    c.v = wait || hold || gate ? Math.max(0, c.v - 1) : Math.min(DEF.bobik.speed, c.v + .35); if (c.v < .1) return false;
    const m = Math.min(d, c.v * DT); c.x += ux * m; c.y += uy * m; c.a = Math.atan2(dy, dx); c.st = 1; if (d - m < .05) c.path.shift();
    this.giveWay(c); return !c.path.length;
  }
  stepSquad(q) {
    const now = this.tick, c = q.car; c.st = 0;
    if (q.k === 'ride') {
      if (q.slot) { if (!this.drive(c)) return; }
      else {
        const full = this.squads.some(p => p !== q && !p.wreck && p.k !== 'ride' && Math.hypot(p.x - q.x, p.y - q.y) < 10 && Math.hypot(p.car.x - c.x, p.car.y - c.y) < 5), here = Math.hypot(c.x - q.x, c.y - q.y) < 6 && this.canPark(q, c.x, c.y, c.a);
        if (full || here && this.taken(q, c.x, c.y, 3.2)) { const p = this.parking(q); if (p) { q.slot = p; c.path = [p]; return; } } // место занято — сворачивает рядом
        if (!here && !this.drive(c, this.queued(c))) return;
      }
      Object.assign(q, { k: 'fight', seen: now, end: now + SWAT.stay / DT });
      for (let i = 0; i < SWAT.crew; i++) { // выпрыгивают из дверей, по двое с каждой стороны
        const s = i % 2 ? 1 : -1, f = i < 2 ? .5 : -.5, C = Math.cos(c.a), S = Math.sin(c.a), u = this.addUnit('swat', LOCAL, ...this.path.nearestFree(c.x + C * f - S * s * 1.1, c.y + S * f + C * s * 1.1));
        Object.assign(u, { squad: q, a: c.a, shout: now + 10 + i * 25, spot: [(i % 2 ? 1 : -1) * .8, i < 2 ? .8 : -.8] }); q.us.push(u);
      }
      return;
    }
    const alive = q.us.filter(u => this.ents.has(u.id));
    if (q.k === 'fight') {
      if (!alive.length) for (const o of this.players) { if (this.out[o] || !q.hit?.has(o)) continue; this.say(o, q.wreck ? 'Подмога разбита' : 'Подмога разбита, бобик уезжает пустым', c.x, c.y); }
      if (alive.length && now - q.seen < SWAT.idle / DT && now < q.end) return;
      q.k = 'back'; q.late = now + (q.wreck ? 90 : 25) / DT; for (const u of alive) { if (!u.charmed) u.ord = u.path = null; u.shout = now + Math.random() * 40 | 0; }
    }
    if (q.k === 'back') {
      if (alive.length && now < q.late) return;
      for (const u of alive) this.ents.delete(u.id); // не смог дойти — подобрали
      if (q.wreck) { this.squads.splice(this.squads.indexOf(q), 1); return; }
      q.k = 'leave'; this.drivePath.survey(this.map.grid, this.rail, this.iceOf, this.map.surf); c.path = this.route([c.x, c.y], ...q.gate).path; c.v = 0; this.speak(c, any(TALK.swat.back));
    }
    if (this.drive(c)) { this.ents.delete(c.id); this.squads.splice(this.squads.indexOf(q), 1); }
  }
  // Стреляют по всем бойцам игроков возле места драки. true — в этом шаге больше делать нечего
  stepSwat(u) {
    const q = u.squad, now = this.tick, c = q.car;
    if (now >= u.shout) { u.shout = now + 60 + Math.random() * 80 | 0; this.speak(u, any(TALK.swat[q.k !== 'fight' ? 'back' : u.ord?.k === 'attack' ? 'fight' : 'calm'])); }
    if (q.k !== 'fight' && q.wreck) { // машины больше нет — уходят пешком туда, откуда приехали
      const [x, y] = q.gate; if (Math.hypot(x - u.x, y - u.y) < 1.7) { this.ents.delete(u.id); return true; }
      if (u.ord?.k !== 'move' || u.ord.x !== x || u.ord.y !== y) { u.ord = { k: 'move', x, y }; u.path = null; }
      return false;
    }
    if (q.k !== 'fight') { // садятся в машину
      if (Math.hypot(c.x - u.x, c.y - u.y) < 1.7) { this.ents.delete(u.id); return true; }
      if (u.ord?.k !== 'move') { const [x, y] = this.path.nearestFree(c.x - Math.sin(c.a) * u.spot[0], c.y + Math.cos(c.a) * u.spot[0]); u.ord = { k: 'move', x, y }; u.path = null; }
      return false;
    }
    if (u.ord?.k === 'attack') {
      const t = this.ents.get(u.ord.t); if (this.hostile(u, t) && this.wanted(u, t)) { q.seen = now; return false; }
      u.ord = null; u.path = null;
    }
    if (now % 5 === u.id % 5) { const t = this.acquire(u, SWAT.sight); if (t) { u.ord = { k: 'attack', t: t.id, auto: true, hx: u.x, hy: u.y }; u.path = null; q.seen = now; return false; } }
    if (!u.ord && Math.hypot(q.x - u.x, q.y - u.y) > 3.5) { const [x, y] = this.path.nearestFree(q.x + u.spot[0], q.y + u.spot[1]); u.ord = { k: 'move', x, y }; u.path = null; q.seen = now; }
    return !u.ord;
  }
  // Кого трогает подмога: людей возле места драки, а рабочих — только если они сами дерутся
  wanted(u, t) { const q = u.squad; return !t.s && Math.hypot(t.x - q.x, t.y - q.y) < SWAT.scene && (t.role !== 'worker' || t.ord?.k === 'attack' || t.id === u.ord?.t); }
  // Бьют своего — бойцы рядом, которые стоят без приказа, бьют обидчика, даже если он далеко или стреляет издалека. Кого игрок куда-то послал, тех не трогаем
  rescue(t, by) {
    if (t.cry > this.tick || by.kind !== 'unit' || DEF[by.type].drives || !this.ents.has(by.id)) return; t.cry = this.tick + 5; // не чаще четырёх раз в секунду
    for (const u of this.all('unit')) if (u !== t && this.allied(u.o, t.o) && u.role !== 'worker' && !u.ghost && !u.charmed && !u.ord && Math.hypot(u.x - t.x, u.y - t.y) < MATES && this.hostile(u, by)) { u.ord = { k: 'attack', t: by.id, auto: true, hx: u.x, hy: u.y }; u.path = null; }
  }
  // --- бойцы сносят базу ---
  // Ближнее к точке чужое здание, о котором игрок знает: видит сейчас или видел раньше
  nextHouse(o, x, y) {
    let best = null, bd = RAID;
    for (const b of this.all('building')) if (b.o < NONE && !this.allied(b.o, o) && (this.sees(o, b) || this.mem[o].has(b.id))) { const d = Math.hypot(b.cx - x, b.cy - y); if (d < bd) { bd = d; best = b; } }
    return best && { k: 'amove', x: best.cx, y: best.cy, raid: best.id };
  }
  // Снесли здание — бойцы сами идут к следующему. Кого игрок послал «В атаку» дальше, сначала дойдёт, куда послали
  razed(b, by) {
    for (const u of this.all('unit')) {
      if (u.role === 'worker' || u.charmed || !this.allied(u.o, by.o)) continue;
      const o = u.ord, hit = o?.k === 'attack' && o.t === b.id, way = o?.k === 'amove' ? o : o?.back;
      if (way?.k === 'attack') { if (way.t === b.id) o.back = this.nextHouse(u.o, b.cx, b.cy); continue; } // отбивается по пути к зданию: чужой снос его приказа не меняет
      if (!hit && (u.o !== by.o || Math.hypot(u.x - b.cx, u.y - b.cy) > MATES || o && !way && !o.auto || o?.guard)) continue;
      if (way && !way.raid && Math.hypot(u.x - way.x, u.y - way.y) > MATES) { way.razed = true; continue; }
      const next = this.nextHouse(u.o, b.cx, b.cy); if (!next) { if (way && !way.raid) way.razed = true; continue; }
      if (o?.k === 'attack' && !hit) o.back = next; else { u.ord = next; u.path = null; } // с кем дерётся, того добьёт
    }
  }
  // --- рабочие защищают здание ---
  // Бьют здание — все рабочие рядом бросают дела и бьют обидчика, потом возвращаются к делу. Кому игрок уже после начала нападения приказал что-то сам, того не трогаем.
  defend(b, by) {
    const r = this.raid[b.o], now = this.tick; if (now - r.last > GUARD.over / DT) r.from = now; r.last = now;
    if (r.at > now || !this.ents.has(by.id) || by.ghost || by.kind !== 'unit') return; r.at = now + 5; // не чаще четырёх раз в секунду
    for (const u of this.all('unit')) {
      if (u.o !== b.o || u.role !== 'worker' || u.ghost || u.charmed || u.told >= r.from || u.ord && u.ord.k !== 'gather' && u.ord.k !== 'build' || this.distPlace(u, b) > GUARD.near) continue;
      u.ord = { k: 'attack', t: by.id, auto: true, hx: u.x, hy: u.y, guard: [b.cx, b.cy], job: u.ord }; u.path = null;
    }
  }
  // Отбились — назад к прежнему делу
  relieve(u) {
    const j = u.ord.job; u.ord = null; u.path = null; u.rest = 0;
    if (j?.k === 'build') { u.ord = { ...j, at: false, spot: null }; return; }
    if (j?.k === 'gather') this.orderGather(u, j.t); // не вышло — через секунду сам найдёт, где добывать
  }
  // --- бой ---
  allied(a, b) { return a === b || a < NONE && b < NONE && this.teams[a] === this.teams[b]; } // a и b — номера игроков: один и тот же или союзники
  lead(o) { return this.teams.indexOf(this.teams[o]); } // первый игрок команды
  hostile(u, t) { return !!t && t.hp > 0 && t.o !== NONE && !DEF[t.type].proof && (u.charmed ? this.allied(t.o, u.o) && t !== u : !this.allied(t.o, u.o)); }
  gap(u, t) { return t.s ? this.distPlace(u, t) : Math.max(0, Math.hypot(t.x - u.x, t.y - u.y) - .5); }
  // Бьёт ли t наших: боец — уже когда бежит на нас, рабочий — только если достаёт (иначе бегущие на защиту рабочие сманивали бы бойцов от здания)
  bites(u, t) { const v = !t.s && t.ord?.k === 'attack' && this.ents.get(t.ord.t); return !!v && this.allied(v.o, u.o) && (t.role !== 'worker' || this.gap(t, v) <= DEF[t.type].range + .3); }
  far(u, t) { return this.gap(u, t) + (t.s ? 3 : t.role === 'worker' ? 1 : 0); } // рабочие и здания считаются чуть дальше, чем они есть
  wrecks(u) { return u.ord?.back?.k === 'attack'; } // послан снести здание и только отбивается: кто нас не бьёт, тот не интересен
  // Ближняя цель, но сначала те, кто бьёт наших. Раненого мента сами не замечаем: добить его можно только щелчком. men — только люди, без зданий
  acquire(u, r, men) {
    const busy = this.wrecks(u); let best = null, bd = r, bb = false;
    for (const t of this.ents.values()) {
      if (!this.hostile(u, t) || t.charmed || u.charmed && t.s || u.post && !u.charmed && !this.within(u, t) || u.squad && !u.charmed && !this.wanted(u, t)) continue;
      if (this.strolls(t) && !u.charmed) continue; // мирных местных сами не трогаем, даже по «В атаку»: только щелчком
      if (busy && !this.bites(u, t)) continue;
      if (men && t.s || t.limp) continue;
      const d = this.far(u, t); if (d >= r) continue;
      if (u.o < NONE && !this.sees(u.o, t)) continue; // ночью видно ближе, чем бойцы лезут в драку: на невидимого не бросаемся
      const b = this.bites(u, t); if (b === bb ? d < bd : b) { bb = b; bd = d; best = t; }
    }
    return best;
  }
  stepAttack(u, o) {
    const t = this.ents.get(o.t), d = DEF[u.type];
    if (o.guard && (!this.hostile(u, t) || t.s || !this.sees(u.o, t) || Math.hypot(t.x - o.guard[0], t.y - o.guard[1]) > GUARD.leash)) { // этот готов или убежал: есть ли у здания ещё кто-то
      const n = this.acquire(u, AGGRO, true); if (n && n !== t && Math.hypot(n.x - o.guard[0], n.y - o.guard[1]) < GUARD.leash) { o.t = n.id; o.miss = 0; u.path = null; } else this.relieve(u);
      return;
    }
    if (!this.hostile(u, t) || t.charmed && o.auto) {
      const n = this.acquire(u, AGGRO);
      u.path = null;
      if (n) u.ord = { k: 'attack', t: n.id, auto: true, back: o.back, hx: o.hx ?? u.x, hy: o.hy ?? u.y };
      else if (o.back) u.ord = o.back;
      else u.ord = o.auto && !u.charmed && Math.hypot(u.x - o.hx, u.y - o.hy) > 2 ? { k: 'amove', x: o.hx, y: o.hy } : null;
      return;
    }
    // Послали снести здание, а нас бьют: отбиваемся и возвращаемся к зданию. Рабочие сносят, не отвлекаясь
    if (!o.auto && t.s && u.role !== 'worker' && !u.charmed && this.tick % 10 === u.id % 10) {
      const n = this.acquire(u, AGGRO, true); if (n && this.bites(u, n)) { u.ord = { k: 'attack', t: n.id, auto: true, back: o, hx: u.x, hy: u.y }; u.path = null; return; }
    }
    if (!o.guard && this.wrecks(u) && !this.bites(u, t) && this.gap(u, t) > d.range) { u.ord = o.back; u.path = null; return; } // обидчик отстал: не гонимся
    if (!t.s && u.o < NONE && !u.charmed && !this.sees(u.o, t)) { u.ord = o.back || { k: 'amove', x: t.x, y: t.y }; u.path = null; return; } // цель ушла в туман: идём туда, где видели
    // Сам выбрал цель — сам и меняет: нас начали бить или, пока догоняет, кто-то оказался заметно ближе. Начатого бойца добивает, а кого указал игрок, бьёт до конца
    if (o.auto && !o.guard && (!u.post || u.type === 'cop') && this.tick % 10 === u.id % 10 && !(this.gap(u, t) <= d.range && !t.s && t.role !== 'worker')) {
      const n = this.acquire(u, u.squad ? SWAT.sight : AGGRO), b = !!n && this.bites(u, n), was = this.bites(u, t);
      if (n && n !== t && (b && !was || b === was && this.gap(u, t) > d.range && this.far(u, n) + 1 < this.far(u, t))) { o.t = n.id; o.hit = false; u.path = null; return; }
    }
    if (this.gap(u, t) <= d.range) {
      u.path = null; u.st = 4; this.face(u, t.s ? t.cx : t.x, t.s ? t.cy : t.y);
      if (this.tick < u.next) return;
      u.next = this.tick + Math.round(d.cd / DT / (u.rush ? tune.rush : 1)); u.seq = (u.seq + 1) % 100;
      if (u.role === 'ranged' || d.shoots) this.shoot(u, t); else u.wind = { t: t.id, n: 5 };
      return;
    }
    // догоняем; если увели слишком далеко от поста — возвращаемся
    if (o.auto && !o.back && !o.guard && Math.hypot(u.x - o.hx, u.y - o.hy) > 13) { u.ord = { k: 'move', x: o.hx, y: o.hy }; u.path = null; return; }
    if (!u.path || !t.s && this.tick % 10 === u.id % 10 && Math.hypot(t.x - o.lx, t.y - o.ly) > .8) {
      if (t.s && u.role !== 'ranged') { const p = o.spot = this.buildSpot(u, t); if (p) this.goPoint(u, p[0], p[1]); else this.goPlace(u, t); }
      else if (t.s) this.goPlace(u, t);
      else { this.goPoint(u, t.x, t.y); o.lx = t.x; o.ly = t.y; }
    }
    if (this.walk(u)) { u.path = null; if ((o.miss = (o.miss || 0) + 1) > 30) { if (o.guard) this.relieve(u); else u.ord = o.back || null; } }
  }
  power(u) { return u.ghost ? 0 : DEF[u.type].dmg * (u.weak > this.tick ? .5 : 1); }
  strike(u, t) {
    this.fx.push([this.tick, 'h', +(t.s ? u.x + Math.cos(u.a) * .7 : t.x).toFixed(1), +(t.s ? u.y + Math.sin(u.a) * .7 : t.y).toFixed(1)]);
    if (u.type === 'goth_melee' && !u.ghost && ++u.hits % 4 === 0 && !t.s) t.stun = this.tick + 16;
    if (DEF[u.type].robs) this.rob(u, t);
    this.hurt(t, this.power(u), u);
  }
  shoot(u, t) {
    if (t.post) this.provoke(t, u); // видят замах и бегут, не дожидаясь, пока долетит
    const x = t.s ? t.cx : t.x, y = t.s ? t.cy : t.y, n = u.type === 'swat' || u.type === 'lesnik' ? 6 : Math.max(5, Math.round(Math.hypot(x - u.x, y - u.y) / 11 / DT)) + 4; // пуля долетает почти сразу
    let card = -1;
    if (u.type === 'goth_ranged') {
      const r = Math.random(); card = r < .4 ? 0 : r < .7 ? 1 : r < .85 ? 2 : 3;
      if (card === 3 && !u.ghost) this.illusion(u);
    }
    this.shots.push({ at: this.tick + n, t: t.id, x, y, u, dmg: this.power(u), card, ghost: !!u.ghost });
    this.fx.push([this.tick, 's', TI[u.type], u.id, t.id, +x.toFixed(1), +y.toFixed(1), n, card]);
  }
  illusion(u) {
    let n = 0; for (const e of this.all('unit')) if (e.master === u.id) n++;
    if (n >= 2) return;
    const [x, y] = this.path.nearestFree(u.x + Math.random() * 2 - 1, u.y + Math.random() * 2 - 1);
    const g = { id: this.nextId++, type: u.type, role: u.role, kind: 'unit', o: u.o, hp: u.hp, x, y, a: u.a, carry: 0, st: 0, ord: u.ord ? { k: 'attack', t: u.ord.t, auto: true, hx: x, hy: y } : null, path: null, stuck: 0, lx: x, ly: y, next: this.tick + 15, seq: 0, hits: 0, stun: 0, slow: 0, weak: 0, charm: 0, rush: false, ghost: this.tick + 200, master: u.id };
    this.ents.set(g.id, g);
    this.fx.push([this.tick, 'm', +x.toFixed(1), +y.toFixed(1), g.id, u.id]); // чей двойник: у хозяина он сразу попадает в выделение
  }
  land(p) {
    if (p.sky) { for (const e of [...this.all('unit')]) if (e.o < NONE && Math.hypot(e.x - p.x, e.y - p.y) < STORM.splash) this.hurt(e, STORM.dmg, p.u); return; }
    const t = this.ents.get(p.t);
    if (p.ghost) return;
    if (p.card === 0) { // Башня: урон всем вокруг
      const x = t && !t.s ? t.x : p.x, y = t && !t.s ? t.y : p.y;
      for (const e of [...this.ents.values()]) if (!this.allied(e.o, p.u.o) && e.o !== NONE && (e === t || Math.hypot((e.s ? e.cx : e.x) - x, (e.s ? e.cy : e.y) - y) < 1.9)) this.hurt(e, p.dmg * (e === t ? 1 : tune.splash), p.u);
      return;
    }
    if (!t || t.hp <= 0) return;
    if (!t.s) {
      if (p.card === 1) t.weak = this.tick + 120;
      if (p.card === 2 && !t.ghost) { t.charm = this.tick + 60; t.charmed = true; t.ord = null; t.path = null; }
      if (p.u.type === 'alco_ranged') t.slow = this.tick + 30;
    }
    this.hurt(t, p.dmg, p.u);
  }
  hurt(t, dmg, by) {
    if (t.hp <= 0 || !dmg || DEF[t.type].proof) return;
    t.hp -= t.ghost ? dmg * 2 : dmg; if (t.s) t.lost += dmg;
    t.sore = by.sore = this.tick;
    if (this.ice.length) for (const u of [t, by]) { const i = u.s ? -1 : this.iceAt(u.x, u.y); if (i >= 0) this.ice[i].hit = this.tick; } // на льду дерутся
    if (t.squad && by.o < NONE) (t.squad.hit ||= new Set()).add(by.o);
    const ours = this.allied(by.o, t.o), crash = DEF[by.type].hw; // сбила машина: это не нападение
    if (t.o < NONE && !ours && !crash && this.tick - this.alarm[t.o] > 300) this.say(t.o, 'На вас напали!', t.s ? t.cx : t.x, t.s ? t.cy : t.y);
    if (t.o < NONE && !ours && !crash) this.alarm[t.o] = this.tick;
    if (!ours && !t.ghost && by.type !== 'cop' && by.type !== 'swat' && !DEF[by.type].drives) this.noise(t, by, !!t.s); // драки самой полиции других патрулей не зовут
    if (!ours && (t.o < NONE || by.o < NONE) && !crash) this.rile(t, by);
    if (t.post) this.provoke(t, by); // напарник узнаёт, даже если первого убили сразу
    if (t.hp <= 0) {
      if (t.loot && by.o < NONE) { this.food[by.o] += t.loot; this.fx.push([this.tick, 'z', +t.x.toFixed(1), +t.y.toFixed(1), by.o, t.loot]); }
      this.remove(t); if (t.s && by.o < NONE && !ours) this.razed(t, by); return;
    }
    if (t.s && t.o < NONE && !ours) this.defend(t, by);
    if (!t.s && t.o < NONE && !ours && !t.ghost) this.rescue(t, by);
    if (t.type === 'cop' && by.o < NONE) this.limp(t, by);
    if (t.post) return;
    if (!t.s && !t.ord && !t.charmed && this.hostile(t, by)) t.ord = { k: 'attack', t: by.id, auto: true, hx: t.x, hy: t.y };
  }
  // Алкоголики: отошли от драки — понемногу приходят в себя
  sober() { for (const u of this.all('unit')) { const d = DEF[u.type]; if (d.heal && !u.ghost && u.hp < d.hp && this.tick - (u.sore ?? 0) > SOBER / DT) u.hp = Math.min(d.hp, u.hp + d.heal); } }
  // Гопники: четверо бойцов рядом — и все бегут и бьют быстрее
  crowd() {
    const g = [...this.all('unit')].filter(u => u.role !== 'worker' && DEF[u.type].f === 'gop');
    for (const u of g) { let n = 0; for (const v of g) if (v.o === u.o && Math.hypot(v.x - u.x, v.y - u.y) < 5) n++; u.rush = n >= 4; }
  }
  separate() {
    const us = [...this.all('unit')], rad = u => u.role === 'worker' ? .32 : .42;
    for (let i = 0; i < us.length; i++) for (let j = i + 1; j < us.length; j++) {
      const a = us[i], b = us[j]; if (DEF[a.type].drives || DEF[b.type].drives) continue;
      // занятые делом стоят на местах, рабочие на маршруте друг друга не задерживают
      if (a.st === 2 || a.st === 3 || b.st === 2 || b.st === 3 || a.ord?.k === 'gather' || b.ord?.k === 'gather') continue;
      if (a.post && a.post === b.post && this.strolls(a) && this.strolls(b)) continue; // на медленном шаге толчок сильнее ходьбы: напарники застряли бы
      const R = rad(a) + rad(b);
      let dx = b.x - a.x, dy = b.y - a.y, d = Math.hypot(dx, dy);
      if (d >= R) continue;
      if (d < .01) { const t = Math.random() * 6.28; dx = Math.cos(t); dy = Math.sin(t); d = 1; }
      const k = Math.min(.08, (R - Math.min(d, R)) * .3 + .01) / d;
      const ok = (u, x, y) => this.path.free(x, y) && !(this.trackAt(x, y) === 1 && this.trackAt(u.x, u.y) !== 1 && this.trainNear(x, y, TRAIN.edge)); // под поезд не выталкиваем
      if (ok(a, a.x - dx * k, a.y - dy * k)) { a.x -= dx * k; a.y -= dy * k; }
      if (ok(b, b.x + dx * k, b.y + dy * k)) { b.x += dx * k; b.y += dy * k; }
    }
  }
  step() {
    this.tick++;
    if (this.tick % 10 === 0) this.crowd();
    if (this.tick % 20 === 0) this.sober();
    for (const u of [...this.all('unit')]) if (this.ents.has(u.id)) this.stepUnit(u);
    const land = this.shots.filter(p => p.at <= this.tick);
    if (land.length) { this.shots = this.shots.filter(p => p.at > this.tick); for (const p of land) this.land(p); }
    for (const b of [...this.all('building')]) this.stepBuilding(b);
    if (this.tick % 4 === 0) this.stepFog();
    if (this.tick % 20 === 0) this.stepLost();
    if (this.tick % 5 === 0) this.stepIce();
    this.separate(); this.stepTram(); this.stepTrains(); this.cars.step(); for (const q of [...this.squads]) this.stepSquad(q); for (const q of this.pubs) this.stepPub(q); this.stepBonus();
    for (const o of this.players) if (!this.out[o] && !this.count('building', o)) this.knock(o, 1); // без зданий — проигрыш
  }
  // Игрок выбыл: why 1 — снесли все здания, 2 — сдался, 3 — отключился. Осталась одна команда — она победила (over — любой её живой игрок), иначе партия идёт дальше без выбывшего
  knock(o, why) {
    if (this.over >= 0 || this.out[o]) return;
    this.out[o] = why; this.gaveUp = why > 1 ? o : -1;
    const left = this.players.filter(p => !this.out[p]);
    if (left.every(p => this.allied(p, left[0]))) { this.over = left[0]; return; }
    for (const e of [...this.ents.values()]) if (e.o === o) this.remove(e);
    for (const m of this.mem) for (const [id, q] of m) if (q[2] === o) m.delete(id); // не помним домов, которых точно нет
    for (const p of this.players) if (p !== o) this.say(p, `${this.names[o]} ${['', 'теряет все здания и выбывает', 'сдаётся', 'отключается и выбывает'][why]}. Осталось игроков: ${left.length}`);
  }
  mask(u) { const t = this.tick; return (u.stun > t ? FX.stun : 0) | (u.slow > t ? FX.slow : 0) | (u.weak > t ? FX.weak : 0) | (u.charm > t ? FX.charm : 0) | (u.rush ? FX.rush : 0) | (u.ghost ? FX.ghost : 0) | (this.ambles(u) ? FX.stroll : 0) | (u.limp ? FX.limp : 0); }

  // Куда юнит идёт по делу: номер здания или свалки, со знаком минус — на стройку
  target(u) {
    const o = u.ord;
    if (!o || u.st !== 1) return 0;
    if (o.k === 'build') return -o.t;
    return o.k === 'gather' ? (o.ph === 'back' ? o.home : o.t) || 0 : 0;
  }
  // --- туман войны ---
  // Союзники видят одно и то же: всё, что видит любой из них
  stepFog() { if (this.fog) for (const o of this.players) if (this.lead(o) === o) look(this.map, this.vis[o], [...this.ents.values()].filter(e => this.allied(e.o, o) && !(e.kind === 'building' && e.prog < 1)), this.lamps); } // недостроенное здание туман не открывает
  open(o) { return !this.fog || this.over >= 0 || !!this.out[o] && !this.players.some(p => !this.out[p] && this.allied(p, o)); } // выбывший видит всю карту, но пока союзник играет — только то же, что и он: иначе подсказывал бы
  lit(o, x, y) { return this.open(o) || !!this.vis[o][Math.max(0, Math.min(this.N - 1, y | 0)) * this.N + Math.max(0, Math.min(this.N - 1, x | 0))]; }
  litPlace(o, x, y, s) { for (let j = 0; j < s; j++) for (let i = 0; i < s; i++) if (this.lit(o, x + i, y + j)) return true; return false; }
  sees(o, e) { return this.allied(e.o, o) || e.o === NONE || (e.s ? this.litPlace(o, e.x, e.y, e.s) : this.lit(o, e.x, e.y)); }
  // Снимок глазами игрока: чужие люди видны только рядом со своими, чужие здания запоминаются такими, какими их видели в последний раз
  snapFor(o, s = this.snapshot()) {
    if (this.open(o)) return s;
    const m = this.mem[o], e = [], shown = new Set();
    for (const q of s.e) { const u = this.ents.get(q[0]); if (!this.sees(o, u)) continue; e.push(q); shown.add(u.id); if (u.s && u.o < NONE && !this.allied(u.o, o)) m.set(u.id, q); }
    for (const [id, q] of m) if (!shown.has(id)) { if (!this.ents.has(id) && this.litPlace(o, q[3], q[4], DEF[TYPES[q[1]]].size)) m.delete(id); else e.push(q); }
    const i = s.i.map((v, k) => v > 0 && !this.lit(o, this.ice[k].x, this.ice[k].y) ? 0 : v); // трещины видно только вблизи, полынью всем
    return { ...s, f: s.f.map((v, i) => i === o ? v : 0), i, e };
  }
  // Какие события боя игрок замечает
  fxFor(o, l) {
    if (this.open(o)) return l;
    return l.filter(f => {
      if (f[1] === 'b') return true; if (f[1] === 'e' || f[1] === 'z') return f[4] === o;
      if (f[1] === 'x') return this.allied(f[5], o) || this.lit(o, f[3], f[4]);
      if (f[1] === 'w' || f[1] === 's') { const u = this.ents.get(f[f[1] === 'w' ? 2 : 3]); return !!u && this.sees(o, u); }
      return this.lit(o, f[2], f[3]);
    });
  }
  // --- снимок для показа и сети ---
  snapshot() {
    const w = new Map();
    for (const u of this.all('unit')) if (u.ord?.k === 'gather') w.set(u.ord.t, (w.get(u.ord.t) || 0) + 1);
    const e = [];
    for (const u of this.ents.values()) {
      const t = TI[u.type];
      if (u.kind === 'unit') e.push([u.id, t, u.o, Math.round(u.x * 100), Math.round(u.y * 100), Math.round(u.a * 40), u.st, u.carry, u.ord ? 1 : 0, Math.ceil(u.hp), this.mask(u), u.seq, this.target(u)]);
      else if (u.kind === 'bonus') e.push([u.id, t, u.o, Math.round(u.x * 100), Math.round(u.y * 100)]);
      else if (u.kind === 'resource') e.push([u.id, t, u.o, u.x, u.y, u.amount, w.get(u.id) || 0]);
      else e.push([u.id, t, u.o, u.x, u.y, Math.floor(u.prog * 100), u.q.map(k => TI[k]), u.q.length ? Math.floor(u.tp / DEF[u.q[0]].time * 100) : 0, u.rally ? [+u.rally.x.toFixed(1), +u.rally.y.toFixed(1)] : 0, w.get(u.id) || 0, Math.ceil(u.hp), Math.ceil(u.lost)]);
    }
    return { k: 's', t: this.tick, f: [...this.food], w: this.over, g: this.gaveUp, d: [...this.out], r: this.tram ? Math.round(this.tram.s * 100) : -1, i: this.iceState(), v: this.trains.map(t => t.s === null ? 0 : [Math.round(t.s * 100), t.dir * t.n]), e };
  }
}
