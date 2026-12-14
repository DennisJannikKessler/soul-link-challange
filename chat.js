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
export function netSend(obj) { try { if (C && C.conn && C.conn.open) { C.conn.send(obj); return true; } } catch (e) { } return false; }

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
    if (m.voice) { if (m.b64) C.conn.send({ t: 'voice', id: m.id, ts: m.ts, dur: m.dur, mime: m.mime, data: b64ToBuf(m.b64) }); }
    else C.conn.send({ t: 'chat', id: m.id, text: m.text, ts: m.ts });
  }
}

function receive(d) {
  if (!d) return;
  C.lastSeen = Date.now(); if (d.t === 'ping') return;
  if (HANDLERS[d.t]) { emit(d.t, d); return; }
  if (d.t === 'ack') { const m = C.msgs.find((x) => x.id === d.id); if (m) { m.sent = true; store(); render(); } return; }
  if (d.t !== 'chat' && d.t !== 'voice') return;
  C.conn && C.conn.send({ t: 'ack', id: d.id });
  if (C.msgs.some((x) => x.id === d.id)) return;
  if (d.t === 'voice') {
    const buf = d.data instanceof ArrayBuffer ? d.data : d.data && d.data.buffer ? d.data.buffer.slice(d.data.byteOffset, d.data.byteOffset + d.data.byteLength) : null; if (!buf) return;
    C.msgs.push({ id: d.id, from: C.partner, voice: true, dur: +d.dur || 0, mime: String(d.mime || 'audio/mp4'), b64: bufToB64(buf), ts: Date.now() }); store();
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
function slug(s) { return s.toLowerCase().normalize('NFKD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'raum'; }
function connect(peerHost) {
  if (!window.Peer) { status('Chat-Baustein fehlt'); return; }
  const base = 'slc-' + slug(C.room) + '-', myId = base + slug(C.me), theirId = base + slug(C.partner);
  const opts = peerHost ? { host: peerHost.split(':')[0], port: +(peerHost.split(':')[1] || 9000), path: '/', secure: false } : {};
  const take = (conn) => {
    if (C.conn && C.conn !== conn && C.conn.open) try { C.conn.close(); } catch (e) { }
    C.conn = conn;
    conn.on('open', () => { C.lastSeen = Date.now(); status('verbunden ✓'); flush(); try { conn.send({ t: 'hello' }); } catch (e) { } emit('hello'); emit('online'); });
    conn.on('data', receive);
    conn.on('close', () => { if (C.conn === conn) { C.conn = null; status('getrennt, verbinde neu …'); emit('offline'); } });
    conn.on('error', () => { });
    if (conn.open) { status('verbunden ✓'); flush(); emit('hello'); emit('online'); }
  };
  const start = () => {
    status('verbinde …');
    const peer = new Peer(myId, opts); C.peer = peer;
    peer.on('open', () => status('Server ok, warte auf ' + C.partner + ' …'));
    peer.on('connection', take);
    peer.on('disconnected', () => { try { peer.reconnect(); } catch (e) { } });
    peer.on('error', (e) => {
      if (e.type === 'unavailable-id') { status(`„${C.me}“ ist im Raum schon belegt. Hat dein Partner auch „${C.me}“ gewählt? Neuer Versuch …`); peer.destroy(); setTimeout(start, 8000); }
      else if (e.type === 'peer-unavailable') { /* Partner noch nicht online */ }
      else status('Verbindungsproblem, neuer Versuch …');
    });
  };
  start();
  setInterval(() => { // Lebenszeichen: iOS meldet ein Schließen oft nicht, deshalb ping + Zeitlimit
    if (!C.conn || !C.conn.open) return;
    try { C.conn.send({ t: 'ping' }); } catch (e) { }
    if (C.lastSeen && Date.now() - C.lastSeen > 20000) { const c = C.conn; C.conn = null; try { c.close(); } catch (e) { } status('getrennt, verbinde neu …'); emit('offline'); }
  }, 5000);
  setInterval(() => { // regelmäßig versuchen, den Partner zu erreichen
    const p = C.peer; if (!p || p.destroyed || !p.open) return;
    if (!C.conn || !C.conn.open) take(p.connect(theirId, { reliable: true }));
  }, 4000);
  document.addEventListener('visibilitychange', () => { if (!document.hidden && C.peer && C.peer.disconnected) try { C.peer.reconnect(); } catch (e) { } });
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
