// Обработка записи по настройкам редактора. Сама запись не меняется, хранятся только настройки (поле ed дубля).
// Этот же файл пригодится, когда звуки будут собираться для игры: shape(buf, t) отдаёт готовый AudioBuffer, громкость у всех одинаковая.
// ed: pitch — полутоны; form — тембр (больше — тоньше, горло меньше); speed — во сколько раз быстрее; tone — звонче или глуше; shake — дрожь, rasp — хрипота, air — придыхание,
// radio, mega, hall — сколько рации, мегафона и подъезда (0–10); loop — 1, если звук играет по кругу; start и end — края в секундах (null — как обрезалось само)
const ED0 = { pitch: 0, form: 0, speed: 1, tone: 0, shake: 0, rasp: 0, air: 0, radio: 0, mega: 0, hall: 0, loop: 0, start: null, end: null };
// До ползунков были кнопки: voice — чей голос, fx — эффект. Старые настройки переводим в ползунки
const OLD = { girl: { pitch: 8, form: 5 }, granny: { pitch: 6, form: 4, speed: .9, shake: 7, rasp: 4 }, kid: { pitch: 12, form: 10 }, ded: { speed: .9, form: -1, shake: 6, rasp: 5 }, bull: { pitch: -6, form: -6, speed: .95 }, drunk: { pitch: -3, form: -2, speed: .85, shake: 2, rasp: 8 } };
const knobs = ed => { const o = { ...OLD[ed?.voice], ...(ed?.fx && { [ed.fx]: 10 }) }; return Object.fromEntries(Object.keys(ED0).map(k => [k, (ed && k in ed && !(k in o && ed[k] === ED0[k]) ? ed[k] : o[k]) ?? ED0[k]])); };
const noise = (z = 7) => () => (z = z * 16807 % 2147483647) / 1073741823.5 - 1; // всегда одинаковый шум: звук каждый раз получается тот же

// Готовые шумы, не голос. Растянуть звук в k раз, не меняя высоты (WSOLA): кусочки по 40 мс кладём внахлёст, каждый сдвигаем туда, где волна лучше совпадает с предыдущим
function stretch(x, k, rate) {
  if (Math.abs(k - 1) < .005) return x;
  const N = Math.round(rate * .02) * 2, H = N / 2, S = Math.round(rate * .012), out = new Float32Array(Math.max(1, Math.round(x.length * k))), at = i => i >= 0 && i < x.length ? x[i] : 0;
  let prev = 0; const rn = noise(17);
  for (let i = 0, o = 0; o < out.length; i++, o += H) {
    let p = Math.round(o / k);
    if (i) {
      const want = prev + H; let best = -Infinity, bp = p;
      const score = (q, step) => { let c = 0, e = 1e-9; for (let j = 0; j < H; j += step) { const v = at(q + j); c += v * at(want + j); e += v * v; } return c / Math.sqrt(e); };
      for (let q = p - S; q <= p + S; q += 6) { const c = score(q, 6); if (c > best) { best = c; bp = q; } }
      const mid = bp; best = -Infinity; for (let q = mid - 6; q <= mid + 6; q++) { const c = score(q, 3); if (c > best) { best = c; bp = q; } }
      let e = 1e-9; for (let j = 0; j < H; j += 3) e += at(want + j) ** 2;
      p = best / Math.sqrt(e) < .4 ? p + Math.round(rn() * S) : bp; // в шуме похожих мест нет: одинаковые повторы жужжали бы
    }
    for (let j = 0; j < N && o + j < out.length; j++) { const w = i || j >= H ? .5 - .5 * Math.cos(Math.PI * j / H) : 1; out[o + j] += at(p + j) * w; }
    prev = p;
  }
  return out;
}
// --- Голос: высота, размер горла, темп и дрожание ---
// Кривая высоты: раз в 10 мс период в отсчётах, 0 там, где голоса нет (шипящие, паузы)
function periods(x, rate) {
  const D = Math.max(1, Math.round(rate / 12000)), r = rate / D, y = new Float32Array(x.length / D | 0), N = r * .03 | 0, hop = r * .01 | 0, lo = r / 500 | 0, hi = r / 65 | 0;
  for (let i = 0; i < y.length; i++) { let s = 0; for (let j = 0; j < D; j++) s += x[i * D + j]; y[i] = s / D; }
  let top = 0; for (const v of y) top = Math.max(top, Math.abs(v));
  const at = i => i >= 0 && i < y.length ? y[i] : 0, F = [];
  for (let m = 0; m * hop < y.length; m++) { // у каждого кусочка несколько возможных периодов и насколько волна повторяется
    const c = [0], L = []; let e0 = 0; const a = m * hop - (N >> 1);
    for (let i = 0; i < N; i++) e0 += at(a + i) ** 2;
    if (Math.sqrt(e0 / N) > top * .02) {
      for (let q = lo; q <= hi; q++) { const b = a - (q >> 1); let s = 0, e = 1e-9, f = 1e-9; for (let i = 0; i < N; i++) { const u = at(b + i), v = at(b + i + q); s += u * v; e += v * v; f += u * u; } c.push(s / Math.sqrt(e * f)); }
      for (let i = 1; i < c.length - 1; i++) if (c[i] > .35 && c[i] >= c[i - 1] && c[i] >= c[i + 1]) { const d = (c[i - 1] - c[i + 1]) / (2 * (c[i - 1] - 2 * c[i] + c[i + 1]) || 1); L.push([lo + i - 1 + d, c[i] - .06 * Math.log2((lo + i) / lo)]); }
      L.sort((a, b) => b[1] - a[1]); L.length = Math.min(L.length, 6);
    }
    L.push([0, .42]); F.push(L);
  }
  // самый гладкий путь: прыжок на октаву и переход «есть голос — нет голоса» стоят дорого
  let S = [], B = [];
  F.forEach((L, m) => { const s = [], b = []; L.forEach(([p, v], i) => { let best = m ? -Infinity : 0, k = 0; if (m) F[m - 1].forEach(([o], j) => { const g = S[j] - (p && o ? 1.2 * Math.abs(Math.log2(p / o)) : p || o ? .14 : 0); if (g > best) { best = g; k = j; } }); s[i] = best + v; b[i] = k; }); S = s; B.push(b); });
  const out = new Float32Array(F.length); let k = S.indexOf(Math.max(...S)); for (let m = F.length - 1; m >= 0; m--) { out[m] = F[m][k][0] * D; k = B[m][k]; }
  return out;
}
// Режем голос на отдельные колебания связок и раскладываем заново: чаще — выше, сами колебания короче — горло меньше.
// Шипящие и паузы берём кусочками со случайным сдвигом: если повторять их одинаковыми, слышно жужжание.
// o: pitch — во сколько раз выше, size — тоньше (больше 1) или толще, speed, shake и rasp от 0 до 1
function revoice(x, rate, o) {
  const P = periods(x, rate), at = i => i >= 0 && i < x.length ? x[i] : 0, per = i => P[Math.min(P.length - 1, Math.max(0, Math.round(i / rate * 100)))] || 0, U = rate * .006, M = [], rn = noise(31);
  for (let i = 0, last = 0, T0 = 0; i < x.length;) { // метки: по одной на колебание, следующую ищем там, где волна больше похожа на прошлую
    const T = per(i);
    if (!T) { M.push([i, 0]); i += U; last = 0; continue; }
    if (!last) { let b = i, t = -1; for (let j = Math.round(i); j < i + T; j++) if (Math.abs(at(j)) > t) { t = Math.abs(at(j)); b = j; } M.push([b, T]); last = 1; T0 = b; i = b + T; continue; }
    const w = Math.round(T * .6), s = Math.round(T * .18), c0 = Math.round(i); let best = -Infinity, bp = c0;
    for (let q = c0 - s; q <= c0 + s; q++) { let c = 0, e = 1e-9; for (let j = -w; j <= w; j += 3) { const v = at(q + j); c += v * at(T0 + j); e += v * v; } c = c / Math.sqrt(e) * (1 - .15 * Math.abs(q - c0) / s); if (c > best) { best = c; bp = q; } }
    M.push([bp, T]); T0 = bp; i = bp + T;
  }
  const out = new Float32Array(Math.max(1, Math.round(x.length / o.speed)));
  for (let t = 0, k = 0, n = 0; t < out.length; n++) {
    const src = t * o.speed; while (k + 1 < M.length && Math.abs(M[k + 1][0] - src) <= Math.abs(M[k][0] - src)) k++;
    const [m, T] = M[k], s = t / rate; let step, h, c, g, z = o.size;
    if (T) {
      const wob = 1 + o.shake * (.035 * Math.sin(6.2832 * 5.6 * s) + .015 * Math.sin(6.2832 * 8.3 * s + 1)) + o.rasp * .035 * rn();
      step = T / o.pitch / wob; h = T; c = m; g = Math.sqrt(z / o.pitch) * (1 - .22 * o.shake * (.5 + .5 * Math.sin(6.2832 * 5.6 * s + .8))) * (1 + o.rasp * (.25 * rn() - (n % 2 ? .22 : 0)));
    } else { step = U; h = U * z; c = src + (Math.abs(o.speed - 1) > .01 || z !== 1 ? rn() * U * 1.5 : 0); g = 1; if (Math.abs(c - src) > 0) g = 1.15; }
    const H = h / z, a = Math.ceil(t - H), b = Math.floor(t + H);
    for (let i = Math.max(0, a); i <= b && i < out.length; i++) { const d = i - t, q = c + d * z, j = Math.floor(q), f = q - j; out[i] += (at(j) + (at(j + 1) - at(j)) * f) * (.5 + .5 * Math.cos(Math.PI * d / H)) * g; }
    t += step;
  }
  return out;
}
// Проиграть быстрее в p раз: высота растёт вместе с тембром
function resample(x, p) {
  const out = new Float32Array(Math.max(1, Math.floor(x.length / p))), at = i => i >= 0 && i < x.length ? x[i] : 0;
  for (let i = 0; i < out.length; i++) { const q = i * p, k = Math.floor(q), f = q - k, a = at(k - 1), b = at(k), c = at(k + 1), d = at(k + 2); out[i] = b + .5 * f * (c - a + f * (2 * a - 5 * b + 4 * c - d + f * (3 * (b - c) + d - a))); }
  return out;
}
// Придыхание: мягкий шум идёт за громкостью голоса, сам голос становится тише
function breath(x, v, rate) {
  const rn = noise(23), k = f => 1 - Math.exp(-6.2832 * f / rate), ke = k(20), hi = k(5000), lo = k(900); let e = 0, a = 0, b = 0;
  for (let i = 0; i < x.length; i++) { e += (Math.abs(x[i]) - e) * ke; a += (rn() - a) * hi; b += (a - b) * lo; x[i] = x[i] * (1 - .55 * v) + (a - b) * e * 2.6 * v; }
}
// Громкость, как её слышит ухо (K-фильтр из стандарта BS.1770, в LUFS): низы почти не считаются, середина и верх — сильнее.
// long — средняя по всему треку без тихих мест, иначе — самые громкие 0,4 секунды
function loudness(ds, rate, long) {
  const w = Math.max(1, Math.min(ds[0].length, Math.round(rate * .4))), h = Math.max(1, w >> 2), n = Math.max(1, Math.ceil((ds[0].length - w) / h) + 1), E = new Float64Array(n + 3);
  const bq = (type, f, q, g) => { const k = Math.tan(Math.PI * f / rate), V = 10 ** (g / 20), B = V ** .4996667741545416, d = 1 + k / q + k * k; return type ? [(V + B * k / q + k * k) / d, 2 * (k * k - V) / d, (V - B * k / q + k * k) / d, 2 * (k * k - 1) / d, (1 - k / q + k * k) / d] : [1, -2, 1, 2 * (k * k - 1) / d, (1 - k / q + k * k) / d]; };
  const [a0, a1, a2, c1, c2] = bq(1, 1681.974450955533, .7071752369554196, 3.999843853973347), [b0, b1, b2, e1, e2] = bq(0, 38.13547087602444, .5003270373238773, 0);
  for (const d of ds) {
    let x1 = 0, x2 = 0, y1 = 0, y2 = 0, z1 = 0, z2 = 0;
    for (let i = 0; i < d.length; i++) { const x = d[i], y = a0 * x + a1 * x1 + a2 * x2 - c1 * y1 - c2 * y2, z = b0 * y + b1 * y1 + b2 * y2 - e1 * z1 - e2 * z2; x2 = x1; x1 = x; y2 = y1; y1 = y; z2 = z1; z1 = z; E[Math.min(n + 2, i / h | 0)] += z * z; }
  }
  const M = Array.from({ length: n }, (_, i) => (E[i] + E[i + 1] + E[i + 2] + E[i + 3]) / w), db = e => -.691 + 10 * Math.log10(e + 1e-12), top = Math.max(...M); if (!long) return db(top);
  const mean = l => l.reduce((a, b) => a + b, 0) / Math.max(1, l.length), a = mean(M.filter(e => db(e) > -70)), l = M.filter(e => db(e) > db(a) - 10); return db(mean(l));
}
const LOUD = -15; // у всех голосов и шумов
// Одинаковая громкость: подгоняем под LOUD, а пики (удар, выстрел) мягко придерживаем, иначе короткие звуки остались бы тихими
function level(d, rate) {
  let peak = 0; for (const v of d) peak = Math.max(peak, Math.abs(v)); if (peak < 1e-5) return;
  const top = .89, n = Math.round(rate * .003), rel = Math.exp(-1 / (rate * .06)), src = Float32Array.from(d);
  let g = 10 ** ((LOUD - loudness([src], rate)) / 20);
  for (let k = 0; k < 4; k++) {
    g = Math.min(g, top / peak * 5, 60); // придерживаем пики не больше чем на 14 дБ, фон не раздуваем
    let e = 1; for (let i = src.length - 1, a = 1; i >= 0; i--) { a = Math.min(1, top / (Math.abs(src[i]) * g + 1e-9), a + 1 / n); d[i] = a; } // за 3 мс до пика начинаем убавлять
    for (let i = 0; i < src.length; i++) { e = Math.min(d[i], 1 - (1 - e) * rel); d[i] = Math.max(-top, Math.min(top, src[i] * g * e)); }
    const miss = LOUD - loudness([d], rate); if (Math.abs(miss) < .3) break; g *= 10 ** (miss / 20);
  }
}
// Замкнуть звук в кольцо: конец плавно переходит в начало. Где резать, ищем там, где волна в конце больше похожа на начало
function ring(x, rate) {
  const L = Math.min(x.length >> 2, Math.round(rate * .25)), S = Math.min(x.length >> 2, Math.round(rate * .5)); if (L < 64) return x;
  const st = Math.max(1, L / 1500 | 0); let best = -Infinity, n = x.length - L;
  const score = q => { let c = 0, e = 1e-9; for (let j = 0; j < L; j += st) { const v = x[q + j]; c += v * x[j]; e += v * v; } return c / Math.sqrt(e); };
  for (let q = x.length - L; q > x.length - L - S; q -= 8) { const c = score(q); if (c > best) { best = c; n = q; } }
  const mid = n; for (let q = Math.max(L, mid - 8); q <= Math.min(x.length - L, mid + 8); q++) { const c = score(q); if (c > best) { best = c; n = q; } }
  let e = 1e-9; for (let j = 0; j < L; j += st) e += x[j] ** 2; const same = Math.max(0, Math.min(1, best / Math.sqrt(e))), out = x.slice(0, n);
  for (let i = 0; i < L; i++) { const k = (i + .5) / L, a = Math.sin(k * Math.PI / 2), b = Math.cos(k * Math.PI / 2), g = 1 / Math.sqrt(1 + 2 * a * b * same); out[i] = (x[i] * a + x[n + i] * b) * g; }
  return out;
}
async function shape(buf, t) {
  const ed = knobs(t.ed), R = buf.sampleRate, a = Math.max(0, ed.start ?? t.start), b = Math.min(buf.duration, ed.end ?? t.end), i0 = Math.round(a * R), p = 2 ** (ed.pitch / 12);
  let x = buf.getChannelData(0).slice(i0, Math.max(i0 + 480, Math.round(b * R)));
  if (ed.loop) { // затихший хвост в круге звучал бы паузой; края, поставленные вручную, не трогаем
    const w = R * .03 | 0, l = []; for (let i = 0; i + w <= x.length; i += w) { let e = 0; for (let j = 0; j < w; j++) e += x[i + j] ** 2; l.push(Math.sqrt(e / w)); }
    const lim = [...l].sort((q, r) => r - q)[l.length >> 3] * .3, i = l.findIndex(v => v >= lim), j = l.findLastIndex(v => v >= lim);
    if (j - i > 3) x = x.slice(ed.start == null ? i * w : 0, ed.end == null ? (j + 1) * w : x.length);
  }
  if (!ed.loop) { const f = Math.round(R * .005), g = Math.min(x.length >> 1, Math.round(R * .02)); for (let i = 0; i < f && i < x.length; i++) x[i] *= i / f; for (let i = 0; i < g; i++) x[x.length - 1 - i] *= i / g; }
  if (t.fs || t.of) { x = stretch(x, p / ed.speed, R); if (p !== 1) x = resample(x, p); } // готовый шум с freesound
  else if (p !== 1 || ed.form || ed.speed !== 1 || ed.shake || ed.rasp) x = revoice(x, R, { pitch: p, size: 2 ** (ed.form / 24), speed: ed.speed, shake: ed.shake / 10, rasp: ed.rasp / 10 });
  if (ed.air) breath(x, ed.air / 10, R);
  if (ed.loop) x = ring(x, R);
  const len = x.length, laps = ed.loop ? 1 + Math.ceil(R * 1.2 / len) : 1;
  if (ed.tone || ed.radio || ed.mega || ed.hall) {
    if (laps > 1) { const o = new Float32Array(len * laps); for (let i = 0; i < laps; i++) o.set(x, i * len); x = o; } // эффект считаем на нескольких кругах и берём последний: хвост эха попадает в начало
    const c = new OfflineAudioContext(1, x.length + (ed.hall && !ed.loop ? Math.round(R * 1.1) : 0), R), s = c.createBufferSource(), y = c.createBuffer(1, x.length, R); y.getChannelData(0).set(x); s.buffer = y;
    const filt = (type, freq, gain = 0) => { const n = c.createBiquadFilter(); n.type = type; n.frequency.value = Math.min(freq, R * .49); n.gain.value = gain; return n; };
    const amp = v => { const n = c.createGain(); n.gain.value = v; return n; }, mix = (from, to, k) => from * (to / from) ** k;
    const dist = k => { const n = c.createWaveShaper(), q = new Float32Array(1025); q.forEach((_, i) => q[i] = Math.tanh((i / 512 - 1) * k) / Math.tanh(k)); n.curve = q; n.oversample = '2x'; return n; };
    let peak = .001; for (const v of x) peak = Math.max(peak, Math.abs(v)); // искажениям нужен ровный уровень на входе
    const chain = [amp(1 / peak)];
    if (ed.tone) chain.push(filt('highshelf', 2200, ed.tone * 1.4), filt('lowshelf', 300, -ed.tone * .8), amp(ed.tone > 0 ? .5 : .8));
    if (ed.radio) { const k = ed.radio / 10; chain.push(filt('highpass', mix(60, 500, k)), filt('highpass', mix(60, 500, k)), dist(mix(.3, 3, k)), filt('lowpass', mix(14000, 2800, k)), filt('lowpass', mix(14000, 2800, k))); }
    if (ed.mega) { const k = ed.mega / 10; chain.push(filt('highpass', mix(60, 380, k)), filt('peaking', 1500, 9 * k), dist(mix(.3, 7, k)), filt('lowpass', mix(14000, 4000, k))); }
    const end = chain.reduce((q, n) => (q.connect(n), n), s); end.connect(c.destination);
    if (ed.hall) { const v = c.createConvolver(), ir = c.createBuffer(1, R, R), h = ir.getChannelData(0), z = noise(), l = filt('lowpass', 3500), m = amp(.055 * ed.hall); for (let i = 0; i < h.length; i++) h[i] = z() * Math.exp(-i / R * 5.5); v.buffer = ir; end.connect(v); v.connect(l); l.connect(m); m.connect(c.destination); }
    s.start(); x = (await c.startRendering()).getChannelData(0); if (laps > 1) x = x.slice(len * (laps - 1));
  }
  level(x, R);
  const r = new AudioBuffer({ length: x.length, sampleRate: R, numberOfChannels: 1 }); r.getChannelData(0).set(x); return r;
}
