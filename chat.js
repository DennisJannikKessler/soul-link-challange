// Chat zwischen den beiden Spielern (direkt Handy zu Handy über WebRTC/PeerJS).
// Beide geben im Startbildschirm denselben Raumcode ein. Kein KI-Bot, nur ihr zwei.
const $ = (s) => document.querySelector(s);
const QUICK = ['Pass auf!', 'Vorsicht!', 'Was soll ich machen?', 'Warte kurz', 'Schau mal!', 'Bin gleich da', 'Lass weiter', 'GG 💪'];
const esc = (t) => String(t).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
const hhmm = (ts) => new Date(ts).toLocaleTimeString('de-DE', { hour: '2-digit', minute: '2-digit' });

let C = null; // Zustand
// Allgemeine Datenverbindung für andere Teile der App (Teams, Tode ...)
const HANDLERS = {};
export function onNet(type, fn) { (HANDLERS[type] = HANDLERS[type] || []).push(fn); }
function emit(type, d) { for (const fn of HANDLERS[type] || []) { try { fn(d); } catch (e) { console.warn(e); } } }
export const isConnected = () => !!(C && C.conn && C.conn.open);
export function netSend(obj) {
  try {
    if (C && C.conn && C.conn.open) { C.conn.send(obj); return true; }
    if (C && C.conn && (obj.t === 'state' || obj.t === 'deadlist' || obj.t === 'round')) C.conn.send(obj); // Stand trotzdem auf dem Server ablegen
  } catch (e) { }
  return false;
}

export function initChat({ me, partner, room, demo, peerHost }) {
  if (C) return;
  const key = 'slc_chat_' + (room || 'solo');
  C = { me, partner, room, open: false, unread: 0, conn: null, peer: null, key, msgs: JSON.parse(localStorage.getItem(key) || '[]').slice(-200) };
  $('#chatTitle').textContent = 'Chat mit ' + partner;
  $('#chatQuick').innerHTML = QUICK.map((q) => `<button type="button">${esc(q)}</button>`).join('');
  $('#chatQuick').onclick = (e) => { if (e.target.tagName === 'BUTTON') send(e.target.textContent); };
  $('#chatList').onclick = (e) => { const b = e.target.closest('.play'); if (b) play(+b.dataset.i, b); };
  $('#chatIn').oninput = () => { const t = !!$('#chatIn').value.trim(); $('#chatSend').classList.toggle('hidden', !t); $('#chatMic').classList.toggle('hidden', t); };
  bindMic();
  $('#chatForm').onsubmit = (e) => { e.preventDefault(); const v = $('#chatIn').value.trim(); if (v) { send(v); $('#chatIn').value = ''; $('#chatIn').oninput(); } };
  $('#bChat').onclick = () => (C.open ? close() : open());
  $('#chatClose').onclick = close;
  $('#chatPeek').onclick = () => { $('#chatPeek').classList.add('hidden'); open(); };
  if (demo) { demoFill(); return; }
  if (!room) { status('Nur im Zweispieler (Startbildschirm: Zweispieler + Raumcode)'); render(); return; }
  connect(peerHost);
  render();
}

function status(t) { $('#chatStat').textContent = t; }
function store() {
  const keep = C.msgs.slice(-200); let n = 0; // nur die letzten 15 Sprachnachrichten behalten den Ton
  for (let i = keep.length - 1; i >= 0; i--) if (keep[i].b64 && ++n > 15) delete keep[i].b64;
  try { localStorage.setItem(C.key, JSON.stringify(keep)); } catch (e) { for (const m of keep) if (m.b64 && m.sent !== false) { delete m.b64; break; } try { localStorage.setItem(C.key, JSON.stringify(keep)); } catch (e2) { } }
}
const fmt = (s) => `${Math.floor(s / 60)}:${String(Math.round(s % 60)).padStart(2, '0')}`;

function render() {
  const L = $('#chatList');
  L.innerHTML = C.msgs.length ? C.msgs.map((m, i) => `<div class="m ${m.from === C.me ? 'me' : 'them'}${m.sent === false ? ' pending' : ''}">${m.voice ? (m.b64 ? `<button type="button" class="play" data-i="${i}"><b>▶</b><span class="wave"></span>${fmt(m.dur)}</button>` : '🎤 Sprachnachricht (abgelaufen)') : esc(m.text)}<time>${hhmm(m.ts)}</time></div>`).join('')
    : `<div class="empty">Noch keine Nachrichten.<br>Schreib ${esc(C.partner)} was, z. B. „Pass auf!“</div>`;
  L.scrollTop = L.scrollHeight;
  const b = $('#chatBadge'); b.textContent = C.unread > 9 ? '9+' : C.unread; b.classList.toggle('hidden', !C.unread);
  $('#bChat').classList.toggle('unread', C.unread > 0);
}

function open() { C.open = true; C.unread = 0; $('#chat').classList.remove('hidden'); $('#chatPeek').classList.add('hidden'); render(); }
function close() { C.open = false; $('#chat').classList.add('hidden'); $('#chatIn').blur(); render(); }

function send(text) {
  const m = { id: Date.now().toString(36) + Math.random().toString(36).slice(2, 6), from: C.me, text: text.slice(0, 300), ts: Date.now(), sent: false };
  C.msgs.push(m); store(); flush(); render();
}
function flush() { // nicht gesendete Nachrichten nachschicken, sobald verbunden
  if (!C.conn || !C.conn.open) return;
  for (const m of C.msgs) if (m.from === C.me && m.sent === false) {
    if (m.voice) { if (m.b64) C.conn.send({ t: 'voice', id: m.id, ts: m.ts, dur: m.dur, mime: m.mime, b64: m.b64 }); }
    else C.conn.send({ t: 'chat', id: m.id, text: m.text, ts: m.ts });
  }
}

function receive(d) {
  if (!d) return;
  if (d.t === 'ping') return;
  if (HANDLERS[d.t]) { emit(d.t, d); return; }
  if (d.t === 'ack') { const m = C.msgs.find((x) => x.id === d.id); if (m) { m.sent = true; store(); render(); } return; }
  if (d.t !== 'chat' && d.t !== 'voice') return;
  C.conn && C.conn.send({ t: 'ack', id: d.id });
  if (C.msgs.some((x) => x.id === d.id)) return;
  if (d.t === 'voice') {
    if (typeof d.b64 !== 'string' || d.b64.length > 3e6) return;
    C.msgs.push({ id: d.id, from: C.partner, voice: true, dur: +d.dur || 0, mime: String(d.mime || 'audio/mp4'), b64: d.b64, ts: Date.now() }); store();
    alertNew('🎤 Sprachnachricht (' + fmt(+d.dur || 0) + ')'); return;
  }
  C.msgs.push({ id: d.id, from: C.partner, text: String(d.text).slice(0, 300), ts: Date.now() }); store();
  alertNew(d.text);
}

function alertNew(text) {
  if (!C.open) {
    C.unread++;
    const p = $('#chatPeek'); p.innerHTML = `<small>${esc(C.partner)}</small>${esc(text)}`; p.classList.remove('hidden');
    clearTimeout(alertNew.t); alertNew.t = setTimeout(() => p.classList.add('hidden'), 5000);
  }
  const b = $('#bChat'); b.classList.remove('shake'); void b.offsetWidth; b.classList.add('shake');
  navigator.vibrate && navigator.vibrate([80, 60, 80]);
  beep();
  render();
}

// ---------- Sprachnachrichten (gedrückt halten wie bei WhatsApp) ----------
function bufToB64(buf) { const u = new Uint8Array(buf); let s = ''; for (let i = 0; i < u.length; i += 0x8000) s += String.fromCharCode.apply(null, u.subarray(i, i + 0x8000)); return btoa(s); }
function b64ToBuf(b) { const s = atob(b), u = new Uint8Array(s.length); for (let i = 0; i < s.length; i++) u[i] = s.charCodeAt(i); return u.buffer; }
let REC = null, stream = null, playing = null;
function pickMime() { for (const t of ['audio/mp4', 'audio/webm;codecs=opus', 'audio/webm', 'audio/ogg']) if (window.MediaRecorder && MediaRecorder.isTypeSupported && MediaRecorder.isTypeSupported(t)) return t; return ''; }
function bindMic() {
  const btn = $('#chatMic'), bar = $('#recBar');
  const stopUi = () => { btn.classList.remove('rec', 'cancel'); bar.classList.add('hidden'); bar.classList.remove('cancel'); };
  btn.addEventListener('pointerdown', async (e) => {
    e.preventDefault(); if (REC) return;
    if (!navigator.mediaDevices || !window.MediaRecorder) { alertText('Sprachnachrichten gehen auf diesem Gerät nicht'); return; }
    btn.setPointerCapture(e.pointerId);
    const r = REC = { x: e.clientX, y: e.clientY, cancel: false, up: false, chunks: [], t0: 0 };
    try { stream = stream && stream.active ? stream : await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true } }); }
    catch (err) { REC = null; stopUi(); alertText('Mikrofon nicht erlaubt. In den Einstellungen für diese Seite das Mikrofon freigeben.'); return; }
    if (r.up) { REC = null; stopUi(); alertText('Zum Aufnehmen den Knopf gedrückt halten'); return; } // nur kurz getippt (z. B. Erlaubnis-Abfrage)
    const mime = pickMime();
    const mr = r.mr = new MediaRecorder(stream, mime ? { mimeType: mime, audioBitsPerSecond: 32000 } : undefined);
    mr.ondataavailable = (ev) => ev.data && ev.data.size && r.chunks.push(ev.data);
    mr.onstop = async () => {
      const dur = (Date.now() - r.t0) / 1000; REC = null; stopUi(); clearInterval(r.iv);
      if (r.cancel) { alertText('Abgebrochen'); return; }
      if (dur < 0.6) { alertText('Zu kurz, Knopf länger gedrückt halten'); return; }
      const blob = new Blob(r.chunks, { type: mr.mimeType || mime || 'audio/mp4' });
      const m = { id: Date.now().toString(36) + Math.random().toString(36).slice(2, 6), from: C.me, voice: true, dur: Math.round(dur * 10) / 10, mime: blob.type, b64: bufToB64(await blob.arrayBuffer()), ts: Date.now(), sent: false };
      C.msgs.push(m); store(); flush(); render();
    };
    r.t0 = Date.now(); mr.start(250);
    btn.classList.add('rec'); bar.classList.remove('hidden'); $('#recTime').textContent = '0:00';
    r.iv = setInterval(() => { const s = (Date.now() - r.t0) / 1000; $('#recTime').textContent = fmt(s); if (s >= 60) end(); }, 200);
  });
  const end = () => { const r = REC; if (!r) return; r.up = true; if (r.mr && r.mr.state === 'recording') r.mr.stop(); };
  btn.addEventListener('pointermove', (e) => { const r = REC; if (!r || !r.mr) return; r.cancel = Math.hypot(e.clientX - r.x, e.clientY - r.y) > 70; btn.classList.toggle('cancel', r.cancel); bar.classList.toggle('cancel', r.cancel); });
  btn.addEventListener('pointerup', end); btn.addEventListener('pointercancel', () => { if (REC) REC.cancel = true; end(); });
  btn.addEventListener('contextmenu', (e) => e.preventDefault());
}
function alertText(t) { status(t); clearTimeout(alertText.t); alertText.t = setTimeout(() => status(C.conn && C.conn.open ? 'verbunden ✓' : C.room ? 'warte auf ' + C.partner + ' …' : ''), 2500); }
function play(i, btn) {
  const m = C.msgs[i]; if (!m || !m.b64) return;
  if (playing) { playing.a.pause(); URL.revokeObjectURL(playing.u); const was = playing.i; playing.b.classList.remove('on'); playing.b.querySelector('b').textContent = '▶'; playing = null; if (was === i) return; }
  const u = URL.createObjectURL(new Blob([b64ToBuf(m.b64)], { type: m.mime })), a = new Audio(u);
  playing = { a, u, i, b: btn }; btn.classList.add('on'); btn.querySelector('b').textContent = '❚❚';
  a.onended = () => { if (playing && playing.a === a) { btn.classList.remove('on'); btn.querySelector('b').textContent = '▶'; URL.revokeObjectURL(u); playing = null; } };
  a.play().catch(() => alertText('Abspielen ging nicht'));
}

let actx = null;
function beep() {
  try {
    actx = actx || new (window.AudioContext || window.webkitAudioContext)();
    const o = actx.createOscillator(), g = actx.createGain(); o.type = 'square'; o.connect(g); g.connect(actx.destination);
    const t = actx.currentTime; o.frequency.setValueAtTime(880, t); o.frequency.setValueAtTime(1320, t + 0.08);
    g.gain.setValueAtTime(0.06, t); g.gain.exponentialRampToValueAtTime(0.001, t + 0.22); o.start(t); o.stop(t + 0.23);
  } catch (e) { }
}

// ---------- Verbindung ----------
// Über einen öffentlichen MQTT-Vermittlungsserver (WebSocket, klappt auch im Mobilfunk/5G).
// Alles wird mit einem Schlüssel aus dem Raumcode verschlüsselt (AES-GCM), der Server sieht nur Datensalat.
// Alle Server gleichzeitig: Nachrichten gehen über jeden verbundenen Server, doppelte werden aussortiert.
// So treffen sich beide Handys, auch wenn ein Server im Netz des einen gesperrt ist.
const BROKERS = [
  { url: 'wss://broker.hivemq.com:8884/mqtt' },
  { url: 'wss://broker.emqx.io:8084/mqtt' },
  { url: 'wss://public.cloud.shiftr.io', username: 'public', password: 'public' }, // Port 443
  { url: 'wss://test.mosquitto.org:8081/mqtt' },
];
function slug(s) { return s.toLowerCase().normalize('NFKD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'raum'; }
async function roomCrypto(room) {
  const enc = new TextEncoder(), raw = enc.encode('slc-raum:' + slug(room));
  const topicHash = new Uint8Array(await crypto.subtle.digest('SHA-256', raw));
  const topic = 'slc-app/' + [...topicHash.slice(0, 12)].map((x) => x.toString(16).padStart(2, '0')).join('');
  const base = await crypto.subtle.importKey('raw', raw, 'PBKDF2', false, ['deriveKey']);
  const key = await crypto.subtle.deriveKey({ name: 'PBKDF2', salt: enc.encode('soul-link-challenge'), iterations: 100000, hash: 'SHA-256' }, base, { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']);
  return { topic, key };
}
async function seal(key, obj) {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const ct = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, key, new TextEncoder().encode(JSON.stringify(obj))));
  const out = new Uint8Array(12 + ct.length); out.set(iv); out.set(ct, 12); return out;
}
async function open_(key, buf) {
  const u = new Uint8Array(buf); const pt = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: u.slice(0, 12) }, key, u.slice(12));
  return JSON.parse(new TextDecoder().decode(pt));
}
async function connect(brokerOverride) {
  if (!window.mqtt) { status('Verbindungs-Baustein fehlt'); return; }
  status('verbinde …');
  let topic, key;
  try { ({ topic, key } = await roomCrypto(C.room)); } catch (e) { status('Fehler Verschlüsselung: ' + e.message); return; }
  const me = slug(C.me), rtopic = topic + '/r/' + me; // r = zuletzt bekannter Stand (bleibt auf dem Server liegen)
  const servers = brokerOverride ? [{ url: brokerOverride }] : BROKERS;
  const seen = new Set(), seenQ = [];
  const clients = servers.map(() => null);
  const upCount = () => clients.filter((c) => c && c.connected).length;
  const serverStatus = () => { const n = upCount(); return n ? `Server ok (${n}/${servers.length})` : 'verbinde …'; };
  const conn = C.conn = {
    open: false,
    send: (obj) => {
      const retain = obj.t === 'state' || obj.t === 'deadlist' || obj.t === 'round';
      seal(key, { ...obj, _from: me, _id: Math.random().toString(36).slice(2, 10), _ts: Date.now() }).then((b) => {
        let n = 0;
        for (const c of clients) if (c && c.connected) {
          if (obj.t === 'frame') { if (n++ < 2) c.publish(topic, b, { qos: 0 }); continue; } // Livebild: nur über 2 Server, darf verloren gehen
          c.publish(topic, b, { qos: 1 }); if (retain) c.publish(rtopic + '/' + obj.t, b, { qos: 1, retain: true });
        }
      }).catch(() => { });
    },
  };
  const goOnline = () => { if (conn.open) return; conn.open = true; status('verbunden ✓'); flush(); emit('hello'); emit('online'); };
  const goOffline = () => { if (!conn.open) return; conn.open = false; status(serverStatus() + ', warte auf ' + C.partner + ' …'); emit('offline'); };
  const start = (i) => {
    if (clients[i] && !clients[i]._retry) return;
    const srv = servers[i], clientId = 'slc-' + me + '-' + Math.random().toString(36).slice(2, 8);
    let c; try { c = window.mqtt.connect(srv.url, { clientId, clean: true, keepalive: 30, reconnectPeriod: 0, connectTimeout: 8000, username: srv.username, password: srv.password }); } catch (e) { setTimeout(() => start(i), 15000); return; }
    clients[i] = c;
    const retry = () => { if (c._retry) return; c._retry = true; try { c.end(true); } catch (e) { } if (clients[i] === c) clients[i] = null; if (!conn.open) status(serverStatus()); setTimeout(() => start(i), 5000 + Math.random() * 3000); };
    const wd = setTimeout(() => { if (!c.connected) retry(); }, 12000); // falls gar nichts zurückkommt
    c.on('connect', () => {
      clearTimeout(wd);
      if (!conn.open) status(serverStatus() + ', warte auf ' + C.partner + ' …');
      setTimeout(() => emit('server'), 300);
      c.subscribe([topic, topic + '/r/#'], { qos: 1 });
      seal(key, { t: 'hello', _from: me, _id: Math.random().toString(36).slice(2, 10), _ts: Date.now() }).then((b) => c.publish(topic, b, { qos: 1 }));
    });
    c.on('message', async (t, payload, packet) => {
      let d; try { d = await open_(key, payload); } catch (e) { return; } // fremde/kaputte Nachricht
      if (!d || d._from === me) return;
      if (d._id) { if (seen.has(d._id)) return; seen.add(d._id); seenQ.push(d._id); if (seenQ.length > 500) seen.delete(seenQ.shift()); }
      if (packet && packet.retain) { d._old = true; receive(d); return; } // gespeicherter Stand, Partner muss nicht online sein
      C.lastSeen = Date.now();
      const wasOpen = conn.open; goOnline();
      if (d.t === 'hello' && wasOpen) { emit('hello'); }
      if (d.t === 'hello') { conn.send({ t: 'ping' }); return; }
      receive(d);
    });
    c.on('error', retry); c.on('close', retry); c.on('offline', retry);
  };
  servers.forEach((_, i) => start(i));
  setInterval(() => { // Lebenszeichen alle 5 s, nach 20 s Stille gilt der Partner als offline
    if (upCount()) conn.send({ t: 'ping' });
    if (conn.open && Date.now() - (C.lastSeen || 0) > 20000) goOffline();
  }, 5000);
  // iPhone legt die Verbindung im Hintergrund still (z. B. beim Wechsel in eine andere App) und merkt es oft nicht.
  // Deshalb beim Zurückkommen immer frisch verbinden und sich neu melden.
  const fresh = () => { clients.forEach((c, i) => { if (c) { c._retry = true; try { c.end(true); } catch (e) { } clients[i] = null; } start(i); }); };
  document.addEventListener('visibilitychange', () => { if (!document.hidden) fresh(); });
  addEventListener('pageshow', (e) => { if (e.persisted) fresh(); });
  addEventListener('online', fresh);
}

// ---------- Demo für Vorschaubilder ----------
function demoFill() {
  const now = Date.now();
  C.msgs = [
    { id: 'a', from: C.partner, text: 'Bin gleich bei Erika', ts: now - 300000 },
    { id: 'b', from: C.me, text: 'Warte kurz, ich heil noch', ts: now - 240000, sent: true },
    { id: 'c', from: C.partner, text: 'Pass auf, Route 4 hat Kleinstein mit Geofissur!', ts: now - 60000 },
  ];
  status('verbunden ✓');
  const q = new URLSearchParams(location.search);
  if (q.has('chat')) open(); else { C.unread = 1; render(); alertNew('Pass auf, Route 4 hat Kleinstein mit Geofissur!'); C.unread = 1; render(); }
}
