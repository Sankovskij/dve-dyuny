// Сеть: гостю уходит не весь снимок, а только разница с последним, который он подтвердил. Такая разница обычно влезает в один пакет.
// Пакеты могут теряться и приходить не по порядку: каждый следующий годится и без предыдущих, поэтому ждать потерянный не нужно.
const same = (a, b) => a === b || Array.isArray(a) && Array.isArray(b) && a.length === b.length && a.every((v, i) => same(v, b[i]));
const HEAD = ['f', 'w', 'g', 'd', 'r', 'i', 'v']; // поля снимка кроме списка e

export function diff(a, b) {
  const m = { k: 'd', b: a.t, t: b.t }, was = new Map(a.e.map(q => [q[0], q])), e = [], n = [];
  for (const k of HEAD) if (!same(a[k], b[k])) m[k] = b[k];
  for (const q of b.e) {
    const p = was.get(q[0]); was.delete(q[0]);
    if (!p || p.length !== q.length) { n.push(q); continue; }
    if (p === q) continue;
    let bits = 0; const l = [];
    for (let i = 1; i < q.length; i++) if (!same(p[i], q[i])) { bits |= 1 << i; l.push(i === 3 || i === 4 ? q[i] - p[i] : q[i]); } // место — сдвигом, так короче
    if (bits) e.push([q[0], bits, ...l]);
  }
  if (e.length) m.e = e; if (n.length) m.n = n; if (was.size) m.z = [...was.keys()];
  return m;
}
export function patch(a, m) {
  const s = { k: 's', t: m.t }, e = new Map(a.e.map(q => [q[0], q]));
  for (const k of HEAD) s[k] = k in m ? m[k] : a[k];
  for (const id of m.z || []) e.delete(id);
  for (const [id, bits, ...l] of m.e || []) { const q = [...e.get(id)]; let j = 0; for (let i = 1; i < q.length; i++) if (bits & 1 << i) q[i] = i === 3 || i === 4 ? q[i] + l[j++] : l[j++]; e.set(id, q); }
  for (const q of m.n || []) e.set(q[0], q);
  s.e = [...e.values()]; return s;
}

// У создателя, свой на каждого гостя: помнит, что отправлено, а события боя повторяет, пока гость их не подтвердит
export class Feed {
  constructor(first) { this.sent = [first]; this.base = null; this.fx = []; }
  ack(t) { const i = this.sent.findIndex(s => s.t === t); if (i < 0) return; this.base = this.sent[i]; this.sent.splice(0, i + 1); this.fx = this.fx.filter(q => q[0] > t); }
  next(s, fx) { // null — гость ещё не подтвердил даже первый снимок
    for (const f of fx) this.fx.push([s.t, f]); if (this.fx.length > 600) this.fx.splice(0, 300);
    this.sent.push(s); if (this.sent.length > 200) this.sent.shift();
    return this.base && { ...diff(this.base, s), x: this.fx };
  }
}
// У гостя: собирает снимки обратно
export class Mirror {
  constructor(first) { this.got = [first]; }
  take(m) { // null — опоздавший или чужой
    const last = this.got.at(-1), i = this.got.findIndex(s => s.t === m.b); if (m.t <= last.t || i < 0) return null;
    this.got.splice(0, i); const s = patch(this.got[0], m); this.got.push(s);
    return { ...s, x: m.x.filter(q => q[0] > last.t).map(q => q[1]) };
  }
}
