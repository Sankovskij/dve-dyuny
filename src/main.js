import { Renderer } from './render.js';
import { UI } from './ui.js';
import { View } from './view.js';
import { Sim } from './sim.js';
import { genMap, packMap, seatAllies, unpackMap } from './map.js';
import { BONUS, DEF, FACS, FACTIONS, INCOME, KINDS, MAX_PLAYERS, NONE, RIVAL, SIZES, TICK, WORDS, canPlace, sideOf } from './defs.js';
import { NAME_MAX, anyName, cleanName, distinct, nameFor } from './names.js';
import { TEAM_CSS } from './render.js';
import { Sound } from './audio.js';
import { HostLink, GuestLink, VERSION, cleanCode } from './net.js';
import { Bot } from './bot.js';
import { Teach } from './teach.js';
import { Feed, Mirror } from './delta.js';
import { BTN, keys } from './keys.js';
import { keybox } from './keybox.js';
import { report, reportOf, watchErrors } from './errors.js';

const $ = s => document.querySelector(s);
const anyFac = () => FACS[Math.floor(Math.random() * 3)], newMap = (size, kind, players = 2) => genMap((Math.random() * 1e9) | 0, sideOf(size, players), kind, players); // kind не задан — вид карты случайный
const sides = l => [0, 1].map(t => l.filter(p => p.t === t).length), evenTeams = l => sides(l).every(n => n > 0 && n < 3); // в команде один или двое
const MAC = /Mac/.test(navigator.platform);
const ME = Array.from(crypto.getRandomValues(new Uint8Array(12)), b => b.toString(16)).join(''); // по нему создатель узнаёт вернувшегося гостя, живёт до закрытия вкладки

// Часы в отдельном потоке: игра не замирает, когда создатель сессии свернул окно.
function clock(fn) {
  try {
    const w = new Worker(URL.createObjectURL(new Blob([`setInterval(()=>postMessage(0),${TICK / 2})`], { type: 'text/javascript' })));
    w.onmessage = fn; w.onerror = () => setInterval(fn, TICK / 2);
  } catch { setInterval(fn, TICK / 2); }
}

const tell = (st, how) => `${how(!!st.relay)}, потеряно ${+st.lost || 0}% пакетов, замираний из-за сети: ${+st.stalls || 0}, ${st.fps > 0 ? `${+st.fps} кадров в секунду` : st.fps ? 'кадры ещё считаем' : 'вкладка свёрнута'}`;

class Game {
  constructor() {
    this.r = new Renderer($('#c')); this.sel = []; this.groups = {}; this.twins = new Map(); this.keys = new Map(); this.mouse = { x: innerWidth / 2, y: innerHeight / 2, in: false };
    this.me = 0; this.mode = 'lobby'; this.snd = new Sound();
    this.fac = 'gop'; this.size = 80; this.host(new Sim(newMap(this.size, this.kind), [anyFac(), anyFac()])); // за меню живёт настоящая карта
    this.r.dist = 27;
    this.ui = new UI(this); this.ui.setMap(this.map); this.teach = new Teach(this);
    this.input();
    this.next = performance.now(); this.beat = 0;
    clock(() => this.tick());
    this.prev = performance.now();
    const loop = () => { requestAnimationFrame(loop); this.frame(); }; loop();
  }
  // --- запуск ---
  // Союзники: teams есть только в командной игре
  ally(o) { return !!this.teams && o < NONE && o !== this.me && this.teams[o] === this.teams[this.me]; }
  friend(o) { return o === this.me || this.ally(o); }
  // Выбывшему видна вся карта, а пока союзник ещё играет — только то, что видит он
  watchAll() { const d = this.view.last?.d; return !!d?.[this.me] && !d.some((v, o) => !v && this.ally(o)); }
  host(sim, teams = null) { this.sim = sim; this.teams = teams; this.map = sim.map; this.facs = sim.facs; this.names = sim.names; this.view = new View(TICK * 1.5); this.r.setMap(this.map); this.view.push(sim.snapFor(0), performance.now()); }
  enter(me, mode) {
    this.me = me; this.mode = mode; this.sel = []; this.groups = {}; this.twins = new Map(); this.lastSquad = null; this.place = null; this.aim = false; this.ended = this.fallen = false; $('#over2').hidden = $('#giveupbox').hidden = true; $('#giveup').hidden = false;
    this.r.onCard = (x, y, name, c) => this.ui.float(x, y, name, c);
    this.r.onBonus = (x, y, o) => { if (o === this.me) this.ui.float(x, y, `Дошик +${BONUS.give}`, '#ffb04a'); };
    this.r.onIncome = (x, y, o) => { if (o === this.me) this.ui.float(x, y, `+${INCOME.give}`); };
    this.r.onLoot = (x, y, o, n) => { if (o === this.me) this.ui.float(x, y, n > 0 ? `Отняли +${n}` : `Украли ${-n}`, n > 0 ? '#ffb04a' : '#ff7a6a'); };
    this.snd.enter(this.facs[me], this.map.kind);
    this.r.onAlarm = (x, y) => { this.snd.play('fx.alarm', { x, y, vol: .5, gap: 4 }); this.ui.float(x, y, ['Виу-виу-виу!', 'Пиу-пиу-пиу!', 'Уа-уа-уа!'][Math.random() * 3 | 0], '#ffb04a'); };
    this.r.onWord = (id, i) => this.ui.bubble(id, WORDS[i]);
    this.ui.setMap(this.map); $('#lobby').hidden = true; $('#hud').hidden = false; $('#wait').hidden = true;
    this.next = performance.now(); this.home(); this.r.dist = 32;
    $('#giveuptext').textContent = this.teams ? 'Ваши люди и здания исчезнут. Если союзник ещё держится, он доиграет без вас.' : this.names.length > 2 ? 'Ваши люди и здания исчезнут, остальные доиграют без вас.' : 'Партия сразу закончится вашим поражением.';
    $('#quittext').textContent = mode === 'host' ? 'Игра идёт на вашем компьютере: если вы выйдете, она закончится для всех.' : ''; $('#quittext').hidden = mode !== 'host';
    this.bot = mode === 'solo' ? new Bot(this.sim, 1, this.level) : null; this.teach.stop(false); $('#teachagain').hidden = mode !== 'solo';
    if (mode === 'solo' && this.teach.begin()) return;
    const nm = r => DEF[`${this.facs[me]}_${r}`].name;
    this.ui.toast(`Щёлкните по зданию «${nm('base')}» и наймите ещё рабочих, они сами пойдут на свалку. Когда освоитесь, стройте «${nm('army')}» и забирайте остальные`);
  }
  home() { const [x, y] = this.map.starts[this.me]; this.r.moveCam(x + 2, y + 3); }
  // --- комната: создатель собирает игроков, потом жмёт «Старт» ---
  // Гости отмечают, что готовы (поле r места), и только тогда «Старт» нажимается.
  // seats — места по порядку, номер места станет номером игрока. У создателя link нет, у отключившегося в партии он null.
  startHost(link) {
    this.link = link; this.begun = false; this.seats = [{ host: true, f: this.fac, n: this.name, t: 0 }];
    link.on.msg = (l, m) => {
      const i = this.seats.findIndex(s => s.link === l), s = this.seats[i];
      if (m.k === 'h') { if (!s) this.meet(l, m); }
      else if (!s) return;
      else if (m.k === 'a') s.feed?.ack(m.t);
      else if (m.k === 'st') s.st = m;
      else if (m.k === 'c') { if (this.begun && !this.paused) this.sim.command(i, m.d); }
      else if (m.k === 'u') { if (!this.begun) { this.dress(s, m); this.sendRoom(); } }
      else if (m.k === 'err') reportOf(s.n, m.t);
      else if (m.k === 'ready') { if (!this.begun) { s.r = !!m.v; this.sendRoom(); } }
      else if (m.k === 'team') { if (!this.begun) this.swap(i); }
      else if (m.k === 'again' && this.begun && this.sim.over >= 0) this.gather();
    };
    link.on.lost = l => {
      const i = this.seats.findIndex(s => s.link === l); if (i < 0) return;
      if (!this.begun) { this.seats.splice(i, 1); this.sendRoom(); return; }
      this.seats[i].link = this.seats[i].feed = this.seats[i].st = null; if (this.sim.over < 0 && this.sim.out[i]) this.ui.toast(`${this.names[i]}: связь закрыта`);
      this.checkGone();
    };
    this.sendRoom();
  }
  dress(s, m) { s.f = FACS.includes(m.f) ? m.f : 'gop'; s.n = cleanName(m.n) || nameFor(s.f); }
  meet(l, m) {
    const id = String(m.id ?? '').slice(0, 40);
    if (!this.begun) {
      if (this.seats.length >= MAX_PLAYERS) return this.link.refuse(l, 'full');
      const s = { link: l, id, t: +(this.seats.filter(s => s.t).length * 2 < this.seats.length) }; this.dress(s, m); this.seats.push(s); this.sendRoom(); return;
    }
    // партия идёт: вернуться может тот, кто отключился. Своё место узнаём по id, а после перезагрузки страницы — любое пустое
    const back = s => !s.host && !this.sim.out[this.seats.indexOf(s)], s = this.seats.find(s => s.id && s.id === id && back(s)) || this.seats.find(s => !s.link && back(s));
    if (!s || this.sim.over >= 0) return this.link.refuse(l, 'started');
    const old = s.link; s.link = l; s.id = id; old?.drop(old.conn);
    const i = this.seats.indexOf(s); this.sendInit(i); this.ui.toast(`${this.names[i]}: снова в игре`); this.checkGone();
  }
  // Командная игра (duo): t — команда места, 0 или 1. Места чередуем, чтобы у команды создателя были синий и зелёный, а у другой красный и фиолетовый
  setDuo(v) { this.duo = v; if (this.seats && !this.begun) this.sendRoom(); }
  swap(i) { if (!this.duo || !this.seats?.[i] || this.begun) return; this.seats[i].t ^= 1; this.sendRoom(); }
  arrange() {
    const a = this.seats.filter(s => s.t === this.seats[0].t), b = this.seats.filter(s => s.t !== this.seats[0].t);
    this.seats = Array.from({ length: MAX_PLAYERS }, (_, i) => [a[i], b[i]]).flat().filter(Boolean);
  }
  sendRoom() {
    if (this.duo) this.arrange();
    const names = distinct(this.seats.map(s => s.n)), l = this.seats.map((s, i) => ({ n: names[i], f: s.f, r: !!s.r, t: s.t })), d = { k: 'room', l, duo: !!this.duo, size: this.size, kind: this.kind };
    this.seats.forEach((s, i) => s.link?.send({ ...d, me: i })); this.onRoom?.({ ...d, me: 0, host: true });
  }
  // Поменял имя, фракцию или карту, пока ждём старта
  changed() {
    if (this.seats && !this.begun) { Object.assign(this.seats[0], { f: this.fac, n: this.name }); this.sendRoom(); }
    else if (this.link && !this.seats) this.link.send({ k: 'u', f: this.fac, n: this.name });
  }
  start() {
    if (!this.seats || this.begun || this.seats.length < 2 || this.seats.some(s => !s.host && !s.r) || this.duo && !evenTeams(this.seats)) return;
    this.begun = true; const n = this.seats.length, map = newMap(this.size, this.kind, n), teams = this.duo && n > 2 ? this.seats.map(s => s.t) : null;
    if (teams) map.starts = seatAllies(map.starts, map.N, teams);
    this.host(new Sim(map, this.seats.map(s => s.f), true, undefined, distinct(this.seats.map(s => s.n)), teams), teams);
    this.enter(0, 'host'); this.seats.forEach((s, i) => this.sendInit(i)); this.checkGone();
  }
  solo() {
    if (this.link) { this.link.on = {}; this.link.close(); this.link = this.seats = null; } // начал один из пустой комнаты: код больше не действует
    this.host(new Sim(newMap(this.size, this.kind), [this.fac, FACS[(FACS.indexOf(this.fac) + 1) % 3]], false, undefined, distinct([this.name, anyName()]))); this.enter(0, 'solo');
  }
  // Все, кто на связи, снова собираются в комнате и заново отмечают, что готовы
  gather() { this.begun = false; this.pause(null); this.seats = this.seats.filter(s => s.host || s.link); for (const s of this.seats) s.r = false; this.leaveField(); this.sendRoom(); }
  leaveField() { this.mode = 'lobby'; this.bot = null; this.teach.stop(false); this.snd.leave(); for (const k of ['onCard', 'onBonus', 'onIncome', 'onLoot', 'onAlarm', 'onWord']) this.r[k] = null; this.ended = false; this.sel = []; this.place = null; $('#hud').hidden = $('#over2').hidden = true; for (const q of ['#giveupbox', '#quitbox', '#helpbox']) $(q).hidden = true; $('#lobby').hidden = false; this.ui.clear(); }
  // Кто-то отключился посреди партии — все ждут. Создатель может продолжить без него, если останется с кем играть
  checkGone() {
    const gone = this.seats.map((s, i) => i).filter(i => !this.seats[i].host && !this.seats[i].link && !this.sim.out[i]), wait = this.sim.over < 0 && gone.length > 0;
    const who = gone.map(i => this.names[i]).join(', '), text = wait ? `Нет связи: ${who}. Игра на паузе, вернуться можно по коду ${this.link.code}` : null;
    const rest = new Set(this.sim.players.filter(o => !this.sim.out[o] && !gone.includes(o)).map(o => this.sim.teams[o])).size; // сколько сторон останется
    this.pause(text, wait && rest > 1 ? () => { for (const i of gone) this.sim.knock(i, 3); this.checkGone(); } : null, 'Играть дальше без отключившихся');
    for (const s of this.seats) s.link?.send({ k: 'wait', m: text });
  }
  sendInit(i) {
    const m = this.map, s = this.seats[i]; if (!s.link) return;
    s.link.send({ k: 'i', me: i, names: this.names, teams: this.teams, ...packMap(m), facs: this.facs });
    const first = this.sim.snapFor(i); s.feed = new Feed(first); s.link.send(first);
  }
  again() {
    if (this.mode === 'guest') { this.link.send({ k: 'again' }); return; }
    if (this.mode === 'host') return this.gather();
    this.host(new Sim(newMap(this.size, this.kind), this.facs, false, undefined, this.names)); this.enter(0, this.mode);
  }
  startGuest(link) {
    this.link = link; this.sim = this.seats = null; link.send({ k: 'h', f: this.fac, n: this.name, id: ME });
    link.on.msg = m => {
      if (m.k === 'i') { this.map = unpackMap(m); this.facs = m.facs; this.teams = m.teams; this.names = m.names.map(cleanName); this.view = new View(170, true); this.mirror = null; this.r.setMap(this.map); this.enter(m.me, 'guest'); this.pause(null); }
      else if (m.k === 's' || m.k === 'd') { // первый снимок целиком, дальше только разница
        if (this.mode !== 'guest') return;
        const s = m.k === 's' ? m : this.mirror?.take(m); if (!s) return;
        if (m.k === 's') this.mirror = new Mirror(m);
        link.sendSoft({ k: 'a', t: s.t }); this.view.push(s, performance.now());
      }
      else if (m.k === 'e') this.notice(m.m, m.x, m.y);
      else if (m.k === 'room') { if (this.mode === 'guest') { this.pause(null); this.leaveField(); } this.onRoom?.(m); }
      else if (m.k === 'wait') { if (this.mode === 'guest') this.pause(m.m); }
      else if (m.k === 'full') { this.full = m.why === 'started' ? 'Эта игра уже началась, мест нет.' : `В этой игре уже ${MAX_PLAYERS} игрока, больше не помещается.`; }
    };
    link.on.lost = () => {
      const why = this.full; this.full = null;
      if (this.mode !== 'guest') return lobbyError(why || 'Связь прервалась. Попробуйте ещё раз.');
      if (why) return this.pause(why);
      this.pause('Связь с создателем игры потеряна', async () => {
        this.pause('Подключаемся снова…');
        const l = new GuestLink();
        try { await l.join(link.code); link.close(); this.startGuest(l); } catch (e) { l.close(); this.pause(e.message, link.on.lost); }
      });
    };
  }
  pause(text, retry, label = 'Подключиться снова') {
    if (text && !this.paused && this.mode !== 'lobby') { this.snd.hush(); this.snd.sys('pause'); }
    this.paused = !!text; $('#wait').hidden = !text; $('#waittext').textContent = text || '';
    const b = $('#retry'); b.hidden = !retry; b.onclick = retry || null; b.textContent = label;
  }
  notice(m, x, y) { this.ui.toast(m); this.snd.notice(m, x !== undefined && this.r.sees(x, y)); if (x !== undefined) this.ui.ping(x, y); }
  askQuit() { $('#quitbox').hidden = false; }

  tick() {
    const now = performance.now();
    if (this.sim) {
      if (this.paused || this.asking) this.next = now + TICK;
      if (now - this.next > 1000) this.next = now - 1000;
      while (this.next <= now) {
        this.sim.step(); this.bot?.step(); this.next += TICK;
        if (this.mode !== 'lobby') for (const [o, m, x, y] of this.sim.events) if (o === this.me) this.notice(m, x, y); else this.seats?.[o]?.link?.send({ k: 'e', m, x, y });
        this.sim.events.length = 0;
        const all = this.sim.snapshot(), fx = this.sim.fx.splice(0);
        if (this.mode === 'host') this.seats.forEach((s, i) => {
          if (!s.link || !s.feed) return;
          const m = s.feed.next(this.sim.snapFor(i, all), this.sim.fxFor(i, fx)); if (m) s.link.sendSoft(m);
        });
        this.view.push({ ...this.sim.snapFor(0, all), x: this.sim.fxFor(0, fx) }, now);
      }
    }
    if (now - this.beat > 1000) { this.beat = now; this.link?.beat(); this.health(); }
  }
  // Строка о связи. Наведите мышь: у создателя там каждый гость, и видно, сеть у него тормозит или сам компьютер
  health() {
    const p = $('#ping'), l = this.link, how = r => r ? 'через посредника' : 'напрямую';
    if (this.mode === 'solo') { p.textContent = 'Тренировка'; p.title = ''; return; }
    if (!l?.open) { p.textContent = 'Нет связи'; p.title = ''; return; }
    if (this.mode === 'guest') {
      const v = this.view, st = { k: 'st', fps: document.hidden ? 0 : this.r.fps || -1, lost: Math.round(v.lost / (v.lost + v.came || 1) * 100), stalls: v.stalls, relay: l.relay }; v.lost *= .9; v.came *= .9; l.send(st);
      p.textContent = `Связь ${l.ping} мс${l.relay ? ', через посредника' : ''}`; p.title = tell(st, how);
    } else {
      p.textContent = `Связь ${l.ping} мс`;
      p.title = this.begun ? this.seats.map((s, i) => s.link && s.st ? `${this.names[i]}: ${s.link.ping} мс, ${tell(s.st, how)}` : '').filter(Boolean).join('\n') : '';
    }
  }
  send(d) { if (d.c === 'amove' || d.c === 'attack') this.attacked = true; if (this.mode === 'guest') this.link.send({ k: 'c', d }); else this.sim?.command(this.me, d); }

  // --- выделение и приказы ---
  select(l) { if (l.length && l[0].o === this.me && (l.length !== this.sel.length || l.some((e, i) => e.id !== this.sel[i].id))) this.snd.picked(l); this.sel = l; this.place = null; this.aim = false; }
  foe(t) { return !!t && !this.friend(t.o) && t.o !== NONE; } // соперник или местные
  own(kind) { return this.sel.filter(e => e.o === this.me && (!kind || e.kind === kind)); }
  // Щелчок рядом со свалкой или по своему человеку на ней — это щелчок по свалке: иначе рабочие просто встают рядом
  nearDump(x, y) {
    if (this.view.list.some(e => e.kind === 'bonus' && Math.hypot(e.x - x, e.y - y) < 1.3)) return null; // дошик у свалки важнее
    let best = null, bd = 1.3;
    for (const e of this.view.list) if (e.type === 'dump') { const d = Math.hypot(Math.max(e.x - x, x - e.x - e.s, 0), Math.max(e.y - y, y - e.y - e.s, 0)); if (d < bd) { bd = d; best = e; } }
    return best;
  }
  // Своё здание под точкой или не дальше gap клеток от неё
  ownPlace(x, y, gap) { return this.view.list.find(e => e.kind === 'building' && e.o === this.me && Math.hypot(Math.max(e.x - x, x - e.x - e.s, 0), Math.max(e.y - y, y - e.y - e.s, 0)) <= gap); }
  orderAt(x, y, t) {
    const us = this.own('unit'), ids = us.map(e => e.id), b = this.own('building').filter(e => DEF[e.type].trains.length);
    if ((!t || t.kind === 'unit' && this.friend(t.o)) && (us.length ? us.some(e => e.role === 'worker') : b.length)) t = this.nearDump(x, y) || t;
    if (us.length) {
      const ws = us.some(e => e.role === 'worker');
      if (ws && t?.s && (t.o === this.me || t.type === 'dump')) this.r.flash(t.id, t.kind === 'building' && t.prog < 100 ? 0x5ff0ff : 0xffe27a);
      const go = k => this.snd.order(k, us);
      if (this.foe(t)) { go('attack'); if (t.s) this.r.flash(t.id, 0xff2f2f); this.send({ c: 'attack', ids, t: t.id }); this.r.mark(t.s ? t.x + t.s / 2 : t.x, t.s ? t.y + t.s / 2 : t.y, 0xff4a3a); }
      else if (ws && t && (t.type === 'dump' || t.role === 'eco' && t.o === this.me && t.prog >= 100)) { go('work'); this.send({ c: 'gather', ids, t: t.id }); this.r.mark(t.x + t.s / 2, t.y + t.s / 2, 0xffe27a); }
      else if (ws && t?.kind === 'building' && t.o === this.me && t.prog < 100) { go('build'); this.send({ c: 'help', ids, t: t.id }); this.r.mark(t.x + t.s / 2, t.y + t.s / 2, 0xffe27a); }
      else if (t?.role === 'base' && t.o === this.me && us.some(e => e.carry)) { go('go'); this.send({ c: 'return', ids }); this.r.mark(t.x + 1.5, t.y + 1.5, 0xffe27a); }
      else { go('go'); this.send({ c: 'move', ids, x, y }); this.r.mark(x, y, 0x8dff7a); }
    } else if (b.length) { // точка сбора общая для всех выделенных зданий, где нанимают
      if (!t || t.kind === 'unit' && t.o === this.me) t = this.ownPlace(x, y, t ? 1 : 0) || t; // по миникарте или по своему человеку у стены
      const at = t?.type === 'dump' || t?.kind === 'building' && t.o === this.me; if (at) this.r.flash(t.id, 0xffd27a);
      for (const e of b) this.send({ c: 'rally', t: e.id, x, y, f: t?.id }); if (at) this.r.mark(t.x + t.s / 2, t.y + t.s / 2, 0xffd27a); else this.r.mark(x, y, 0xffd27a);
    }
  }
  poor(type) { return this.view.food[this.me] < DEF[type].cost; }
  sayPoor() { this.notice(`Не хватает ${FACTIONS[this.facs[this.me]].need}`); }
  startPlace(type) {
    if (this.poor(type)) return this.sayPoor();
    this.aim = false; this.place = { type };
  }
  startAttack() { this.place = null; this.aim = true; }
  placeSpot() {
    const g = this.r.ground(this.mouse.x, this.mouse.y); if (!g) return null;
    const { type } = this.place, s = DEF[type].size, x = Math.round(g.x - s / 2), y = Math.round(g.z - s / 2), m = this.map;
    const ok = canPlace(type, x, y, m.N, m.grid, (i, j) => this.view.list.some(e => e.s && i >= e.x && j >= e.y && i < e.x + e.s && j < e.y + e.s));
    return { x, y, ok, s };
  }
  // --- отряды: клавиши в keys.js (обычно Shift + цифра запоминает, Alt + цифра добавляет, цифра выбирает), второе нажатие подряд показывает отряд ---
  // Отряд — это люди или здания, вместе они не бывают. Двойники таролога ходят с его отрядом, но в самом списке их нет: они живут 10 секунд
  squad(n) {
    const ids = this.groups[n] || [], l = ids.map(i => this.view.ents.get(i)).filter(Boolean);
    for (const [g, m] of this.twins) if (ids.includes(m)) { const e = this.view.ents.get(g); if (e) l.push(e); }
    return l;
  }
  saveSquad(n, add) {
    const l = this.own().filter(e => !this.twins.has(e.id)), was = add ? this.squad(n).filter(e => !this.twins.has(e.id)) : [];
    if (!l.length) return this.ui.toast('Сначала выделите, кого взять в отряд');
    if (was.length && was[0].kind !== l[0].kind) return this.ui.toast(was[0].kind === 'unit' ? `В отряде ${n} люди, здания к ним не добавить` : `В отряде ${n} здания, людей к ним не добавить`);
    const ids = [...new Set([...was, ...l].map(e => e.id))]; this.groups[n] = ids;
    this.ui.toast(!was.length ? `Отряд ${n} сохранён` : ids.length > was.length ? `Отряд ${n}: добавлено ${ids.length - was.length}, всего ${ids.length}` : `Все выделенные уже в отряде ${n}`);
  }
  // Появился двойник, а его таролог выделен — выделяем и двойника. Приказ и прицел при этом не сбиваются
  joinTwins() {
    for (const f of this.view.fx) if (f[1] === 'm') {
      const e = this.view.ents.get(f[4]); if (!e || e.o !== this.me) continue;
      this.twins.set(e.id, f[5]); if (!this.sel.includes(e) && this.sel.some(u => u.id === f[5])) this.sel = [...this.sel, e];
    }
    for (const id of this.twins.keys()) if (!this.view.ents.has(id)) this.twins.delete(id);
  }
  pickSquad(n) {
    const l = this.squad(n), now = performance.now(); if (!l.length) return;
    if (this.lastSquad?.n === n && now - this.lastSquad.t < 400) {
      // камера идёт к тому, кто ближе всех к середине: сама середина разбросанного отряда может быть пустой
      const X = u => u.x + u.s / 2, Y = u => u.y + u.s / 2, x = l.reduce((s, u) => s + X(u), 0) / l.length, y = l.reduce((s, u) => s + Y(u), 0) / l.length, far = u => Math.hypot(X(u) - x, Y(u) - y);
      const u = l.reduce((a, b) => far(b) < far(a) ? b : a); this.r.moveCam(X(u), Y(u) + 2);
    }
    this.lastSquad = { n, t: now }; this.select(l);
  }
  nextIdle() {
    const l = this.view.list.filter(e => e.o === this.me && e.role === 'worker' && !e.busy); if (!l.length) return;
    const e = l[(this.ii = (this.ii ?? -1) + 1) % l.length]; this.select([e]); this.r.moveCam(e.x, e.y + 2);
  }

  input() {
    const c = $('#c'), box = $('#box'), playing = () => this.mode !== 'lobby' && !this.paused && !this.asking;
    addEventListener('contextmenu', e => { if (e.target.tagName !== 'INPUT') e.preventDefault(); });
    addEventListener('pointermove', e => { this.mouse.x = e.clientX; this.mouse.y = e.clientY; this.mouse.in = true; });
    document.addEventListener('pointerleave', () => { this.mouse.in = false; });
    addEventListener('blur', () => { this.keys.clear(); this.mouse.in = false; });
    let drag = null, pan = null;
    c.addEventListener('pointerdown', e => {
      if (!playing()) return;
      document.activeElement?.blur?.();
      this.mouse.x = e.clientX; this.mouse.y = e.clientY;
      if (e.button === 1) { e.preventDefault(); pan = this.r.ground(e.clientX, e.clientY); c.setPointerCapture(e.pointerId); return; }
      const right = e.button === 2 || MAC && e.ctrlKey;
      if (right) {
        if (this.place || this.aim) { this.place = null; this.aim = false; return; }
        const g = this.r.ground(e.clientX, e.clientY); if (g) this.orderAt(g.x, g.z, this.r.pick(e.clientX, e.clientY, this.view.list));
        return;
      }
      if (e.button) return;
      if (this.aim) {
        const g = this.r.ground(e.clientX, e.clientY), t = this.r.pick(e.clientX, e.clientY, this.view.list), ids = this.own('unit').map(u => u.id);
        if (!e.shiftKey) this.aim = false; this.snd.order('attack', this.own('unit'));
        if (this.foe(t)) { if (t.s) this.r.flash(t.id, 0xff2f2f); this.send({ c: 'attack', ids, t: t.id }); this.r.mark(g.x, g.z, 0xff4a3a); }
        else if (g) { this.send({ c: 'amove', ids, x: g.x, y: g.z }); this.r.mark(g.x, g.z, 0xff4a3a); }
        return;
      }
      if (this.place) {
        const p = this.placeSpot(); if (!p) return;
        if (!p.ok) return this.notice('Здесь строить нельзя');
        if (this.poor(this.place.type)) return this.sayPoor(); // с Shift ставят подряд, деньги могли кончиться
        const ids = this.own('unit').filter(u => u.role === 'worker').map(u => u.id);
        this.snd.order('build', this.own('unit').filter(u => u.role === 'worker')); this.send({ c: 'build', ids, b: this.place.type, x: p.x, y: p.y });
        if (!e.shiftKey) this.place = null;
        return;
      }
      drag = { x: e.clientX, y: e.clientY, on: false }; c.setPointerCapture(e.pointerId);
    });
    c.addEventListener('pointermove', e => {
      if (pan) { const g = this.r.ground(e.clientX, e.clientY); if (g) { this.r.moveCam(this.r.look.x + pan.x - g.x, this.r.look.z + pan.z - g.z); this.r.placeCam(); } return; }
      if (!drag) return;
      if (!drag.on && Math.hypot(e.clientX - drag.x, e.clientY - drag.y) > 6) drag.on = true;
      if (drag.on) { box.hidden = false; Object.assign(box.style, { left: Math.min(e.clientX, drag.x) + 'px', top: Math.min(e.clientY, drag.y) + 'px', width: Math.abs(e.clientX - drag.x) + 'px', height: Math.abs(e.clientY - drag.y) + 'px' }); }
    });
    c.addEventListener('pointercancel', () => { drag = pan = null; box.hidden = true; });
    c.addEventListener('pointerup', e => {
      if (e.button === 1) { pan = null; return; }
      if (!drag) return;
      const d = drag; drag = null; box.hidden = true;
      const add = e.shiftKey ? this.own() : [], kind = add[0]?.kind; // людей добавляем к людям, здания к зданиям
      let got;
      if (d.on) {
        const x0 = Math.min(d.x, e.clientX), x1 = Math.max(d.x, e.clientX), y0 = Math.min(d.y, e.clientY), y1 = Math.max(d.y, e.clientY);
        got = this.view.list.filter(u => { if (u.kind !== 'unit' || u.o !== this.me) return false; const p = this.r.screen(u.x, .5, u.y); return p.x >= x0 && p.x <= x1 && p.y >= y0 && p.y <= y1; });
      } else {
        const t = this.r.pick(e.clientX, e.clientY, this.view.list), now = performance.now();
        if (t && (t.kind === 'unit' || t.kind === 'building') && t.o === this.me && this.lastClick?.id === t.id && now - this.lastClick.t < 350)
          got = this.view.list.filter(u => { if (u.type !== t.type || u.o !== this.me) return false; if (u === t) return true; const h = u.s / 2, p = this.r.screen(u.x + h, .5, u.y + h); return p.x > 0 && p.y > 0 && p.x < this.r.w && p.y < this.r.h; });
        else got = t ? [t] : [];
        this.lastClick = t && { id: t.id, t: now };
        if (add.length && t && add.includes(t)) return this.select(add.filter(u => u !== t));
      }
      this.select(add.length && got.every(u => u.kind === kind && u.o === this.me) ? [...new Set([...add, ...got])] : got);
    });
    c.addEventListener('wheel', e => { e.preventDefault(); if (this.mode !== 'lobby') this.r.zoom(Math.exp(Math.max(-60, Math.min(60, e.deltaY * (e.deltaMode ? 20 : 1))) * (e.ctrlKey ? .01 : .0022))); }, { passive: false });
    addEventListener('wheel', e => { if (e.ctrlKey) e.preventDefault(); }, { passive: false });
    addEventListener('keydown', e => {
      if (!playing() || e.target.tagName === 'INPUT' || e.metaKey) return;
      const hit = keys.hit(e), has = a => hit.includes(a); if ((e.ctrlKey || e.altKey) && !hit.length) return; // чужое сочетание оставляем браузеру
      if (!$('#helpbox').hidden && e.code !== 'Escape' && !has('help')) return; // открыта справка: стрелки и пробел листают её, а не карту
      if (hit.length || e.code.startsWith('Arrow')) e.preventDefault();
      if (e.code === 'Escape') {
        if (!$('#giveupbox').hidden) return $('#giveupbox').hidden = true; if (!$('#quitbox').hidden) return $('#quitbox').hidden = true; if (!$('#helpbox').hidden) return this.ui.toggleHelp(false);
        if (this.place || this.aim) { this.place = null; this.aim = false; return; }
      }
      this.keys.set(e.code, hit);
      if (has('home')) this.home(); else if (has('idle')) this.nextIdle(); else if (has('help')) this.ui.toggleHelp();
      else if (!e.repeat) {
        const n = e.code.slice(-1);
        if (has('pick')) this.pickSquad(n); else if (has('save') || has('add')) this.saveSquad(n, has('add'));
        else if (!hit.some(a => BTN.includes(a) && this.ui.hotkey(a)) && e.code === 'Escape') this.select([]); // в «Классике» Esc сначала отменяет найм
      }
    });
    addEventListener('keyup', e => this.keys.delete(e.code));
    addEventListener('beforeunload', e => { if (this.link?.open && !this.leaving) e.preventDefault(); });
  }
  scroll(dt) {
    if (!$('#helpbox').hidden || !$('#keybox').hidden) return;
    const m = this.mouse, E = 10, edge = m.in && document.hasFocus();
    const on = d => [...this.keys.values()].some(l => l.includes(d) && !l.some(a => BTN.includes(a) && this.ui.shows(a))); // клавиша общая с кнопкой, и кнопка видна: карта стоит
    let x = on('right') - on('left'), z = on('down') - on('up');
    if (edge) { x ||= (m.x > innerWidth - E) - (m.x < E); z ||= (m.y > innerHeight - E) - (m.y < E); }
    if (x || z) { const s = this.r.dist * .85 * dt / Math.hypot(x, z); this.r.moveCam(this.r.look.x + x * s, this.r.look.z + z * s); }
  }
  finish(w, gaveUp) {
    this.ended = true; this.place = null; $('#giveup').hidden = $('#giveupbox').hidden = true;
    const quit = gaveUp >= 0, win = this.friend(w), many = this.names.length > 2, title = win ? 'Победа! Район ваш' : 'Поражение. Район потерян';
    setTimeout(() => {
      if (!this.ended) return; this.snd.play(win ? 'fx.win' : 'fx.lose'); if (win || !this.fallen) this.snd.sys(win ? 'win' : 'lose');
      $('#overtext').textContent = many ? win ? title : this.fallen ? 'Партия окончена' : title : quit ? win ? 'Соперник сдался' : 'Вы сдались' : title;
      $('#oversub').textContent = many ? win ? 'Все соперники выбыли.' : this.teams ? `Победители: ${this.names.filter((n, o) => this.teams[o] === this.teams[w]).join(', ')}.` : `Победитель: ${this.names[w]}.` : quit ? win ? 'Район остался за вами.' : 'Район достался сопернику.' : win ? 'У соперника не осталось ни одного здания.' : 'Соперник снёс все ваши здания.';
      $('#watch').hidden = true; $('#again').hidden = false; $('#over2').hidden = false;
    }, quit ? 0 : 1500);
  }
  // Выбыл, а остальные играют дальше: можно смотреть, вся карта открыта
  fall(why) {
    this.fallen = true; this.snd.sys('lose'); this.place = null; this.aim = false; $('#giveup').hidden = $('#giveupbox').hidden = true;
    $('#overtext').textContent = why === 2 ? 'Вы сдались' : 'Вы выбыли'; $('#oversub').textContent = this.names.some((n, o) => this.ally(o)) && !this.watchAll() ? 'Союзник ещё играет, и вам видно всё, что видит он. Победит он — победите и вы.' : 'Остальные играют дальше. Можно досмотреть партию: теперь вам видна вся карта.' + (this.mode === 'host' ? ' Не закрывайте игру: она идёт на вашем компьютере.' : '');
    $('#watch').hidden = false; $('#again').hidden = true; $('#over2').hidden = false;
  }
  frame() {
    const now = performance.now(), dt = Math.min(.1, (now - this.prev) / 1000), raw = (now - this.prev) / 1000; this.prev = now;
    if (this.mode === 'lobby') { const a = now / 9000; const [x, y] = this.map.starts[0]; this.r.moveCam(x + 4 + Math.cos(a) * 4, y + 4 + Math.sin(a) * 3); } else if (!this.paused) this.scroll(dt);
    const list = this.view.update(now);
    this.sel = this.sel.map(e => this.view.ents.get(e.id)).filter(Boolean);
    this.joinTwins();
    const r = this.r;
    for (const t in r.ghost) r.ghost[t].visible = false;
    if (this.place) {
      if (!this.own('unit').some(u => u.role === 'worker')) this.place = null;
      else { const p = this.placeSpot(); if (p) { const g = r.ghost[this.place.type], c = p.ok && !this.poor(this.place.type) ? 0x8dff7a : 0xff5a4a; g.visible = true; g.position.set(p.x + p.s / 2, 0, p.y + p.s / 2); r.ghostMat.color.set(c); g.userData.plate.material.color.set(c); } }
    }
    r.rallyAt(this.own('building').filter(e => e.rally).map(e => e.rally));
    r.live = this.view.ents; r.tramAt = this.view.tram; r.iceNow = this.view.ice; r.trainAt = this.view.trains; r.tick = this.view.tick || 0;
    this.snd.frame(this, list, this.view.fx, this.view.gone, this.view.drops);
    for (const f of this.view.fx) r.effect(f, this.view.ents);
    for (const e of this.view.gone) { r.phase.delete(e.id); if (e.fx & 32) r.puff(e.x, .8, e.y, 14, 1.4, 0x6fb4ff); else if (e.s ? e.hp > 0 || e.prog > 0 : true) r.dead.push({ id: e.id, type: e.type, s: e.s, o: e.o, x: e.x, y: e.y, a: e.a, t: 0 }); }
    this.view.fx.length = this.view.gone.length = 0;
    r.veil((this.mode === 'host' || this.mode === 'guest') && (this.view.last?.w ?? -1) < 0 && !this.watchAll(), list, o => this.friend(o), dt);
    r.draw(list, new Set(this.sel.map(e => e.id)), dt, now, this.me, o => this.friend(o));
    if (raw > .2) r.acc = r.frames = 0;
    if (this.mode !== 'lobby') {
      for (const d of this.view.drops) if (d.o === this.me) this.ui.float(d.x, d.y, '+' + d.n);
      this.ui.overlay(dt); this.ui.update(); this.teach.frame(Math.min(raw, .25)); if ((this.fn = (this.fn || 0) + 1) % 5 === 0) this.ui.minimap();
      $('#c').style.cursor = this.place ? 'none' : this.aim ? 'crosshair' : 'default';
      const w = this.view.last?.w ?? -1;
      if (w >= 0 && !this.ended) this.finish(w, this.view.last.g ?? -1);
      else if (w < 0 && !this.fallen && this.view.last?.d?.[this.me]) this.fall(this.view.last.d[this.me]);
    }
    this.view.drops.length = 0;
  }
}

// --- полный экран ---
{
  const d = document, r = d.documentElement, b = $('#full'), on = () => d.fullscreenElement || d.webkitFullscreenElement, req = r.requestFullscreen || r.webkitRequestFullscreen;
  if (!req) b.hidden = true;
  b.onclick = async () => {
    try {
      if (on()) await (d.exitFullscreen || d.webkitExitFullscreen).call(d);
      else { await req.call(r); await navigator.keyboard?.lock?.(['Escape']); } // в Chrome Esc остаётся игре, выход — долгое нажатие или кнопка
    } catch {}
    b.blur();
  };
  const upd = () => { const f = !!on(); b.classList.toggle('on', f); b.title = b.ariaLabel = f ? 'Выйти из полного экрана' : 'На весь экран'; };
  d.addEventListener('fullscreenchange', upd); d.addEventListener('webkitfullscreenchange', upd); upd();
}

// --- настройки звука ---
function settings(snd) {
  const box = $('#setbox'), pct = v => Math.round(v * 100);
  const draw = () => {
    for (const k of ['sfx', 'music']) { $('#v' + k).value = pct(snd.set[k]); $(`#v${k}+output`).textContent = snd.set[k] ? pct(snd.set[k]) + '%' : 'выкл.'; }
  };
  const show = v => { box.hidden = !v; $('#gear').setAttribute('aria-expanded', v); if (v) draw(); };
  $('#gear').onclick = () => { show(box.hidden); $('#gear').blur(); };
  $('#setok').onclick = () => show(false);
  box.addEventListener('pointerdown', e => { if (e.target === box) show(false); });
  keybox(() => show(false)); // свои нажатия окно клавиш ловит раньше настроек
  addEventListener('keydown', e => { if (e.code === 'Escape' && !box.hidden) { show(false); e.stopImmediatePropagation(); } }, { capture: true });
  for (const k of ['sfx', 'music']) $('#v' + k).oninput = e => { snd.change({ [k]: e.target.value / 100 }); draw(); };
  $('#vsfx').onchange = () => { if (!snd.play('fx.click', { gap: 0 })) snd.sys('alarm'); }; // отпустили — слышно, насколько громко
  document.addEventListener('click', e => { if (e.target.closest?.('button') && !e.target.closest('#acts')) snd.play('fx.click', { vol: .5 }); });
}

// --- меню ---
const show = id => { for (const s of document.querySelectorAll('#lobby section')) s.hidden = s.id !== id; $('#who').hidden = id !== 'room'; $('#lead').hidden = id !== 'start'; $('#lobby').classList.toggle('wide', id === 'room'); if (id !== 'room') $('#mapset').hidden = true; };
const err = $('#err');
let pending = null;
function lobbyError(m) { pending?.close(); pending = null; const g = window.game; if (g) g.link = g.seats = null; err.textContent = m; err.hidden = false; show('start'); }
function boot() {
  let g;
  try { g = window.game = new Game(); }
  catch (e) { console.error(e); report(e); show('start'); err.textContent = 'Не удалось включить 3D-графику. Обновите браузер или откройте игру в Chrome или Edge.'; err.hidden = false; for (const b of document.querySelectorAll('#lobby button')) b.disabled = true; return; }
  settings(g.snd);
  const role = { lobby: 'меню', host: 'создатель', guest: 'гость', solo: 'тренировка' };
  watchErrors(() => `Версия ${VERSION}, ${role[g.mode]}, карта ${g.map?.kind} ${g.map?.N} № ${g.map?.seed}, шаг ${g.view?.tick || 0}\n${navigator.userAgent}`, t => { if (g.link instanceof GuestLink) g.link.send({ k: 'err', t }); });
  const web = /^https?:$/.test(location.protocol), say = (b, t) => { const was = b.dataset.t ||= b.textContent; b.textContent = t; setTimeout(() => { b.textContent = was; }, 1800); };
  // --- комната ---
  let solo = false, alone = false; // alone: создатель в комнате один и может начать тренировку
  g.onRoom = d => {
    solo = !!d.solo; const l = $('#seats'), mine = d.host || solo;
    show('room'); $('#roomhead').textContent = solo ? 'Тренировка' : d.host ? 'Зовите друзей' : 'Вы в игре';
    $('#invite').hidden = !d.host; $('#mapset').hidden = !mine; $('#levels').hidden = !solo; $('#mapinfo').hidden = mine; $('#modes').hidden = !d.host; for (const b of $('#modes').children) b.setAttribute('aria-pressed', !!b.dataset.duo === !!d.duo); l.hidden = solo;
    const seat = i => {
      const p = d.l[i], li = document.createElement('li'), b = document.createElement('b'), s = document.createElement('span'); li.style.setProperty('--team', TEAM_CSS[i] || 'var(--line)'); li.className = p ? '' : 'free';
      b.textContent = p ? p.n : 'Свободно'; s.textContent = p ? [d.duo ? '' : FACTIONS[p.f]?.name, i === d.me ? 'это вы' : '', i === 0 ? 'создатель' : ''].filter(Boolean).join(', ') : '';
      if (p) { const im = document.createElement('img'); im.src = g.r.icons[`${p.f}_melee${i}`]; im.alt = ''; li.append(im); } li.append(b, s);
      if (p && i) { const r = document.createElement('i'); r.textContent = p.r ? 'Готов' : 'Не готов'; r.className = p.r ? 'on' : ''; li.append(r); }
      if (p && d.duo && (d.host || i === d.me)) { // своё место меняет каждый, чужое — создатель
        const c = document.createElement('button'); c.type = 'button'; c.title = c.ariaLabel = i === d.me ? 'Перейти в другую команду' : `${p.n}: в другую команду`; c.textContent = '⇅';
        c.onclick = () => d.host ? g.swap(i) : g.link?.send({ k: 'team' }); li.append(c);
      }
      return li;
    }, head = t => { const h = document.createElement('li'); h.className = 'head'; h.textContent = `Команда ${t + 1}`; return h; };
    const team = t => { const q = d.l.flatMap((p, i) => p.t === t ? [i] : []); while (q.length < 2) q.push(-1); return [head(t), ...q.map(seat)]; };
    l.replaceChildren(...(solo ? [] : d.duo ? [...team(0), ...team(1)] : Array.from({ length: MAX_PLAYERS }, (_, i) => seat(i))));
    const n = solo ? 2 : d.l.length, side = sideOf(d.size, n); $('#mapinfo').textContent = `${d.duo ? 'Игра командами' : 'Каждый сам за себя'}. Карта: ${KINDS[d.kind] || 'любая'}, ${side}×${side}`;
    for (const b of $('#sizes').children) { const s = sideOf(+b.dataset.n, n); b.lastChild.textContent = `${s}×${s}`; }
    const wait = solo ? [] : d.l.filter((p, i) => i && !p.r).map(p => p.n), me = !mine && d.l[d.me].r, rb = $('#ready');
    rb.hidden = mine; rb.textContent = me ? 'Я ещё не готов' : 'Готов'; rb.classList.toggle('alt', me); rb.onclick = () => g.link?.send({ k: 'ready', v: !me });
    const go = $('#go'); alone = !!d.host && n < 2; go.hidden = !mine; const uneven = !solo && d.duo && n > 1 && !evenTeams(d.l) && (sides(d.l).some(k => k > 2) ? 'В команде может быть не больше двух игроков.' : 'Все в одной команде, играть не с кем.') + ' Перейти в другую можно кнопкой ⇅ у имени.'; go.disabled = wait.length > 0 || !!uneven; go.classList.toggle('alt', alone); go.textContent = solo ? 'Старт' : alone ? 'Начать одному' : `Старт: ${n} ${n > 4 ? 'игроков' : 'игрока'}`;
    $('#gohint').textContent = solo ? RIVAL[g.level].hint : d.host ? n < 2 ? `Ждём друзей, всего до четырёх игроков. Если начнёте один, будет тренировка (соперник: ${RIVAL[g.level].name.toLowerCase()}), а войти по этому коду уже не получится.` : uneven ? uneven : wait.length ? `Начать можно, когда все будут готовы. Ждём: ${wait.join(', ')}.` : n < MAX_PLAYERS ? 'Все готовы. Можно начинать или подождать остальных. Не закрывайте это окно.' : 'Все в сборе и готовы!' : me ? wait.length ? `Ждём, когда будут готовы: ${wait.join(', ')}.` : 'Все готовы. Ждём, когда создатель нажмёт «Старт».' : 'Нажмите «Готов», иначе создатель не сможет начать. Имя и фракцию можно поменять и потом.';
  };
  $('#go').onclick = () => { if (solo || alone) g.solo(); else g.start(); };
  $('#create').onclick = async () => {
    err.hidden = true; show('busy'); $('#busytext').textContent = 'Создаём игру…';
    const l = pending = new HostLink();
    try { const code = await l.open_(); if (pending !== l) return; $('#code').textContent = code; g.startHost(l); }
    catch (e) { if (pending === l) lobbyError(e.message); }
  };
  const copy = async (b, text) => { try { await navigator.clipboard.writeText(text); say(b, 'Скопировано'); } catch { getSelection().selectAllChildren($('#code')); say(b, 'Скопируйте код сами'); } };
  $('#copy').onclick = () => copy($('#copy'), $('#code').textContent);
  $('#copylink').hidden = !web; $('#copylink').onclick = () => copy($('#copylink'), location.href.split('#')[0] + '#' + $('#code').textContent);
  $('#joinform').onsubmit = async e => {
    e.preventDefault(); const code = cleanCode($('#codein').value); err.hidden = true;
    if (code.length !== 5) return lobbyError('В коде должно быть 5 латинских букв и цифр.');
    show('busy'); $('#busytext').textContent = 'Подключаемся…';
    const l = pending = new GuestLink();
    try { await l.join(code); if (pending !== l) return l.close(); g.startGuest(l); }
    catch (x) { if (pending === l) lobbyError(x.message); }
  };
  // три пути на главном экране одинаковы по виду, «Войти» становится яркой, только когда код вписан целиком
  const setCode = v => { const c = $('#codein').value = cleanCode(v); $('#joinform button').classList.toggle('alt', c.length !== 5); };
  $('#codein').oninput = e => setCode(e.target.value);
  $('#solo').onclick = () => { err.hidden = true; g.onRoom({ solo: true, size: g.size, kind: g.kind }); };
  $('#again').onclick = () => g.again();
  $('#watch').onclick = () => { $('#over2').hidden = true; };
  // имя: по умолчанию кличка под фракцию, пока игрок не придумал своё
  const inp = $('#name'); let own = false; inp.maxLength = NAME_MAX;
  const call = n => { inp.value = g.name = n; };
  inp.oninput = () => { own = !!cleanName(inp.value); g.name = cleanName(inp.value) || g.name; g.changed(); };
  inp.onfocus = () => inp.select();
  inp.onblur = () => { if (!own) call(nameFor(g.fac)); else call(cleanName(inp.value)); g.changed(); };
  inp.onkeydown = e => { if (e.key === 'Enter') inp.blur(); };
  $('#dice').onclick = () => { own = true; call(anyName(g.name)); g.changed(); };
  // выбор фракции
  const box = $('#facs'), choose = f => { const same = f === g.fac && g.name; g.fac = f; try { localStorage.fac = f; } catch {} if (!own && !same) call(nameFor(f)); for (const b of box.children) b.setAttribute('aria-pressed', b.dataset.f === f); $('#trait').textContent = FACTIONS[f].trait; g.changed(); };
  for (const f of FACS) {
    const b = document.createElement('button'), im = document.createElement('img'), n = document.createElement('b'), c = document.createElement('span');
    b.type = 'button'; b.dataset.f = f; im.src = g.r.icons[f + '_melee0']; im.alt = ''; n.textContent = FACTIONS[f].name; c.textContent = FACTIONS[f].cur; b.append(im, n, c); b.onclick = () => choose(f); box.append(b);
  }
  // сила соперника в тренировке
  const grade = v => { g.level = v; try { localStorage.level = v; } catch {} for (const b of $('#levels').children) b.setAttribute('aria-pressed', b.dataset.v === v); if (solo) $('#gohint').textContent = RIVAL[v].hint; };
  for (const v in RIVAL) { const b = document.createElement('button'), t = document.createElement('b'); b.type = 'button'; b.dataset.v = v; t.textContent = RIVAL[v].name; b.append(t); b.onclick = () => grade(v); $('#levels').append(b); }
  let lv; try { lv = localStorage.level; } catch {}
  grade(Object.hasOwn(RIVAL, lv || '') ? lv : 'easy');
  // размер карты: выбирает тот, кто создаёт игру
  const sizes = $('#sizes'), resize = n => { g.size = n; try { localStorage.size = n; } catch {} for (const b of sizes.children) b.setAttribute('aria-pressed', +b.dataset.n === n); g.changed(); };
  for (const { N, name } of SIZES) { const b = document.createElement('button'), t = document.createElement('b'), s = document.createElement('span'); b.type = 'button'; b.dataset.n = N; t.textContent = name; s.textContent = `${N}×${N}`; b.append(t, s); b.onclick = () => resize(N); sizes.append(b); }
  let was; try { was = +localStorage.size; } catch {}
  resize(SIZES.some(s => s.N === was) ? was : 80);
  // каждый сам за себя или командами
  const setDuo = v => { try { localStorage.duo = v ? 1 : ''; } catch {} g.setDuo(v); }; for (const b of $('#modes').children) b.onclick = () => setDuo(!!b.dataset.duo);
  try { g.duo = !!localStorage.duo; } catch {}
  // вид карты: случайный или один из KINDS
  const kinds = $('#kinds'), setKind = k => { g.kind = k; try { localStorage.kind = k; } catch {} for (const b of kinds.children) b.setAttribute('aria-pressed', b.dataset.k === k); g.changed(); };
  for (const [k, name] of [['', 'Любая'], ...Object.entries(KINDS)]) { const b = document.createElement('button'), t = document.createElement('b'); b.type = 'button'; b.dataset.k = k; t.textContent = name; b.append(t); b.onclick = () => setKind(k); kinds.append(b); }
  let kept; try { kept = localStorage.kind; } catch {}
  setKind(kept in KINDS ? kept : '');
  let saved; try { saved = localStorage.fac; } catch {}
  choose(FACS.includes(saved) ? saved : 'gop');
  for (const b of document.querySelectorAll('.back')) b.onclick = () => { pending?.close(); pending = null; g.link = g.seats = null; show('start'); };
  $('#keep').onclick = () => { $('#giveupbox').hidden = true; };
  $('#surrender').onclick = () => { $('#giveupbox').hidden = true; g.send({ c: 'surrender' }); };
  $('#stay').onclick = () => { $('#quitbox').hidden = true; };
  for (const b of [$('#leave'), $('#waitquit'), $('#overquit')]) b.onclick = () => { g.leaving = true; g.link?.close(); history.replaceState(null, '', location.pathname + location.search); location.reload(); };
  show('start');
  // пришёл по ссылке с кодом: осталось нажать «Войти»
  const asked = cleanCode(location.hash.slice(1)); if (asked.length === 5) { setCode(asked); $('#lead').textContent = 'Вас позвали в игру, код уже вписан. Нажмите «Войти», а за кого играть, выберете потом.'; }
}
boot();
