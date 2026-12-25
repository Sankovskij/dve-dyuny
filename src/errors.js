// Окно с ошибкой: что сломалось, где и на какой карте, чтобы текст можно было скопировать и прислать.
// Игру не останавливает. Ошибка гостя видна и создателю: гость шлёт её сообщением err.
const $ = s => document.querySelector(s), LINES = 8, MAX = 1500, KEEP = 5;
const NOISE = /ResizeObserver loop|(chrome|moz|safari-web)-extension:/; // расширения браузера и безобидное
const seen = new Map(); // текст ошибки -> сколько раз: одна и та же бывает 60 раз в секунду
let about = () => '', tell = () => {}, list = [];

function draw() {
  $('#errtext').textContent = list.map(e => (e.who ? `У игрока ${e.who}:\n` : '') + e.text).join('\n\n');
  $('#errbox').hidden = !list.length;
}
function add(text, who) { if (list.length < KEEP) { list.push({ text, who }); draw(); } }
const short = e => {
  const name = e?.message ? `${e.name || 'Error'}: ${e.message}` : String(e), rows = String(e?.stack || '').split('\n').filter(l => l.trim() && !l.includes(name));
  return [name, ...rows.slice(0, LINES).map(l => l.trim().replace(/(https?|file):\/\/[^\s)]*\/([^\s)]*)/g, '$2'))].join('\n').slice(0, MAX - 300);
};
export function report(e) {
  const key = short(e); if (NOISE.test(key + (e?.stack || ''))) return;
  const n = (seen.get(key) || 0) + 1; seen.set(key, n); if (n > 1) return;
  let where = ''; try { where = about(); } catch {} // сама игра могла не успеть собраться
  const text = `${key}\n${where}`.slice(0, MAX);
  add(text); try { tell(text); } catch {}
}
// Ошибка, которую прислал другой игрок: текст чужой, поэтому только обрезаем и показываем как текст
export function reportOf(who, text) { const t = String(text ?? '').slice(0, MAX), key = who + t; if (!t || seen.has(key) || list.length >= KEEP) return; seen.set(key, 1); add(t, who); }
// where() — строка о партии, send(text) — отправить создателю
export function watchErrors(where, send) { about = where; tell = send; }

addEventListener('error', e => { if (e.error || e.message) report(e.error || e.message); });
addEventListener('unhandledrejection', e => report(e.reason));
$('#errclose').onclick = () => { list = []; draw(); };
$('#errcopy').onclick = async () => {
  const b = $('#errcopy'), t = $('#errtext');
  try { await navigator.clipboard.writeText(t.textContent); b.textContent = 'Скопировано'; } catch { getSelection().selectAllChildren(t); b.textContent = 'Скопируйте текст сами'; }
  setTimeout(() => { b.textContent = 'Скопировать'; }, 1800);
};
