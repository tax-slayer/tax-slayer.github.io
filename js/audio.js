/* =============================================================
   택스 슬레이어 - 배경음악 & 기술명 음성
   - 배경음악: assets/audio 에 파일이 있으면 그 파일을, 없으면 코드로 작곡한 곡을 재생
   - 기술 음성: assets/audio 에 파일이 있으면 그 파일을, 없으면 브라우저 한국어 음성으로 외침
   ============================================================= */
(function () {
'use strict';

const C = window.GAME_CONFIG;
const A = C.audio || {};
let AC = null, master = null, musicBus = null, noiseBuf = null, delay = null;
const opts = { bgm: true, voice: true };

// ---------------------------------------------------------------
// 파일 확인 (있으면 파일 우선)
// ---------------------------------------------------------------
const files = { bgm: {}, voice: {} };
function probe(kind, key, src) {
  if (!src) return;
  const el = new Audio();
  el.preload = 'auto';
  el.addEventListener('canplaythrough', () => { files[kind][key] = el; }, { once: true });
  el.addEventListener('error', () => { delete files[kind][key]; }, { once: true });
  el.src = src + '?v=' + C.version;
  if (kind === 'bgm') el.loop = true;
}
Object.keys(A.bgm || {}).forEach((k) => probe('bgm', k, A.bgm[k]));
(C.skills || []).forEach((s) => probe('voice', s.id, s.voice));

// 기술 음성은 Web Audio 버퍼로도 미리 받아 둔다.
// 휴대폰(특히 아이폰)은 터치 순간이 아니면 <audio> 재생을 막지만,
// 첫 터치로 열린 AudioContext 로는 게임 도중에도 소리를 낼 수 있다.
const voiceRaw = {}, voiceBuf = {};
(C.skills || []).forEach((s) => {
  if (!s.voice || !window.fetch) return;
  fetch(s.voice + '?v=' + C.version).then((r) => (r.ok ? r.arrayBuffer() : null))
    .then((ab) => { if (ab) { voiceRaw[s.id] = ab; if (AC) decodeVoice(s.id); } }).catch(() => {});
});
function decodeVoice(id) {
  const ab = voiceRaw[id]; if (!ab || !AC || voiceBuf[id]) return;
  delete voiceRaw[id];
  const ok = (b) => { voiceBuf[id] = b; };
  try { const p = AC.decodeAudioData(ab, ok, () => {}); if (p && p.catch) p.catch(() => {}); } catch (e) {}
}

// ---------------------------------------------------------------
// 초기화 (첫 터치/키 입력 때 게임에서 호출)
// ---------------------------------------------------------------
function init(ctx) {
  if (AC || !ctx) return;
  AC = ctx;
  master = AC.createDynamicsCompressor();
  master.threshold.value = -14; master.ratio.value = 4;
  master.connect(AC.destination);
  musicBus = AC.createGain();
  musicBus.gain.value = opts.bgm ? (A.bgmVolume || 0.5) : 0;
  musicBus.connect(master);
  delay = AC.createDelay(1);
  delay.delayTime.value = 0.3;
  const fb = AC.createGain(); fb.gain.value = 0.28;
  const wet = AC.createGain(); wet.gain.value = 0.22;
  delay.connect(fb); fb.connect(delay); delay.connect(wet); wet.connect(musicBus);
  noiseBuf = AC.createBuffer(1, AC.sampleRate, AC.sampleRate);
  const d = noiseBuf.getChannelData(0);
  for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  if (pendingBgm) { const p = pendingBgm; pendingBgm = null; playBgm(p); }
  Object.keys(voiceRaw).forEach(decodeVoice);
}

// ---------------------------------------------------------------
// 악기 (Web Audio 합성)
// ---------------------------------------------------------------
const mtof = (m) => 440 * Math.pow(2, (m - 69) / 12);
function envGain(t, a, peak, dur, rel) {
  const g = AC.createGain();
  g.gain.setValueAtTime(0.0001, t);
  g.gain.linearRampToValueAtTime(peak, t + a);
  g.gain.setValueAtTime(peak, t + Math.max(a, dur - (rel || 0.05)));
  g.gain.exponentialRampToValueAtTime(0.0001, t + dur + (rel || 0.05));
  return g;
}
function kick(t, v) {
  const o = AC.createOscillator(), g = AC.createGain();
  o.frequency.setValueAtTime(150, t); o.frequency.exponentialRampToValueAtTime(42, t + 0.12);
  g.gain.setValueAtTime(0.9 * v, t); g.gain.exponentialRampToValueAtTime(0.0001, t + 0.3);
  o.connect(g); g.connect(musicBus); o.start(t); o.stop(t + 0.32);
}
function noiseHit(t, type, freq, dur, v, bus) {
  const s = AC.createBufferSource(), f = AC.createBiquadFilter(), g = AC.createGain();
  s.buffer = noiseBuf; f.type = type; f.frequency.value = freq;
  g.gain.setValueAtTime(v, t); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  s.connect(f); f.connect(g); g.connect(bus || musicBus);
  s.start(t, Math.random() * 0.5); s.stop(t + dur + 0.02);
}
function snare(t, v) {
  noiseHit(t, 'bandpass', 1900, 0.18, 0.55 * v);
  const o = AC.createOscillator(), g = AC.createGain();
  o.type = 'triangle'; o.frequency.setValueAtTime(230, t); o.frequency.exponentialRampToValueAtTime(140, t + 0.08);
  g.gain.setValueAtTime(0.35 * v, t); g.gain.exponentialRampToValueAtTime(0.0001, t + 0.1);
  o.connect(g); g.connect(musicBus); o.start(t); o.stop(t + 0.12);
}
function hat(t, v, open) { noiseHit(t, 'highpass', 7500, open ? 0.18 : 0.045, 0.16 * v); }
function crash(t) { noiseHit(t, 'highpass', 5000, 1.2, 0.18); }
function bass(t, m, dur, v, bright) {
  const o = AC.createOscillator(), f = AC.createBiquadFilter();
  o.type = 'sawtooth'; o.frequency.value = mtof(m);
  f.type = 'lowpass'; f.Q.value = 6;
  f.frequency.setValueAtTime(bright || 900, t); f.frequency.exponentialRampToValueAtTime(220, t + dur);
  const g = envGain(t, 0.005, 0.32 * v, dur, 0.04);
  o.connect(f); f.connect(g); g.connect(musicBus); o.start(t); o.stop(t + dur + 0.1);
}
function lead(t, m, dur, v, wave) {
  const g = envGain(t, 0.01, 0.13 * v, dur, 0.08);
  const f = AC.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = 3200;
  [0, 7].forEach((det) => {
    const o = AC.createOscillator(); o.type = wave || 'square'; o.frequency.value = mtof(m); o.detune.value = det;
    o.connect(f); o.start(t); o.stop(t + dur + 0.15);
  });
  f.connect(g); g.connect(musicBus); g.connect(delay);
}
function pluck(t, m, v, wave) {
  const o = AC.createOscillator(), g = AC.createGain();
  o.type = wave || 'square'; o.frequency.value = mtof(m);
  g.gain.setValueAtTime(0.07 * v, t); g.gain.exponentialRampToValueAtTime(0.0001, t + 0.14);
  o.connect(g); g.connect(musicBus); g.connect(delay); o.start(t); o.stop(t + 0.16);
}
function pad(t, notes, dur, v) {
  const f = AC.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = 1100;
  const g = envGain(t, 0.25, 0.05 * v, dur, 0.4);
  notes.forEach((m) => [-6, 6].forEach((det) => {
    const o = AC.createOscillator(); o.type = 'sawtooth'; o.frequency.value = mtof(m); o.detune.value = det;
    o.connect(f); o.start(t); o.stop(t + dur + 0.5);
  }));
  f.connect(g); g.connect(musicBus);
}

// ---------------------------------------------------------------
// 곡 데이터 (16분음표 16칸 = 1마디)
// ---------------------------------------------------------------
const AM = { root: 45, pad: [57, 60, 64], arp: [69, 72, 76, 81] };
const FM = { root: 41, pad: [53, 57, 60], arp: [65, 69, 72, 77] };
const GM = { root: 43, pad: [55, 59, 62], arp: [67, 71, 74, 79] };
const EM = { root: 40, pad: [52, 55, 59], arp: [64, 67, 71, 76] };
const DM = { root: 38, pad: [62, 65, 69], arp: [74, 77, 81, 86] };
const BB = { root: 34, pad: [58, 62, 65], arp: [70, 74, 77, 82] };
const CM = { root: 36, pad: [60, 64, 67], arp: [72, 76, 79, 84] };
const AMAJ = { root: 33, pad: [57, 61, 64], arp: [69, 73, 76, 81] };

const SONGS = {
  // 타이틀: 웅장하고 느긋한 영웅 테마
  title: {
    bpm: 96, chords: [AM, FM, GM, EM, AM, FM, GM, AM],
    drums: { kick: [0, 8], snare: [], hat: [4, 12] },
    bass: [[0, 0, 8], [8, 0, 8]], arp: 'eighth', arpWave: 'triangle',
    leadFrom: 4, leadWave: 'triangle',
    lead: [
      [[0, 69, 4], [4, 72, 4], [8, 76, 8]],
      [[0, 77, 6], [6, 76, 2], [8, 72, 8]],
      [[0, 74, 4], [4, 79, 4], [8, 77, 4], [12, 74, 4]],
      [[0, 76, 16]],
    ],
  },
  // 스테이지: 신나게 달리는 액션 테마
  stage: {
    bpm: 148, chords: [AM, FM, GM, EM, AM, FM, GM, EM, AM, FM, GM, EM, AM, FM, GM, AM],
    drums: { kick: [0, 4, 8, 12], snare: [4, 12], hat: [2, 6, 10, 14], ghost: [7, 15] },
    bass: [[0, 0, 2], [2, 0, 1], [4, 12, 2], [6, 0, 2], [8, 0, 2], [10, 0, 1], [12, 12, 2], [14, 7, 2]],
    arp: 'sixteenth', arpUntil: 8, arpWave: 'square',
    leadFrom: 8, leadWave: 'square',
    lead: [
      [[0, 69, 2], [2, 72, 2], [4, 76, 3], [7, 74, 1], [8, 72, 2], [10, 69, 2], [12, 76, 4]],
      [[0, 77, 3], [3, 76, 1], [4, 72, 2], [6, 74, 2], [8, 72, 4], [12, 69, 4]],
      [[0, 71, 2], [2, 74, 2], [4, 79, 3], [7, 77, 1], [8, 76, 2], [10, 74, 2], [12, 71, 4]],
      [[0, 76, 2], [2, 79, 2], [4, 83, 4], [8, 81, 2], [10, 79, 2], [12, 76, 2], [14, 74, 2]],
      [[0, 69, 2], [2, 72, 2], [4, 76, 3], [7, 74, 1], [8, 72, 2], [10, 69, 2], [12, 81, 4]],
      [[0, 77, 3], [3, 76, 1], [4, 72, 2], [6, 74, 2], [8, 77, 4], [12, 81, 4]],
      [[0, 79, 2], [2, 77, 2], [4, 76, 3], [7, 74, 1], [8, 71, 2], [10, 74, 2], [12, 79, 4]],
      [[0, 76, 4], [4, 72, 4], [8, 69, 8]],
    ],
  },
  // 보스: 빠르고 어두운 긴장 테마
  boss: {
    bpm: 168, chords: [DM, BB, CM, AMAJ, DM, BB, CM, AMAJ, DM, BB, CM, AMAJ, DM, BB, CM, AMAJ],
    drums: { kick: [0, 3, 6, 8, 11, 14], snare: [4, 12], hat: [0, 2, 4, 6, 8, 10, 12, 14], ghost: [13] },
    bass: [[0, 0, 1], [1, 0, 1], [2, 12, 1], [3, 0, 1], [4, 0, 1], [5, 0, 1], [6, 12, 1], [7, 0, 1],
           [8, 0, 1], [9, 0, 1], [10, 12, 1], [11, 0, 1], [12, 0, 1], [13, 7, 1], [14, 12, 1], [15, 7, 1]],
    arp: 'sixteenth', arpUntil: 8, arpWave: 'sawtooth',
    leadFrom: 8, leadWave: 'sawtooth',
    lead: [
      [[0, 74, 1], [1, 77, 1], [2, 81, 2], [4, 79, 1], [5, 77, 1], [6, 76, 2], [8, 74, 2], [10, 81, 2], [12, 79, 2], [14, 77, 2]],
      [[0, 82, 3], [3, 81, 1], [4, 77, 2], [6, 74, 2], [8, 77, 2], [10, 82, 2], [12, 86, 4]],
      [[0, 84, 3], [3, 82, 1], [4, 79, 2], [6, 76, 2], [8, 79, 2], [10, 84, 2], [12, 88, 4]],
      [[0, 85, 2], [2, 81, 2], [4, 76, 2], [6, 73, 2], [8, 76, 1], [9, 81, 1], [10, 85, 2], [12, 88, 4]],
    ],
  },
};
const JINGLES = {
  clear: { bpm: 180, notes: [[0, 69, 1], [1, 72, 1], [2, 76, 1], [3, 81, 3]], pad: [57, 64, 69], len: 8 },
  victory: { bpm: 140, notes: [[0, 72, 1], [1, 76, 1], [2, 79, 1], [3, 84, 2], [5, 79, 1], [6, 84, 6]], pad: [60, 64, 67, 72], len: 16 },
  over: { bpm: 90, notes: [[0, 69, 2], [2, 67, 2], [4, 64, 2], [6, 57, 6]], pad: [45, 52, 57], len: 14 },
};

// ---------------------------------------------------------------
// 시퀀서
// ---------------------------------------------------------------
let song = null, songName = '', step = 0, nextT = 0, timer = null, intensity = 0, paused = false, pendingBgm = null;
let fileEl = null;

function scheduleStep(s, t) {
  const bar = Math.floor(s / 16) % song.chords.length, k = s % 16;
  const ch = song.chords[bar];
  const sd = 60 / song.bpm / 4;
  const dr = song.drums;
  if (k === 0 && bar % 4 === 0 && (songName !== 'title')) crash(t);
  if (dr.kick.includes(k)) kick(t, songName === 'title' ? 0.6 : 1);
  if (dr.snare.includes(k)) snare(t, 1);
  if (dr.ghost && dr.ghost.includes(k)) snare(t, 0.25);
  if (dr.hat.includes(k)) hat(t, 1, songName === 'stage' && k === 14);
  if (intensity && k % 2 === 1) hat(t, 0.6);
  song.bass.forEach(([st, off, len]) => { if (st === k) bass(t, ch.root + off, len * sd * 0.95, 1, songName === 'boss' ? 1400 : 900); });
  if (k === 0) pad(t, ch.pad, 16 * sd, songName === 'title' ? 1.6 : 1);
  if (song.arp && bar < (song.arpUntil || 99) || (song.arp && intensity)) {
    if (song.arp === 'sixteenth' || k % 2 === 0) pluck(t, ch.arp[(k >> (song.arp === 'eighth' ? 1 : 0)) % 4] - (song.arp === 'eighth' ? 12 : 0), songName === 'title' ? 1.4 : 0.9, song.arpWave);
  }
  if (bar >= song.leadFrom) {
    const phrase = song.lead[(bar - song.leadFrom) % song.lead.length];
    phrase.forEach(([st, m, len]) => { if (st === k) lead(t, m, len * sd * 0.92, songName === 'title' ? 1.5 : 1, song.leadWave); });
  }
}
function tick() {
  if (!AC || !song || paused) return;
  if (nextT < AC.currentTime - 0.1) nextT = AC.currentTime + 0.05; // 탭 전환 후 밀린 박자는 건너뜀
  while (nextT < AC.currentTime + 0.12) {
    scheduleStep(step, nextT);
    const bpm = song.bpm * (intensity ? 1.06 : 1);
    nextT += 60 / bpm / 4;
    step++;
  }
}

function stopFile() { if (fileEl) { try { fileEl.pause(); } catch (e) {} fileEl = null; } }
function playBgm(name) {
  if (!AC) { pendingBgm = name; return; }
  if (songName === name && (song || fileEl)) return;
  stopBgm();
  songName = name;
  musicBus.gain.cancelScheduledValues(AC.currentTime);
  musicBus.gain.setValueAtTime(opts.bgm ? (A.bgmVolume || 0.5) : 0, AC.currentTime);
  const f = files.bgm[name];
  if (f) {
    fileEl = f; fileEl.currentTime = 0; fileEl.volume = opts.bgm ? Math.min(1, (A.bgmVolume || 0.5) * 1.4) : 0;
    const p = fileEl.play(); if (p && p.catch) p.catch(() => {});
    return;
  }
  song = SONGS[name] || null;
  step = 0; nextT = AC.currentTime + 0.08;
  if (!timer) timer = setInterval(tick, 25);
}
function stopBgm() {
  song = null; songName = ''; intensity = 0;
  stopFile();
}
function jingle(name) {
  if (!AC || !opts.bgm) return;
  const j = JINGLES[name]; if (!j) return;
  const sd = 60 / j.bpm / 4 * 2, t0 = AC.currentTime + 0.05;
  j.notes.forEach(([st, m, len]) => lead(t0 + st * sd, m, len * sd, 1.6, name === 'over' ? 'triangle' : 'square'));
  pad(t0, j.pad, j.len * sd, 2);
  if (name !== 'over') { kick(t0, 0.8); crash(t0); }
}
function setIntensity(v) { intensity = v ? 1 : 0; }
function duck(on) {
  if (!AC) return;
  const base = opts.bgm ? (A.bgmVolume || 0.5) : 0;
  const v = on ? base * 0.3 : base;
  musicBus.gain.cancelScheduledValues(AC.currentTime);
  musicBus.gain.setTargetAtTime(v, AC.currentTime, 0.08);
  if (fileEl) fileEl.volume = opts.bgm ? Math.min(1, v * 1.4) : 0;
}
function pause(on) {
  paused = on;
  if (!AC) return;
  if (on) { musicBus.gain.setTargetAtTime(0, AC.currentTime, 0.05); if (fileEl) fileEl.pause(); }
  else { nextT = AC.currentTime + 0.05; duck(false); if (fileEl) { const p = fileEl.play(); if (p && p.catch) p.catch(() => {}); } }
}
function setOptions(o) {
  Object.assign(opts, o);
  if (AC) duck(false);
  if (!opts.voice && window.speechSynthesis) try { speechSynthesis.cancel(); } catch (e) {}
}

// ---------------------------------------------------------------
// 기술명 음성
// ---------------------------------------------------------------
let koVoice = null, voiceSrc = null;
function pickVoice() {
  if (!window.speechSynthesis) return;
  const vs = speechSynthesis.getVoices().filter((v) => /^ko/i.test(v.lang));
  if (!vs.length) return;
  const male = vs.find((v) => /InJoon|Hyunsu|Bong|male|남/i.test(v.name) && !/female/i.test(v.name));
  koVoice = male || vs.find((v) => /Google/i.test(v.name)) || vs[0];
}
if (window.speechSynthesis) {
  pickVoice();
  try { speechSynthesis.addEventListener('voiceschanged', pickVoice); } catch (e) { speechSynthesis.onvoiceschanged = pickVoice; }
}
function voice(skillId) {
  if (!opts.voice) return;
  const b = voiceBuf[skillId];
  if (b && AC && AC.state !== 'closed') {
    try {
      if (AC.state !== 'running') { const r = AC.resume(); if (r && r.catch) r.catch(() => {}); }
      if (voiceSrc) { try { voiceSrc.stop(); } catch (e) {} }
      const src = AC.createBufferSource(), g = AC.createGain();
      src.buffer = b; g.gain.value = A.voiceVolume || 1;
      src.connect(g); g.connect(master || AC.destination); src.start();
      voiceSrc = src;
      return;
    } catch (e) { /* 아래 방법으로 */ }
  }
  const f = files.voice[skillId];
  if (f) {
    try { f.currentTime = 0; f.volume = A.voiceVolume || 1; const p = f.play(); if (p && p.catch) p.catch(() => {}); } catch (e) {}
    return;
  }
  const s = (C.skills || []).find((k) => k.id === skillId);
  if (!s || !window.speechSynthesis || !window.SpeechSynthesisUtterance) return;
  try {
    if (!koVoice) pickVoice();
    speechSynthesis.cancel();
    const u = new SpeechSynthesisUtterance(s.shout || s.name);
    u.lang = 'ko-KR';
    if (koVoice) u.voice = koVoice;
    u.rate = s.ultimate ? 0.95 : 1.2;
    u.pitch = 0.6;
    u.volume = A.voiceVolume || 1;
    speechSynthesis.speak(u);
  } catch (e) { /* 음성을 지원하지 않는 브라우저 */ }
}

// 미리듣기용: 곡을 오프라인으로 렌더링 (테스트·미리듣기 전용)
async function renderOffline(name, seconds) {
  const saved = { AC, master, musicBus, noiseBuf, delay, song, songName, intensity };
  const off = new OfflineAudioContext(2, Math.ceil(44100 * seconds), 44100);
  AC = null; init(off);
  musicBus.gain.value = 0.6;
  if (JINGLES[name]) { opts.bgm = true; jingle(name); }
  else {
    song = SONGS[name]; songName = name; intensity = 0;
    let t = 0.05, s = 0;
    while (t < seconds) { scheduleStep(s, t); t += 60 / song.bpm / 4; s++; }
  }
  const buf = await off.startRendering();
  ({ AC, master, musicBus, noiseBuf, delay, song, songName, intensity } = saved);
  return buf;
}

window.GameAudio = { init, renderOffline, playBgm, stopBgm, jingle, setIntensity, duck, pause, setOptions, voice,
  status: () => ({ ready: !!AC, song: songName, step, files: { bgm: Object.keys(files.bgm), voice: Object.keys(files.voice), voiceBuf: Object.keys(voiceBuf) }, koVoice: koVoice && koVoice.name }) };
})();
