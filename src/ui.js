import { FROST, ICE_SURF, WALK_SURF, WOOD_SURF, BACK, HOMES, MONU, DEF, INCOME, FACTIONS, FX, LOCAL, NONE, buildable, UNIT_CAP, QUEUE_MAX } from './defs.js';
import { iceList, shore } from './shore.js';
import { seaAxes } from './water.js';
import { TEAM_CSS, blinkOn, raided } from './render.js';
import { keys } from './keys.js';

const $ = s => document.querySelector(s);
const el = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text !== undefined) e.textContent = text; return e; };

// Панели внизу и вверху экрана. Все действия уходят наружу через g.act(...)
export class UI {
  constructor(g) {
    this.g = g; this.key = ''; this.floats = []; this.bars = []; this.tags = []; this.words = new Map();
    this.mm = $('#mini'); this.mc = this.mm.getContext('2d');
    const at = e => { const r = this.mm.getBoundingClientRect(); return [(e.clientX - r.left) / r.width * g.map.N, (e.clientY - r.top) / r.height * g.map.N]; };
    this.mm.addEventListener('pointerdown', e => {
      const [x, y] = at(e);
      if (e.button === 2 || e.ctrlKey && e.button === 0) return g.orderAt(x, y, null);
      if (e.button === 0) { this.mm.setPointerCapture(e.pointerId); this.mdrag = true; g.r.moveCam(x, y); }
    });
    this.mm.addEventListener('pointermove', e => { if (this.mdrag) g.r.moveCam(...at(e)); });
    for (const n of ['pointerup', 'pointercancel']) this.mm.addEventListener(n, () => { this.mdrag = false; });
    keys.onChange(() => { this.acts = null; this.skey = ''; }); // на кнопках и плашках новые клавиши
    $('#idle').addEventListener('click', () => g.nextIdle());
    $('#help').addEventListener('click', () => this.toggleHelp());
    for (const b of document.querySelectorAll('#helpbox button')) b.addEventListener('click', () => this.toggleHelp(false));
    $('#helpbox').addEventListener('click', e => { if (e.target.id === 'helpbox') this.toggleHelp(false); }); // щелчок мимо окна
    $('#quit').addEventListener('click', () => g.askQuit());
    $('#giveup').addEventListener('click', () => { if (!g.ended) $('#giveupbox').hidden = false; });
  }
  toggleHelp(v) { const h = $('#helpbox'); h.hidden = v === undefined ? !h.hidden : !v; if (h.hidden) document.activeElement?.blur?.(); else { this.g.keys.clear(); $('#helptext').focus(); } } // в фокусе — стрелки и пробел листают текст
  setMap(map) {
    const c = this.base = document.createElement('canvas'); c.width = c.height = map.N;
    const x = c.getContext('2d'), im = x.createImageData(map.N, map.N), home = [156, 142, 132];
    const SF = { [ICE_SURF]: [150, 196, 216], [WOOD_SURF]: [52, 86, 52], [WALK_SURF]: [128, 126, 122], 10: [150, 118, 84], 11: [92, 124, 78], 13: [112, 104, 96] }, SHORE = { 12: [70, 130, 150], 14: [206, 186, 142] }; // море и пляж видно и у самого края
    const pal = [{ winter: [186, 194, 202], river: [96, 106, 80], prom: [98, 92, 80], sea: [112, 116, 82] }[map.kind] || [96, 98, 82], [70, 78, 62], [78, 96, 104], [122, 121, 116]], road = [176, 176, 178]; // трава, деревья и заборы, вода, стоянки
    const built = new Uint8Array(map.N * map.N); for (const [t, px, py, w, h] of map.props) if (['dacha', ...HOMES, 'svechka', 'barak', 'garage', 'church', 'dk', 'station', 'storozhka', 'factory', 'tank', 'gashouse', 'gaspumps', 'shell', 'container', 'stall', 'tribune', 'wagon', 'loco', 'kiosk', 'kiosk2', ...Object.keys(BACK).filter(k => k !== 'avrora'), ...Object.values(MONU).flatMap(Object.keys)].includes(t)) for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) built[(py + j) * map.N + px + i] = 1;
    const wood = map.wood && seaAxes(map.wood, map.N); // лес у края — тёмная полоса
    map.grid.forEach((v, i) => im.data.set([...(built[i] ? home : wood && map.surf[i] !== 9 && map.surf[i] !== 13 && wood(i % map.N, i / map.N | 0)[0] < 3 ? SF[WOOD_SURF] : map.surf[i] === 9 ? road : map.sea && SHORE[map.surf[i]] ? SHORE[map.surf[i]] : v !== 1 && SF[map.surf[i]] || pal[v]), 255], i * 4)); x.putImageData(im, 0, 0);
    for (const [t, px, py] of map.props) if (t === 'school') { x.fillStyle = `rgb(${home})`; for (const q of [[0, 0, 3, 9], [8, 0, 3, 9], [3, 3, 5, 3]]) x.fillRect(px + q[0], py + q[1], q[2], q[3]); }
    this.ices = iceList(map, FROST.len); this.key = ''; this.akey = null; this.pings = []; this.pkey = '';
    const f = FACTIONS[this.g.facs[this.g.me]]; $('#cur').textContent = f.cur; $('#curi').src = this.g.r.icons[this.g.facs[this.g.me]];
  }
  clear() { for (const w of this.words.values()) w.e.remove(); this.words.clear(); for (const f of this.floats) f.e.remove(); this.floats = []; for (const e of [...this.tags, ...this.bars]) e.hidden = true; $('#toasts').replaceChildren(); }
  ping(x, y) { this.pings.push({ x, y, t: performance.now() }); }
  minimap() {
    const { map, view, me, r } = this.g, c = this.mc, S = this.mm.width, k = S / map.N;
    c.imageSmoothingEnabled = false; c.drawImage(this.base, 0, 0, S, S);
    if (r.veilOn) { // туман войны
      const v = this.fogC ||= document.createElement('canvas'); if (v.width !== map.N) v.width = v.height = map.N;
      const x = v.getContext('2d'), im = x.createImageData(map.N, map.N); for (let i = 0; i < r.litK.length; i++) { im.data[i * 4 + 2] = 12; im.data[i * 4 + 3] = (1 - r.litK[i]) * 150; }
      x.putImageData(im, 0, 0); c.drawImage(v, 0, 0, S, S);
    }
    this.ices.forEach((p, i) => { // полынья тёмная; о трещинах карта молчит: игрок должен заметить их сам
      if (!(r.iceNow?.[i] < 0)) return; c.fillStyle = c.strokeStyle = '#1d4254'; c.beginPath();
      if (p.pond) { for (let a = 0; a < 6.28; a += .25) { const q = shore(p.pond, a); c.lineTo(q[0] * k, q[1] * k); } c.fill(); } else { c.lineWidth = p.l[p.l.length >> 1][2] * 2 * k; for (const q of p.l) c.lineTo(q[0] * k, q[1] * k); c.stroke(); }
    });
    if (map.tram) { // рельсы пунктиром, составы красными полосками
      c.strokeStyle = '#2b2624'; c.lineWidth = 3; c.setLineDash([5, 3]); c.beginPath(); for (const [x, y] of map.tram.pts) c.lineTo(x * k, y * k); c.closePath(); c.stroke(); c.setLineDash([]);
      c.strokeStyle = '#ff5a3c'; c.lineWidth = 7;
      for (const t of r.tramCars) { c.beginPath(); c.moveTo((t.x - t.dx * 1.7) * k, (t.y - t.dy * 1.7) * k); c.lineTo((t.x + t.dx * 1.7) * k, (t.y + t.dy * 1.7) * k); c.stroke(); }
    }
    if (r.trainCars.length) { c.strokeStyle = '#ff5a3c'; c.lineWidth = 7; for (const t of r.trainCars) { c.beginPath(); c.moveTo((t.x - t.dx * 1.8) * k, (t.y - t.dy * 1.8) * k); c.lineTo((t.x + t.dx * 1.8) * k, (t.y + t.dy * 1.8) * k); c.stroke(); } }
    for (const e of view.list) {
      if (e.kind === 'bonus') { const q = 6 + Math.sin(performance.now() / 200) * 1.5; c.fillStyle = '#35191a'; c.beginPath(); c.arc(e.x * k, e.y * k, q + 2, 0, 7); c.fill(); c.fillStyle = '#ff7a2c'; c.beginPath(); c.arc(e.x * k, e.y * k, q, 0, 7); c.fill(); continue; }
      c.fillStyle = e.o === NONE ? '#ffd24a' : TEAM_CSS[e.o];
      if (e.type === 'bobik') { c.fillStyle = performance.now() % 500 < 250 ? '#2f6bff' : '#cfdcff'; c.fillRect(e.x * k - 6, e.y * k - 6, 12, 12); continue; } // мигалку видно и на миникарте
      if (e.s) c.fillRect(e.x * k, e.y * k, e.s * k, e.s * k); else c.fillRect(e.x * k - 2.5, e.y * k - 2.5, 5, 5);
    }
    const now = performance.now(); // над зданиями, которые бьют, мигает красный кружок
    if (blinkOn(now)) for (const e of view.list) if (raided(e, now)) { c.strokeStyle = '#ff2f2f'; c.lineWidth = 4; c.beginPath(); c.arc((e.x + e.s / 2) * k, (e.y + e.s / 2) * k, e.s * k * .5 + 7, 0, 7); c.stroke(); }
    this.pings = this.pings.filter(p => performance.now() - p.t < 4000);
    for (const p of this.pings) { c.strokeStyle = '#ff2f2f'; c.lineWidth = 4; c.beginPath(); c.arc(p.x * k, p.y * k, 8 + (performance.now() - p.t) / 30 % 30, 0, 7); c.stroke(); }
    c.strokeStyle = '#fff'; c.lineWidth = 2; c.beginPath();
    for (const [x, y] of [[0, 0], [r.w, 0], [r.w, r.h], [0, r.h]]) { const p = r.ground(x, y); if (p) c.lineTo(p.x * k, p.z * k); }
    c.closePath(); c.stroke();
  }
  toast(m) {
    const box = $('#toasts');
    if (box.lastChild?.textContent === m) box.lastChild.remove();
    const t = el('div', '', m); box.append(t); while (box.children.length > 3) box.firstChild.remove();
    setTimeout(() => t.remove(), 4500);
  }
  float(x, y, text, color) {
    if (this.floats.length > 40) return;
    const e = el('span', 'float', text); if (color) e.style.color = color; $('#over').append(e); this.floats.push({ e, x, y, t: 0 });
  }
  // Облачко с руганью над головой, ходит за человеком. У каждого не больше одного.
  bubble(id, text) {
    const old = this.words.get(id); old?.e.remove();
    const e = el('span', 'word'); e.append(el('b', '', text)); $('#over').append(e); this.words.set(id, { e, t: 0 });
  }
  overlay(dt) {
    const r = this.g.r;
    for (const [id, w] of this.words) {
      const u = this.g.view.ents.get(id); w.t += dt;
      if (w.t > 2.2 || !u) { w.e.remove(); this.words.delete(id); continue; }
      const p = r.screen(u.x, 2.15, u.y), on = p.x > -80 && p.y > -20 && p.x < r.w + 80 && p.y < r.h + 60, k = Math.min(1, w.t * 7) * Math.min(1, (2.2 - w.t) * 6);
      w.e.hidden = !on; w.e.style.transform = `translate(${p.x}px,${p.y}px) translate(-50%,-100%) scale(${k * Math.max(.7, Math.min(1.15, 32 / r.dist))})`;
    }
    this.floats = this.floats.filter(f => {
      f.t += dt; if (f.t > 1.1) { f.e.remove(); return false; }
      const p = r.screen(f.x, 1.6 + f.t, f.y); f.e.style.transform = `translate(${p.x}px,${p.y}px) translate(-50%,-50%)`; f.e.style.opacity = Math.min(1, (1.1 - f.t) * 3); return true;
    });
    // над базами — имя хозяина его цветом
    let q = 0;
    for (const e of this.g.view.list) if (e.role === 'base' && this.g.names[e.o]) {
      const p = r.screen(e.x + e.s / 2, e.prog < 100 ? 2.6 : 4.6, e.y + e.s / 2); if (p.x < -80 || p.y < -20 || p.x > r.w + 80 || p.y > r.h) continue;
      let t = this.tags[q]; if (!t) { t = this.tags[q] = el('span', 'tag'); $('#over').append(t); } q++;
      const n = this.g.names[e.o] + (this.g.ally(e.o) ? ', союзник' : ''); if (t.textContent !== n) t.textContent = n;
      t.hidden = false; t.style.setProperty('--team', TEAM_CSS[e.o]); t.style.transform = `translate(${p.x}px,${p.y}px) translate(-50%,-50%)`;
    }
    for (; q < this.tags.length; q++) this.tags[q].hidden = true;
    let n = 0;
    for (const e of this.g.view.list) if (e.kind === 'building' && (e.prog < 100 || e.q.length && this.g.friend(e.o))) {
      const p = r.screen(e.x + e.s / 2, e.prog < 100 ? 1.8 : 3.9, e.y + e.s / 2);
      if (p.x < -60 || p.y < -60 || p.x > r.w + 60 || p.y > r.h) continue;
      let b = this.bars[n]; if (!b) { b = this.bars[n] = el('div', 'bar'); b.append(el('i')); $('#over').append(b); } n++;
      b.hidden = false; b.classList.toggle('train', e.prog >= 100);
      b.style.transform = `translate(${p.x}px,${p.y}px) translate(-50%,-50%)`; b.firstChild.style.width = (e.prog < 100 ? e.prog : e.tp) + '%';
    }
    for (; n < this.bars.length; n++) this.bars[n].hidden = true;
  }
  icon(type, o) { const i = el('img'); i.src = this.g.r.icons[type + (DEF[type].f && o < NONE ? o : 0)]; i.alt = ''; i.draggable = false; return i; }

  // Кнопки для выделенного: [{k — действие из keys.js, label, hint, cost, icon, run}]
  actions() {
    const { sel, me } = this.g, own = sel.filter(e => e.o === me), a = [];
    if (own.some(e => e.role === 'worker')) buildable(this.g.facs[me]).forEach((t, i) => a.push({ k: `b${i + 1}`, label: DEF[t].name, hint: DEF[t].hint, cost: DEF[t].cost, icon: t, run: () => this.g.startPlace(t) }));
    if (own.some(e => e.kind === 'unit')) a.push({ k: 'attack', label: 'В атаку', hint: 'Идти к точке и бить врагов по пути: сначала тех, кто бьёт вас, потом ближних', run: () => this.g.startAttack() });
    if (own.some(e => e.kind === 'unit')) a.push({ k: 'stop', label: 'Стоп', hint: 'Бросить текущее дело', run: () => this.g.send({ c: 'stop', ids: this.g.own('unit').map(e => e.id) }) });
    const b = own.length === 1 && own[0].kind === 'building' ? own[0] : null;
    if (b) {
      if (b.prog < 100) a.push({ k: 'cancel', label: 'Отменить стройку', hint: 'Вся еда вернётся', run: () => this.g.send({ c: 'cancel', t: b.id }) });
      else {
        DEF[b.type].trains.forEach((t, i) => a.push({ k: `b${i + 1}`, label: DEF[t].name, hint: DEF[t].hint, cost: DEF[t].cost, icon: t, full: () => this.g.sel[0]?.q?.length >= QUEUE_MAX, run: () => this.g.send({ c: 'train', t: b.id, u: t }) }));
        if (DEF[b.type].trains.length) a.push({ k: 'cancel', label: 'Отменить найм', hint: 'Последний в очереди', off: () => !this.g.sel[0]?.q?.length, run: () => this.g.send({ c: 'cancel', t: b.id }) });
      }
    }
    // несколько зданий: каждого бойца нанимают все, кто умеет, а если денег мало, то где очередь короче (решает train в sim.js); отменяет то, где длиннее
    const who = own.length > 1 && own[0].kind === 'building' ? own.filter(e => e.prog >= 100 && DEF[e.type].trains.length) : [];
    if (who.length) {
      const ready = t => this.g.own('building').filter(e => e.prog >= 100 && DEF[e.type].trains.length && (!t || DEF[e.type].trains.includes(t)));
      const can = [...new Set(who.sort((p, q) => (q.role === 'base') - (p.role === 'base')).flatMap(e => DEF[e.type].trains))]; // рабочий всегда первый
      can.forEach((t, i) => a.push({ k: `b${i + 1}`, label: DEF[t].name, hint: `${DEF[t].hint}. По одному в каждое выделенное здание, где его нанимают, а если денег мало — туда, где очередь короче`, cost: DEF[t].cost, icon: t, full: () => ready(t).every(e => e.q.length >= QUEUE_MAX), run: () => this.g.send({ c: 'train', ts: ready(t).map(e => e.id), u: t }) }));
      a.push({ k: 'cancel', label: 'Отменить найм', hint: 'Последний в самой длинной очереди', off: () => !ready().some(e => e.q.length), run: () => { const e = ready().sort((p, q) => q.q.length - p.q.length)[0]; if (e?.q.length) this.g.send({ c: 'cancel', t: e.id }); } });
    }
    return a;
  }
  status(e) {
    if (e.kind === 'unit' && e.fx & FX.stun) return 'Оглушён';
    if (e.kind === 'unit' && e.fx & FX.charm) return 'Одурманен, бьёт своих';
    if (e.kind === 'unit' && e.fx & FX.limp) return e.st === 5 ? 'Ранен, кому-то звонит' : 'Ранен';
    if (e.role === 'local' && e.st !== 4) return DEF[e.type].hint;
    if (e.kind === 'unit' && e.st === 4) return 'Дерётся';
    if (e.kind === 'unit') return e.st === 3 ? 'Строит' : e.st === 2 ? 'Набирает добычу' : e.carry ? 'Несёт добычу' : e.st === 1 ? 'Идёт' : 'Ждёт приказа';
    if (e.kind === 'resource') return `Осталось добра: ${e.amount}. Рабочих: ${e.workers} из ${DEF[e.type].slots}`;
    if (e.prog < 100) return `Строится: ${e.prog}%`;
    if (e.role === 'eco') return `Доход: +${INCOME.give} за ${INCOME.every} секунд. Рабочих: ${e.workers} из ${DEF[e.type].slots}`;
    return e.q.length ? `Нанимается: ${DEF[e.q[0]].name}` : DEF[e.type].hint;
  }
  // Плашки отрядов над миникартой: номер и значки всех, кто в отряде, людей или зданий, со счётом. Яркая — отряд выделен
  squads() {
    const { g } = this, on = new Set(g.sel.map(e => e.id)), rows = [];
    for (const n in g.groups) {
      const l = g.squad(n); if (!l.length) continue;
      const by = {}; for (const e of l) if (!g.twins.has(e.id)) by[e.type] = (by[e.type] || 0) + 1; // двойников не считаем
      const t = Object.keys(by).sort((a, b) => by[b] - by[a]).map(k => [k, by[k]]); if (!t.length) continue;
      rows.push({ n, t, on: l.length === on.size && l.every(e => on.has(e.id)) });
    }
    const key = JSON.stringify(rows); if (key === this.skey) return; this.skey = key;
    $('#squads').replaceChildren(...rows.map(r => {
      const b = el('button', r.on ? 'on' : ''); b.title = `Отряд ${r.n}: ${r.t.map(([k, c]) => `${DEF[k].name} — ${c}`).join(', ')}. Клавиша ${keys.name('pick', r.n)} — выбрать, дважды — показать на карте. ${[keys.name('add', r.n), ...keys.mods('add').map(m => `${m} + щелчок`)].join(' или ')} — добавить выделенных`;
      b.append(el('kbd', '', r.n)); for (const [k, c] of r.t) { const s = el('span'); s.append(this.icon(k, g.me), el('b', '', c)); b.append(s); }
      b.onpointerdown = e => { if (e.button === 0) keys.adds(e) ? g.saveSquad(r.n, true) : g.pickSquad(r.n); }; return b;
    }));
  }
  // Кто играет: цвет, имя, фракция. Выбывшие зачёркнуты. В командной игре сначала своя команда, потом соперники
  players() {
    const { names, facs, me, view } = this.g, out = view.last?.d || [], key = JSON.stringify([names, facs, me, out, this.g.teams]); if (key === this.pkey) return; this.pkey = key;
    const row = o => {
      const n = names[o];
      const d = el('div', out[o] ? 'out' : ''); d.style.setProperty('--team', TEAM_CSS[o]); d.append(el('b', '', n), el('small', '', out[o] ? 'выбыл' : FACTIONS[facs[o]].name + (o === me ? ', это вы' : ''))); return d;
    }, all = names.map((_, o) => o), ours = all.filter(o => this.g.friend(o));
    $('#players').replaceChildren(...(this.g.teams ? [el('p', '', 'Ваша команда'), ...ours.map(row), el('p', '', 'Соперники'), ...all.filter(o => !ours.includes(o)).map(row)] : all.map(row)));
  }
  update() {
    this.players();
    const { sel, me, view } = this.g, food = view.food[me];
    $('#food').textContent = food;
    let n = 0, idle = 0;
    for (const e of view.list) if (e.o === me && e.kind === 'unit') { if (e.fx & FX.ghost) continue; n++; if (e.role === 'worker' && !e.busy) idle++; }
    $('#pop').textContent = `${n} / ${UNIT_CAP}`;
    $('#idle').hidden = !idle; $('#idlen').textContent = idle;

    this.squads();
    const one = sel.length === 1 ? sel[0] : null;
    const key = sel.map(e => e.id).join() + '|' + (one?.kind === 'building' ? `${one.prog < 100}${one.q}` : sel.filter(e => e.prog < 100).length);
    if (key !== this.key) {
      this.key = key;
      const info = $('#info'); info.replaceChildren(); this.live = null;
      if (one) {
        const tx = el('div', 'tx'); tx.append(el('h2', '', DEF[one.type].name), this.live = el('p'), this.hp = el('p', 'hp'));
        const im = this.icon(one.type, one.o); im.className = 'big'; info.append(im, tx);
        if (one.kind === 'building' && one.prog >= 100 && DEF[one.type].trains.length && one.o === me) {
          const q = el('div', 'queue');
          for (let i = 0; i < QUEUE_MAX; i++) { const s = el('div', 'slot'); if (one.q[i]) s.append(this.icon(one.q[i], me)); if (!i) s.append(this.prog = el('i')); q.append(s); }
          tx.append(q);
        }
      } else if (sel.length) {
        const by = new Map(); for (const e of sel) by.set(e.type, (by.get(e.type) || 0) + 1);
        for (const [t, c] of by) { const raw = sel.filter(e => e.type === t && e.prog < 100).length; const b = el('button', 'grp'); b.append(this.icon(t, me), el('b', '', c), el('span', '', DEF[t].name + (raw ? `, строится: ${raw}` : ''))); b.onclick = () => this.g.select(this.g.sel.filter(e => e.type === t)); info.append(b); }
      } else info.append(el('p', 'none', 'Щёлкните по своему человеку или дому. Рамкой можно выделить сразу нескольких.'));
    }
    // Кнопки не пересоздаём, когда меняется только очередь: иначе они выскакивают из-под мыши и быстрый щелчок теряется
    const akey = (sel[0]?.kind === 'unit' ? sel.map(e => `${e.o === me}${e.role === 'worker'}`).filter((k, i, a) => a.indexOf(k) === i).sort() : sel.map(e => e.id + (e.prog < 100 ? '-' : ''))).join(); // люди гибнут, двойники появляются и пропадают, а кнопки те же
    if (akey !== this.akey || !this.acts) {
      this.akey = akey; const acts = $('#acts'); acts.replaceChildren();
      this.acts = this.actions();
      for (const a of this.acts) {
        const b = el('button', a.icon ? 'act' : 'act plain'); b.title = a.hint;
        if (a.icon) b.append(this.icon(a.icon, me));
        b.append(el('span', '', a.label)); if (a.cost) b.append(a.em = el('em', '', a.cost)); if (keys.short(a.k)) b.append(el('kbd', keys.short(a.k).length > 5 ? 'long' : '', keys.short(a.k)));
        b.onclick = () => { a.run(); b.blur(); }; a.el = b; acts.append(b);
      }
    }
    if (one && this.live) this.live.textContent = (one.o < NONE && one.o !== me ? `${this.g.names[one.o]}${this.g.ally(one.o) ? ', союзник' : ''}. ` : one.o === LOCAL ? 'Местные. ' : '') + this.status(one);
    if (one && this.hp) this.hp.textContent = one.kind === 'resource' ? '' : `Здоровье ${one.hp} из ${DEF[one.type].hp}` + (one.kind === 'unit' ? `, урон ${DEF[one.type].dmg}` : '');
    if (one?.q?.length && this.prog) this.prog.style.width = one.tp + '%';
    for (const a of this.acts) if (a.off) a.el.disabled = a.off();
    for (const a of this.acts) if (a.cost) a.el.classList.toggle('poor', food < a.cost);
    // Очередь полна: кнопка гаснет, вместо цены написано почему. Нажать её можно, игра ответит «Очередь заполнена»
    for (const a of this.acts) if (a.full) { const f = a.full(); if (f !== a.was) { a.was = f; a.el.classList.toggle('full', f); a.el.setAttribute('aria-disabled', f); a.em.textContent = f ? 'Очередь полна' : a.cost; } }
  }
  shows(act) { return !!this.acts?.some(a => a.k === act); }
  // Нажать кнопку клавишей. false — такой кнопки сейчас нет или она погашена
  hotkey(act) { this.update(); const a = this.acts?.find(q => q.k === act && !q.el.disabled); if (a) { a.run(); a.el.classList.add('hit'); setTimeout(() => a.el.classList.remove('hit'), 120); } return !!a; }
}
