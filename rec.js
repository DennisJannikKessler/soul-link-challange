// Bildschirmaufnahme nur vom Spielbild (ohne Mikro), scharf hochskaliert, für TikTok/Reels.
// Format: Hochkant 1080x1920, Spielbild 1080x720 (4,5-fach, pixelgenau) in der Mitte, oben/unten schwarz für Text.
const $ = (s) => document.querySelector(s);
let R = null;

function pickType() {
  for (const t of ['video/mp4;codecs=avc1', 'video/mp4', 'video/webm;codecs=vp9', 'video/webm;codecs=vp8', 'video/webm'])
    if (window.MediaRecorder && MediaRecorder.isTypeSupported && MediaRecorder.isTypeSupported(t)) return t;
  return '';
}

export function isRecording() { return !!R; }

export async function startRec(toast) {
  if (R) return;
  const src = $('#canvas');
  if (!src || !src.captureStream || !window.MediaRecorder) { toast('Aufnahme geht auf diesem Gerät nicht'); return; }
  const W = 1080, H = 1920, GW = 1080, GH = 720, GY = Math.round((H - GH) / 2);
  const out = document.createElement('canvas'); out.width = W; out.height = H;
  const ctx = out.getContext('2d'); ctx.imageSmoothingEnabled = false;
  ctx.fillStyle = '#000'; ctx.fillRect(0, 0, W, H);
  // Spielbild über einen Video-Umweg lesen (klappt auch, wenn der Emulator per WebGL zeichnet)
  const vid = document.createElement('video'); vid.muted = true; vid.playsInline = true; vid.srcObject = src.captureStream(60);
  try { await vid.play(); } catch (e) { }
  const type = pickType();
  const stream = out.captureStream(60);
  const mr = new MediaRecorder(stream, type ? { mimeType: type, videoBitsPerSecond: 10_000_000 } : { videoBitsPerSecond: 10_000_000 });
  const chunks = [];
  mr.ondataavailable = (e) => e.data && e.data.size && chunks.push(e.data);
  R = { mr, vid, t0: Date.now(), chunks, type: mr.mimeType || type || 'video/webm' };
  const draw = () => {
    if (!R) return;
    if (vid.readyState >= 2) { ctx.imageSmoothingEnabled = false; ctx.drawImage(vid, 0, GY, GW, GH); }
    R.raf = requestAnimationFrame(draw);
  };
  draw();
  mr.start(1000);
  $('#recBadge').classList.remove('hidden');
  R.iv = setInterval(() => { const s = Math.floor((Date.now() - R.t0) / 1000); $('#recBadgeT').textContent = `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`; }, 500);
  $('#recBadgeT').textContent = '0:00';
  toast('Aufnahme läuft. Zum Stoppen auf REC tippen.');
}

export function stopRec(toast) {
  if (!R) return;
  const r = R; R = null;
  cancelAnimationFrame(r.raf); clearInterval(r.iv);
  $('#recBadge').classList.add('hidden');
  r.mr.onstop = () => {
    try { r.vid.srcObject.getTracks().forEach((t) => t.stop()); } catch (e) { }
    const blob = new Blob(r.chunks, { type: r.type.split(';')[0] });
    const ext = blob.type.includes('mp4') ? 'mp4' : 'webm';
    const sec = Math.round((Date.now() - r.t0) / 1000);
    const name = `Clip_${new Date().toISOString().slice(0, 16).replace(/[-:T]/g, '')}.${ext}`;
    showDone(blob, name, sec);
  };
  r.mr.stop();
}

function showDone(blob, name, sec) {
  const box = $('#recDone');
  $('#recDoneT').textContent = `Clip fertig (${Math.floor(sec / 60)}:${String(sec % 60).padStart(2, '0')}, ${(blob.size / 1e6).toFixed(1)} MB)`;
  const file = new File([blob], name, { type: blob.type });
  const canShare = navigator.canShare && navigator.canShare({ files: [file] });
  $('#recShare').classList.toggle('hidden', !canShare);
  $('#recShare').onclick = async () => { try { await navigator.share({ files: [file] }); box.classList.add('hidden'); } catch (e) { } };
  $('#recSave').onclick = () => { const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = name; document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 60000); box.classList.add('hidden'); };
  $('#recClose').onclick = () => box.classList.add('hidden');
  box.classList.remove('hidden');
  window.__lastClip = blob; // für Tests
}
