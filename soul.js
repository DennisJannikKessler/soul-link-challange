// Soul-Link im Zweispieler: Teams austauschen, Tod erkennen, Paar beim Partner mit-töten, Friedhof.
// Paar = gleicher Fangort (Met-Location-Byte). Daten laufen über die Chat-Verbindung (chat.js).
import { netSend, onNet } from './chat.js?v=33';

const FR_MET = { 88: 'Alabastia', 89: 'Vertania City', 90: 'Marmoria City', 91: 'Azuria City', 92: 'Lavandia', 93: 'Orania City', 94: 'Prismania City', 95: 'Fuchsania City', 96: 'Zinnoberinsel', 97: 'Indigo-Plateau', 98: 'Saffronia City', 99: 'Route 4', 100: 'Route 10' };
for (let r = 1; r <= 25; r++) FR_MET[100 + r] = 'Route ' + r;
Object.assign(FR_MET, { 126: 'Vertania-Wald', 127: 'Mondberg', 128: 'M.S. Anne', 129: 'Untergrundweg', 130: 'Untergrundweg', 131: 'Digdas Höhle', 132: 'Siegesstraße', 133: 'Rocket-Versteck', 134: 'Silph Co.', 135: 'Pokémon-Villa', 136: 'Safari-Zone', 137: 'Pokémon-Liga', 138: 'Felstunnel', 139: 'Seeschauminseln', 140: 'Pokémon-Turm', 141: 'Azuria-Höhle', 142: 'Kraftwerk', 143: 'Eiland 1', 144: 'Eiland 2', 145: 'Eiland 3', 150: 'Feuerweg', 175: 'Glutberg', 176: 'Beerenwald', 255: 'Tausch/Geschenk' });
export const metName = (game, met) => (game === 'fr' ? FR_MET[met] : null) || 'Fangort ' + met;

let G = null; // { key, game, me, partner, mode, dead: { [met]: {...} }, onChange }
export function initSoul({ game, me, partner, room, mode, onChange, toast, epoch }) {
  const key = `slc_dead_${game}_${room ? 'zwei_' + room : 'einzel'}`;
  G = { key, game, me, partner, mode, room, onChange, toast, epoch: epoch || (() => 0), dead: JSON.parse(localStorage.getItem(key) || '{}'), lastSent: '' };
  G.pkey = `slc_pstate_${game}_${room ? 'zwei_' + room : 'einzel'}`;
  try { G.partnerState = JSON.parse(localStorage.getItem(G.pkey) || 'null'); } catch (e) { }
  onNet('state', (d) => {
    const ts = d._old ? (d._ts || 0) : Date.now();
    if (d._old && G.partnerState && (G.partnerState.ts || 0) >= ts) return; // gespeicherter Stand ist älter
    G.partnerState = { ...d, ts }; localStorage.setItem(G.pkey, JSON.stringify(G.partnerState)); G.onChange && G.onChange();
  });
  onNet('death', (d) => { if (d.ep !== G.epoch()) return; markDead(d.met, d.mon, d.by, true, d.fight); bigAlert(d); }); // ep = Spielrunde, alte Tode aus einem früheren Spiel ignorieren
  onNet('hello', () => { G.lastSent = ''; sendDeadList(); });
  onNet('deadlist', (d) => { let ch = false; for (const [met, x] of Object.entries(d.dead || {})) if (x && x.ep === G.epoch() && !live(G.dead[met])) { G.dead[met] = { ...x, until: x.fight && !doneFights().includes(x.fight.sig) ? x.fight : undefined }; ch = true; } if (ch) { store(); G.onChange && G.onChange(); } });
  return G;
}
const store = () => localStorage.setItem(G.key, JSON.stringify(G.dead));
function sendDeadList() { netSend({ t: 'deadlist', dead: G.dead }); }
export const partnerState = () => G && G.partnerState;
// Paar-Schlüssel: Fangort. Die festen Starter (Sonder-Bisasam / Tanhel-Linie) bilden ein eigenes Paar,
// sonst würden Starter und Zusatz-Starter (beide aus dem Labor) vermischt.
export const isStarter = (m) => !!(m && (m.sonder || [398, 399, 400].includes(m.species)));
export const pairKey = (m) => (isStarter(m) ? m.met + 's' : String(m.met));
const keyMet = (k) => parseInt(k, 10);
const live = (x) => !!(x && x.ep && x.ep === G.epoch());
// Stirbt das Pokémon des Partners in einem Arena-/Rivalen-/Top-4-Kampf, darf ich mein Gegenstück noch bis
// einschließlich MEINES Kampfes gegen denselben Gegner benutzen (Dennis 14.12.). Erst danach ist es tot.
export const isDeadMet = (key) => !!(G && live(G.dead[key]) && !G.dead[key].until);
export const pendingDeath = (key) => (G && live(G.dead[key]) && G.dead[key].until) || null;
const doneKey = () => G.key.replace('slc_dead_', 'slc_fights_') + '_' + G.epoch();
const doneFights = () => { try { return JSON.parse(localStorage.getItem(doneKey()) || '[]'); } catch (e) { return []; } };
// Am Ende jedes eigenen Boss-Kampfes aufrufen: aufgeschobene Tode zu diesem Gegner werden jetzt endgültig.
export function fightDone(fight) {
  if (!G || !fight) return;
  const d = doneFights(); if (!d.includes(fight.sig)) { d.push(fight.sig); localStorage.setItem(doneKey(), JSON.stringify(d)); }
  let n = 0; for (const x of Object.values(G.dead)) if (x.until && x.until.sig === fight.sig) { delete x.until; n++; }
  if (n) { store(); G.onChange && G.onChange(); G.toast && G.toast(`☠ Kampf vorbei: ${n === 1 ? 'dein Partner-Pokémon ist' : n + ' Partner-Pokémon sind'} jetzt tot.`, 5000); }
}
export const graveyard = () => G ? Object.entries(G.dead).filter(([, x]) => live(x)).map(([met, x]) => ({ met: keyMet(met), place: metName(G.game, keyMet(met)) + (/s$/.test(met) ? ' (Starter)' : ''), ...x })).sort((a, b) => b.ts - a.ts) : [];

// Starter sind im Soft-Modus unsterblich (Dennis: Sonder-Bisasam, Justin: Tanhel-Linie)
const immortal = (m, natOf) => G.mode === 'soft' && (m.sonder || [374, 375, 376].includes(natOf(m.species)));

// Eigenen Stand senden (nur wenn er sich geändert hat)
export function shareState(last, nameOf) {
  if (!G || !last) return;
  const party = last.party.map((m) => m && { species: m.species, level: m.level, hp: m.hp, maxhp: m.maxhp, met: m.met, pid: m.pid, special: m.special, sonder: m.sonder });
  const msg = { t: 'state', party, loc: last.loc, badges: last.badges, inBattle: last.inBattle, routes: last.routes || {} };
  const sig = JSON.stringify(msg);
  if (sig !== G.lastSent || Date.now() - (G.lastSentAt || 0) > 60000) { G.lastSent = sig; G.lastSentAt = Date.now(); netSend(msg); }
}

// Wer im Kampf auf 0 KP fällt, ist tot (außer unsterbliche Starter). Schon während des Kampfes merken,
// weil das Spiel nach einer Niederlage (Ohnmacht) alle im Pokémon-Center heilt.
let wasInBattle = false, fainted = new Map(), startPids = new Set();
export function checkDeaths(last, nameOf, natOf) {
  if (!G || !last) return;
  if (last.inBattle && !wasInBattle) startPids = new Set(last.party.filter((m) => m && m.hp > 0).map((m) => m.pid)); // nur wer gesund in den Kampf ging, kann darin sterben
  if (last.inBattle) {
    for (const m of last.party) if (m && startPids.has(m.pid)) { if (m.hp === 0) fainted.set(m.pid, m); else if (fainted.has(m.pid)) fainted.delete(m.pid); }
  }
  if (last.inBattle) G.fight = last.fight || G.fight || null;
  const ended = wasInBattle && !last.inBattle; wasInBattle = last.inBattle;
  if (!ended) return;
  for (const m of last.party) if (m && m.hp === 0 && startPids.has(m.pid)) fainted.set(m.pid, m);
  const list = [...fainted.values()]; fainted = new Map();
  for (const m of list) {
    if (immortal(m, natOf) || isDeadMet(pairKey(m))) continue;
    const mon = { species: m.species, name: nameOf(m.species), level: m.level };
    markDead(pairKey(m), mon, G.me, false);
    const fight = last.fight || G.fight || null;
    if (fight) G.dead[pairKey(m)].fight = fight, store();
    netSend({ t: 'death', ep: G.epoch(), met: pairKey(m), mon, by: G.me, place: metName(G.game, m.met), fight });
    G.toast && G.toast(`☠ ${mon.name} (${metName(G.game, m.met)}) ist gestorben. ${G.room ? G.partner + ' wurde benachrichtigt.' : ''}`, 5000);
  }
  G.fight = null;
}

function markDead(met, mon, by, fromPartner, fight) {
  const had = live(G.dead[met]);
  const x = had ? G.dead[met] : { ts: Date.now(), by, ep: G.epoch() };
  if (fromPartner) { x.partnerMon = mon; if (!had && fight && !doneFights().includes(fight.sig)) x.until = fight; }
  else { x.myMon = mon; delete x.until; }
  G.dead[met] = x; store(); G.onChange && G.onChange();
}

function bigAlert(d) {
  const box = document.querySelector('#deathBox');
  const place = d.place || metName(G.game, keyMet(d.met));
  document.querySelector('#deathText').innerHTML = `<b>${esc(d.by)}${/[sxzß]$/i.test(d.by) ? '’' : 's'} ${esc(d.mon.name)}</b> (Lv ${d.mon.level}) ist auf <b>${esc(place)}</b> gestorben.<br><br>Dein Pokémon von <b>${esc(place)}</b> ist damit auch tot. Leg es in die <b>Friedhof-Box</b> und nutze es nicht mehr.`;
  const x = G.dead[d.met];
  if (x && x.until) document.querySelector('#deathText').innerHTML += `<br><br>⏳ Es passierte im Kampf gegen <b>${esc(x.until.name)}</b>. Dein Pokémon von <b>${esc(place)}</b> darf noch bis einschließlich <b>deines</b> Kampfes gegen ${esc(x.until.name)} mitkämpfen. Danach ist es tot.`;
  box.classList.remove('hidden');
  document.querySelector('#deathOk').onclick = () => box.classList.add('hidden');
  navigator.vibrate && navigator.vibrate([200, 100, 200]);
}
const esc = (t) => String(t).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
