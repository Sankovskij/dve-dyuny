// Клавиши управления: три схемы, поиск действия по нажатию, названия для подсказок. Окно настройки — keybox.js.
// Сочетание — строка вида «Ctrl+Shift+KeyK»: место клавиши на клавиатуре (e.code), поэтому раскладка не важна. «#» — любая цифра от 1 до 9.

const nav = globalThis.navigator;
export const MAC = /Mac|iPhone|iPad/.test(nav?.platform || '');
export const ACTS = {
  up: 'Карта вверх', down: 'Карта вниз', left: 'Карта влево', right: 'Карта вправо',
  home: 'Вернуться на базу', idle: 'Следующий рабочий без дела', help: 'Открыть справку',
  attack: 'В атаку', stop: 'Стоп', b1: 'Нанять или строить, 1-я', b2: 'Нанять или строить, 2-я', b3: 'Нанять или строить, 3-я', cancel: 'Отменить найм или стройку',
  pick: 'Выбрать отряд', save: 'Запомнить отряд', add: 'Добавить в отряд',
};
export const GROUPS = [['Карта', ['up', 'down', 'left', 'right', 'home', 'idle', 'help']], ['Кнопки внизу справа', ['attack', 'stop', 'b1', 'b2', 'b3', 'cancel']], ['Отряды, вместе с цифрой 1–9', ['pick', 'save', 'add']]];
export const PAN = ['up', 'left', 'down', 'right'], BTN = GROUPS[1][1], SQUAD = GROUPS[2][1], SLOTS = 2;

const ARROWS = { up: ['ArrowUp'], down: ['ArrowDown'], left: ['ArrowLeft'], right: ['ArrowRight'] };
export const SCHEMES = {
  usual: {
    name: 'Обычное', hint: 'Как было всегда: стрелки и WASD', binds: {
      up: ['ArrowUp', 'KeyW'], down: ['ArrowDown', 'KeyS'], left: ['ArrowLeft', 'KeyA'], right: ['ArrowRight', 'KeyD'], home: ['Space'], idle: ['KeyF'], help: ['KeyH'],
      attack: ['KeyA'], stop: ['KeyS'], b1: ['KeyQ'], b2: ['KeyE'], b3: ['KeyR'], cancel: ['KeyX'], pick: ['#'], save: ['Shift+#'], add: ['Alt+#'],
    },
  },
  // Как в StarCraft: карта стрелками и мышью, отряды через Ctrl и Shift, F1, Backspace, Esc. Вторые клавиши — на случай, если первую забрал браузер или система
  classic: {
    name: 'Классика', hint: 'Как в StarCraft: отряды через Ctrl', binds: {
      ...ARROWS, home: ['Backspace', 'Space'], idle: ['F1', 'KeyF'], help: ['KeyH'],
      attack: ['KeyA'], stop: ['KeyS'], b1: ['KeyQ'], b2: ['KeyW'], b3: ['KeyE'], cancel: ['Escape', 'KeyX'], pick: ['#'], save: ['Ctrl+#', 'Alt+#'], add: ['Shift+#'],
    },
  },
  own: { name: 'Своё', hint: 'Назначьте любые клавиши' },
};

const split = c => { const i = c.lastIndexOf('+') + 1; return [c.slice(0, i), c.slice(i)]; };
const digit = code => /^Digit([1-9])$/.exec(code)?.[1];
const MODS = /^(Control|Shift|Alt|Meta|OS|CapsLock|Fn)/;
export const modsOf = e => (e.ctrlKey ? 'Ctrl+' : '') + (e.altKey ? 'Alt+' : '') + (e.shiftKey ? 'Shift+' : '');
// Нажатие как сочетание. Одни Ctrl, Alt, Shift и всё, что с Cmd, — не сочетание
export const comboOf = e => !e.code || e.code === 'Unidentified' || MODS.test(e.code) || e.metaKey ? '' : modsOf(e) + e.code;
// Одно и то же нажатие: «#» совпадает с каждой цифрой
export const same = (a, b) => { if (a === b) return true; const [m, x] = split(a), [n, y] = split(b); return m === n && (x === '#' && !!digit(y) || y === '#' && !!digit(x)); };
// Карту и кнопку можно посадить на одну клавишу: пока кнопка видна, работает она
export const share = (a, b) => PAN.includes(a) && BTN.includes(b) || PAN.includes(b) && BTN.includes(a);
// Почему сочетание не назначить: до страницы оно не доходит или без него нельзя
export function banned(act, combo) {
  const [m, k] = split(combo);
  if (/^(Ctrl\+)(Shift\+)?$/.test(m) && ['KeyW', 'KeyT', 'KeyN', 'Tab'].includes(k) || m.includes('Alt+') && ['F4', 'Tab'].includes(k) || ['F11', 'F12', 'PrintScreen'].includes(k)) return `${label(combo)} забирает браузер или система, игра его не увидит`;
  if (k === 'Escape' && act !== 'cancel') return 'Esc закрывает окна и снимает выделение, её можно назначить только на отмену';
  if (SQUAD.includes(act) && !digit(k)) return 'Отряду нужна цифра от 1 до 9, одна или вместе с Ctrl, Alt, Shift';
  return '';
}
const NAMES = { ArrowUp: '↑', ArrowDown: '↓', ArrowLeft: '←', ArrowRight: '→', Space: 'Пробел', Escape: 'Esc', Minus: '−', Equal: '=', BracketLeft: '[', BracketRight: ']', Backslash: '\\', Semicolon: ';', Quote: "'", Backquote: '`', Comma: ',', Period: '.', Slash: '/', IntlBackslash: '§', NumpadAdd: 'Num +', NumpadSubtract: 'Num −', NumpadMultiply: 'Num *', NumpadDivide: 'Num /', NumpadDecimal: 'Num .', NumpadEnter: 'Num Enter' };
export const label = (combo, any = '1–9') => { const [m, k] = split(combo); return (MAC ? m.replace('Alt', 'Option') : m).replaceAll('+', ' + ') + (k === '#' ? any : NAMES[k] || k.replace(/^(Key|Digit)/, '').replace(/^Numpad/, 'Num ')); };

const copy = b => Object.fromEntries(Object.keys(ACTS).map(a => [a, [...b[a] || []]]));
// Назначить сочетание: у других действий оно отбирается. Возвращает, у кого отобрали
export function assign(binds, act, slot, combo) {
  const lost = [];
  for (const a in ACTS) if (a !== act && !share(a, act)) { const n = binds[a].filter(c => !same(c, combo)); if (n.length < binds[a].length) { lost.push(a); binds[a] = n; } }
  const l = binds[act].slice(); l[slot] = combo; binds[act] = l.filter((c, i) => c && (i === slot || !same(c, combo)));
  return lost;
}
// Своя схема из хранилища: берём только то, что можно было назначить в окне
function clean(o) {
  if (!o || typeof o !== 'object') return null;
  const b = copy({}); for (const a in ACTS) if (Array.isArray(o[a])) o[a].slice(0, SLOTS).forEach((c, i) => { if (typeof c === 'string' && c && (SQUAD.includes(a) ? split(c)[1] === '#' : !banned(a, c))) assign(b, a, i, c); });
  return b;
}

export class Keys {
  constructor(store) {
    this.store = store; this.scheme = 'usual'; this.own = null; this.subs = [];
    try { const s = JSON.parse(store.getItem('keys')); this.own = clean(s.own); if (SCHEMES[s.scheme] && (s.scheme !== 'own' || this.own)) this.scheme = s.scheme; } catch {}
  }
  get binds() { return this.scheme === 'own' ? this.own : SCHEMES[this.scheme].binds; }
  of(scheme) { return copy(scheme === 'own' ? this.own || this.binds : SCHEMES[scheme].binds); }
  // Применить схему и запомнить до закрытия вкладки
  apply(scheme, own) {
    this.scheme = scheme; if (own) this.own = copy(own);
    try { this.store.setItem('keys', JSON.stringify({ scheme, own: this.own })); } catch {}
    for (const f of this.subs) f();
  }
  onChange(f) { this.subs.push(f); f(); }
  // Какие действия на этом нажатии. Лишний Shift не мешает: с ним ставят здания подряд
  hit(e) {
    const c = comboOf(e); if (!c) return [];
    const find = c => Object.keys(ACTS).filter(a => this.binds[a].some(b => same(b, c))), l = find(c);
    return l.length || !e.shiftKey ? l : find(c.replace('Shift+', ''));
  }
  // Щелчок по плашке отряда с теми же Ctrl, Alt, Shift, что у «Добавить в отряд»
  adds(e) { const m = modsOf(e); return !!m && this.binds.add.some(c => split(c)[0] === m); }
  mods(act) { return [...new Set(this.binds[act].map(c => split(label(c))[0].replace(/ \+ ?$|\+$/, '')).filter(Boolean))]; }
  short(act) { const c = this.binds[act][0]; return c ? label(c).replaceAll(' + ', '+') : ''; } // коротко, для кнопки
  name(act, any) { return this.binds[act].map(c => label(c, any)).join(' или ') || 'клавиша не назначена'; }
  pan() {
    const row = i => PAN.map(a => this.binds[a][i]).filter(Boolean), out = [];
    for (let i = 0; i < SLOTS; i++) { const l = row(i); if (l.length) out.push(l.join() === PAN.map(a => ARROWS[a][0]).join() ? 'Стрелки' : l.every(c => /^Key.$/.test(c)) ? l.map(c => label(c)).join('') : l.map(c => label(c)).join(', ')); }
    return out.join(', ') || 'клавиши не назначены';
  }
  overlap() { return BTN.flatMap(b => this.binds[b].filter(c => PAN.some(p => this.binds[p].some(d => same(c, d))))).map(c => label(c)); } // клавиши, общие у карты и кнопок
}
let store; try { store = globalThis.sessionStorage; } catch {}
export const keys = new Keys(store);
