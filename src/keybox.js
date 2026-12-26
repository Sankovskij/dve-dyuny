// Окно «Настройка управления»: выбор схемы и переназначение клавиш. Правки лежат в черновике, пока не нажато «Применить».
import { ACTS, GROUPS, SCHEMES, SLOTS, SQUAD, assign, banned, comboOf, keys, label, modsOf } from './keys.js';

const $ = s => document.querySelector(s);
const el = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text !== undefined) e.textContent = text; return e; };

export function keybox(opened) {
  const box = $('#keybox'), note = $('#keynote'), base = { usual: '«Обычного»', classic: '«Классики»' };
  let scheme, own, wait = null, eat = ''; // wait — какую клавишу сейчас ждём: [действие, место]
  const say = (t, bad) => { note.textContent = t; note.classList.toggle('bad', !!bad); };
  const calm = () => say(scheme === 'own' ? 'Щёлкните по клавише и нажмите новую. Можно сочетание: Ctrl, Alt или Shift вместе с другой.' : 'Чтобы поменять клавиши, выберите «Своё».');
  const binds = () => scheme === 'own' ? own : SCHEMES[scheme].binds;
  const dirty = () => scheme !== keys.scheme || scheme === 'own' && JSON.stringify(own) !== JSON.stringify(keys.own);
  const draw = () => {
    $('#schemes').replaceChildren(...Object.entries(SCHEMES).map(([k, s]) => {
      const b = el('button'); b.type = 'button'; b.setAttribute('aria-pressed', k === scheme); b.append(el('b', '', s.name), el('span', '', s.hint));
      b.onclick = () => { if (k === 'own') own ||= keys.own ? keys.of('own') : keys.of(scheme); scheme = k; wait = null; calm(); draw(); }; return b;
    }));
    $('#keyfrom').hidden = scheme !== 'own';
    $('#keylist').replaceChildren(...GROUPS.flatMap(([title, acts]) => [el('h3', '', title), ...acts.map(a => {
      const row = el('div', 'krow'), l = binds()[a]; row.append(el('span', '', ACTS[a]));
      for (let i = 0; i < SLOTS; i++) {
        const cell = el('div', 'kcell'), on = wait?.[0] === a && wait[1] === i, b = el('button', on ? 'key wait' : l[i] ? 'key' : 'key none', on ? 'Нажмите…' : l[i] ? label(l[i]) : scheme === 'own' ? '+' : '');
        b.type = 'button'; b.disabled = scheme !== 'own'; b.ariaLabel = `${ACTS[a]}: ${l[i] ? label(l[i]) : 'не назначено'}`;
        b.onclick = () => { wait = on ? null : [a, Math.min(i, l.length)]; if (wait) say(SQUAD.includes(a) ? `${ACTS[a]}: нажмите любую цифру 1–9, можно вместе с Ctrl, Alt или Shift.` : `${ACTS[a]}: нажмите клавишу или сочетание.${a === 'cancel' ? '' : ' Esc — оставить как было.'}`); else calm(); draw(); };
        cell.append(b);
        if (scheme === 'own' && l[i]) { const x = el('button', 'kx', '×'); x.type = 'button'; x.title = x.ariaLabel = `Убрать ${label(l[i])}`; x.onclick = () => { own[a].splice(i, 1); wait = null; calm(); draw(); }; cell.append(x); }
        row.append(cell);
      }
      return row;
    })]));
  };
  const show = v => {
    box.hidden = !v; wait = null; document.activeElement?.blur?.(); if (!v) return;
    scheme = keys.scheme; own = keys.own && keys.of('own'); calm(); draw(); $('#keybody').scrollTop = 0; opened();
  };
  const take = e => {
    const [a, i] = wait;
    if (e.code === 'Escape' && a !== 'cancel') { wait = null; calm(); return draw(); }
    let c = comboOf(e);
    if (!c) { if (e.metaKey) return say('Сочетания с Cmd забирает браузер, возьмите Ctrl, Option или Shift.', true); return say(`${ACTS[a]}: ${label(modsOf(e) + '…')}`); } // пока зажаты только Ctrl, Alt, Shift
    const why = banned(a, c); if (why) return say(why + '.', true);
    if (SQUAD.includes(a)) c = c.replace(/Digit\d$/, '#');
    const lost = assign(own, a, i, c); wait = null;
    say(`${ACTS[a]}: ${label(c)}.` + (lost.length ? ` Раньше здесь было: ${lost.map(b => ACTS[b] + (own[b].length ? '' : ' (теперь без клавиши)')).join(', ')}.` : ''), lost.some(b => !own[b].length)); draw();
  };
  // Окно открыто — до игры нажатия не доходят
  addEventListener('keydown', e => {
    if (box.hidden) return; e.stopImmediatePropagation();
    if (wait) { e.preventDefault(); if (!e.repeat) { eat = e.code; take(e); } } else if (e.code === 'Escape' && !e.repeat) show(false);
  }, { capture: true });
  addEventListener('keyup', e => { if (e.code === eat) { eat = ''; e.preventDefault(); } }, { capture: true }); // пробел нажимает кнопку, когда его отпускают
  for (const b of $('#keyfrom').querySelectorAll('button')) b.onclick = () => { own = keys.of(b.dataset.from); wait = null; say(`Взяли клавиши из ${base[b.dataset.from]}, меняйте дальше.`); draw(); };
  $('#keyapply').onclick = () => { if (dirty()) keys.apply(scheme, own); show(false); };
  for (const b of [$('#keyx'), $('#keycancel')]) b.onclick = () => show(false);
  box.addEventListener('pointerdown', e => { if (e.target === box && !dirty()) show(false); }); // мимо окна: несохранённое случайно не теряем
  for (const b of document.querySelectorAll('.openkeys')) b.onclick = () => show(true);
  // Подсказки и справка называют назначенные клавиши
  keys.onChange(() => {
    for (const s of document.querySelectorAll('[data-keys]')) s.textContent = s.dataset.keys === 'pan' ? keys.pan() : s.dataset.keys.split(' ').map(a => keys.name(a)).join(', ');
    const o = keys.overlap(); $('#helpover').textContent = o.length ? `Когда видны кнопки внизу справа, ${o.join(' и ')} ${o.length > 1 ? 'нажимают' : 'нажимает'} их, а не ${o.length > 1 ? 'двигают' : 'двигает'} карту` : '';
    $('#keyset').textContent = `Управление: ${SCHEMES[keys.scheme].name}`;
  });
}
