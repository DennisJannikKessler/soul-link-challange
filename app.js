// Soul-Link-Challenge App (Einzelspieler-Basis). Emulator: mGBA (wasm).
import { initChat, onNet, isConnected, netSend } from './chat.js?v=34';
import { STORY } from './story.js?v=34';
import { startRec, stopRec, isRecording } from './rec.js?v=34';
import { initSoul, shareState, checkDeaths, partnerState, isDeadMet, pendingDeath, fightDone, graveyard, metName, pairKey } from './soul.js?v=34';
const $ = (s) => document.querySelector(s);
const qs = new URLSearchParams(location.search);
const DEMO = qs.has('demo');

const GAMES = {
  fr: { name: 'Feuerrot', gen: 1, sys: 'gba', file: 'fr.gba', maps: 'data/fr_maps.json', syms: 'data/fr_syms.json', tab: 'Gen 1 – Feuerrot' },
  ss: { name: 'SoulSilver (Johto)', gen: 2, sys: 'nds', file: 'ss.nds', tab: 'Gen 2 – HeartGold/SoulSilver (Johto)' },
  em: { name: 'Smaragd', gen: 3, sys: 'gba', file: 'em.gba', maps: 'data/em_maps.json', syms: 'data/em_syms.json', tab: 'Gen 3 – Smaragd (Hoenn)' },
  // Eigene Einzel-Challenge (Smaragd-Basis, Regeln stecken im Spiel): bewusst ohne syms/maps, damit die App hier nie in den Spiel-RAM schaut oder schreibt
  ez: { name: 'Einzel-Challenge', sys: 'gba', file: 'ez.gba' },
};
const ORDER = ['fr', 'ss', 'em'];
const SKINS = { lila: '#3b2fc9', rot: '#c0262d', tuerkis: '#159a9c', schwarz: '#26262c', silber: '#a9adb8' };
const TYPE_COL = ['#a8a878', '#c03028', '#a890f0', '#a040a0', '#e0c068', '#b8a038', '#a8b820', '#705898', '#b8b8d0', '#68a090', '#f08030', '#6890f0', '#78c850', '#f8d030', '#f85888', '#98d8d8', '#7038f8', '#705848'];

// ---------- Einstellungen ----------
const S = Object.assign({ room: '', speed: 2.5, players: '1', challenge: '1', mode: 'soft', me: 'Dennis', skin: 'lila', game: 'fr' }, JSON.parse(localStorage.getItem('slc') || '{}'));
const saveS = () => localStorage.setItem('slc', JSON.stringify(S));
document.body.dataset.skin = S.skin;
const isEz = () => S.game === 'ez';
// Zweispieler gibt es nur in der Soul-Link-Challenge; die Einstellung bleibt gemerkt, während die Einzel-Challenge gewählt ist
const isTwo = () => S.players === '2' && !isEz();

// ---------- IndexedDB (ROMs + Spielstand-Kopien) ----------
const idb = new Promise((res, rej) => {
  const r = indexedDB.open('slc', 1);
  r.onupgradeneeded = () => { r.result.createObjectStore('roms'); r.result.createObjectStore('backup'); };
  r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error);
});
async function dbGet(store, key) { const db = await idb; return new Promise((res) => { const q = db.transaction(store).objectStore(store).get(key); q.onsuccess = () => res(q.result); q.onerror = () => res(null); }); }
async function dbPut(store, key, val) { const db = await idb; return new Promise((res) => { const t = db.transaction(store, 'readwrite'); t.objectStore(store).put(val, key); t.oncomplete = () => res(true); t.onerror = () => res(false); }); }

// ---------- Daten ----------
let DEX = null, RULES = null, MAPS = {}, SYMS = {};
async function loadData() {
  DEX = await (await fetch('data/gen3dex.json')).json();
  RULES = parseRules(await (await fetch('data/c1.txt')).text());
  for (const g of ORDER) {
    if (GAMES[g].maps) try { MAPS[g] = await (await fetch(GAMES[g].maps)).json(); } catch (e) { MAPS[g] = {}; }
    if (GAMES[g].syms) try { SYMS[g] = await (await fetch(GAMES[g].syms)).json(); } catch (e) { }
  }
}
function parseRules(txt) {
  const tabs = []; let tab = null, sec = null;
  for (const line of txt.split('\n')) {
    if (line.startsWith('# ')) { tab = { title: line.slice(2).trim(), secs: [] }; tabs.push(tab); sec = null; }
    else if (line.startsWith('## ')) { sec = { title: line.slice(3).trim(), lines: [] }; tab.secs.push(sec); }
    else if (line.trim() && tab) { if (!sec) { sec = { title: '', lines: [] }; tab.secs.push(sec); } sec.lines.push(line.trim()); }
  }
  return tabs;
}

// ---------- Sprites (Atlas 20 Spalten, je 64x128 = 2 Frames) ----------
function sprPos(nat, f) { const j = nat - 1; return `${(j % 20) / 19 * 100}% ${((Math.floor(j / 20) * 2 + f) / 39) * 100}%`; }
function sprStyle(nat) { return `background-image:url(spr/atlas.png);background-size:2000% 4000%;background-position:${sprPos(nat, 0)};`; }
let animFrame = 0;
setInterval(() => { animFrame ^= 1; document.querySelectorAll('[data-nat]').forEach((el) => { el.style.backgroundPosition = sprPos(+el.dataset.nat, animFrame); }); }, 450);
function monEl(m, idx) {
  if (!m) return '<div class="mon"></div>';
  const d = DEX.dex[m.species]; if (!d) return '<div class="mon"></div>';
  const hp = m.maxhp ? Math.round(100 * m.hp / m.maxhp) : 100;
  const dead = isDeadMet(pairKey(m)) || (idx !== undefined && !String(idx).startsWith('p') && unpaired(m));
  return `<div class="mon${m.hp === 0 || dead ? ' dead' : ''}${dead ? ' rip' : ''}${m.special ? ' sp' : ''}" data-nat="${d.d}" data-idx="${idx}" style="${sprStyle(d.d, 28)}"><div class="hp"><i style="width:${hp}%"></i></div></div>`;
}

// ---------- Startbildschirm ----------
function initStart() {
  document.querySelectorAll('.seg').forEach((seg) => {
    const key = seg.dataset.key;
    seg.querySelectorAll('button').forEach((b) => {
      b.classList.toggle('on', b.dataset.v === S[key]);
      b.onclick = () => { S[key] = b.dataset.v; saveS(); seg.querySelectorAll('button').forEach((x) => x.classList.toggle('on', x === b)); renderStart(); };
    });
  });
  $('#skins').innerHTML = Object.entries(SKINS).map(([k, c]) => `<button data-s="${k}" style="background:${c}" class="${k === S.skin ? 'on' : ''}" aria-label="${k}"></button>`).join('');
  $('#skins').onclick = (e) => { const k = e.target.dataset.s; if (!k) return; S.skin = k; saveS(); document.body.dataset.skin = k; $('#skins').querySelectorAll('button').forEach((b) => b.classList.toggle('on', b.dataset.s === k)); };
  $('#starters').innerHTML = [1, 4, 7].map((n) => `<div data-nat="${n}" style="width:80px;height:80px;${sprStyle(n, 80)}"></div>`).join('');
  $('#play').onclick = startGame;
  $('#newgame').onclick = newGame;
  if (S.legacyRoom === undefined) { S.legacyRoom = S.room || ''; if (S.room) rememberRoom(); saveS(); }
  $('#room').value = S.room || '';
  $('#room').oninput = () => { S.room = $('#room').value.trim(); saveS(); renderStart(); };
  $('#room').onchange = () => { if (S.rooms && S.rooms[S.room]) { S.me = S.rooms[S.room].me || S.me; saveS(); location.reload(); } };
  $('#roomList').onclick = (e) => { const r = e.target.dataset.r; if (r === undefined) return; S.room = r; S.me = (S.rooms[r] || {}).me || S.me; saveS(); location.reload(); };
  $('#nameMe').oninput = () => { if (!S.room) return; rememberRoom(); S.rooms[S.room].myName = $('#nameMe').value.trim(); saveS(); };
  $('#nameP').oninput = () => { if (!S.room) return; rememberRoom(); S.rooms[S.room].partnerName = $('#nameP').value.trim(); saveS(); };
  $('#newRoom').onclick = () => {
    const who = (prompt('Mit wem willst du spielen? (Name)') || '').trim(); if (!who) return;
    S.room = roomSlug(who) + '-' + Math.random().toString(36).slice(2, 6); S.players = '2'; S.rooms = S.rooms || {};
    S.rooms[S.room] = { me: S.me, myName: S.rooms[S.legacyRoom]?.myName || S.me, partnerName: who, used: Date.now() }; saveS(); location.reload();
  };
  $('#invite').onclick = async () => {
    if (!S.room) { toast('Erst einen Raumcode eingeben oder „Neuer Raum“ tippen'); return; }
    rememberRoom();
    const u = new URL(location.pathname, location.origin);
    u.search = new URLSearchParams({ join: S.room, role: roleOther(), from: myName(), to: partnerName() }).toString();
    const text = `Spiel mit mir die Soul-Link-Challenge! Link öffnen, Feuerrot-Datei laden, Weiterspielen: ${u}`;
    try { if (navigator.share) { await navigator.share({ title: 'Soul-Link-Challenge', text, url: u.toString() }); return; } } catch (e) { if (e && e.name === 'AbortError') return; }
    try { await navigator.clipboard.writeText(u.toString()); toast('Link kopiert, schick ihn per WhatsApp', 3000); } catch (e) { prompt('Link kopieren:', u.toString()); }
  };
  renderStart();
}
async function renderStart() {
  document.body.classList.toggle('ez', isEz());
  $('#title').innerHTML = isEz() ? '<span>EINZEL</span>CHALLENGE' : '<span>SOUL-LINK</span>CHALLENGE';
  const rows = [];
  for (const g of isEz() ? ['ez'] : ORDER) {
    const has = await dbGet('roms', g);
    const nds = GAMES[g].sys === 'nds';
    rows.push(`<div class="rom ${has ? 'ok' : ''}"><b>${GAMES[g].gen ? `Gen ${GAMES[g].gen}: ` : ''}${GAMES[g].name}<small>${has ? 'Spieldatei geladen' : nds ? 'DS-Spiel, kommt mit dem DS-Emulator' : 'Spieldatei fehlt'}</small></b><button data-g="${g}">${has ? 'Ändern' : 'Laden'}</button></div>`);
  }
  $('#roms').innerHTML = rows.join('');
  $('#roms').onclick = (e) => { const g = e.target.dataset.g; if (!g) return; pickFile('.gba,.nds,.zip', async (f) => { await dbPut('roms', g, new Uint8Array(await f.arrayBuffer())); toast(`${GAMES[g].name} gespeichert`); renderStart(); }); };
  $('#roomOpt').classList.toggle('hidden', !isTwo());
  if (isTwo() && S.rooms && S.rooms[S.room] && S.rooms[S.room].me !== S.me) { S.rooms[S.room].me = S.me; saveS(); }
  { const rs = Object.entries(S.rooms || {}).sort((a, b) => (b[1].used || 0) - (a[1].used || 0));
    $('#roomList').innerHTML = rs.map(([r, x]) => `<button data-r="${esc(r)}" class="${r === S.room ? 'on' : ''}">${esc(x.partnerName || (x.me === 'Dennis' ? 'Justin' : 'Dennis'))}<small>${esc(r)}</small></button>`).join('');
    $('#nameMe').value = roomInfo().myName || ''; $('#nameMe').placeholder = S.me; $('#nameP').value = roomInfo().partnerName || ''; $('#nameP').placeholder = roleOther(); }
  { const g = S.game in GAMES ? S.game : 'fr', t = snapText(g); $('#resumeInfo').innerHTML = t || (isEz() ? 'Noch kein Sicherungspunkt. Weiterspielen startet das Spiel von vorn bzw. beim letzten Speichern im Spiel.' : 'Noch kein Sicherungspunkt in diesem Modus. Weiterspielen startet das Spiel von vorn bzw. beim letzten Speichern im Spiel.'); $('#resumeInfo').classList.remove('hidden'); }
  $('#newgame').textContent = isTwo() ? 'Neues Spiel (nur Zweispieler, Raum ' + (S.room || '–') + ')' : 'Neues Spiel (nur Einzelspieler)';
  $('#starthint').textContent = isTwo() ? 'Zweispieler: eigener Spielstand, getrennt vom Einzelspieler. Beim ersten Mal startet ein neues Spiel.' : 'Einzelspieler: eigener Spielstand, Challenge allein, Regeln wie Nuzlocke ohne Paare.';
  if (isEz()) { $('#newgame').textContent = 'Neues Spiel (nur Einzel-Challenge)'; $('#starthint').textContent = 'Eigener Spielstand, getrennt von der Soul-Link-Challenge. Die Regeln stecken fest im Spiel.'; }
}
// iOS kennt .gba/.nds/.sav nicht und graut sie bei einem Filter aus -> kein Filter, Endung selbst prüfen
function pickFile(accept, cb) {
  const f = $('#file'); f.removeAttribute('accept'); f.value = '';
  const ok = accept.split(',').map((x) => x.trim().toLowerCase());
  f.onchange = () => { const x = f.files[0]; if (!x) return; const ext = '.' + x.name.split('.').pop().toLowerCase(); if (!ok.includes(ext)) { toast('Falsche Datei: bitte ' + ok.join(', ') + ' wählen', 3500); return; } cb(x); };
  f.click();
}
function toast(t, ms = 2200) { const el = $('#toast'); el.textContent = t; el.classList.remove('hidden'); clearTimeout(toast.t); toast.t = setTimeout(() => el.classList.add('hidden'), ms); }

// ---------- Emulator ----------
let EMU = null, running = null;
async function ensureEmu() {
  if (EMU) return EMU;
  if (!self.crossOriginIsolated) {
    // einmal automatisch neu laden (Service Worker übernimmt dann), erst danach Fehlermeldung
    if (!sessionStorage.getItem('slc_iso_retry')) { sessionStorage.setItem('slc_iso_retry', '1'); location.replace(location.pathname + '?play'); await new Promise(() => { }); }
    throw new Error('Spiel konnte nicht starten. Bitte App schließen und neu öffnen.');
  }
  sessionStorage.removeItem('slc_iso_retry');
  const mGBA = (await import('./mgba.wrapper.js')).default;
  EMU = await mGBA({ canvas: $('#canvas') }); window.EMU = EMU;
  await EMU.FSInit();
  try { EMU.toggleInput(false); } catch (e) { }
  return EMU;
}
// Spielstand nur des gewählten Modus löschen (Spiel-Speicher, Schnappschüsse, Friedhof, Solo-Zeit)
// Zweispieler: jeder Raum hat seinen eigenen Spielstand. Der erste Raum (mit Justin) behält den alten Dateinamen.
const roomSlug = (r) => String(r || '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 24);
const saveBase = (g) => GAMES[g].file.replace(/\.[^.]+$/, '') + (isTwo() ? '_zwei' + (S.room && S.room !== S.legacyRoom ? '_' + roomSlug(S.room) : '') : '_einzel');
const roleOther = () => (S.me === 'Dennis' ? 'Justin' : 'Dennis');
const roomInfo = () => (S.rooms && S.rooms[S.room]) || {};
const myName = () => (isTwo() && roomInfo().myName) || S.me;
const partnerName = () => (isTwo() && roomInfo().partnerName) || roleOther();
function rememberRoom() { if (!S.room) return; S.rooms = S.rooms || {}; S.rooms[S.room] = { ...roomInfo(), me: S.me, used: Date.now() }; saveS(); }
// Spielrunde im Zweispieler: "Neues Spiel" bei einem setzt beide zurück (auch wenn der andere gerade offline ist)
const roundKey = (g) => `slc_round_${g}_${S.room}`;
const getRound = (g) => +localStorage.getItem(roundKey(g)) || 1;
async function wipeMode(g) {
  const emu = await ensureEmu(), base = saveBase(g), paths = emu.filePaths(); let n = 0;
  const dirs = new Set(Object.values(paths).filter((x) => typeof x === 'string' && x.startsWith('/')));
  for (const dir of dirs) { let list = []; try { list = emu.FS.readdir(dir); } catch (e) { continue; } for (const f of list) if (f.startsWith(base + '.') || f.startsWith(base + '_')) { try { emu.FS.unlink(dir + '/' + f); n++; } catch (e) { } } }
  await emu.FSSync();
  const mk = isTwo() ? 'zwei_' + S.room : 'einzel';
  for (const k of [`slc_dead_${g}_${mk}`, `slc_pstate_${g}_${mk}`, seedKey(g), snapKey(g, 'resume'), snapKey(g, 'quick'), `slc_routes_${base}`]) localStorage.removeItem(k);
  if (isTwo()) localStorage.removeItem('slc_solo_' + S.room);
  return n;
}
async function newGame() {
  const g = S.game in GAMES ? S.game : 'fr', two = isTwo(), modeTxt = two ? 'Zweispieler' : 'Einzelspieler';
  if (!confirm(isEz() ? 'Neues Spiel in der Einzel-Challenge?\n\nDein laufender Versuch wird gelöscht. Die Soul-Link-Challenge bleibt unverändert.' : two ? `Neues Spiel im Zweispieler (Raum ${S.room})?\n\nEuer Zweispieler-Spielstand von ${GAMES[g].name} wird bei BEIDEN gelöscht, auch bei ${partnerName()}, sobald dessen Handy verbunden ist. Einzelspieler bleibt unverändert.` : `Neues Spiel im ${modeTxt}?\n\nDer ${modeTxt}-Spielstand von ${GAMES[g].name} wird gelöscht. Der andere Modus bleibt unverändert.`)) return;
  try {
    const n = await wipeMode(g);
    if (two) { localStorage.setItem(roundKey(g), String(Date.now())); localStorage.setItem('slc_round_announce', '1'); }
    toast(two ? `Neues Spiel bereit. ${partnerName()} wird beim Verbinden automatisch mit zurückgesetzt. Jetzt „Weiterspielen“.` : `Neues Spiel bereit (${n} Dateien gelöscht). Jetzt „Weiterspielen“.`, 5000); renderStart();
  } catch (e) { toast('Löschen ging nicht: ' + e.message, 5000); }
}
function initRoundNet() {
  const g = S.game in GAMES ? S.game : 'fr';
  const announce = () => netSend({ t: 'round', id: getRound(g) });
  onNet('server', announce); onNet('hello', announce);
  onNet('round', async (d) => {
    const mine = getRound(g); if (!d.id || d.id === mine) return;
    if (d.id < mine) { announce(); return; }
    // Partner hat ein neues Spiel gestartet: hier auch alles zurücksetzen und frisch starten
    try { EMU && EMU.pauseGame(); } catch (e) { }
    showBlock('🔄', `<b>${esc($('#pName').textContent)} hat ein neues Spiel gestartet.</b><br>Dein Zweispieler-Stand wird gelöscht, ihr fangt beide von vorn an.`, [['OK', () => { }]]);
    await wipeMode(g); localStorage.setItem(roundKey(g), String(d.id));
    setTimeout(() => location.replace(location.pathname + '?play'), 1500);
  });
}
// Ein Schnappschuss passt nur zu genau der Spieldatei, mit der er gemacht wurde. Nach einer neuen Version der
// Einzel-Challenge startet das Spiel deshalb vom Speichern im Spiel (.sav), alte Schnappschüsse kommen weg.
const romKey = (g) => `slc_rom_${saveBase(g)}`;
const romTag = (rom) => { let h = rom.length; for (let i = 0; i < rom.length; i += 61) h = (Math.imul(h, 31) + rom[i]) | 0; return String(h); };
function dropOldStates(emu, g, rom) {
  const old = localStorage.getItem(romKey(g)); if (!old || old === romTag(rom)) return;
  const base = saveBase(g), dirs = new Set(Object.values(emu.filePaths()).filter((x) => typeof x === 'string' && x.startsWith('/')));
  for (const dir of dirs) { let list = []; try { list = emu.FS.readdir(dir); } catch (e) { continue; } for (const f of list) if (f.startsWith(base + '_auto') || f.startsWith(base + '.ss')) try { emu.FS.unlink(dir + '/' + f); } catch (e) { } }
  sessionStorage.removeItem('slc_resume8'); localStorage.removeItem(snapKey(g, 'resume'));
  toast('Neue Spielversion: weiter geht es beim letzten Speichern im Spiel', 4000);
}
async function startGame() {
  const g = S.game in GAMES ? S.game : 'fr';
  show('game');
  if (isTwo()) rememberRoom();
  $('#myName').textContent = myName(); $('#pName').textContent = partnerName();
  $('#pwait').textContent = isTwo() ? 'Warte auf ' + $('#pName').textContent + ' …' : 'Einzelspieler';
  initChat({ me: S.me, partner: $('#pName').textContent, room: isTwo() ? S.room : '', demo: DEMO, peerHost: qs.get('broker') });
  if (isTwo() && !DEMO) { initSolo(); initCoop(); initRoundNet(); initLive(); }
  initSoul({ game: g, me: myName(), partner: $('#pName').textContent, room: isTwo() ? S.room : '', mode: S.mode, onChange: () => renderTeams(), toast, epoch: () => (isTwo() ? getRound(g) : 1) });
  if (DEMO) return startDemo();
  if (GAMES[g].sys === 'nds') { toast('DS-Emulator kommt noch'); return; }
  const rom = await dbGet('roms', g);
  if (!rom) { show('start'); toast('Bitte zuerst die Spieldatei für ' + GAMES[g].name + ' laden'); return; }
  try {
    const emu = await ensureEmu();
    const p = emu.filePaths();
    // Einzel- und Zweispieler haben getrennte Spielstände (eigener Dateiname = eigener Speicher + Auto-Schnappschuss)
    const file = saveBase(g) + '.' + GAMES[g].file.split('.').pop(); // Einzel/Zwei getrennt
    const path = p.gamePath + '/' + file;
    try { emu.FS.unlink(path); } catch (e) { }
    emu.FS.writeFile(path, rom);
    if (isEz()) dropOldStates(emu, g, rom);
    if (!emu.loadGame(path)) throw new Error('Spiel konnte nicht starten');
    running = g;
    if (isEz()) localStorage.setItem(romKey(g), romTag(rom));
    // Nach "Bild neu laden": genau dort weiter, wo man war
    if (sessionStorage.getItem('slc_resume8')) { sessionStorage.removeItem('slc_resume8'); setTimeout(() => { try { EMU.loadStateSlot(8, 0); } catch (e) { } }, 300); }
    // iPhone: Emulator-Canvas behält feste Pixelgröße, sonst zeichnet er nur in eine Ecke
    const cv = $('#canvas'), cw = cv.width, ch = cv.height;
    watchCanvas(cv);
    CVINFO.start = [cw, ch];
    setInterval(() => { if (cv.width !== cw || cv.height !== ch) { CVINFO.seen.add(cv.width + 'x' + cv.height); CVINFO.resets++; cv.width = cw; cv.height = ch; } }, 500);
    applySpeed(); applyMute();
    setInterval(poll, 2000);
    setInterval(backupSave, isEz() ? 3000 : 10000); // Einzel-Challenge: nach einer Niederlage löscht das Spiel den Stand, der alte Sicherungspunkt muss schnell mit weg
  } catch (e) { toast(e.message, 5000); }
}
// iPhone wirft das Spielbild (WebGL) manchmal weg, z.B. nach App-Wechsel. Dann: Zwischenstand merken und Seite neu laden.
async function refreshKeepState() {
  if (!EMU) { location.reload(); return; }
  try { EMU.saveStateSlot(8, 0); await EMU.FSSync(); sessionStorage.setItem('slc_resume8', '1'); } catch (e) { }
  location.replace(location.pathname + '?play');
}
const CVINFO = { start: null, resets: 0, seen: new Set() };
function techInfo() {
  const cv = $('#canvas'); let gl = null; try { gl = cv.getContext('webgl2') || cv.getContext('webgl'); } catch (e) { }
  const v = (document.querySelector('script[src^="app.js"]') || {}).src || '';
  const lines = [
    'Version ' + (v.split('v=')[1] || '?') + ' · ' + S.players + 'P · ' + S.me + ' · Raum „' + (S.room || '') + '“',
    'Verbindung: ' + (($('#chatStat') || {}).textContent || '(leer)'),
    'Bild: ' + cv.width + 'x' + cv.height + ' · Start ' + (CVINFO.start || []).join('x') + ' · GL ' + (gl ? gl.drawingBufferWidth + 'x' + gl.drawingBufferHeight : '-'),
    'Anzeige: ' + cv.clientWidth + 'x' + cv.clientHeight + ' · DPR ' + devicePixelRatio + ' · Fenster ' + innerWidth + 'x' + innerHeight,
    'mGBA-Fläche: ' + (window.SLC_VP || []).join(',') + ' · Korrekturen: ' + CVINFO.resets + ' (' + [...CVINFO.seen].join(', ') + ')',
  ];
  showBlock('🔧', lines.map(esc).join('<br>') + '<br><br>Mach davon bitte einen Screenshot.', [['OK', () => $('#blockBox').classList.add('hidden')]]);
}
function watchCanvas(cv) {
  cv.addEventListener('webglcontextlost', (e) => {
    e.preventDefault();
    showBlock('🖥', '<b>Das Spielbild ist weg.</b><br>Das passiert auf dem iPhone manchmal nach einem App-Wechsel. Neu laden, du machst genau dort weiter, wo du warst.', [['Neu laden', () => refreshKeepState()]]);
  });
}
function applyMute() { try { EMU && EMU.setVolume(S.mute ? 0 : 1); } catch (e) { } const b = $('#menu [data-act=mute]'); if (b) b.textContent = 'Spielton: ' + (S.mute ? 'aus 🔇' : 'an 🔊'); }
function applySpeed() { try { EMU.setCoreSettings({ autoSaveStateEnable: true, restoreAutoSaveStateOnLoad: true, autoSaveStateTimerIntervalSeconds: 86400 }); } catch (e) { } try { EMU.setCoreSettings({ baseFpsTarget: Math.round(60 * S.speed) }); } catch (e) { try { EMU.setFastForwardMultiplier(Math.round(S.speed)); } catch (e2) { } } }
function show(id) { $('#start').classList.toggle('hidden', id !== 'start'); $('#game').classList.toggle('hidden', id !== 'game'); requestAnimationFrame(fitPads); setTimeout(fitPads, 400); }

// ---------- Eingabe ----------
const held = new Set();
function press(k) { if (held.has(k)) return; held.add(k); EMU && EMU.buttonPress(k); }
function release(k) { if (!held.has(k)) return; held.delete(k); EMU && EMU.buttonUnpress(k); }
// Steuerkreuz/A-B an die freie Höhe anpassen, damit nichts überlappt
function fitPads() { const p = document.querySelector('.pads'); if (!p) return; const h = p.clientHeight - 10; if (h > 60) document.documentElement.style.setProperty('--padH', h + 'px'); }
addEventListener('resize', fitPads); addEventListener('orientationchange', () => setTimeout(fitPads, 300));
function bindButtons() {
  document.querySelectorAll('[data-k]').forEach((b) => {
    const k = b.dataset.k;
    b.addEventListener('pointerdown', (e) => { e.preventDefault(); b.setPointerCapture(e.pointerId); b.classList.add('down'); press(k); navigator.vibrate && navigator.vibrate(8); });
    const up = () => { b.classList.remove('down'); release(k); };
    b.addEventListener('pointerup', up); b.addEventListener('pointercancel', up); b.addEventListener('lostpointercapture', up);
  });
  const dp = $('#dpad'); let dirs = new Set();
  const setDirs = (n) => {
    for (const d of dirs) if (!n.has(d)) release(d);
    for (const d of n) if (!dirs.has(d)) press(d);
    dirs = n; dp.className = 'dpad ' + [...n].map((d) => d.toLowerCase()).join(' ');
  };
  const fromEvent = (e) => {
    const r = dp.getBoundingClientRect(), x = (e.clientX - r.left) / r.width - 0.5, y = (e.clientY - r.top) / r.height - 0.5, n = new Set();
    if (Math.hypot(x, y) < 0.08) return n;
    const a = Math.atan2(y, x) * 180 / Math.PI; // -180..180, 0 = rechts
    if (a > -67.5 && a < 67.5) n.add('Right'); if (a > 112.5 || a < -112.5) n.add('Left');
    if (a > 22.5 && a < 157.5) n.add('Down'); if (a < -22.5 && a > -157.5) n.add('Up');
    return n;
  };
  const dw = $('#dwell'); // ganze runde Mulde ist Tastfläche, nicht nur das Kreuz
  dw.addEventListener('pointerdown', (e) => { e.preventDefault(); dw.setPointerCapture(e.pointerId); setDirs(fromEvent(e)); navigator.vibrate && navigator.vibrate(8); });
  dw.addEventListener('pointermove', (e) => { if (dw.hasPointerCapture(e.pointerId)) setDirs(fromEvent(e)); });
  const end = () => setDirs(new Set());
  dw.addEventListener('pointerup', end); dw.addEventListener('pointercancel', end); dw.addEventListener('lostpointercapture', end);
  const KEYS = { ArrowUp: 'Up', ArrowDown: 'Down', ArrowLeft: 'Left', ArrowRight: 'Right', x: 'A', z: 'B', a: 'L', s: 'R', Enter: 'Start', Backspace: 'Select' };
  addEventListener('keydown', (e) => { if (e.target.closest && e.target.closest('input,textarea')) return; const k = KEYS[e.key]; if (k && !$('#game').classList.contains('hidden')) { press(k); e.preventDefault(); } });
  addEventListener('keyup', (e) => { if (e.target.closest && e.target.closest('input,textarea')) return; const k = KEYS[e.key]; if (k) release(k); });
  document.addEventListener('contextmenu', (e) => e.preventDefault());
}

// ---------- RAM lesen über Speicherstand-Slot ----------
async function readState() {
  const emu = EMU, p = emu.filePaths();
  if (!emu.saveStateSlot(9, 0)) return null;
  const base = (emu.gameName || '').split('/').pop().replace(/\.[^.]+$/, '');
  let bytes = null;
  for (const name of [base + '.ss9', (emu.gameName || '').split('/').pop() + '.ss9']) {
    try { bytes = emu.FS.readFile(p.saveStatePath + '/' + name); break; } catch (e) { }
  }
  if (!bytes) return null;
  if (bytes[0] === 0x89 && bytes[1] === 0x50) bytes = await pngStateChunk(bytes);
  return bytes;
}
async function pngStateChunk(png) {
  const dv = new DataView(png.buffer, png.byteOffset); let o = 8;
  while (o < png.length) {
    const len = dv.getUint32(o), type = String.fromCharCode(...png.subarray(o + 4, o + 8));
    if (type === 'gbAs') {
      const ds = new DecompressionStream('deflate');
      const out = new Response(new Blob([png.subarray(o + 8, o + 8 + len)]).stream().pipeThrough(ds));
      return new Uint8Array(await out.arrayBuffer());
    }
    o += 12 + len;
  }
  return null;
}
function mem(st) {
  const dv = new DataView(st.buffer, st.byteOffset, st.byteLength);
  const off = (a) => (a >= 0x03000000 ? 0x19000 + (a - 0x03000000) : 0x21000 + (a - 0x02000000));
  return { u8: (a) => dv.getUint8(off(a)), u16: (a) => dv.getUint16(off(a), true), u32: (a) => dv.getUint32(off(a), true), bytes: (a, n) => st.subarray(off(a), off(a) + n) };
}
const ORD = ['GAEM', 'GAME', 'GEAM', 'GEMA', 'GMAE', 'GMEA', 'AGEM', 'AGME', 'AEGM', 'AEMG', 'AMGE', 'AMEG', 'EGAM', 'EGMA', 'EAGM', 'EAMG', 'EMGA', 'EMAG', 'MGAE', 'MGEA', 'MAGE', 'MAEG', 'MEGA', 'MEAG'];
function decodeMon(raw) {
  const dv = new DataView(raw.buffer, raw.byteOffset, 100);
  const pid = dv.getUint32(0, true), otid = dv.getUint32(4, true), key = (pid ^ otid) >>> 0;
  if (!pid && !otid) return null;
  const sub = {}, o = ORD[pid % 24];
  for (let i = 0; i < 4; i++) {
    const w = new DataView(new ArrayBuffer(12));
    for (let j = 0; j < 3; j++) w.setUint32(j * 4, (dv.getUint32(32 + i * 12 + j * 4, true) ^ key) >>> 0, true);
    sub[o[i]] = w;
  }
  const species = sub.G.getUint16(0, true); if (!species || species > 411) return null;
  const ivw = sub.M.getUint32(4, true), rib = sub.M.getUint32(8, true);
  const ivs = [0, 5, 10, 20, 25, 15].map((s) => (ivw >>> s) & 31); // KP, Ang, Vert, SpA, SpV, Init
  const evs = [0, 1, 2, 4, 5, 3].map((i) => sub.E.getUint8(i));
  const moves = [0, 1, 2, 3].map((i) => sub.A.getUint16(i * 2, true)).filter(Boolean);
  return { species, pid, ivs, evs, moves, met: sub.M.getUint8(1), sonder: !!(rib & (1 << 27)), special: !!(rib & (1 << 26)), nature: pid % 25, level: dv.getUint8(0x54), hp: dv.getUint16(0x56, true), maxhp: dv.getUint16(0x58, true) };
}
// ---------- Zusatz-Starter: Seed ins Spiel schreiben (VAR_CHALLENGE_SEED), solange noch kein Pokémon im Team ----------
// Einzelspieler: zufällig pro neuem Spiel. Zweispieler: wird übers Netz abgeglichen, damit beide dieselben 3 bekommen.
const SEEDCFG = { fr: { varsOff: 0x1000, v: 0x4090 } };
const seedKey = (g) => `slc_seed_${g}_${isTwo() ? 'zwei_' + S.room : 'einzel'}`;
function mySeed() {
  if (isTwo()) return 1 + (getRound(running) % 65535); // Zweispieler: aus der gemeinsamen Spielrunde, bei beiden gleich
  let s = +localStorage.getItem(seedKey(running)) || 0;
  if (!s) { s = 1 + (crypto.getRandomValues(new Uint16Array(1))[0] % 65535); localStorage.setItem(seedKey(running), s); if (isTwo()) netSend({ t: 'seed', s, fixed: false }); }
  return s;
}
const teamEmpty = () => !!LAST && !LAST.party.some(Boolean);
function initSeedNet() {
  onNet('hello', () => { if (running && SEEDCFG[running]) netSend({ t: 'seed', s: mySeed(), fixed: !teamEmpty() }); });
  onNet('seed', (m) => {
    if (!running || !SEEDCFG[running] || !m.s) return;
    const mine = mySeed(); if (m.s === mine) return;
    if (teamEmpty() && (m.fixed || m.s < mine)) { localStorage.setItem(seedKey(running), m.s); return; } // übernehmen, wird beim nächsten Blick ins Spiel geschrieben
    if (!m.fixed) netSend({ t: 'seed', s: mine, fixed: !teamEmpty() });
  });
}
// 16-Bit-Wert in den Spiel-RAM schreiben: Schnappschuss machen, Wert ändern, Schnappschuss laden
async function pokeRam16(addr, val) { return pokeRam([[addr, val]]); }
async function pokeRam(list) {
  if (!SYMS[running]) return false;
  const emu = EMU, p = emu.filePaths();
  try { emu.pauseGame(); } catch (e) { }
  try {
    if (!emu.saveStateSlot(9, 0)) return false;
    const name = (emu.gameName || '').split('/').pop().replace(/\.[^.]+$/, '') + '.ss9', path = p.saveStatePath + '/' + name;
    const st = emu.FS.readFile(path);
    if (st[0] === 0x89) return false; // PNG-Format wird hier nicht erwartet (Flags 0)
    for (const [addr, val] of list) { const off = addr >= 0x03000000 ? 0x19000 + (addr - 0x03000000) : 0x21000 + (addr - 0x02000000); st[off] = val & 255; st[off + 1] = val >> 8; }
    emu.FS.writeFile(path, st);
    return !!emu.loadStateSlot(9, 0);
  } finally { try { emu.resumeGame(); } catch (e) { } }
}
async function checkSeed(m, y, sb1, party, inBattle) {
  const c = SEEDCFG[running]; if (!c || inBattle || party.some(Boolean)) return;
  const a = sb1 + c.varsOff + (c.v - 0x4000) * 2, want = mySeed();
  if (m.u16(a) !== want && await pokeRam16(a, want)) console.log('Zusatz-Starter-Seed gesetzt', want);
}
let LAST = null, savedBadges = -1, LIVEFAST = false; const CB2COUNT = {};
async function poll() {
  if (!EMU || !running || !SYMS[running]) return;
  try {
    const st = await readState(); if (!st) return;
    const m = mem(st), y = SYMS[running];
    const party = []; for (let i = 0; i < 6; i++) party.push(decodeMon(m.bytes(y.gPlayerParty + i * 100, 100)));
    // gMain.inBattle (Bit 1 von Byte 0x439): hängt nicht an Code-Adressen, die sich mit jeder ROM-Version verschieben
    const cb2 = m.u32(y.gMain + 4) & ~1, inBattle = !!(m.u8(y.gMain + 0x439) & 2);
    CB2COUNT[cb2] = (CB2COUNT[cb2] || 0) + 1; // häufigster Wert = Oberwelt
    const ow = +Object.keys(CB2COUNT).reduce((a, k) => (CB2COUNT[k] > (CB2COUNT[a] || 0) ? k : a), cb2);
    LIVEFAST = inBattle || cb2 !== ow;
    const enemyParty = inBattle ? [0, 1, 2, 3, 4, 5].map((i) => decodeMon(m.bytes(y.gEnemyParty + i * 100, 100))).filter(Boolean) : [];
    const enemy = enemyParty[0] || null;
    const trainerBattle = inBattle && !!(m.u32(y.gBattleTypeFlags) & 0x8);
    const sb1 = m.u32(y.gSaveBlock1Ptr); let loc = '', badges = 0;
    if (sb1 >= 0x02000000 && sb1 < 0x02040000) {
      loc = MAPS[running][`${m.u8(sb1 + 4)}.${m.u8(sb1 + 5)}`] || '';
      const fb = m.u8(sb1 + 0xEE0 + 0x104); for (let b = 0; b < 8; b++) if (fb & (1 << b)) badges++;
    }
    if (sb1 >= 0x02000000 && sb1 < 0x02040000) await checkSeed(m, y, sb1, party, inBattle);
    if (savedBadges < 0) savedBadges = badges;
    else if (badges > savedBadges && !inBattle) { savedBadges = badges; await setResumePoint(); toast(`Orden ${badges}! Automatisch gesichert`, 3000); }
    const enemy0 = decodeMon(m.bytes(y.gEnemyParty, 100));
    const sb2 = m.u32(y.gSaveBlock2Ptr); let owned = 0;
    if (sb2 >= 0x02000000 && sb2 < 0x02040000) for (const x of m.bytes(sb2 + 0x28, 52)) { let v = x; while (v) { owned += v & 1; v >>= 1; } }
    const routeBits = sb1 >= 0x02000000 && sb1 < 0x02040000 ? [0, 1, 2, 3, 4, 5, 6].map((i) => m.u16(sb1 + 0x1000 + (0x92 + i) * 2)) : null;
    LAST = { party, enemy, enemyParty, trainerBattle, loc, badges, inBattle, enemy0, owned, routeBits };
    trackRoutes(LAST); LAST.routes = getRoutes();
    // Boss-Kampf (Arena/Rivale/Top 4) merken: Stirbt hier etwas, darf der Partner sein Gegenstück bis zu seinem Kampf gegen denselben Gegner nutzen
    if (inBattle && !FIGHT.was) { FIGHT.cur = null; if (trainerBattle && bossFight(LAST)) FIGHT.cur = { sig: [...new Set(enemyParty.map((x) => (DEX.dex[x.species] || {}).d))].sort((a, b) => a - b).join('.'), name: BOSSNAME || 'Boss' }; }
    LAST.fight = inBattle ? FIGHT.cur : null;
    if (FIGHT.was && !inBattle && FIGHT.cur) { fightDone(FIGHT.cur); FIGHT.cur = null; }
    FIGHT.was = inBattle;
    checkDeaths(LAST, (sp) => (DEX.dex[sp] || {}).n || '?', (sp) => (DEX.dex[sp] || {}).d || 0);
    guardDead(LAST); guardSolo(LAST);
    await enforceDead(LAST, y);
    if (isTwo()) shareState(LAST);
    renderTeams();
  } catch (e) { console.warn('poll', e); }
}
// ---------- Erste Begegnung pro Route: gefangen / besiegt / geflohen ----------
const routesKey = () => `slc_routes_${saveBase(running)}`;
function getRoutes() { try { return JSON.parse(localStorage.getItem(routesKey()) || '{}'); } catch (e) { return {}; } }
let routePend = null, routeWasBattle = false;
// Das Spiel merkt sich selbst, welches Gebiet verbraucht ist (VAR 0x4092-0x4098, ein Bit pro Fangort ab 88).
// Ohne Pokébälle oder bei Shinys setzt es kein Bit. Die App zählt nur, was das Spiel zählt.
function trackRoutes(last) {
  const start = last.inBattle && !routeWasBattle, end = !last.inBattle && routeWasBattle; routeWasBattle = last.inBattle;
  if (!last.routeBits) return;
  if (start && !last.trainerBattle && last.enemy) routePend = { bits: last.routeBits.slice(), species: last.enemy.species, level: last.enemy.level, owned: last.owned, party: last.party.filter(Boolean).length, hp: last.enemy.hp };
  if (last.inBattle && routePend && last.enemy) routePend.hp = last.enemy.hp;
  // gezählt wird im Spiel schon beim Kampfbeginn: neues Bit gegenüber dem Stand davor suchen
  if (routePend && !routePend.idx) for (let i = 0; i < 7 * 16; i++) { const w = i >> 4, bit = 1 << (i & 15); if ((last.routeBits[w] & bit) && !(routePend.bits[w] & bit)) { routePend.idx = i + 1; break; } }
  if (end && routePend) {
    const p = routePend; routePend = null; if (!p.idx) return; // Spiel hat die Begegnung nicht gezählt (keine Bälle, Shiny, Gebiet schon verbraucht)
    const loc = metName(running, 88 + p.idx - 1);
    const caught = last.owned > p.owned || last.party.filter(Boolean).length > p.party;
    const result = caught ? 'gefangen' : (p.hp === 0 || (last.enemy0 && last.enemy0.hp === 0)) ? 'besiegt' : 'geflohen';
    const R = getRoutes(); R[loc] = { species: p.species, level: p.level, result, ts: Date.now() }; localStorage.setItem(routesKey(), JSON.stringify(R));
    const n = (DEX.dex[p.species] || {}).n || '?';
    toast(`${loc}: erste Begegnung ${n} ${result}${result === 'gefangen' ? '' : '. Hier darfst du nichts mehr fangen.'}`, 4000);
  }
  // Einträge, die das Spiel nicht als verbraucht kennt (z. B. Flucht ohne Bälle aus älterer App-Version), entfernen
  const R = getRoutes(); let ch = false;
  for (const k of Object.keys(R)) { let ok = false; for (let i = 0; i < 112 && !ok; i++) if ((last.routeBits[i >> 4] & (1 << (i & 15))) && metName(running, 88 + i) === k) ok = true; if (!ok) { delete R[k]; ch = true; } }
  if (ch) localStorage.setItem(routesKey(), JSON.stringify(R));
}
// Tote und Pokémon ohne Partner im Team bekommen außerhalb von Kämpfen 0 KP: so kann das Spiel sie nicht mehr in einen Kampf schicken.
// Nach dem Pokémon-Center setzt die App sie gleich wieder auf 0.
const FIGHT = { was: false, cur: null }; let BOSSNAME = '';
async function enforceDead(last, y) {
  if (last.inBattle) return;
  const w = [];
  last.party.forEach((m, i) => { if (m && m.hp > 0 && (isDeadMet(pairKey(m)) || unpaired(m))) w.push([y.gPlayerParty + i * 100 + 0x56, 0]); });
  if (w.length && await pokeRam(w)) toast('☠ Totes Pokémon im Team auf 0 KP gesetzt, es kann nicht mehr kämpfen. Leg es in die Friedhof-Box.', 3500);
}
// Soul Link: Hat der Partner auf dem Fangort meines Pokémon nichts gefangen, hat es keinen Partner und darf nicht kämpfen
function unpaired(m) {
  if (!isTwo() || !m || !PARTNER || !PARTNER.routes) return false;
  const r = PARTNER.routes[metName(running || 'fr', m.met)];
  return !!(r && r.result !== 'gefangen');
}
// ---------- Soul-Link-Sperre: markierte (tote) Pokémon im Team = keine Kämpfe ----------
let guardWasBattle = false;
function guardDead(last) {
  const dead = last.party.filter((m) => m && (isDeadMet(pairKey(m)) || unpaired(m))).map((m) => ((DEX.dex[m.species] || {}).n || '?') + (unpaired(m) && !isDeadMet(pairKey(m)) ? ' (ohne Partner)' : ''));
  const bar = $('#ripBar');
  const pend = last.party.filter((m) => m && pendingDeath(pairKey(m))).map((m) => ((DEX.dex[m.species] || {}).n || '?') + ' bis nach deinem Kampf gegen ' + pendingDeath(pairKey(m)).name);
  if (dead.length) { bar.innerHTML = `☠ ${esc(dead.join(', '))} im Team · erst in die Box legen, bis dahin keine Kämpfe`; bar.classList.remove('hidden'); }
  else if (pend.length) { bar.innerHTML = `⏳ Partner tot, darf noch kämpfen: ${esc(pend.join(', '))}`; bar.classList.remove('hidden'); }
  else bar.classList.add('hidden');
  const started = last.inBattle && !guardWasBattle; guardWasBattle = last.inBattle;
  if (started && dead.length) {
    try { EMU && EMU.pauseGame(); } catch (e) { }
    showBlock('⛔', `<b>Kampf nicht erlaubt.</b><br>${esc(dead.join(', '))} ist als tot markiert und noch in deinem Team.<br><br>Flieh aus diesem Kampf und leg das Pokémon am PC in die Box. Bei Trainern: zurück zum letzten Sicherungspunkt.`, [['Verstanden', () => { $('#blockBox').classList.add('hidden'); try { EMU && EMU.resumeGame(); } catch (e) { } }]]);
  }
}

// ---------- Gemeinsam speichern/laden (Zweispieler, beide online) ----------
// Sichern/Schnellspeichern sichert beide Spiele ohne Nachfrage. Schnellladen nur nach OK des anderen.
// Im Solo (Partner offline) gilt alles nur fürs eigene Spiel.
const coop = () => isTwo() && isConnected();
// ---------- Partner-Livebild: eigenes Bild klein (240x160 JPEG) ca. 3x pro Sekunde rüberschicken ----------
function initLive() {
  const grab = document.createElement('canvas'); grab.width = 240; grab.height = 160; const gx = grab.getContext('2d');
  let next = 0, busy = false;
  window.SLC_AFTERDRAW = (gl) => {
    const now = performance.now(); if (busy && now - busy > 2000) busy = false; // falls ein Bild hängen bleibt
    if (now < next || busy || !isConnected()) return;
    next = now + (LIVEFAST ? 110 : 330); busy = now; // Kampf/Menü flüssiger, Oberwelt sparsam
    gx.drawImage(gl.canvas, 0, 0, 240, 160);
    grab.toBlob((bl) => {
      if (!bl) { busy = false; return; }
      const fr = new FileReader(); fr.onload = () => { busy = false; netSend({ t: 'frame', b64: String(fr.result).split(',')[1] }); }; fr.readAsDataURL(bl);
    }, 'image/jpeg', 0.6);
  };
  const pc = $('#pcanvas'), px = pc.getContext('2d'); let last = 0;
  onNet('frame', async (d) => {
    if (typeof d.b64 !== 'string' || d.b64.length > 200000) return;
    try {
      const bin = Uint8Array.from(atob(d.b64), (c) => c.charCodeAt(0));
      const bmp = await createImageBitmap(new Blob([bin], { type: 'image/jpeg' }));
      px.drawImage(bmp, 0, 0, 240, 160); bmp.close && bmp.close();
      last = Date.now(); $('#pwait').classList.add('hidden');
    } catch (e) { }
  });
  setInterval(() => { if (Date.now() - last > 4000) $('#pwait').classList.remove('hidden'); }, 1000);
  // Antippen = Partnerbild groß
  $('#partner').addEventListener('click', () => $('#partner').classList.toggle('big'));
}
function initCoop() {
  const partner = () => $('#pName').textContent;
  onNet('jsave', async () => { if (!EMU) return; await setResumePoint(); await backupSave(); toast(`${partner()} hat gesichert, dein Spiel wurde mitgesichert`, 3000); });
  onNet('jqsave', () => { if (!EMU) return; EMU.saveStateSlot(1, 0); snap('quick'); toast(`${partner()} hat schnellgespeichert, dein Spiel auch`, 3000); });
  onNet('jqload_req', () => {
    if (!EMU) return;
    try { EMU.pauseGame(); } catch (e) { }
    showBlock('↩', `<b>${esc(partner())} möchte zurückladen.</b><br>Ihr springt beide zu eurem letzten Schnellspeicher. Einverstanden?`, [['Ja, beide zurückladen', () => { $('#blockBox').classList.add('hidden'); const ok = EMU.loadStateSlot(1, 0); try { EMU.resumeGame(); } catch (e) { } netSend({ t: 'jqload_ok' }); toast(ok === false ? 'Kein Schnellspeicher bei dir' : 'Zurückgeladen', 3000); }]]);
    addNo(() => { $('#blockBox').classList.add('hidden'); try { EMU.resumeGame(); } catch (e) { } netSend({ t: 'jqload_no' }); });
  });
  onNet('jqload_ok', () => { if (!EMU) return; const ok = EMU.loadStateSlot(1, 0); toast(ok === false ? 'Kein Schnellspeicher bei dir' : `${partner()} hat zugestimmt, beide zurückgeladen`, 3000); });
  onNet('jqload_no', () => toast(`${partner()} will nicht zurückladen`, 3000));
}
function addNo(fn) { let b = $('#blockNo'); if (!b) { b = document.createElement('button'); b.id = 'blockNo'; b.className = 'no'; $('#blockBox').appendChild(b); } b.textContent = 'Nein'; b.classList.remove('hidden'); b.onclick = fn; }

// ---------- Solo-Zeit im Zweispieler ----------
// Ist der Partner offline, darf man 30 Minuten allein spielen (Training, Fangen, normale Trainer).
// Arena-, Rivalen-, Top-4/Champion- und Giovanni-Kämpfe gehen nur, wenn beide online sind.
const SOLO_MAX = 30 * 60;
let solo = null;
function initSolo() {
  const key = 'slc_solo_' + S.room;
  solo = { key, sec: +localStorage.getItem(key) || 0, online: isConnected(), blocked: false, wasBattle: false };
  const partner = $('#pName').textContent;
  onNet('online', () => {
    if (solo.online) return; solo.online = true; solo.sec = 0; localStorage.setItem(key, '0');
    toast(`🟢 ${partner} ist jetzt online!`, 4000); pingSound(); navigator.vibrate && navigator.vibrate([120, 60, 120]);
    notify(`${partner} ist jetzt online`, 'Ihr könnt zusammen weiterspielen.');
    if (solo.blocked) { solo.blocked = false; $('#blockBox').classList.add('hidden'); try { EMU && EMU.resumeGame(); } catch (e) { } }
    soloUi();
  });
  onNet('offline', () => { solo.online = false; toast(`${partner} ist offline. Ihr habt ${Math.max(0, Math.ceil((SOLO_MAX - solo.sec) / 60))} Min Solo-Zeit.`, 4000); soloUi(); });
  try { if (window.Notification && Notification.permission === 'default') Notification.requestPermission(); } catch (e) { }
  setInterval(() => {
    if (!running || solo.online || document.hidden || panelMode === 'report' || solo.blocked) return soloUi();
    solo.sec++; if (solo.sec % 10 === 0) localStorage.setItem(key, String(solo.sec));
    if (solo.sec >= SOLO_MAX) {
      solo.blocked = true; localStorage.setItem(key, String(solo.sec));
      try { EMU && EMU.pauseGame(); } catch (e) { }
      showBlock('⏸', `<b>Solo-Zeit vorbei.</b><br>Ihr dürft höchstens 30 Minuten allein spielen. Das Spiel geht weiter, sobald ${esc(partner)} online ist. Der Chat funktioniert weiter.`, [['Okay', () => $('#blockBox').classList.add('hidden')]]);
    }
    soloUi();
  }, 1000);
  soloUi();
}
function soloUi() {
  if (!solo) return; const partner = $('#pName').textContent, el = $('#pwait');
  if (solo.online) { el.textContent = `${partner} ist online 🟢`; return; }
  const left = Math.max(0, SOLO_MAX - solo.sec);
  const st = ($('#chatStat').textContent || '').replace('✓', '');
  el.innerHTML = `${esc(partner)} offline<br><small>${esc(st)}</small><br><small>Solo noch ${Math.floor(left / 60)}:${String(left % 60).padStart(2, '0')} · keine Arena-/Story-Kämpfe</small>`;
}
function bossLabel(title, line) {
  const m = /^-?\s*([^:]+):/.exec(line); // Top 4: "Lorelei: ..."
  return (/^Top 4/.test(title) && m ? m[1].trim() : title.replace(/\s*\(.*\)\s*$/, '').replace(/^Orden \d+ – /, '')).slice(0, 40) || 'Boss';
}
function bossFight(last) {
  if (!last.trainerBattle) return null;
  const game = running || 'fr', tab = RULES.find((t) => t.title === GAMES[game].tab); if (!tab) return null;
  const nats = new Set(last.enemyParty.map((m) => (DEX.dex[m.species] || {}).d));
  // Pflichtkampf im Labor bei Spielstart ist immer erlaubt (sonst kommt man allein nie aus dem Labor)
  if (game === 'fr' && !last.badges && /Alabastia/.test(last.loc || '')) return null;
  BOSSNAME = '';
  if (game === 'fr' && [4, 5, 6].some((n) => nats.has(n))) { BOSSNAME = 'Rivale Blau'; return 'Rivalenkampf'; }
  for (const sec of tab.secs) {
    const lines = /^Orden \d/.test(sec.title) ? [sec.lines[0] || ''] : /^Top 4/.test(sec.title) ? sec.lines.map((l) => l.replace(/^-?\s*[^:]+:\s*/, '')) : [];
    for (const line of lines) {
      const team = parseTeam(line.replace(/^-\s*/, '')).map((p) => p.nat).filter(Boolean);
      const hit = team.filter((n) => nats.has(n)).length;
      if (team.length && hit >= Math.min(3, team.length) && (BOSSNAME = bossLabel(sec.title, line))) return /^Orden/.test(sec.title) ? 'Arena-/Boss-Kampf' : 'Top-4-/Champion-Kampf';
    }
  }
  return null;
}
function guardSolo(last) {
  if (!solo) return;
  const started = last.inBattle && !solo.wasBattle; solo.wasBattle = last.inBattle;
  if (!started || solo.online) return;
  const kind = bossFight(last); if (!kind) return;
  try { EMU && EMU.pauseGame(); } catch (e) { }
  const partner = $('#pName').textContent;
  showBlock('⛔', `<b>${kind} nur zusammen.</b><br>${esc(partner)} ist gerade offline. Arena-, Rivalen- und Story-Kämpfe macht ihr gemeinsam.<br><br>Du gehst zurück zu deinem letzten Sicherungspunkt.`, [['Zurück zum letzten Sichern', () => { $('#blockBox').classList.add('hidden'); let ok = false; try { ok = EMU.loadAutoSaveState(); } catch (e) { } try { EMU.resumeGame(); } catch (e) { } toast(ok === false ? 'Kein Sicherungspunkt gefunden' : 'Zurück am letzten Sicherungspunkt', 3000); }]]);
}
function showBlock(icon, html, buttons) {
  const box = $('#blockBox'); $('#blockNo') && $('#blockNo').classList.add('hidden'); box.querySelector('.skull').textContent = icon; $('#blockText').innerHTML = html;
  const ok = $('#blockOk'); ok.textContent = buttons[0][0]; ok.onclick = buttons[0][1];
  box.classList.remove('hidden'); navigator.vibrate && navigator.vibrate([150, 80, 150]);
}
function pingSound() { try { const a = new (window.AudioContext || window.webkitAudioContext)(), o = a.createOscillator(), g = a.createGain(); o.connect(g); g.connect(a.destination); o.type = 'triangle'; const t = a.currentTime; o.frequency.setValueAtTime(660, t); o.frequency.setValueAtTime(990, t + .12); g.gain.setValueAtTime(.08, t); g.gain.exponentialRampToValueAtTime(.001, t + .35); o.start(t); o.stop(t + .36); } catch (e) { } }
async function notify(title, body) { try { if (!window.Notification || Notification.permission !== 'granted') return; const r = await navigator.serviceWorker?.getRegistration(); if (r && r.showNotification) r.showNotification(title, { body, icon: 'icon-192.png' }); else new Notification(title, { body }); } catch (e) { } }

// ---------- Nächste Arena: Cap + Team im schwarzen Rand ----------
let NAT = null;
function natByName(n) {
  if (!NAT) { NAT = {}; for (const k in DEX.dex) NAT[DEX.dex[k].n.toLowerCase()] = DEX.dex[k].d; }
  return NAT[n.toLowerCase()] || 0;
}
function nextGym(game, badges) {
  const tab = RULES && RULES.find((t) => t.title === GAMES[game].tab); if (!tab) return null;
  if (badges < 8) {
    const sec = tab.secs.find((x) => x.title.startsWith(`Orden ${badges + 1} `)); if (!sec) return null;
    const m = sec.title.match(/–\s*(.+?)\s*\(Cap (\d+)/); const line = (sec.lines.find((l) => /\d/.test(l)) || '').replace(/^-\s*/, '');
    return { label: `Orden ${badges + 1}: ${m ? m[1] : ''}`, cap: m ? +m[2] : 0, team: parseTeam(line) };
  }
  const caps = (tab.secs.find((x) => x.title === 'Level-Caps') || { lines: [''] }).lines[0];
  const c = caps.match(/Top 4 ab (\d+)/), ch = caps.match(/Champion[^|]*?bis (\d+)/);
  return { label: 'Pokémon-Liga', cap: c ? +c[1] : 0, sub: ch ? `Champion bis ${ch[1]}` : '', team: [] };
}
function parseTeam(line) {
  return line.split(/,\s*/).map((t) => { const m = t.match(/^(.+?)\s+(\d+)(.*)$/); if (!m) return null; const name = m[1].replace(/^Sonder-/, ''); return { name: m[1], nat: natByName(name), lv: +m[2], ace: /Ass/.test(m[3]) }; }).filter(Boolean);
}
function renderCap() {
  const game = running || S.game || 'fr'; const g = LAST ? nextGym(game, LAST.badges) : null; if (!g) return;
  $('#capT').innerHTML = `<b>Cap ${g.cap}</b><span>Nächste: ${esc(g.label.replace(/^Orden \d+: /, ''))}</span>${g.sub ? `<br><small>${esc(g.sub)}</small>` : ''}`;
  $('#capTeam').innerHTML = g.team.map((p) => p.nat ? `<div class="cmon${p.ace ? ' ace' : ''}" data-nat="${p.nat}" title="${esc(p.name)}" style="${sprStyle(p.nat)}"><i>${p.lv}</i></div>` : `<span class="cname">${esc(p.name)} ${p.lv}</span>`).join('');
}
// Soul-Link-Paare: Anzeige sortiert das Partner-Team passend unter/über das eigene (Spiel-Reihenfolge bleibt)
// Paar = gleicher Fangort (Route). Eigenes Team bleibt in Spiel-Reihenfolge.
let PARTNER = null; // { party:[...], loc, badges } kommt im Zweispieler vom Partner
function alignPairs(mine, theirs) {
  const out = [null, null, null, null, null, null], used = new Set();
  mine.forEach((m, i) => { if (!m) return; const j = theirs.findIndex((t, k) => t && !used.has(k) && pairKey(t) === pairKey(m)); if (j >= 0) { out[i] = theirs[j]; used.add(j); } });
  theirs.forEach((t, k) => { if (t && !used.has(k)) { const f = out.findIndex((x, i) => !x && !mine[i]); const g = f >= 0 ? f : out.findIndex((x) => !x); if (g >= 0) out[g] = t; } });
  return out;
}
function standTime(ts) {
  const d = new Date(ts), t = d.toLocaleTimeString('de-DE', { hour: '2-digit', minute: '2-digit' });
  return d.toDateString() === new Date().toDateString() ? t : d.toLocaleDateString('de-DE', { day: 'numeric', month: 'numeric' }) + ' ' + t;
}
function renderTeams() {
  if (!LAST) return;
  renderCap();
  if (isTwo() && partnerState()) PARTNER = partnerState();
  if (PARTNER) {
    $('#pTeam').innerHTML = alignPairs(LAST.party, PARTNER.party).map((m, i) => monEl(m, 'p' + i)).join('');
    const old = isTwo() && !isConnected() && PARTNER.ts;
    $('#pLoc').textContent = `${PARTNER.loc} · ${PARTNER.badges} Orden` + (old ? ' · Stand ' + standTime(PARTNER.ts) : '');
  }
  $('#myTeam').innerHTML = [0, 1, 2, 3, 4, 5].map((i) => monEl(LAST.party[i], i)).join('');
  $('#myLoc').textContent = `${LAST.loc} · ${LAST.badges} Orden`;
}

// ---------- Spielstand: Kopie + Export ----------
let lastSaveHash = '';
// Fortsetzungspunkt (wo die App beim Öffnen weitermacht): nur bei Sichern-Knopf, Speichern im Spiel und neuem Orden
async function setResumePoint() { if (!EMU) return false; try { const ok = EMU.forceAutoSaveState(); await EMU.FSSync(); if (ok !== false) snap('resume'); return ok !== false; } catch (e) { return false; } }
// Kurzinfo zum Stand für den Startbildschirm (wo man beim Weiterspielen landet)
const snapKey = (g, kind) => `slc_snap_${saveBase(g)}_${kind}`;
function snap(kind) {
  if (!running) return;
  if (isEz()) { localStorage.setItem(snapKey(running, kind), JSON.stringify({ ts: Date.now(), plain: true })); return; }
  if (!LAST) return;
  const team = LAST.party.filter(Boolean).map((m) => `${(DEX.dex[m.species] || {}).n || '?'} ${m.level}`);
  localStorage.setItem(snapKey(running, kind), JSON.stringify({ ts: Date.now(), loc: LAST.loc, badges: LAST.badges, team }));
}
function snapText(g) {
  const get = (k) => { try { return JSON.parse(localStorage.getItem(snapKey(g, k)) || 'null'); } catch (e) { return null; } };
  const r = get('resume'), q = get('quick'), out = [];
  if (r && r.plain) out.push(`<b>Weiterspielen startet beim letzten Sichern:</b> ${standTime(r.ts)}`);
  else if (r) out.push(`<b>Weiterspielen startet hier:</b> ${esc(r.loc || '?')} · ${r.badges} Orden · ${standTime(r.ts)}<br><small>${esc(r.team.join(', ') || 'noch kein Pokémon')}</small>`);
  if (q) out.push(`<b>Schnellspeicher:</b> ${esc(q.loc || '?')} · ${standTime(q.ts)} <small>(im Spiel: Zahnrad → Schnellladen)</small>`);
  return out.join('<br>');
}
async function backupSave() {
  if (!EMU) return;
  try {
    await EMU.FSSync();
    const s = EMU.getSave(); if (!s) { if (isEz() && !lastSaveHash) lastSaveHash = 'leer'; return; } // 'leer': auch das allererste Speichern zählt
    const h = s.length + ':' + s.reduce((a, b, i) => (a + b * (i % 251 + 1)) % 1000000007, 0);
    if (h === lastSaveHash) return;
    const first = !lastSaveHash; lastSaveHash = h;
    if (!first) await setResumePoint(); // im Spiel gespeichert -> dort geht es beim nächsten Öffnen weiter
    await dbPut('backup', saveBase(running) + ':' + (Math.floor(Date.now() / 20000) % 5), { t: Date.now(), data: s.slice() }); // 5 rotierende Kopien
  } catch (e) { }
}
function exportSave() {
  const s = EMU && EMU.getSave(); if (!s) return toast('Noch kein Spielstand');
  const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([s])); a.download = `${GAMES[running].name}_${isEz() ? '' : (isTwo() ? 'Zweispieler' : 'Einzel') + '_' + S.me + '_'}${new Date().toISOString().slice(0, 10)}.sav`; a.click();
}

// ---------- Panel: Info / Bericht ----------
let panelMode = null, infoTab = 1;
function openPanel(mode) { if (mode === 'report' && EMU) try { EMU.pauseGame(); } catch (e) { } if (mode === 'report') { repArg = null; repTab = 0; repGame = null; } panelMode = mode; $('#panel').classList.remove('hidden'); mode === 'info' ? renderInfo() : renderReport(); }
function closePanel() { $('#panel').classList.add('hidden'); if (panelMode === 'report' && EMU) try { EMU.resumeGame(); } catch (e) { } panelMode = null; }
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const EZ_RULES = [
  ['Ablauf', ['Hoenn mit 8 Orden und Top 4. Danach kommen Johto, Kanto und Ash (noch im Bau).', 'Jeder neue Versuch wird neu ausgewürfelt: Starter, wilde Pokémon, Fähigkeiten, Attacken und Boss-Teams.']],
  ['Regeln (stecken fest im Spiel)', ['Am Level-Cap gibt es keine EP mehr.', 'Ab dem ersten Ball zählt pro Route nur die erste Begegnung. Doppelte zählen nicht, Shinys darfst du immer fangen.', 'Besiegte Pokémon bleiben besiegt. Ein Joker pro Versuch holt eins zurück.', 'Im Leiterkampf nur so viele Pokémon, wie der Leiter hat.', 'Heilitems im Kampf nur so viele, wie der Gegner benutzt.', 'Ist das ganze Team besiegt, löscht das Spiel den Stand und du fängst von vorne an.']],
  ['Im Spiel', ['START → BERICHT: nächster Boss mit Team, Attacken deiner Pokémon und Joker.']],
  ['Sichern', ['Speichern im Spiel und der Knopf „Sichern“ im Menü ☰ merken sich die Stelle. Dort geht es beim nächsten Öffnen weiter.', 'Vor einer neuen Spieldatei bitte im Spiel speichern, dann läuft dein Versuch weiter.']],
];
function renderEzInfo() {
  $('#tabs').innerHTML = '<button class="on">Regeln</button>'; $('#tabs').onclick = null;
  $('#pbody').innerHTML = '<h2>Einzel-Challenge</h2>' + EZ_RULES.map(([t, l]) => `<h3>${esc(t)}</h3><ul>${l.map((x) => `<li>${esc(x)}</li>`).join('')}</ul>`).join('');
}
function renderInfo(q = '') {
  if (isEz()) return renderEzInfo();
  const short = (t) => t.startsWith('Gen ') ? t.split(' – ')[0] : 'Regeln';
  $('#tabs').innerHTML = RULES.map((t, i) => `<button data-t="${i}" class="${i === infoTab ? 'on' : ''}">${esc(short(t.title))}</button>`).join('');
  $('#tabs').onclick = (e) => { if (e.target.dataset.t) { infoTab = +e.target.dataset.t; renderInfo(); } };
  const tab = RULES[infoTab];
  const ql = q.trim().toLowerCase();
  const hit = (s) => !ql || s.title.toLowerCase().includes(ql) || s.lines.some((l) => l.toLowerCase().includes(ql));
  const mark = (t) => ql ? esc(t).replace(new RegExp(ql.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'gi'), (m) => `<mark>${m}</mark>`) : esc(t);
  const secs = tab.secs.map((s, i) => ({ s, i })).filter(({ s }) => hit(s));
  $('#pbody').innerHTML = `<input class="search" id="q" placeholder="Suche, z.B. Orden 1" value="${esc(q)}">` +
    (ql ? '' : `<div class="toc">${tab.secs.map((s, i) => s.title ? `<button data-j="${i}">${esc(s.title.replace(/ \(.*\)/, ''))}</button>` : '').join('')}</div>`) +
    `<h2>${esc(tab.title)}</h2>` +
    secs.map(({ s, i }) => `<div id="sec${i}">${s.title ? `<h3>${mark(s.title)}</h3>` : ''}<ul>${s.lines.map((l) => `<li>${mark(l.replace(/^- /, ''))}</li>`).join('')}</ul></div>`).join('') +
    (secs.length ? '' : '<p>Nichts gefunden.</p>');
  const qi = $('#q'); qi.oninput = () => { const v = qi.value; renderInfo(v); const n = $('#q'); n.focus(); n.setSelectionRange(v.length, v.length); };
  $('#pbody').querySelectorAll('[data-j]').forEach((b) => b.onclick = () => $('#sec' + b.dataset.j).scrollIntoView({ behavior: 'smooth' }));
}
const NATURES = ['Robust', 'Solo', 'Mutig', 'Hart', 'Frech', 'Kühn', 'Sanft', 'Locker', 'Pfiffig', 'Lasch', 'Scheu', 'Hastig', 'Ernst', 'Froh', 'Naiv', 'Mäßig', 'Mild', 'Ruhig', 'Zaghaft', 'Hitzig', 'Still', 'Zart', 'Forsch', 'Sacht', 'Kauzig'];
const STATN = ['KP', 'Angriff', 'Verteidigung', 'Sp.-Angriff', 'Sp.-Vert.', 'Initiative'];
// Typ-Tabelle Gen 2-5 (Angreifer, Verteidiger, Faktor)
const TCHART = (() => {
  const m = Array.from({ length: 18 }, () => Array(18).fill(1));
  const N = { No: 0, Ka: 1, Fl: 2, Gi: 3, Bo: 4, Ge: 5, Kä: 6, Gs: 7, St: 8, Fe: 10, Wa: 11, Pf: 12, El: 13, Ps: 14, Ei: 15, Dr: 16, Un: 17 };
  const set = (a, list, f) => list.split(' ').forEach((d) => { m[N[a]][N[d]] = f; });
  const T = [['No', '', 'Ge St', 'Gs'], ['Ka', 'No Ge St Ei Un', 'Fl Gi Kä Ps', 'Gs'], ['Fl', 'Ka Kä Pf', 'Ge St El', ''], ['Gi', 'Pf', 'Gi Bo Ge Gs', 'St'], ['Bo', 'Gi Ge St Fe El', 'Kä Pf', 'Fl'], ['Ge', 'Fl Kä Fe Ei', 'Ka Bo St', ''], ['Kä', 'Pf Ps Un', 'Ka Fl Gi Gs St Fe', ''], ['Gs', 'Gs Ps', 'Un St', 'No'], ['St', 'Ge Ei', 'St Fe Wa El', ''], ['Fe', 'Kä St Pf Ei', 'Ge Fe Wa Dr', ''], ['Wa', 'Bo Ge Fe', 'Wa Pf Dr', ''], ['Pf', 'Bo Ge Wa', 'Fl Gi Kä St Fe Pf Dr', ''], ['El', 'Fl Wa', 'Pf El Dr', 'Bo'], ['Ps', 'Ka Gi', 'St Ps', 'Un'], ['Ei', 'Fl Bo Pf Dr', 'St Fe Wa Ei', ''], ['Dr', 'Dr', 'St', ''], ['Un', 'Gs Ps', 'Ka St Un', '']];
  for (const [a, x2, x05, x0] of T) { if (x2) set(a, x2, 2); if (x05) set(a, x05, 0.5); if (x0) set(a, x0, 0); }
  return m;
})();
function defMult(types) { return [0, 1, 2, 3, 4, 5, 6, 7, 8, 10, 11, 12, 13, 14, 15, 16, 17].map((a) => [a, types.reduce((f, t) => f * TCHART[a][t], 1)]); }
const SETUP = new Set([14, 97, 133, 339, 347, 349, 104, 334]); // Schwerttanz, Agilität, Amnesie, Protzer, Gedankengut, Drachentanz, Doppelteam, Eisenabwehr
function preEvos() { if (preEvos.m) return preEvos.m; const m = {}; for (const [id, d] of Object.entries(DEX.dex)) for (const [t] of d.e) if (t) m[t] = +id; return (preEvos.m = m); }
function family(id) { const pre = preEvos(); let r = +id; while (pre[r]) r = pre[r]; const out = []; const walk = (x, depth) => { out.push([x, depth]); for (const [t] of DEX.dex[x].e) if (t) walk(t, depth + 1); }; walk(r, 0); return out; }
function evoText(m, p) { return m === 'LEVEL' ? 'ab Lv ' + p : m === 'ITEM' ? 'mit ' + itemName(p) : m === 'FRIENDSHIP' ? 'Freundschaft' : m.startsWith('LEVEL_') ? 'ab Lv ' + p + ' (Sonderform)' : m.toLowerCase(); }
function itemName(p) { return ({ ITEM_FIRE_STONE: 'Feuerstein', ITEM_WATER_STONE: 'Wasserstein', ITEM_THUNDER_STONE: 'Donnerstein', ITEM_LEAF_STONE: 'Blattstein', ITEM_MOON_STONE: 'Mondstein', ITEM_SUN_STONE: 'Sonnenstein', ITEM_KINGS_ROCK: 'King-Stein', ITEM_METAL_COAT: 'Metallmantel', ITEM_DRAGON_SCALE: 'Drachenschuppe', ITEM_UP_GRADE: 'Up-Grade', ITEM_DEEP_SEA_TOOTH: 'Abysszahn', ITEM_DEEP_SEA_SCALE: 'Abyssplatte' })[p] || p.replace('ITEM_', '').toLowerCase(); }
function eggMoves(id) { const pre = preEvos(); let r = +id; while (pre[r]) r = pre[r]; return DEX.dex[r].eg || []; }
function natureMod(n, i) { if (i === 0) return 1; const up = Math.floor(n / 5) + 1, dn = n % 5 + 1; const ix = [0, 1, 2, 5, 3, 4][i]; return ix === up && up !== dn ? 1.1 : ix === dn && up !== dn ? 0.9 : 1; }
function calcStats(d, mon) { const L = mon.level || 50, iv = mon.ivs || Array(6).fill(15), ev = mon.evs || Array(6).fill(0); return d.b.map((b, i) => i === 0 ? Math.floor((2 * b + iv[i] + Math.floor(ev[i] / 4)) * L / 100) + L + 10 : Math.floor((Math.floor((2 * b + iv[i] + Math.floor(ev[i] / 4)) * L / 100) + 5) * natureMod(mon.nature ?? 12, i))); }
function advice(d) {
  const [hp, at, df, sa, sd, sp] = d.b; const phys = at >= sa + 10, spec = sa >= at + 10, fast = sp >= 85;
  const nat = phys ? (fast ? 'Froh (+Init., −Sp.-Ang.)' : 'Hart (+Angriff, −Sp.-Ang.)') : spec ? (fast ? 'Scheu (+Init., −Angriff)' : 'Mäßig (+Sp.-Ang., −Angriff)') : (fast ? 'Hastig (+Init., −Vert.)' : (df + sd > at + sa ? 'Sacht (+Sp.-Vert., −Sp.-Ang.)' : 'Mild (+Sp.-Ang., −Vert.)'));
  const alt = phys ? (fast ? 'Hart' : 'Froh') : spec ? (fast ? 'Mäßig' : 'Scheu') : 'Ernst';
  const txt = [];
  txt.push(phys ? 'Physischer Angreifer: nimm physische Attacken mit hoher Stärke, am besten vom eigenen Typ (STAB x1,5).' : spec ? 'Spezieller Angreifer: setze auf Spezial-Attacken, am besten vom eigenen Typ (STAB x1,5).' : 'Gemischt: Angriff und Sp.-Angriff sind ähnlich, beide Attackenarten gehen.');
  if (hp + df + sd >= 280) txt.push('Sehr robust: kann viele Treffer einstecken und gut einwechseln.'); else if (hp + df + sd <= 170) txt.push('Zerbrechlich: lieber zuerst zuschlagen und nicht in starke Treffer wechseln.');
  if (fast) txt.push('Schnell: greift fast immer zuerst an, gut zum Ausschalten angeschlagener Gegner.'); else if (sp < 50) txt.push('Langsam: rechne damit, zuerst getroffen zu werden; Status-Attacken oder robuste Partner helfen.');
  if (df >= sd + 30) txt.push('Physisch dick, speziell anfällig: gegen Spezial-Angreifer auswechseln.'); if (sd >= df + 30) txt.push('Speziell dick, physisch anfällig: gegen physische Angreifer auswechseln.');
  return { nat, alt, txt, phys, spec };
}
function bestSet(d, mon, adv) {
  const L = mon.level || 100, pool = new Set();
  d.l.forEach(([lv, id]) => { if (lv <= L) pool.add(id); }); d.tm.forEach(([, id]) => pool.add(id)); d.tu.forEach((id) => pool.add(id)); (mon.moves || []).forEach((id) => pool.add(id));
  const sc = (id) => { const m = DEX.moves[id]; if (!m || m.s === 2 || m.p <= 1) return 0; const want = adv.phys ? 0 : adv.spec ? 1 : m.s; return m.p * (d.t.includes(m.t) ? 1.5 : 1) * (m.s === want ? 1 : 0.55) * (m.a || 100) / 100 * ([8, 63, 76, 120, 153].includes(id) ? 0.5 : 1); };
  const dmg = [...pool].filter((id) => sc(id) > 0).sort((x, y) => sc(y) - sc(x)); const out = [], types = new Set();
  for (const id of dmg) { const t = DEX.moves[id].t; if (types.has(t)) continue; out.push(id); types.add(t); if (out.length === 3) break; }
  const setup = [...pool].find((id) => SETUP.has(id) && (adv.phys ? [14, 339, 349, 97].includes(id) : adv.spec ? [347, 97, 133].includes(id) : true));
  if (setup) out.push(setup); else for (const id of dmg) { if (!out.includes(id)) { out.push(id); break; } }
  return out.slice(0, 4);
}
function catchPlaces(name) {
  const out = [];
  RULES.forEach((t, ti) => t.secs.forEach((s) => s.lines.forEach((l) => { if (ti > 0 && new RegExp('(^|[\\s,:(+])' + name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '([\\s,.;)]|$)').test(l)) out.push([t.title.split(' – ')[0], s.title, l.replace(/^- /, '')]); })));
  return out;
}
let repTab = 0, repArg = null, repGame = null;
const REP_TABS = ['Start', 'Team', 'Kampf', 'Leiter', 'Story', 'Routen', 'Friedhof'];
const curGame = () => running || S.game || 'fr';
const bold = (t) => esc(t).replace(/\*\*(.+?)\*\*/g, '<b>$1</b>');
const tyTag = (t) => `<span style="background:${TYPE_COL[t]}">${DEX.types[t]}</span>`;
let NATD = null;
function byNat(nat) { if (!NATD) { NATD = {}; for (const k in DEX.dex) NATD[DEX.dex[k].d] = DEX.dex[k]; } return NATD[nat]; }
function sonderDex(mon) { const d0 = DEX.dex[mon.species]; if (!mon.sonder) return d0; return { ...d0, n: 'Sonder-' + d0.n, b: (mon.level || 1) >= 32 ? [90, 90, 105, 120, 115, 80] : (mon.level || 1) >= 16 ? [65, 65, 70, 85, 85, 55] : d0.b, tm: (DEX.dex[3] || d0).tm, e: [] }; }
const mult = (mt, types) => types.reduce((f, t) => f * TCHART[mt][t], 1);
const multTxt = (x) => x === 0 ? 'wirkungslos' : x >= 4 ? 'x4 sehr effektiv' : x >= 2 ? 'x2 sehr effektiv' : x <= 0.25 ? 'x¼' : x < 1 ? 'x½ schwach' : 'normal';
const multCls = (x) => x === 0 ? 'm0' : x >= 2 ? 'm2' : x < 1 ? 'mh' : 'm1';
function bestHit(moves, atkTypes, defTypes) { // stärkste eigene Attacke gegen Typen
  let best = null;
  for (const id of moves || []) { const m = DEX.moves[id]; if (!m || m.s === 2 || m.p <= 1) continue; const x = mult(m.t, defTypes), sc = m.p * x * (atkTypes.includes(m.t) ? 1.5 : 1); if (!best || sc > best.sc) best = { id, x, sc, m }; }
  return best;
}
function storyNow(game, badges) { const st = STORY[game] || []; return { list: st, i: Math.min(badges || 0, st.length - 1) }; }

function renderReport(idx) {
  if (idx !== undefined) { repArg = idx; repTab = 1; }
  const live = LAST && LAST.inBattle && LAST.enemy;
  $('#tabs').innerHTML = REP_TABS.map((t, i) => `<button data-r="${i}" class="${i === repTab ? 'on' : ''}${i === 2 && live ? ' live' : ''}">${t}</button>`).join('');
  $('#tabs').onclick = (e) => { if (e.target.dataset.r) { repTab = +e.target.dataset.r; renderReport(); } };
  $('#pbody').innerHTML = [repStart, repTeam, repFight, repLeaders, repStory, repRoutes, repGrave][repTab]();
  $('#pbody').scrollTop = 0;
  $('#pbody').querySelectorAll('[data-go]').forEach((b) => b.onclick = () => { repTab = +b.dataset.go; renderReport(); });
  $('#pbody').querySelectorAll('[data-mon]').forEach((b) => b.onclick = () => { repArg = +b.dataset.mon; renderReport(); });
  $('#pbody').querySelectorAll('[data-game]').forEach((b) => b.onclick = () => { repGame = b.dataset.game; renderReport(); });
}

// ----- Seite 1: Anleitung + Als Nächstes -----
function repStart() {
  const g = curGame(), b = LAST ? LAST.badges : 0, sn = storyNow(g, b), cur = sn.list[sn.i], ng = nextGym(g, b);
  const live = LAST && LAST.inBattle && LAST.enemy;
  return (live ? `<button class="alert" data-go="2">⚔ Du bist im Kampf gegen ${esc(sonderDex(LAST.enemy).n)} · Kampf-Infos ansehen</button>` : '') +
    `<div class="goal"><div class="cls">ALS NÄCHSTES · ${esc(GAMES[g].name)}${LAST && LAST.loc ? ' · du bist in ' + esc(LAST.loc) : ''}</div>` +
    (cur ? `<h3>${esc(cur.t)}</h3><ol>${cur.s.map((x) => `<li>${bold(x)}</li>`).join('')}</ol>` : '') +
    (ng ? `<div class="nextfight"><b>Nächster großer Kampf:</b> ${esc(ng.label)} · Level-Cap <b>${ng.cap}</b>${ng.sub ? ' · ' + esc(ng.sub) : ''}</div>` : '') +
    `<button class="lnk" data-go="4">Ganzer Story-Weg →</button></div>` +
    `<h2>Die Seiten im Bericht</h2><div class="pages">` +
    [['Team', 'Ausführlicher Bericht zu jedem Pokémon in deinem Team: Werte, Attacken, Schwächen, Entwicklung, Tipps.'], ['Kampf', 'Im Kampf: alles zum Gegner, seine Attacken und welches deiner Pokémon am besten passt.'], ['Leiter', 'Alle Arenaleiter, Top 4, Champion, Rivale und Bösewichte mit Teams und Level.'], ['Story', 'Der ganze Weg durchs Spiel, dein aktueller Abschnitt ist markiert.']]
      .map(([t, d], i) => `<button data-go="${i + 1}"><b>${t}</b><span>${d}</span></button>`).join('') + `</div>` +
    `<h2>Anleitung</h2><ul>
      <li><b>Bericht</b> pausiert das Spiel, solange er offen ist. Mit ✕ oben rechts geht es weiter.</li>
      <li><b>Team antippen</b> (blaue Leiste oben): öffnet direkt den Bericht zu diesem Pokémon.</li>
      <li><b>Menü ☰</b> oben links: Info (Regelbuch mit Suche), Bericht, Anruf, Sichern.</li>
      <li><b>Chat</b> unter dem Menü: Nachricht an deinen Partner. Wackelt der Knopf, ist etwas Neues da.</li>
      <li><b>Kasten unter dem Partnerbild</b>: Level-Cap und Team des nächsten Leiters.</li>
      <li><b>Zahnrad ⚙</b> zwischen L und R: Tempo, Schnellspeichern/-laden, Spielstand exportieren, Farbe.</li>
      <li><b>Sichern</b>: legt eine Kopie des Spielstands im Handy ab. Die App sichert außerdem automatisch.</li>
    </ul>
    <h2>Wichtigste Regeln kurz</h2><ul>
      <li>Pro Route nur die erste Begegnung fangen. Euer Fang auf derselben Route ist ein Paar.</li>
      <li>Fällt ein Pokémon, ist es tot, und sein Partner beim anderen auch (Friedhof).</li>
      <li>Kein Pokémon über dem Level-Cap in die Arena.</li>
      <li>Heilitems im Kampf nur so viele, wie der Gegner selbst benutzt hat.</li>
      <li>Shinys und Free-Pokémon darf man immer zusätzlich mitnehmen.</li>
    </ul>`;
}

// ----- Seite 2: Team -----
function repTeam() {
  const party = LAST ? LAST.party.map((m, i) => [m, i]).filter(([m]) => m) : [];
  if (!party.length) return '<p>Noch kein Team erkannt. Sobald du im Spiel Pokémon hast, steht hier zu jedem ein ausführlicher Bericht.</p>';
  if (repArg == null || !LAST.party[repArg]) repArg = party[0][1];
  return `<div class="pick">${party.map(([m, i]) => { const d = sonderDex(m); return `<button data-mon="${i}" class="${i === repArg ? 'on' : ''}${m.hp === 0 ? ' dead' : ''}"><i data-nat="${d.d}" style="${sprStyle(d.d)}"></i><span>${esc(d.n)}</span><small>Lv ${m.level}</small></button>`; }).join('')}</div>` + monDetail(LAST.party[repArg], 'Dein Team');
}
function monDetail(mon, src) {
  const d = sonderDex(mon), adv = advice(d), st = calcStats(d, mon), L = mon.level || 1, tot = d.b.reduce((x, y) => x + y, 0);
  const hpP = mon.maxhp ? Math.round(100 * mon.hp / mon.maxhp) : null;
  let h = `<div class="rep"><div class="spr" data-nat="${d.d}" style="${sprStyle(d.d)}"></div><div><div class="cls">${esc(src)}</div><h2 style="margin:2px 0">${esc(d.n)} <small>Lv ${L}</small></h2><div class="types">${d.t.map(tyTag).join('')}</div>${mon.special ? '<span class="badge">✦ Besonders</span> ' : ''}<div class="cls">#${d.d} · Wesen: ${mon.nature != null ? NATURES[mon.nature] : '?'} · Fähigkeit: ${esc(d.ab.join(' / '))}</div>${hpP != null ? `<div class="hpbar"><i style="width:${hpP}%;background:${hpP > 50 ? '#3ddc6a' : hpP > 20 ? '#f1c40f' : '#e74c3c'}"></i><span>KP ${mon.hp}/${mon.maxhp}</span></div>` : ''}</div></div>`;
  // Werte
  h += `<h3>Werte</h3><div class="cls" style="margin-bottom:3px">Basiswert · echter Wert bei Lv ${L}${mon.ivs ? '' : ' (geschätzt)'}</div>` + d.b.map((v, i) => { const n = natureMod(mon.nature ?? 12, i); return `<div class="stat s4"><span>${STATN[i]}${n > 1 ? ' <b class="up">▲</b>' : n < 1 ? ' <b class="dn">▼</b>' : ''}</span><b>${v}</b><div class="bar"><i style="width:${Math.min(100, v / 1.6)}%;background:${v >= 100 ? '#27ae60' : v >= 70 ? '#f1c40f' : '#e67e22'}"></i></div><b class="real">${st[i]}</b></div>`; }).join('') + `<div class="cls">Summe Basiswerte ${tot}${mon.ivs ? ` · Gene ${mon.ivs.join('/')} · Bonus-Punkte ${mon.evs.join('/')}` : ''}</div>`;
  // Attacken jetzt
  if (mon.moves && mon.moves.length) h += `<h3>Attacken jetzt</h3><table class="mv">${mon.moves.map((id) => mvRow(id)).join('')}</table>`;
  const next = d.l.filter(([lv]) => lv > L).slice(0, 5);
  if (next.length) h += `<h3>Lernt als Nächstes</h3><table class="mv">${next.map(([lv, id]) => mvRow(id, 'Lv ' + lv)).join('')}</table>`;
  // Entwicklung
  const fam = family(mon.species), evo = DEX.dex[mon.species].e.filter(([t]) => t);
  h += `<h3>Entwicklung</h3>${mon.sonder ? '<p class="cls">Sonder-Pokémon: entwickelt sich nicht, die Werte wachsen mit dem Level (ab Lv 16 und Lv 32).</p>' : evo.length ? `<p>Nächste Stufe: ${evo.map(([t, m, p]) => `<b>${esc(DEX.dex[t].n)}</b> ${esc(evoText(m, p))}`).join(' oder ')}. <span class="cls">In der Challenge spätestens ab Lv 40.</span></p>` : '<p>Endstufe erreicht.</p>'}<ul>${fam.map(([id, dep]) => `<li style="margin-left:${dep * 14}px">${id === mon.species ? '<b>' : ''}${esc(DEX.dex[id].n)}${id === mon.species ? '</b>' : ''}</li>`).join('')}</ul>`;
  // Typen
  const mul = defMult(d.t), grp = (f) => mul.filter(([, x]) => x === f).map(([t]) => tyTag(t)).join('');
  const off = [0, 1, 2, 3, 4, 5, 6, 7, 8, 10, 11, 12, 13, 14, 15, 16, 17].filter((t) => d.t.some((a) => TCHART[a][t] === 2));
  h += `<h3>Typen</h3>${[['x4', 4], ['x2', 2], ['x½', 0.5], ['x¼', 0.25], ['immun', 0]].filter(([, f]) => grp(f)).map(([l, f]) => `<div class="stat" style="grid-template-columns:52px 1fr"><b>${l}</b><div class="types">${grp(f)}</div></div>`).join('')}<div class="cls">Eigene Typ-Attacken sehr effektiv gegen:</div><div class="types">${off.map(tyTag).join('') || '–'}</div>`;
  // Nächster Leiter
  const ng = nextGym(curGame(), LAST ? LAST.badges : 0);
  if (ng && ng.team.length) {
    const rows = ng.team.map((p) => { const e = byNat(p.nat); if (!e) return ''; const hit = bestHit(mon.moves, d.t, e.t); const dang = Math.max(...e.t.map((t) => mult(t, d.t))); return `<tr><td>${esc(p.name)} ${p.lv}</td><td class="${hit ? multCls(hit.x) : ''}">${hit ? esc(hit.m.n) + ' ' + multTxt(hit.x).split(' ')[0] : '–'}</td><td class="${multCls(dang)}">${dang >= 2 ? 'Gefahr x' + dang : dang < 1 ? 'hält gut aus' : 'normal'}</td></tr>`; }).join('');
    h += `<h3>Gegen ${esc(ng.label)}</h3><table class="mv"><tr class="cls"><td>Gegner</td><td>Deine beste Attacke</td><td>Seine Typ-Attacken</td></tr>${rows}</table>`;
  }
  // Empfehlung
  h += `<h3>Spielweise und Empfehlung</h3><p style="margin:2px 0">Wesen: <b>${adv.nat}</b>, Alternative: ${adv.alt}</p><ul>${adv.txt.map((t) => `<li>${t}</li>`).join('')}</ul><div class="cls">Empfohlenes Moveset:</div><table class="mv">${bestSet(d, mon, adv).map((id) => mvRow(id)).join('')}</table>`;
  // Fundorte + alle Attacken
  const places = catchPlaces(d.n.replace(/^Sonder-/, '')), eg = eggMoves(mon.species);
  h += `<h3>Fundorte in der Challenge</h3>${places.length ? '<ul>' + places.map(([g, s, l]) => `<li><b>${esc(g)}</b> · ${esc(s)}: ${esc(l)}</li>`).join('') + '</ul>' : '<p class="cls">Nicht in den Routenlisten, eventuell nur durch Entwicklung.</p>'}`;
  h += `<details><summary>Alle Level-Attacken</summary><table class="mv">${d.l.map(([lv, id]) => mvRow(id, lv)).join('')}</table></details>`;
  h += `<details><summary>TMs und VMs</summary><table class="mv">${d.tm.map(([k, id]) => mvRow(id, k.replace('HM', 'VM'))).join('')}</table></details>`;
  if (d.tu.length) h += `<details><summary>Attacken-Lehrer</summary><table class="mv">${d.tu.map((id) => mvRow(id, '')).join('')}</table></details>`;
  if (eg.length) h += `<details><summary>Ei-Attacken</summary><table class="mv">${eg.map((id) => mvRow(id, '')).join('')}</table></details>`;
  return h;
}

// ----- Seite 3: Kampf -----
function repFight() {
  const g = curGame(), ng = nextGym(g, LAST ? LAST.badges : 0);
  if (!LAST || !LAST.inBattle || !LAST.enemy) return `<p>Gerade läuft kein Kampf. Sobald du kämpfst, steht hier alles zum Gegner: Typen, Attacken, Schwächen und welches deiner Pokémon am besten passt.</p>` + (ng ? `<p>Nächster großer Kampf: <b>${esc(ng.label)}</b>, Cap ${ng.cap}. Seine Pokémon findest du unter <button class="lnk" data-go="3">Leiter</button>.</p>` : '') + rivalBox(g);
  const e = LAST.enemy, d = sonderDex(e), est = calcStats(d, e), hpP = e.maxhp ? Math.round(100 * e.hp / e.maxhp) : null;
  let h = `<div class="rep"><div class="spr" data-nat="${d.d}" style="${sprStyle(d.d)}"></div><div><div class="cls">GEGNER IM KAMPF</div><h2 style="margin:2px 0">${esc(d.n)} <small>Lv ${e.level}</small></h2><div class="types">${d.t.map(tyTag).join('')}</div>${e.special ? '<span class="badge">✦ Besonders</span>' : ''}<div class="cls">Fähigkeit: ${esc(d.ab.join(' / '))} · Initiative ca. ${est[5]}</div>${hpP != null ? `<div class="hpbar"><i style="width:${hpP}%;background:${hpP > 50 ? '#3ddc6a' : hpP > 20 ? '#f1c40f' : '#e74c3c'}"></i><span>KP ca. ${hpP}%</span></div>` : ''}</div></div>`;
  if (LAST.trainerBattle && LAST.enemyParty.length) {
    const rival = g === 'fr' && LAST.enemyParty.some((m) => [4, 5, 6].includes((DEX.dex[m.species] || {}).d));
    h += `<h3>${rival ? 'Rivale Blau – sein ganzes Team' : 'Ganzes Team des Trainers'}</h3><div class="lteam">${LAST.enemyParty.map((m) => { const x = DEX.dex[m.species] || {}; return `<div class="lmon${m === e ? ' ace' : ''}"><i data-nat="${x.d}" style="${sprStyle(x.d)}"></i><span>${esc(x.n || '?')}</span><b>${m.level}</b></div>`; }).join('')}</div>`;
  }
  h += `<h3>Schwächen des Gegners</h3>${weakShort(d.t)}`;
  // Gegner-Attacken
  const party = LAST.party.map((m, i) => [m, i]).filter(([m]) => m && m.hp > 0);
  if (e.moves && e.moves.length) h += `<h3>Seine Attacken</h3><table class="mv">${e.moves.map((id) => { const m = DEX.moves[id]; if (!m) return ''; const hit = party.filter(([p]) => m.s !== 2 && mult(m.t, sonderDex(p).t) >= 2).map(([p]) => sonderDex(p).n); return mvRow(id) + (hit.length ? `<tr><td colspan="6" class="warn">⚠ sehr effektiv gegen ${esc(hit.join(', '))}</td></tr>` : ''); }).join('')}</table>`;
  // Wer passt?
  const rows = party.map(([p]) => {
    const pd = sonderDex(p), hit = bestHit(p.moves, pd.t, d.t), dang = Math.max(0, ...(e.moves || []).map((id) => DEX.moves[id]).filter((m) => m && m.s !== 2 && m.p > 1).map((m) => mult(m.t, pd.t)));
    const spd = calcStats(pd, p)[5], faster = spd > est[5];
    const score = (hit ? hit.x * (pd.t.includes(hit.m.t) ? 1.5 : 1) : 0.3) - (dang >= 2 ? 1.2 : dang < 1 ? -0.4 : 0) + (faster ? 0.3 : 0);
    return { p, pd, hit, dang, faster, score };
  }).sort((a, b) => b.score - a.score);
  h += `<h3>Welches deiner Pokémon passt?</h3><table class="mv fit"><tr class="cls"><td></td><td>Beste Attacke</td><td>Gefahr</td><td>Schneller?</td></tr>${rows.map((r, i) => `<tr${i === 0 ? ' class="best"' : ''}><td><b>${esc(r.pd.n)}</b> ${r.p.level}</td><td class="${r.hit ? multCls(r.hit.x) : ''}">${r.hit ? esc(r.hit.m.n) + ' · ' + multTxt(r.hit.x).split(' ')[0] : '–'}</td><td class="${multCls(r.dang)}">${r.dang >= 2 ? 'x' + r.dang : r.dang && r.dang < 1 ? 'wenig' : 'normal'}</td><td>${r.faster ? 'ja' : 'nein'}</td></tr>`).join('')}</table><p class="cls">Oben steht die beste Wahl: starke Attacke, wenig Gefahr, möglichst schneller.</p>`;
  h += `<h3>Regeln im Kampf</h3><ul><li>Heilitems nur so viele, wie der Gegner selbst benutzt hat.</li>${ng ? `<li>Level-Cap jetzt: <b>${ng.cap}</b> (${esc(ng.label)}).</li>` : ''}<li>Fällt ein Pokémon, ist sein Paar beim Partner auch tot.</li></ul>`;
  h += `<details><summary>Ganzer Bericht zu ${esc(d.n)}</summary>${monDetail(e, 'Gegner')}</details>`;
  return h;
}

// Rivalenkämpfe (aus dem Regelbuch): wann, wie viele Pokémon, Ass-Level
function rivalBox(g) {
  const tab = RULES.find((t) => t.title === GAMES[g].tab); if (!tab) return '';
  const sec = tab.secs.find((x) => /^Rivale/.test(x.title)); if (!sec) return '';
  const line = sec.lines.find((l) => /\|/.test(l)); if (!line) return '';
  const b = LAST ? LAST.badges : 0, minB = g === 'fr' ? [0, 0, 1, 2, 4, 6, 8] : [];
  const items = line.replace(/^-\s*/, '').split('|').map((x) => x.trim());
  let nextShown = false;
  const rows = items.map((it, i) => { const done = minB.length && i < minB.length - 1 && b > minB[i] && b >= minB[i + 1]; const next = !done && !nextShown; if (next) nextShown = true; return `<li class="${done ? 'cls' : ''}">${next ? '👉 <b>' : ''}${esc(it)}${next ? '</b> (wahrscheinlich als Nächstes)' : ''}</li>`; }).join('');
  return `<h3>${esc(sec.title)}</h3><ul>${rows}</ul><p class="cls">${esc((sec.lines[0] || '').replace(/^- /, ''))} Im Kampf siehst du hier sein ganzes Team mit Level.</p>`;
}
// ----- Seite 4: Leiter & Gegner -----
function repLeaders() {
  const g = repGame || curGame(), tab = RULES.find((t) => t.title === GAMES[g].tab), mine = g === curGame(), b = mine && LAST ? LAST.badges : -1;
  let h = `<div class="pick games">${ORDER.map((k) => `<button data-game="${k}" class="${k === g ? 'on' : ''}">${esc(GAMES[k].name.replace(' (Johto)', ''))}</button>`).join('')}</div>`;
  if (!tab) return h + '<p>Keine Daten.</p>';
  const monRow = (line) => `<div class="lteam">${parseTeam(line.replace(/^-\s*/, "")).map((p) => p.nat ? `<div class="lmon${p.ace ? ' ace' : ''}"><i data-nat="${p.nat}" style="${sprStyle(p.nat)}"></i><span>${esc(p.name)}</span><b>${p.lv}</b></div>` : `<span class="cname">${esc(p.name)} ${p.lv}</span>`).join('')}</div>`;
  for (const s of tab.secs) {
    const om = s.title.match(/^Orden (\d+) – (.+)$/);
    if (om) {
      const n = +om[1], st = b >= n ? 'done' : b + 1 === n ? 'now' : '';
      h += `<div class="lcard ${st}"><div class="lh"><b>${esc(om[2])}</b><span>${st === 'done' ? '✓ besiegt' : st === 'now' ? 'ALS NÄCHSTES' : 'Orden ' + n}</span></div>${monRow(s.lines.find((l) => /\d/.test(l)) || '')}${s.lines.slice(1).map((l) => `<p class="cls">${esc(l.replace(/^- /, ''))}</p>`).join('')}</div>`;
    } else if (/^Top 4/.test(s.title)) {
      h += `<h2>${esc(s.title)}</h2>` + s.lines.map((l) => { const m = l.replace(/^- /, '').match(/^([^:]+):\s*(.+)$/); return m ? `<div class="lcard ${b >= 8 ? 'now' : ''}"><div class="lh"><b>${esc(m[1])}</b></div>${monRow(m[2])}</div>` : ''; }).join('');
    } else if (/^(Rivale|Team|Free)/.test(s.title)) {
      h += `<h2>${esc(s.title)}</h2><ul>${s.lines.map((l) => `<li>${esc(l.replace(/^- /, ''))}</li>`).join('')}</ul>`;
    }
  }
  return h;
}

// ----- Seite 6: Routen (erste Begegnung) -----
function repRoutes() {
  const mine = running ? getRoutes() : {}, theirs = (isTwo() && PARTNER && PARTNER.routes) || null;
  const names = [...new Set([...Object.keys(mine), ...Object.keys(theirs || {})])].sort((a, b) => ((mine[a] || theirs[a]).ts) - ((mine[b] || theirs[b]).ts));
  const ICON = { gefangen: '✅', besiegt: '⚔️', geflohen: '🏃' };
  const cell = (x) => x ? `<td><i class="rmon" data-nat="${(DEX.dex[x.species] || {}).d || 0}" style="${sprStyle((DEX.dex[x.species] || {}).d || 0)}"></i> ${esc((DEX.dex[x.species] || {}).n || '?')} ${x.level}<br><small>${ICON[x.result] || ''} ${x.result}</small></td>` : '<td class="cls">noch offen</td>';
  let h = `<p class="cls">Pro Route zählt nur die erste wilde Begegnung. ✅ gefangen, ⚔️ besiegt, 🏃 geflohen. Danach ist die Route verbraucht. Shinys und Geschenke zählen nicht.</p>`;
  if (!names.length) return h + '<p>Noch keine Begegnung erfasst. Sobald du gegen ein wildes Pokémon kämpfst, steht es hier.</p>';
  h += `<table class="mv routes"><tr class="cls"><td>Route</td><td>${esc(S.me)}</td>${theirs ? `<td>${esc($('#pName').textContent)}</td>` : ''}</tr>`;
  h += names.map((n) => `<tr><td><b>${esc(n)}</b></td>${cell(mine[n])}${theirs ? cell(theirs[n]) : ''}</tr>`).join('') + '</table>';
  return h;
}

// ----- Seite 7: Friedhof -----
function repGrave() {
  const g = graveyard();
  const card = (m, who) => m ? `<div class="grave"><i data-nat="${(DEX.dex[m.species] || {}).d || 0}" style="${sprStyle((DEX.dex[m.species] || {}).d || 0)}"></i><b>${esc(m.name)}</b><small>${esc(who)} · Lv ${m.level}</small></div>` : `<div class="grave empty"><b>?</b><small>${esc(who)}</small></div>`;
  return `<p class="cls">Stirbt ein Pokémon, ist sein Paar beim Partner (gleicher Fangort) auch tot. Tote Paare gehören in die Friedhof-Box und werden nicht mehr benutzt.${S.mode === 'soft' ? ' Im Soft-Modus können die Starter nicht sterben.' : ''}</p>` +
    (g.length ? g.map((x) => `<div class="gpair"><div class="gh"><b>✝ ${esc(x.place)}</b><span>${new Date(x.ts).toLocaleDateString('de-DE')} · ausgelöst von ${esc(x.by)}</span></div><div class="gmons">${card(x.myMon, S.me)}<span>⛓</span>${card(x.partnerMon, $('#pName').textContent)}</div></div>`).join('') : '<p>Noch keine Toten. Weiter so!</p>');
}

// ----- Seite 5: Story -----
function repStory() {
  const g = repGame || curGame(), mine = g === curGame(), sn = storyNow(g, mine && LAST ? LAST.badges : 0);
  let h = `<div class="pick games">${ORDER.map((k) => `<button data-game="${k}" class="${k === g ? 'on' : ''}">${esc(GAMES[k].name.replace(' (Johto)', ''))}</button>`).join('')}</div>`;
  if (mine && LAST && LAST.loc) h += `<p class="cls">Du bist gerade in <b>${esc(LAST.loc)}</b> und hast ${LAST.badges} Orden.</p>`;
  h += sn.list.map((x, i) => { const st = !mine ? '' : i < sn.i ? 'done' : i === sn.i ? 'now' : 'later'; return `<details class="story ${st}"${st === 'now' || !mine ? ' open' : ''}><summary>${st === 'done' ? '✓ ' : st === 'now' ? '➜ ' : ''}${esc(x.t)}</summary><ol>${x.s.map((y) => `<li>${bold(y)}</li>`).join('')}</ol></details>`; }).join('');
  return h;
}
function weakShort(types) { const mul = defMult(types); const w = mul.filter(([, x]) => x >= 2), r = mul.filter(([, x]) => x > 0 && x < 1), i = mul.filter(([, x]) => x === 0); const ty = ([t, x]) => `<span style="background:${TYPE_COL[t]}">${DEX.types[t]}${x === 4 ? ' x4' : ''}</span>`; return `<div class="types"><b class="cls">Schwach:</b> ${w.map(ty).join('') || '–'}</div><div class="types"><b class="cls">Resistent:</b> ${r.map(ty).join('') || '–'}${i.length ? ' <b class="cls">Immun:</b> ' + i.map(ty).join('') : ''}</div>`; }
function mvRow(id, lv) {
  const m = DEX.moves[id]; if (!m) return '';
  return `<tr>${lv != null ? `<td class="cls">${lv}</td>` : ''}<td>${esc(m.n)}</td><td><span class="types"><span style="background:${TYPE_COL[m.t]}">${DEX.types[m.t]}</span></span></td><td class="cls">${['physisch', 'speziell', 'Status'][m.s]}</td><td>${m.p > 1 ? m.p : '–'}</td><td class="cls">${m.a ? m.a + '%' : '–'}</td></tr>`;
}

// ---------- Knöpfe ----------
function bindUi() {
  $('#bSide').onclick = () => $('#sideMenu').classList.toggle('open');
  $('#fold').addEventListener('click', () => setTimeout(() => $('#sideMenu').classList.remove('open'), 150));
  $('#bInfo').onclick = () => panelMode === 'info' ? closePanel() : openPanel('info');
  $('#bReport').onclick = () => panelMode === 'report' ? closePanel() : openPanel('report');
  $('#pclose').onclick = closePanel;
  $('#myTeam').onclick = (e) => { const i = e.target.closest('.mon')?.dataset.idx; if (i != null) { if (EMU) try { EMU.pauseGame(); } catch (e) { } panelMode = 'report'; $('#panel').classList.remove('hidden'); renderReport(+i); } };
  $('#bCall').onclick = () => { const t = localStorage.getItem('slc_tg'); if (t) location.href = 'https://t.me/' + t; else toast('Anruf-Knopf: im Zweispieler mit Telegram verbunden'); };
  $('#bRec').onclick = () => { if (isRecording()) stopRec(toast); else if (!EMU) toast('Erst ein Spiel starten'); else startRec(toast); };
  $('#recBadge').onclick = () => stopRec(toast);
  $('#bSave').onclick = async () => { if (!EMU) return toast('Noch kein Spiel geladen'); await setResumePoint(); await backupSave(); const both = coop() && netSend({ t: 'jsave' }); toast(both ? `Gesichert, ${$('#pName').textContent} wurde mitgesichert` : 'Gesichert: hier geht es beim nächsten Öffnen weiter', 3000); };
  $('#bMenu').onclick = () => $('#menu').classList.toggle('hidden');
  $('#menu').onclick = async (e) => {
    const a = e.target.dataset.act; if (!a) return; $('#menu').classList.add('hidden');
    if (a === 'qsave') { if (EMU) { EMU.saveStateSlot(1, 0); snap('quick'); const both = coop() && netSend({ t: 'jqsave' }); toast(both ? 'Schnell gespeichert, beide Spiele' : 'Schnell gespeichert'); } else toast('Noch kein Spiel geladen'); }
    if (a === 'refresh') refreshKeepState();
    if (a === 'techinfo') techInfo();
    if (a === 'qload') { if (!EMU) toast('Noch kein Spiel geladen'); else if (coop()) { netSend({ t: 'jqload_req' }); toast(`Frage ${$('#pName').textContent}, ob ihr beide zurückladet …`, 4000); } else { const ok = EMU.loadStateSlot(1, 0); toast(ok === false ? 'Noch kein Schnellspeicher' : 'Schnell geladen'); } }
    if (a === 'mute') { S.mute = !S.mute; saveS(); applyMute(); toast(S.mute ? 'Spielton aus. Sprachnachrichten hörst du trotzdem.' : 'Spielton an'); }
    if (a === 'speed') { const L = [2.5, 1, 1.5, 2, 3, 4]; S.speed = L[(L.indexOf(S.speed) + 1) % L.length]; saveS(); if (EMU) applySpeed(); $('#menu [data-act=speed]').textContent = 'Tempo: x' + String(S.speed).replace('.', ','); toast('Tempo x' + String(S.speed).replace('.', ',')); }
    if (a === 'export') exportSave();
    if (a === 'import') pickFile('.sav', (f) => EMU && EMU.uploadSaveOrSaveState(f, () => { toast('Importiert, Spiel startet neu'); EMU.quickReload(); }));
    if (a === 'skin') { const k = Object.keys(SKINS), n = k[(k.indexOf(S.skin) + 1) % k.length]; S.skin = n; saveS(); document.body.dataset.skin = n; }
    if (a === 'home') { await backupSave(); location.replace(location.pathname); }
  };
  document.addEventListener('visibilitychange', () => { if (document.hidden) backupSave(); });
  addEventListener('pagehide', () => { try { EMU && EMU.FSSync(); } catch (e) { } });
}

// ---------- Demo (nur für Vorschaubilder) ----------
function startDemo() {
  $('#canvas').classList.add('hidden'); const im = $('#demoimg'); im.src = qs.get('own') || 'demo/own.png'; im.classList.remove('hidden');
  $('#pwait').classList.add('hidden'); const pc = $('#partner'); pc.querySelector('canvas').remove(); pc.insertAdjacentHTML('afterbegin', `<img src="${qs.get('partner') || 'demo/partner.png'}">`);
  const mk = (arr, lv = 28) => arr.map((s, i) => { const d = DEX.dex[s]; const L = lv + (i % 3); return { species: s, hp: i === 3 ? 20 : 80, maxhp: 80, level: L, nature: (i * 7) % 25, moves: d ? [...new Set(d.l.filter(([l]) => l <= L).map(([, id]) => id))].slice(-4) : [], met: i }; });
  LAST = { party: mk([6, 25, 149, 94, 131, 248]).map((m, i) => i === 1 ? { ...m, special: true } : m), loc: 'Route 3', badges: 3, inBattle: true, enemy: { species: 95, level: 15, hp: 30, maxhp: 44, nature: 3, moves: [33, 88, 103, 20], ivs: [20, 25, 18, 10, 14, 22], evs: [0, 0, 0, 0, 0, 0] } };
  if (qs.get('rtab')) repTab = +qs.get('rtab');
  $('#pTeam').innerHTML = mk([3, 65, 143, 59, 130, 112]).map((m, i) => monEl(m, i)).join(''); $('#pLoc').textContent = 'Route 4 · 3 Orden'; renderCap();
  renderTeams(); if (qs.has('dead')) guardDead(LAST);
  if (qs.get('panel')) { openPanel(qs.get('panel')); if (qs.get('rtab')) { repTab = +qs.get('rtab'); renderReport(); } }
}

// ---------- Start ----------
(async () => {
  await loadData();
  if (qs.get('testrom')) { const b = new Uint8Array(await (await fetch(qs.get('testrom'))).arrayBuffer()); await dbPut('roms', 'fr', b); }
  initStart(); bindButtons(); bindUi();
  $('#menu [data-act=speed]').textContent = 'Tempo: x' + String(S.speed).replace('.', ',');
  applyMute();
  if (qs.get('join')) {
    const r = qs.get('join').slice(0, 40), role = qs.get('role') === 'Dennis' ? 'Dennis' : 'Justin';
    if (S.legacyRoom === undefined) S.legacyRoom = S.room || '';
    if (S.room && S.rooms && !S.rooms[S.room]) S.rooms[S.room] = { me: S.me, used: Date.now() - 1 };
    S.rooms = S.rooms || {}; S.players = '2'; S.game = 'fr'; S.room = r; S.me = role;
    S.rooms[r] = { ...(S.rooms[r] || {}), me: role, myName: (qs.get('to') || '').slice(0, 20), partnerName: (qs.get('from') || '').slice(0, 20), used: Date.now() };
    saveS(); history.replaceState(null, '', location.pathname); initStart();
    toast(`Raum von ${S.rooms[r].partnerName || 'deinem Partner'} übernommen. Feuerrot-Datei laden, dann Weiterspielen.`, 6000);
  }
  if (qs.has('play')) startGame();
})();
