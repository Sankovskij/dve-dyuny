// Соединение напрямую (WebRTC): каждый гость связан с создателем игры. Публичный сервер PeerJS нужен только чтобы найти друг друга по коду.
import { Peer } from 'peerjs';

export const VERSION = 33, PREFIX = `dve-dyuny-v${VERSION}-`;
const ABC = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
export const cleanCode = s => s.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 5);
const newCode = () => Array.from(crypto.getRandomValues(new Uint8Array(5)), b => ABC[b % ABC.length]).join('');
const TIMEOUT = 9000;

class Link {
  constructor() { this.conn = this.fast = null; this.last = 0; this.ping = 0; this.relay = false; this.on = {}; }
  attach(conn) {
    this.conn = conn; this.last = performance.now();
    const take = raw => {
      if (this.conn !== conn) return;
      this.last = performance.now();
      let m; try { m = JSON.parse(raw); } catch { return; }
      if (!m || typeof m !== 'object') return;
      if (m.k === 'p') this.send({ k: 'q', t: m.t });
      else if (m.k === 'q') this.ping = Math.max(0, Math.round(performance.now() - m.t));
      else this.on.msg?.(m);
    };
    conn.on('data', take); this.fast = null;
    // Второй канал, для снимков: потерянный пакет не пересылается и не держит следующие. Не открылся — снимки идут по обычному
    try { const f = conn.peerConnection.createDataChannel('fast', { negotiated: true, id: 100, ordered: false, maxRetransmits: 0 }); f.onmessage = e => take(e.data); this.fast = f; } catch {}
    conn.on('close', () => this.drop(conn));
    conn.on('error', () => this.drop(conn));
  }
  drop(conn) { if (conn && this.conn === conn) { this.conn = null; try { conn.close(); } catch {} if (!this.closed) this.on.lost?.(); } }
  get open() { return !!this.conn?.open; }
  send(m) { if (this.open) try { this.conn.send(JSON.stringify(m)); } catch {} }
  // Снимки можно терять и пропускать: если канал забит, не копим очередь
  sendSoft(m) {
    if (!this.open) return;
    const f = this.fast?.readyState === 'open' ? this.fast : null;
    if (((f || this.conn.dataChannel)?.bufferedAmount || 0) > 32768) return;
    if (f) try { f.send(JSON.stringify(m)); } catch {} else this.send(m);
  }
  // Идёт ли связь через сервер-посредник: он выручает, когда напрямую не пускают, но с ним дольше и чаще теряется
  async route() {
    const pc = this.conn?.peerConnection; if (!pc?.getStats) return;
    try {
      const all = await pc.getStats(); let pair = null;
      all.forEach(s => { if (s.type === 'transport' && s.selectedCandidatePairId) pair = all.get(s.selectedCandidatePairId); });
      if (!pair) all.forEach(s => { if (s.type === 'candidate-pair' && s.nominated && s.state === 'succeeded') pair = s; });
      if (pair) this.relay = [pair.localCandidateId, pair.remoteCandidateId].some(i => all.get(i)?.candidateType === 'relay');
    } catch {}
  }
  beat() { // раз в секунду
    if (!this.conn) return;
    if (performance.now() - this.last > TIMEOUT) this.drop(this.conn);
    else { this.send({ k: 'p', t: performance.now() }); this.route(); }
  }
}

const explain = e => ({
  'peer-unavailable': 'Сессия с таким кодом не найдена. Проверьте код и что у создателя открыта игра.',
  'network': 'Нет связи с сервером знакомств. Проверьте интернет.',
  'server-error': 'Сервер знакомств сейчас не отвечает. Попробуйте через минуту.',
  'socket-error': 'Нет связи с сервером знакомств. Проверьте интернет.',
  'browser-incompatible': 'Этот браузер не поддерживает прямое соединение. Откройте игру в Chrome или Edge.',
}[e?.type] || 'Не удалось соединиться. Попробуйте ещё раз.');

// Создатель держит отдельный Link на каждого гостя. on.msg(link, сообщение), on.lost(link)
export class HostLink {
  constructor() { this.on = {}; this.links = new Set(); }
  get open() { return [...this.links].some(l => l.open); }
  get ping() { return Math.max(0, ...[...this.links].map(l => l.ping)); }
  beat() { for (const l of this.links) l.beat(); }
  add(c) {
    const l = new Link(); this.links.add(l); l.attach(c);
    l.on.msg = m => this.on.msg?.(l, m); l.on.lost = () => { this.links.delete(l); if (!this.closed) this.on.lost?.(l); };
  }
  // Отказать гостю: он успевает прочитать причину, потом связь закрывается
  refuse(l, why) { l.send({ k: 'full', why }); l.on.msg = null; setTimeout(() => l.drop(l.conn), 500); }
  open_() {
    return new Promise((ok, no) => {
      let tries = 0;
      const start = () => {
        const code = newCode(), peer = this.peer = new Peer(PREFIX + code);
        let ready = false;
        peer.on('open', () => { if (!ready) { ready = true; this.code = code; ok(code); } });
        peer.on('disconnected', () => { if (ready && !peer.destroyed) setTimeout(() => { if (!peer.destroyed && peer.disconnected) try { peer.reconnect(); } catch {} }, 2000); });
        peer.on('error', e => {
          if (ready || this.closed) return;
          peer.destroy();
          if (e.type === 'unavailable-id' && ++tries < 5) start(); else no(new Error(explain(e)));
        });
        peer.on('connection', c => {
          c.on('open', () => { if (this.links.size < 12) this.add(c); else c.close(); });
        });
      };
      start();
    });
  }
  close() { this.closed = true; this.peer?.destroy(); }
}

export class GuestLink extends Link {
  join(code) {
    this.code = code;
    return new Promise((ok, no) => {
      const peer = this.peer = new Peer();
      let done = false;
      const fail = m => { if (!done) { done = true; clearTimeout(tm); peer.destroy(); no(new Error(m)); } };
      const tm = setTimeout(() => fail('Не получилось установить прямое соединение за 25 секунд. Попробуйте ещё раз или смените сеть: VPN и рабочие сети часто мешают.'), 25000);
      peer.on('error', e => fail(explain(e)));
      peer.on('open', () => {
        const c = peer.connect(PREFIX + code, { serialization: 'raw', reliable: true });
        c.on('open', () => { if (done) return; done = true; clearTimeout(tm); this.attach(c); ok(); });
        c.on('error', e => fail(explain(e)));
      });
    });
  }
  close() { this.closed = true; this.peer?.destroy(); }
}
