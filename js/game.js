/* =============================================================
   택스 슬레이어 - 게임 본체
   외부 라이브러리 없이 Canvas 2D로 동작합니다. (file:// 로 열어도 실행)
   ============================================================= */
(function () {
'use strict';

const C = window.GAME_CONFIG;
const BASE_W = C.width, H = C.height, GY = C.groundY;
const MAX_W = C.maxWidth || 1600; // 휴대폰처럼 가로로 긴 화면이면 이 너비까지 넓어짐
let W = BASE_W;
var bgBase = null; // 1280 기준으로 그린 원본 배경 (화면 너비가 바뀌면 다시 늘려 씀)
const FONT = '"Pretendard", "Apple SD Gothic Neo", "Malgun Gothic", "Noto Sans KR", sans-serif';
const DEBUG = /[?&]debug=1/.test(location.search);
const $ = (id) => document.getElementById(id);
const rand = (a, b) => a + Math.random() * (b - a);
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const pick = (arr) => arr[(Math.random() * arr.length) | 0];

// ---------------------------------------------------------------
// 화면 맞춤 (PC/모바일 공통: 16:9 비율 유지, 화면에 꽉 차게)
// ---------------------------------------------------------------
const stage = $('stage');
const canvas = $('game');
const ctx = canvas.getContext('2d');
let viewScale = 1, K = 1;

function fit() {
  const b = document.body, cs = getComputedStyle(b);
  const aw = b.clientWidth - parseFloat(cs.paddingLeft) - parseFloat(cs.paddingRight);
  const ah = b.clientHeight - parseFloat(cs.paddingTop) - parseFloat(cs.paddingBottom);
  // 화면이 16:9보다 가로로 길면 논리 너비를 늘려 양옆 검은 띠를 없앤다
  const nw = ah > 0 ? clamp(Math.round(H * aw / ah), BASE_W, MAX_W) : BASE_W;
  if (nw !== W) {
    W = nw;
    stage.style.width = W + 'px';
    if (bgBase) composeBackgrounds();
  }
  viewScale = Math.max(0.1, Math.min(aw / W, ah / H));
  stage.style.transform = `scale(${viewScale})`;
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  K = Math.max(0.5, Math.min(viewScale * dpr, 2.5));
  canvas.width = Math.round(W * K);
  canvas.height = Math.round(H * K);
}
window.addEventListener('resize', fit);
// 휴대폰을 세로로 돌리면(안내 화면이 덮음) 자동 일시정지
const portraitMQ = window.matchMedia ? window.matchMedia('(orientation: portrait) and (pointer: coarse)') : null;
function checkPortraitPause() { try { if (portraitMQ && portraitMQ.matches && typeof G !== 'undefined' && G.mode === 'play' && !G.over) togglePause(); } catch (e) {} }
window.addEventListener('resize', checkPortraitPause);
window.addEventListener('orientationchange', () => setTimeout(fit, 200));
fit();

// ---------------------------------------------------------------
// 설정 저장 (localStorage가 막혀 있어도 게임은 동작)
// ---------------------------------------------------------------
const store = {
  get(k, d) { try { const v = localStorage.getItem('taxslayer.' + k); return v === null ? d : JSON.parse(v); } catch (e) { return d; } },
  set(k, v) { try { localStorage.setItem('taxslayer.' + k, JSON.stringify(v)); } catch (e) { /* 무시 */ } },
};
const settings = Object.assign({ cutin: 'first', sound: 'on', bgm: 'on', voice: 'on' }, store.get('settings', {}));
// 배경음악·음성 모듈 호출 (audio.js가 없어도 게임은 동작)
const GA = (fn, ...args) => { try { if (window.GameAudio) window.GameAudio[fn](...args); } catch (e) { /* 무시 */ } };

// ---------------------------------------------------------------
// 에셋 로딩
// ---------------------------------------------------------------
const RS = 1.6; // 스프라이트 미리 그리기 해상도 배율
const sprites = {};
const gifs = [];
let heroImg = null;

function loadImage(src) {
  return new Promise((res) => {
    const im = new Image();
    im.onload = () => res(im);
    im.onerror = () => res(null);
    im.src = src + (src.indexOf('?') < 0 ? '?v=' + C.version : '');
  });
}
function makeCanvas(w, h) { const c = document.createElement('canvas'); c.width = Math.max(1, w); c.height = Math.max(1, h); return c; }
function tinted(base, color) {
  const c = makeCanvas(base.width, base.height), g = c.getContext('2d');
  g.drawImage(base, 0, 0);
  g.globalCompositeOperation = 'source-atop';
  g.fillStyle = color; g.fillRect(0, 0, c.width, c.height);
  return c;
}
function prerender(img, drawH, fallbackColor) {
  const h = Math.round(drawH * RS);
  let c;
  if (img) {
    const w = Math.round(img.width * h / img.height);
    c = makeCanvas(w, h);
    const g = c.getContext('2d');
    g.imageSmoothingQuality = 'high';
    g.drawImage(img, 0, 0, w, h);
  } else { // 이미지가 없을 때 임시 도형
    c = makeCanvas(Math.round(h * 0.6), h);
    const g = c.getContext('2d');
    g.fillStyle = fallbackColor || '#888';
    g.beginPath(); g.ellipse(c.width / 2, h / 2, c.width / 2 - 2, h / 2 - 2, 0, 0, Math.PI * 2); g.fill();
  }
  return { c, white: tinted(c, 'rgba(255,255,255,0.85)'), red: tinted(c, 'rgba(255,40,40,0.55)'),
    dark: tinted(c, 'rgba(110,0,25,0.45)'), w: c.width / RS, h: c.height / RS };
}

async function loadAll(onProgress) {
  const list = [['hero', C.hero.sprite, C.hero.drawHeight]];
  for (const k in C.monsters) list.push([k, C.monsters[k].sprite, C.monsters[k].h]);
  const total = list.length;
  let done = 0;
  const tick = () => onProgress(++done, total);
  await Promise.all(list.map(async ([k, src, h]) => {
    const im = await loadImage(src);
    if (k === 'hero') heroImg = im;
    sprites[k] = prerender(im, h, k === 'hero' ? '#333' : '#7a3');
    tick();
  }));
  buildBackgrounds();
  // 컷인 GIF(약 14MB)는 기다리지 않고 뒤에서 받음. 아직 안 받아진 기술은 컷인 없이 간이 연출로 나감
  C.skills.forEach((s, i) => { loadImage(s.gif).then((im) => { gifs[i] = im; }).catch(() => {}); });
}

// ---------------------------------------------------------------
// 효과음 (Web Audio로 합성, 별도 파일 없음)
// ---------------------------------------------------------------
let AC = null, noiseBuf = null;
function ensureAudio() {
  try {
    if (!AC) {
      AC = new (window.AudioContext || window.webkitAudioContext)();
      noiseBuf = AC.createBuffer(1, AC.sampleRate, AC.sampleRate);
      const d = noiseBuf.getChannelData(0);
      for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
      GA('init', AC);
      GA('setOptions', { bgm: settings.bgm === 'on', voice: settings.voice === 'on' });
      if (G.mode === 'title') GA('playBgm', 'title');
    }
    if (AC.state !== 'running') { const p = AC.resume(); if (p && p.catch) p.catch(() => {}); }
  } catch (e) { AC = null; }
}
function env(g, t0, a, peak, dur) {
  g.gain.setValueAtTime(0.0001, t0);
  g.gain.exponentialRampToValueAtTime(peak, t0 + a);
  g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
}
function noise(dur, type, freq, vol, freq2) {
  const t = AC.currentTime, s = AC.createBufferSource(), f = AC.createBiquadFilter(), g = AC.createGain();
  s.buffer = noiseBuf; f.type = type; f.frequency.setValueAtTime(freq, t);
  if (freq2) f.frequency.exponentialRampToValueAtTime(freq2, t + dur);
  env(g, t, 0.005, vol, dur);
  s.connect(f); f.connect(g); g.connect(AC.destination); s.start(t); s.stop(t + dur + 0.05);
}
function tone(type, f1, f2, dur, vol) {
  const t = AC.currentTime, o = AC.createOscillator(), g = AC.createGain();
  o.type = type; o.frequency.setValueAtTime(f1, t); o.frequency.exponentialRampToValueAtTime(f2, t + dur);
  env(g, t, 0.01, vol, dur);
  o.connect(g); g.connect(AC.destination); o.start(t); o.stop(t + dur + 0.05);
}
const sfxLast = {};
function sfx(name) {
  if (!AC || settings.sound !== 'on') return;
  const now = performance.now();
  if (sfxLast[name] && now - sfxLast[name] < 40) return;
  sfxLast[name] = now;
  try {
    switch (name) {
      case 'swing': noise(0.12, 'highpass', 1200, 0.12, 4000); break;
      case 'hit': noise(0.09, 'bandpass', 1600, 0.35); tone('square', 180, 60, 0.08, 0.08); break;
      case 'skill': tone('sawtooth', 220, 880, 0.3, 0.08); noise(0.3, 'bandpass', 800, 0.1, 3000); break;
      case 'slash': noise(0.35, 'highpass', 3000, 0.3, 600); tone('sine', 1400, 300, 0.25, 0.1); break;
      case 'boom': noise(0.8, 'lowpass', 900, 0.6, 80); tone('sine', 90, 30, 0.7, 0.4); break;
      case 'coin': tone('square', 1200, 1800, 0.12, 0.05); break;
      case 'hurt': tone('sawtooth', 320, 110, 0.22, 0.12); break;
      case 'select': tone('sine', 660, 990, 0.1, 0.1); break;
      case 'warn': tone('square', 880, 880, 0.12, 0.05); break;
      case 'unlock': tone('triangle', 523, 1046, 0.4, 0.12); break;
      case 'ready': tone('sine', 1046, 1568, 0.09, 0.06); setTimeout(() => { try { tone('sine', 1568, 1568, 0.08, 0.04); } catch (e) {} }, 70); break;
    }
  } catch (e) { /* 무시 */ }
}

// ---------------------------------------------------------------
// 입력 (키보드 + 터치)
// ---------------------------------------------------------------
const input = { left: false, right: false, jump: false, down: false, edges: new Set(), joyL: false, joyR: false };
const cmdBuf = [];
const KEYMAP = {
  ArrowLeft: 'left', KeyA: 'left', ArrowRight: 'right', KeyD: 'right',
  ArrowUp: 'jump', KeyW: 'jump', Space: 'jump', ArrowDown: 'down', KeyS: 'down',
  KeyJ: 'attack', KeyU: 'skill0', KeyI: 'skill1', KeyO: 'skill2', KeyL: 'skill3', KeyK: 'skill4',
  Escape: 'pause', KeyP: 'pause',
};
let touchMode = false;

function pushCmd(dir) {
  if (!G.hero) return;
  let tok = dir;
  if (dir === 'left' || dir === 'right') tok = ((dir === 'right' ? 1 : -1) === G.hero.face) ? 'F' : 'B';
  if (dir === 'down') tok = 'D';
  cmdBuf.push({ tok, t: performance.now() });
  if (cmdBuf.length > 6) cmdBuf.shift();
}
function cmdMatch(seq) {
  const now = performance.now();
  const recent = cmdBuf.filter((c) => now - c.t < 600).map((c) => c.tok);
  if (recent.length < seq.length) return false;
  const tail = recent.slice(-seq.length);
  return tail.every((v, i) => v === seq[i]);
}

window.addEventListener('keydown', (e) => {
  ensureAudio();
  const act = KEYMAP[e.code];
  if (act || e.code.startsWith('Digit') || e.code === 'Enter') e.preventDefault();
  if (G.mode === 'cutin') { if (!e.repeat) skipCutin(); return; }
  if (G.mode === 'upgrade' && /^Digit[123]$/.test(e.code)) { chooseUpgrade(+e.code.slice(5) - 1); return; }
  if (G.mode === 'title' && e.code === 'Enter' && !$('title').classList.contains('hidden')) { if (loaded) startGame(loadSave() ? { save: true } : {}); return; }
  if (DEBUG && G.mode === 'play') debugKey(e.code);
  if (!act || e.repeat) { if (act === 'left' || act === 'right' || act === 'jump' || act === 'down') input[act] = true; return; }
  if (act === 'left' || act === 'right' || act === 'down') pushCmd(act);
  if (act === 'left' || act === 'right' || act === 'jump' || act === 'down') input[act] = true;
  if (act === 'pause') { togglePause(); return; }
  input.edges.add(act);
  if (touchMode) setTouchMode(false);
});
window.addEventListener('keyup', (e) => {
  const act = KEYMAP[e.code];
  if (act === 'left' || act === 'right' || act === 'jump' || act === 'down') input[act] = false;
});
window.addEventListener('blur', () => { input.left = input.right = input.jump = input.down = false; if (G.mode === 'play') togglePause(); });

function setTouchMode(on) {
  touchMode = on;
  refreshOverlayButtons();
}
function refreshOverlayButtons() {
  const active = G.mode === 'play' || G.mode === 'cutin';
  $('touch').classList.toggle('hidden', !touchMode || !active);
  $('pauseBtn').classList.toggle('hidden', !active);
}
window.addEventListener('touchstart', () => { if (!touchMode) setTouchMode(true); }, { passive: true });
if (window.matchMedia && matchMedia('(pointer: coarse)').matches) touchMode = true;

// 조이스틱
(function setupJoystick() {
  const joy = $('joy'), knob = $('knob');
  let pid = null, jumpArmed = true;
  function move(e) {
    const r = joy.getBoundingClientRect();
    const cx = r.left + r.width / 2, cy = r.top + r.height / 2;
    const s = r.width / 210; // 화면 배율 보정
    let dx = (e.clientX - cx) / s, dy = (e.clientY - cy) / s;
    const d = Math.hypot(dx, dy), max = 70;
    if (d > max) { dx = dx / d * max; dy = dy / d * max; }
    knob.style.transform = `translate(${dx}px, ${dy}px)`;
    const wasL = input.joyL, wasR = input.joyR;
    input.joyL = dx < -18; input.joyR = dx > 18;
    if (input.joyL && !wasL) pushCmd('left');
    if (input.joyR && !wasR) pushCmd('right');
    if (dy > 40 && Math.abs(dx) < 50) { if (!input.joyD) pushCmd('down'); input.joyD = true; } else input.joyD = false;
    if (dy < -45) { if (jumpArmed) { input.edges.add('jump'); jumpArmed = false; } } else if (dy > -25) jumpArmed = true;
  }
  joy.addEventListener('pointerdown', (e) => { pid = e.pointerId; joy.setPointerCapture(pid); move(e); e.preventDefault(); });
  joy.addEventListener('pointermove', (e) => { if (e.pointerId === pid) move(e); });
  const end = (e) => { if (e.pointerId !== pid) return; pid = null; knob.style.transform = ''; input.joyL = input.joyR = input.joyD = false; jumpArmed = true; };
  joy.addEventListener('pointerup', end); joy.addEventListener('pointercancel', end);
})();
// 버튼
document.querySelectorAll('#touch .tb').forEach((b) => {
  const act = b.dataset.act;
  b.addEventListener('pointerdown', (e) => {
    e.preventDefault(); b.setPointerCapture(e.pointerId); b.classList.add('down');
    ensureAudio();
    if (G.mode === 'cutin') { skipCutin(); return; }
    input.edges.add(act);
    if (act === 'jump') input.jumpHeld = true;
  });
  const up = () => { b.classList.remove('down'); if (act === 'jump') input.jumpHeld = false; };
  b.addEventListener('pointerup', up); b.addEventListener('pointercancel', up);
});
$('cutin').addEventListener('pointerdown', (e) => { e.preventDefault(); skipCutin(); });

// ---------------------------------------------------------------
// 게임 상태
// ---------------------------------------------------------------
const G = window.__G = {
  mode: 'title', stageIdx: 0, waveIdx: 0, time: 0, stageTime: 0, score: 0, kills: 0, hitsTaken: 0,
  hero: null, enemies: [], shots: [], eshots: [], hazards: [], parts: [], pickups: [], fx: [],
  shake: 0, hitstop: 0, slowmo: 0, mono: 0, unlocked: new Set(), cds: [0, 0, 0, 0, 0], readyPrev: [], readyFx: [0, 0, 0, 0, 0], gauge: 0, used: new Set(), ultCutStage: new Set(), voiceAt: {},
  upg: { atk: 1, cd: 1, gauge: 1, revive: false, picked: [] }, banners: [], flash: null, hint: '',
  spawnQ: [], spawnT: 0, waveDelay: 0, clearT: 0, krakenT: 0, boss: null, p2: false, finishPrompt: false,
  cutin: null, over: false, won: false, fps: 60,
};

function newHero() {
  return { x: 220, y: GY, vx: 0, vy: 0, face: 1, onGround: true, hp: C.hero.maxHp, maxHp: C.hero.maxHp, inv: 0,
    act: null, combo: 0, comboT: 0, kbT: 0, kbV: 0, hurtT: 0, walkT: 0, reviveUsed: false };
}
function heroBox(h) { return { x: h.x - 34, y: h.y - 175, w: 68, h: 170 }; }
function enemyBox(e) {
  if (e.def.ai === 'tentacle') return { x: e.x - 36, y: GY - 260, w: 72, h: 260 };
  const s = sprites[e.type] || { w: 100, h: 100 };
  const dh = e.def.h * e.scale;
  const dw = s.w * (dh / s.h);
  const bw = e.type === 'king' ? dw * 0.45 : dw * 0.55;
  return { x: e.x - bw / 2, y: e.y - dh * 0.88, w: bw, h: dh * 0.85 };
}
function overlap(a, b) { return a.x < b.x + b.w && a.x + a.w > b.x && a.y < b.y + b.h && a.y + a.h > b.y; }

// ---------------------------------------------------------------
// 파티클 / 연출
// ---------------------------------------------------------------
function part(p) { if (G.parts.length < 450) G.parts.push(Object.assign({ t: 0, life: 0.6, vx: 0, vy: 0, g: 0, drag: 0, rot: 0, vr: 0, size: 6, color: '#fff', type: 'spark' }, p)); }
function burst(x, y, kind, n) {
  for (let i = 0; i < n; i++) {
    const a = rand(0, Math.PI * 2), sp = rand(120, 520);
    if (kind === 'paper') part({ type: 'paper', x, y, vx: Math.cos(a) * sp * 0.7, vy: Math.sin(a) * sp * 0.7 - 150, g: 500, drag: 1.5, life: rand(0.6, 1.2), size: rand(8, 16), rot: rand(0, 6), vr: rand(-10, 10), color: pick(['#f4f1e6', '#fffdf5', '#e8e2cf']) });
    else if (kind === 'coin') part({ type: 'coin', x, y, vx: Math.cos(a) * sp * 0.6, vy: -rand(250, 600), g: 1400, life: rand(0.6, 1.0), size: rand(5, 9), color: '#ffcf3f' });
    else if (kind === 'smoke') part({ type: 'smoke', x: x + rand(-30, 30), y: y + rand(-40, 40), vx: rand(-40, 40), vy: rand(-80, -20), life: rand(0.5, 0.9), size: rand(20, 40), color: pick(['#5b2a86', '#3a1a5a', '#7b3fb0']) });
    else if (kind === 'ink') part({ type: 'smoke', x, y, vx: Math.cos(a) * sp * 0.5, vy: Math.sin(a) * sp * 0.5, drag: 3, life: rand(0.4, 0.8), size: rand(10, 26), color: '#0a0a12' });
    else if (kind === 'notice') part({ type: 'paper', x, y, vx: Math.cos(a) * sp * 0.7, vy: Math.sin(a) * sp * 0.7 - 150, g: 500, drag: 1.5, life: rand(0.7, 1.3), size: rand(9, 15), rot: rand(0, 6), vr: rand(-10, 10), color: pick(['#ff5a5a', '#e03b3b', '#ff8080']) });
    else if (kind === 'slime') part({ type: 'coin', x, y, vx: Math.cos(a) * sp * 0.6, vy: -rand(200, 500), g: 1300, life: rand(0.5, 0.9), size: rand(6, 12), color: pick(['#6cff5a', '#3bd43a', '#9dff8a']) });
    else part({ type: 'spark', x, y, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp, drag: 4, life: rand(0.2, 0.45), size: rand(2, 4), color: kind || '#fff6c0' });
  }
}
function textPop(x, y, txt, color, size) { part({ type: 'text', x, y, vy: -90, life: 0.8, txt, color: color || '#fff', size: size || 28 }); }
function ring(x, y, color, maxR, life, w) { part({ type: 'ring', x, y, life: life || 0.4, color: color || '#fff', size: maxR || 120, w: w || 6 }); }
function banner(text, sub, dur, color) { G.banners.push({ text, sub: sub || '', t: 0, dur: dur || 2, color: color || '#ffcf3f' }); }
function addShake(v) { G.shake = Math.min(28, G.shake + v); }
function addHitstop(v) { G.hitstop = Math.min(0.12, Math.max(G.hitstop, v)); }

// ---------------------------------------------------------------
// 적 생성
// ---------------------------------------------------------------
function spawnEnemy(type, x, y, extra) {
  const def = C.monsters[type] || { h: 120, hp: 3, speed: 0, dmg: 14, reward: 0, ai: 'tentacle' };
  const e = Object.assign({ type, def, x, y: y === undefined ? GY : y, vx: 0, vy: 0, hp: def.hp, maxHp: def.hp,
    face: -1, st: 'walk', t: 0, atkCD: rand(0.6, 1.4), flash: 0, stun: 0, scale: 1, alive: true, onGround: true,
    gen: 0, hitT: 0, bob: rand(0, 6), noWave: false }, extra || {});
  e.hp = e.maxHp = e.hp;
  if (def.ai === 'bat') { e.y = y === undefined ? 360 : y; e.onGround = false; e.st = 'hover'; e.diveT = rand(1.8, 3); }
  if (def.ai === 'doppel') { e.masked = true; e.tpT = rand(3, 5); }
  if (def.ai === 'golem') { e.patT = 2.5; e.shell = false; e.shellT = 0; e.coreT = 0; e.lastPat = ''; }
  if (def.ai === 'king') { e.patT = 2.5; e.phase = 1; e.st = 'enter'; e.y = GY + 10; }
  G.enemies.push(e);
  return e;
}
function spawnFromQueue(type) {
  const fromLeft = Math.random() < 0.3 && type !== 'golem' && type !== 'king' && !C.stages[G.stageIdx].tutorial;
  if (type === 'bat') return spawnEnemy('bat', fromLeft ? -60 : W + 60, rand(220, 320));
  if (type === 'golem') { const e = spawnEnemy('golem', W + 220); e.st = 'enter'; G.boss = e; return e; }
  if (type === 'king') {
    const e = spawnEnemy('king', W - 250); G.boss = e;
    burst(e.x, GY - 220, 'ink', 40); ring(e.x, GY - 220, '#ffcf3f', 360, 0.7, 10); addShake(14); sfx('boom');
    return e;
  }
  return spawnEnemy(type, fromLeft ? -70 : W + 70);
}

// ---------------------------------------------------------------
// 피해 처리
// ---------------------------------------------------------------
function damageEnemy(e, dmg, o) {
  if (!e.alive || e.st === 'revive' || e.st === 'transform' || (e.st === 'enter' && e.type === 'king')) return 0;
  o = o || {};
  const dir = o.dir || Math.sign(e.x - G.hero.x) || 1;
  if (e.def.ai === 'tentacle') {
    if (e.st !== 'up') return 0;
    e.hp -= 1; e.flash = 0.1; textPop(e.x, GY - 240, 'HIT!', '#c9a0ff', 26); sfx('hit'); addHitstop(0.04);
    if (e.hp <= 0) killEnemy(e);
    return 1;
  }
  let d = dmg * G.upg.atk;
  if (o.bonus) d *= 1.2;
  if (e.masked) d *= 0.5;
  if (e.shell) d *= 0.3;
  if (e.coreT > 0) d *= 1.5;
  if (e.st === 'dizzy') d *= 1.5; // 돌진 후 기절: 반격 보상
  d = Math.max(1, Math.round(d));
  e.hp -= d;
  if (e.type === 'king' && !o.ult && e.hp < 1) e.hp = 1;
  e.flash = 0.09;
  const b = enemyBox(e);
  textPop(e.x + rand(-20, 20), b.y - 10, '-' + d, o.color || (o.skill ? '#ffe27a' : '#ffffff'), o.skill ? 34 : 26);
  burst(e.x, b.y + b.h * 0.45, o.color || '#fff6c0', o.skill ? 10 : 6);
  if (!e.def.boss) {
    e.vx = dir * (o.kb || 220); e.stun = o.stun || 0.18;
    if (e.st === 'windup') e.st = 'walk';
  }
  if (!o.ult) G.gauge = Math.min(100, G.gauge + (o.skill ? 1 : 1.5) * (e.def.boss ? 0.5 : 1) * G.upg.gauge);
  sfx('hit'); addHitstop(o.skill ? 0.06 : 0.035); addShake(o.skill ? 5 : 2);
  if (e.hp <= 0) killEnemy(e, o);
  return d;
}

function killEnemy(e, o) {
  const def = e.def;
  const b = enemyBox(e);
  const cx = e.x, cy = b.y + b.h / 2;
  if (def.ai === 'tentacle') {
    e.alive = false; burst(cx, GY - 120, 'smoke', 20); burst(cx, GY - 120, 'coin', 18);
    G.pickups.push({ x: cx, y: GY - 120, vy: -400, kind: 'gold', value: 1000, t: 0 });
    textPop(cx, GY - 280, '숨긴 금괴 발견!', '#ffcf3f', 30); sfx('coin');
    return;
  }
  if (def.ai === 'zombie' && !e.revived) {
    e.revived = true; e.st = 'revive'; e.t = 0; e.hp = 1;
    textPop(cx, b.y - 20, '가산세 부활!', '#ff6b6b', 30); burst(cx, cy, 'notice', 12);
    return;
  }
  e.alive = false;
  G.kills++;
  let reward = def.reward;
  if (def.ai === 'slime' && e.gen > 0) reward = e.gen === 1 ? 40 : 15;
  G.score += reward;
  // 궁극기로 잡은 적은 게이지를 주지 않음 (궁극기 연쇄 방지), 분열 슬라임 조각은 조금만
  if (!(o && o.ult)) G.gauge = Math.min(100, G.gauge + (def.ai === 'slime' && e.gen > 0 ? 1 : 4) * G.upg.gauge);
  textPop(cx, b.y - 30, '+' + fmtWon(reward), '#9dffb0', 26);
  const fxKind = { ghost: 'paper', bat: 'coin', slime: 'slime', doppel: 'smoke', zombie: 'notice', golem: 'paper', king: 'ink' }[e.type] || 'spark';
  burst(cx, cy, fxKind, def.boss ? 70 : 22);
  if (def.boss) burst(cx, cy, 'coin', 50);
  ring(cx, cy, '#fff', def.boss ? 420 : 110, def.boss ? 0.8 : 0.35);
  sfx(def.boss ? 'boom' : 'coin');
  if (def.ai === 'slime' && e.gen < 2) {
    for (const s of [-1, 1]) {
      const c = spawnEnemy('slime', e.x + s * 20, GY, { gen: e.gen + 1, scale: e.gen === 0 ? 0.72 : 0.52, hp: e.gen === 0 ? 15 : 6, noWave: false });
      c.vx = s * 260; c.vy = -520; c.onGround = false; c.atkCD = 0.8;
    }
    textPop(cx, b.y - 60, '분할!', '#9dff8a', 30);
  }
  if (!def.boss && Math.random() < 0.12) G.pickups.push({ x: cx, y: cy, vy: -350, kind: 'coffee', t: 0 });
  if (def.boss) bossDefeated(e);
}

function hurtHero(dmg, srcX) {
  const h = G.hero;
  if (h.inv > 0 || G.over || G.clearT > 0) return;
  if (h.act && (h.act.type === 'ult' || h.act.type === 'iaido')) return;
  h.hp -= dmg; G.hitsTaken++;
  h.inv = 0.9; h.hurtT = 0.25; h.kbT = 0.18; h.kbV = (Math.sign(h.x - srcX) || -h.face) * 340;
  if (h.act && h.act.type === 'atk') h.act = null;
  textPop(h.x, h.y - 200, '-' + dmg, '#ff5a5a', 30);
  sfx('hurt'); addShake(10); addHitstop(0.05);
  if (h.hp <= 0) {
    if (G.upg.revive && !h.reviveUsed) {
      h.reviveUsed = true; h.hp = Math.round(h.maxHp * 0.5); h.inv = 2;
      banner('경정청구 발동!', 'HP 50%로 부활', 1.6, '#9dffb0'); ring(h.x, h.y - 90, '#9dffb0', 220, 0.6, 8);
    } else { h.hp = 0; gameOver(); }
  }
}

// ---------------------------------------------------------------
// 기술
// ---------------------------------------------------------------
function trySkill(i, bonus) {
  const s = C.skills[i];
  const h = G.hero;
  if (!G.unlocked.has(s.id)) { flashMsg('아직 해금되지 않은 기술입니다', '#8aa0ff'); return false; }
  if (h.act && h.act.type !== 'atk') return false;
  if (s.ultimate) { if (G.gauge < 100) { flashMsg('세법 게이지가 부족합니다', '#8aa0ff'); return false; } }
  else if (G.cds[i] > 0) return false;
  let full = false;
  if (settings.cutin === 'always') full = true;
  else if (settings.cutin === 'first') full = s.ultimate ? !G.ultCutStage.has(G.stageIdx) : !G.used.has(s.id);
  if (!full || gifs[i]) { G.used.add(s.id); if (s.ultimate && full) G.ultCutStage.add(G.stageIdx); }
  if (s.ultimate) G.gauge = 0; else G.cds[i] = s.cd * G.upg.cd;
  h.act = { type: 'hold', t: 0, dur: 99 };
  h.vx = 0;
  if (full && gifs[i]) startCutin(i, () => execSkill(i, bonus));
  else {
    G.flash = { name: s.name, color: s.color, t: 0 }; addHitstop(0.07);
    // 같은 기술 외침은 6초에 한 번만 (궁극기는 항상)
    if (s.ultimate || G.time - (G.voiceAt[s.id] || -99) >= 6) { G.voiceAt[s.id] = G.time; GA('voice', s.id); }
    execSkill(i, bonus);
  }
  return true;
}

function execSkill(i, bonus) {
  const s = C.skills[i], h = G.hero;
  sfx('skill');
  switch (s.id) {
    case 'wave': h.act = { type: 'wave', t: 0, dur: 0.38, fired: false, bonus }; break;
    case 'rising':
      h.act = { type: 'rising', t: 0, dur: 0.6, hit: new Set(), bonus };
      h.vy = -1150; h.onGround = false; h.inv = Math.max(h.inv, 0.45);
      ring(h.x, h.y - 40, '#ffd34d', 120, 0.3, 6);
      break;
    case 'whirl':
      h.act = { type: 'whirl', t: 0, dur: 0.66, tick: 0 }; h.inv = Math.max(h.inv, 0.5);
      if (h.onGround) { h.vy = -320; h.onGround = false; }
      break;
    case 'iaido': h.act = { type: 'iaido', t: 0, dur: 0.5, done: false }; break;
    case 'ultimate': startUltimate(); break;
  }
}

function heroAttackBox(h, reach, up) { return { x: h.face > 0 ? h.x : h.x - reach, y: h.y - (up || 175), w: reach, h: (up || 175) - 10 }; }

function updateAction(h, dt) {
  const a = h.act; a.t += dt;
  const s = (id) => C.skills.find((k) => k.id === id);
  switch (a.type) {
    case 'hold': h.vx = 0; break;
    case 'atk': {
      h.vx = h.onGround ? h.face * 60 : h.vx;
      if (!a.hit && a.t >= 0.07) {
        a.hit = true; sfx('swing');
        G.fx.push({ type: 'slash', x: h.x + h.face * 60, y: h.y - 105, face: h.face, t: 0, dur: 0.16, n: a.n });
        const box = heroAttackBox(h, a.n === 2 ? 150 : 130);
        const dmg = [10, 10, 16][a.n];
        for (const e of G.enemies) if (e.alive && overlap(box, enemyBox(e))) damageEnemy(e, dmg, { dir: h.face, kb: a.n === 2 ? 420 : 200, stun: a.n === 2 ? 0.35 : 0.18 });
      }
      break;
    }
    case 'wave': {
      h.vx = 0;
      if (a.t < 0.18 && Math.random() < 0.8) part({ type: 'paper', x: h.x + h.face * 40 + rand(-30, 30), y: h.y - 110 + rand(-30, 30), vx: rand(-60, 60), vy: rand(-60, 60), life: 0.3, size: 8, rot: rand(0, 6), vr: 8, color: '#bff6ff' });
      if (!a.fired && a.t >= 0.18) {
        a.fired = true; addShake(6);
        G.shots.push({ kind: 'wave', x: h.x + h.face * 70, y: h.y - 110, vx: h.face * 980, w: 96, h: 86, dmg: s('wave').dmg, bonus: a.bonus, life: 1.6, hit: new Set(), face: h.face });
      }
      break;
    }
    case 'rising': {
      h.vx = h.face * 110;
      if (a.t < 0.42) {
        const box = { x: h.x - 75, y: h.y - 240, w: 150, h: 240 };
        for (const e of G.enemies) if (e.alive && !a.hit.has(e) && overlap(box, enemyBox(e))) {
          a.hit.add(e);
          damageEnemy(e, s('rising').dmg, { skill: true, bonus: a.bonus, dir: h.face, kb: 120, stun: 0.5, color: '#ffd34d' });
          if (!e.def.boss) { e.vy = -500; }
        }
        for (let k = 0; k < 3; k++) part({ type: 'coin', x: h.x + Math.cos(a.t * 30 + k * 2.1) * 50, y: h.y - 100 + Math.sin(a.t * 30 + k * 2.1) * 30, vx: rand(-40, 40), vy: rand(40, 140), g: 300, life: 0.45, size: rand(4, 8), color: pick(['#ffcf3f', '#ffe27a', '#ff9d2e']) });
      }
      if (h.onGround && a.t > 0.2) a.t = a.dur;
      break;
    }
    case 'whirl': {
      h.vx = h.face * 540;
      if (h.y > GY - 60 && h.vy > 0) h.vy = -200;
      a.tick -= dt;
      if (a.tick <= 0 && (a.n || 0) < (s('whirl').hits || 6)) {
        a.tick = 0.1; a.n = (a.n || 0) + 1;
        const box = { x: h.x - 115, y: h.y - 185, w: 230, h: 185 };
        for (const e of G.enemies) if (e.alive && overlap(box, enemyBox(e))) damageEnemy(e, s('whirl').dmg, { skill: true, dir: h.face, kb: 160, stun: 0.25, color: '#6dff9c' });
        sfx('swing');
      }
      for (let k = 0; k < 2; k++) {
        const ang = a.t * 26 + k * Math.PI;
        part({ type: 'paper', x: h.x + Math.cos(ang) * 90, y: h.y - 100 + Math.sin(ang) * 40, vx: -h.face * 80, vy: rand(-30, 30), life: 0.35, size: rand(8, 13), rot: ang, vr: 12, color: pick(['#e9ffe9', '#6dff9c', '#f4f1e6']) });
      }
      break;
    }
    case 'iaido': {
      h.vx = 0;
      if (!a.done && a.t >= 0.12) {
        a.done = true;
        const sk = s('iaido');
        const y = h.y - 100;
        const x1 = h.x, edge = h.face > 0 ? W + 50 : -50;
        const band = { x: Math.min(x1, edge), y: h.y - 175, w: Math.abs(edge - x1), h: 150 };
        const targets = G.enemies.filter((e) => e.alive && overlap(band, enemyBox(e))).sort((p, q) => Math.abs(p.x - h.x) - Math.abs(q.x - h.x));
        const dest = clamp(h.x + h.face * 420, 60, W - 60);
        G.fx.push({ type: 'iaido', x1: h.x, x2: edge, y, t: 0, dur: 0.75 });
        G.fx.push({ type: 'delayed', t: 0, dur: 0.38, run: () => {
          targets.forEach((e, idx) => {
            if (e.masked) { e.masked = false; textPop(e.x, enemyBox(e).y - 40, '가면 파괴!', '#c9a0ff', 30); burst(e.x, enemyBox(e).y + 30, 'smoke', 14); }
            if (e.shell) { e.shell = false; e.shellT = 0; e.coreT = 5; banner('껍데기 파괴!', '핵 노출: 받는 피해 1.5배', 1.4, '#ff6b6b'); }
            damageEnemy(e, idx === 0 ? sk.dmg : sk.dmg2, { skill: true, dir: h.face, kb: 380, stun: 0.6, color: '#ff4d5e' });
          });
          sfx('slash'); addShake(16);
        } });
        for (let k = 0; k < 14; k++) part({ type: 'spark', x: h.x + h.face * rand(0, 420), y: y + rand(-6, 6), vx: h.face * rand(200, 700), vy: rand(-40, 40), drag: 3, life: 0.4, size: 3, color: '#ffcf3f' });
        h.x = dest; h.inv = Math.max(h.inv, 0.5);
        G.mono = 0.38; addHitstop(0.12); sfx('slash');
      }
      break;
    }
    case 'ult': h.vx = 0; break;
  }
  if (a.t >= a.dur) h.act = null;
}

function startUltimate() {
  const h = G.hero;
  h.act = { type: 'ult', t: 0, dur: 1.7 };
  h.inv = Math.max(h.inv, 1.8);
  const live = G.enemies.filter((e) => e.alive);
  let tx = h.x + h.face * 300, ty = GY - 120;
  if (G.boss && G.boss.alive) { const b = enemyBox(G.boss); tx = G.boss.x; ty = b.y + b.h * 0.45; }
  else if (live.length) { tx = live.reduce((s, e) => s + e.x, 0) / live.length; ty = GY - 120; }
  tx = clamp(tx, 120, W - 120);
  G.fx.push({ type: 'ult', x: tx, y: ty, t: 0, dur: 1.7, ticks: 0, stamped: false });
}

function updateUltFx(f, dt) {
  const sk = C.skills[4];
  const tickTimes = [0.22, 0.27, 0.32, 0.37, 0.42, 0.47, 0.52, 0.57, 0.62];
  while (f.ticks < sk.hits && f.t >= tickTimes[f.ticks]) {
    f.ticks++;
    for (const e of G.enemies) if (e.alive) damageEnemy(e, sk.dmg, { skill: true, ult: true, kb: 60, stun: 0.4, color: '#ffcf3f' });
    sfx('slash'); addShake(6);
  }
  if (!f.stamped && f.t >= 0.95) {
    f.stamped = true;
    for (const e of G.enemies) if (e.alive) damageEnemy(e, sk.finisher, { skill: true, ult: true, kb: 500, stun: 0.8, color: '#ff4d5e' });
    sfx('boom'); addShake(28); G.slowmo = 0.5;
    ring(f.x, f.y, '#ffcf3f', 700, 0.9, 16); ring(f.x, f.y, '#ff4d5e', 450, 0.7, 10);
    burst(f.x, f.y, 'paper', 50); burst(f.x, f.y, 'coin', 40);
  }
}

// ---------------------------------------------------------------
// 컷인 (GIF 재생)
// ---------------------------------------------------------------
let cutinCounter = 0;
function startCutin(i, done) {
  const s = C.skills[i];
  G.cutin = { i, t: 0, dur: C.cutinMs / 1000, done, prev: G.mode };
  G.mode = 'cutin';
  const img = $('cutinImg');
  img.src = s.gif + '?v=' + C.version + '&r=' + (++cutinCounter); // 매번 처음부터 재생
  $('cutinName').textContent = s.name;
  $('cutinHanja').textContent = s.hanja;
  $('cutin').style.setProperty('--skill', s.color);
  $('cutin').classList.remove('hidden');
  sfx('unlock');
  GA('duck', true);
  G.voiceAt[s.id] = G.time; GA('voice', s.id);
}
function skipCutin() { if (G.cutin && G.cutin.t > 0.25) endCutin(); }
function endCutin() {
  const c = G.cutin; if (!c) return;
  G.cutin = null;
  $('cutin').classList.add('hidden');
  $('cutinImg').removeAttribute('src');
  GA('duck', false);
  G.mode = 'play';
  c.done();
}

// ---------------------------------------------------------------
// 영웅 업데이트
// ---------------------------------------------------------------
function updateHero(dt) {
  const h = G.hero;
  h.inv = Math.max(0, h.inv - dt); h.hurtT = Math.max(0, h.hurtT - dt); h.comboT = Math.max(0, h.comboT - dt);
  for (let i = 0; i < 4; i++) G.cds[i] = Math.max(0, G.cds[i] - dt);
  trackSkillReady(dt);
  const L = input.left || input.joyL, R = input.right || input.joyR;
  const ed = input.edges;

  if (h.act) updateAction(h, dt);
  if (!h.act) {
    let dir = (R ? 1 : 0) - (L ? 1 : 0);
    h.vx = dir * C.hero.speed;
    if (dir) h.face = dir;
    if (ed.has('jump') && h.onGround) { h.vy = -C.hero.jump; h.onGround = false; }
    if (ed.has('attack')) {
      let used = false;
      if (cmdMatch(['F', 'D', 'F']) && G.unlocked.has('rising') && G.cds[1] <= 0) used = trySkill(1, true);
      else if (cmdMatch(['D', 'F']) && G.unlocked.has('wave') && G.cds[0] <= 0) used = trySkill(0, true);
      if (used) { flashMsg('커맨드 보너스 +20%!', '#ffcf3f'); cmdBuf.length = 0; }
      else {
        h.combo = h.comboT > 0 ? (h.combo + 1) % 3 : 0;
        h.comboT = 0.5;
        h.act = { type: 'atk', t: 0, dur: h.combo === 2 ? 0.3 : 0.22, n: h.combo, hit: false };
      }
    }
  } else if (h.act.type === 'atk' && ed.has('attack') && h.act.t > 0.12) {
    h.combo = (h.combo + 1) % 3; h.comboT = 0.5;
    h.act = { type: 'atk', t: 0, dur: h.combo === 2 ? 0.3 : 0.22, n: h.combo, hit: false };
  }
  for (let i = 0; i < 5; i++) if (ed.has('skill' + i)) { trySkill(i, false); break; }

  if (h.kbT > 0) { h.kbT -= dt; h.vx = h.kbV; }
  h.x += h.vx * dt;
  if (!h.onGround) {
    h.vy += C.hero.gravity * dt * (h.act && h.act.type === 'rising' && h.vy < 0 ? 0.8 : 1);
    h.y += h.vy * dt;
    if (h.y >= GY) { h.y = GY; h.vy = 0; h.onGround = true; ring(h.x, GY, 'rgba(255,255,255,.5)', 50, 0.25, 3); }
  }
  h.x = clamp(h.x, 50, W - 50);
  if (Math.abs(h.vx) > 10 && h.onGround) h.walkT += dt; else h.walkT = 0;
}

// ---------------------------------------------------------------
// 적 AI
// ---------------------------------------------------------------
function updateEnemies(dt) {
  const h = G.hero, hb = heroBox(h);
  for (const e of G.enemies) {
    if (!e.alive) continue;
    e.t += dt; e.flash = Math.max(0, e.flash - dt); e.hitT = Math.max(0, e.hitT - dt);
    e.atkCD -= dt;
    const dx = h.x - e.x, adx = Math.abs(dx);
    if (e.def.ai !== 'tentacle' && e.st !== 'charge' && e.st !== 'enter') e.face = dx >= 0 ? 1 : -1;
    if (e.stun > 0) {
      e.stun -= dt;
      e.x += e.vx * dt; e.vx *= Math.pow(0.02, dt);
      applyGravity(e, dt);
      continue;
    }
    switch (e.def.ai) {
      case 'walker': aiWalker(e, dt, adx, 95, 0.45, 115); break;
      case 'zombie':
        if (e.st === 'revive') { if (e.t > 1.2) { e.st = 'walk'; e.hp = Math.round(e.maxHp * 0.5); burst(e.x, GY - 100, 'notice', 10); } break; }
        aiWalker(e, dt, adx, 110, 0.6, 130); break;
      case 'bat': aiBat(e, dt, hb); break;
      case 'slime': aiSlime(e, dt, hb); break;
      case 'doppel': aiDoppel(e, dt, adx); break;
      case 'golem': aiGolem(e, dt, adx, hb); break;
      case 'king': aiKing(e, dt, adx); break;
      case 'tentacle': aiTentacle(e, dt, hb); break;
    }
    if (e.def.ai !== 'bat' && e.def.ai !== 'king' && e.def.ai !== 'tentacle' && !(e.def.ai === 'golem' && e.st === 'enter')) e.x = clamp(e.x, -80, W + 80);
    // 안전장치: 화면 밖에 3초 넘게 있으면 화면 안으로 데려옴 (웨이브가 안 끝나는 문제 방지)
    const off = e.x < 0 || e.x > W || e.y < 0 || e.y > H;
    e.offT = off && !(e.def.ai === 'golem' && e.st === 'enter') ? (e.offT || 0) + dt : 0;
    if (e.offT > 3) {
      e.offT = 0; e.x = e.x < W / 2 ? 60 : W - 60; e.vx = 0; e.vy = 0;
      if (e.def.ai === 'bat') { e.y = 360; e.st = 'hover'; e.diveT = rand(1, 2); } else if (e.def.ai !== 'king') { e.y = Math.min(e.y, GY); }
    }
  }
  G.enemies = G.enemies.filter((e) => e.alive);
  // 같은 자리에 겹치지 않게 살짝 밀어내기
  const grounders = G.enemies.filter((e) => !e.def.boss && e.def.ai !== 'bat' && e.def.ai !== 'tentacle');
  for (let i = 0; i < grounders.length; i++) for (let j = i + 1; j < grounders.length; j++) {
    const a = grounders[i], b = grounders[j], d = b.x - a.x, min = 55 * Math.min(a.scale, b.scale) + 20;
    if (Math.abs(d) < min) { const push = (min - Math.abs(d)) * 0.5 * Math.min(1, dt * 10) * (d >= 0 ? 1 : -1); a.x -= push; b.x += push; }
  }
}
function applyGravity(e, dt) {
  if (e.def.ai === 'bat' || e.def.ai === 'king' || e.def.ai === 'tentacle') return;
  if (!e.onGround || e.y < GY) { e.vy += 2000 * dt; e.y += e.vy * dt; e.onGround = false; if (e.y >= GY) { e.y = GY; e.vy = 0; e.onGround = true; } }
}
function meleeHit(e, reach, dmg) {
  const h = G.hero;
  const box = { x: e.face > 0 ? e.x : e.x - reach, y: GY - 170, w: reach, h: 170 };
  if (overlap(box, heroBox(h))) hurtHero(dmg, e.x);
  G.fx.push({ type: 'claw', x: e.x + e.face * reach * 0.6, y: GY - 100, face: e.face, t: 0, dur: 0.15 });
}
function aiWalker(e, dt, adx, range, windup, reach) {
  applyGravity(e, dt);
  if (e.st === 'walk') {
    if (adx > range) e.x += e.face * e.def.speed * dt;
    else if (e.atkCD <= 0) { e.st = 'windup'; e.t = 0; }
  } else if (e.st === 'windup') {
    if (e.t >= windup) { meleeHit(e, reach, e.def.dmg); e.st = 'walk'; e.atkCD = rand(1.1, 1.6); }
  }
  e.x += e.vx * dt; e.vx *= Math.pow(0.02, dt);
}
function aiBat(e, dt, hb) {
  const h = G.hero;
  if (e.st === 'hover') {
    const tx = clamp(h.x - h.face * 160 + Math.sin(e.t * 1.3 + e.bob) * 120, 80, W - 80); // 화면 밖에 머물지 않게
    e.x += clamp(tx - e.x, -1, 1) * Math.min(Math.abs(tx - e.x), e.def.speed) * dt * 1.4;
    e.y += ((380 + Math.sin(e.t * 3 + e.bob) * 25) - e.y) * dt * 2;
    e.diveT -= dt;
    if (e.diveT <= 0 && e.x > 30 && e.x < W - 30) {
      e.st = 'dive'; e.diveTime = 0; const tx2 = h.x, ty2 = Math.max(h.y - 60, e.y + 150); // 점프 중이어도 항상 아래로 급강하
      const d = Math.hypot(tx2 - e.x, ty2 - e.y) || 1;
      e.vx = (tx2 - e.x) / d * 720; e.vy = (ty2 - e.y) / d * 720; e.hitDone = false;
      sfx('warn');
    }
  } else if (e.st === 'dive') {
    e.x += e.vx * dt; e.y += e.vy * dt;
    if (!e.hitDone && overlap(enemyBox(e), hb)) { e.hitDone = true; hurtHero(e.def.dmg, e.x); }
    e.diveTime = (e.diveTime || 0) + dt;
    if (e.y >= GY - 15 || e.diveTime > 1.5 || e.x < -40 || e.x > W + 40) { e.st = 'rise'; e.vx *= 0.4; e.y = Math.min(e.y, GY - 15); }
  } else if (e.st === 'rise') {
    e.x += e.vx * dt; e.y -= 330 * dt; e.vx *= Math.pow(0.1, dt);
    if (e.y <= 390) { e.st = 'hover'; e.diveT = rand(2, 3.2); }
  }
}
function aiSlime(e, dt, hb) {
  applyGravity(e, dt);
  e.x += e.vx * dt;
  if (e.onGround) {
    e.vx *= Math.pow(0.001, dt);
    e.hopT = (e.hopT || rand(0.2, 0.7)) - dt;
    if (e.hopT <= 0) { e.hopT = rand(0.6, 0.9); e.vy = -rand(420, 560); e.onGround = false; e.vx = e.face * e.def.speed * (1 + e.gen * 0.4); }
  }
  if (e.atkCD <= 0 && overlap(enemyBox(e), hb)) { hurtHero(e.def.dmg, e.x); e.atkCD = 1; }
}
function aiDoppel(e, dt, adx) {
  applyGravity(e, dt);
  const h = G.hero;
  e.tpT -= dt;
  if (e.st === 'walk') {
    if (e.tpT <= 0) {
      burst(e.x, GY - 100, 'smoke', 16);
      e.x = clamp(h.x - h.face * 95, 40, W - 40); e.face = h.x >= e.x ? 1 : -1;
      burst(e.x, GY - 100, 'smoke', 16);
      e.st = 'windup'; e.t = 0; e.tpT = rand(4, 5.5);
    } else if (adx > 100) e.x += e.face * e.def.speed * dt;
    else if (e.atkCD <= 0) { e.st = 'windup'; e.t = 0; }
  } else if (e.st === 'windup') {
    if (e.t >= 0.4) { meleeHit(e, 130, e.def.dmg); e.st = 'walk'; e.atkCD = rand(1.2, 1.7); }
  }
  e.x += e.vx * dt; e.vx *= Math.pow(0.02, dt);
}
function aiGolem(e, dt, adx, hb) {
  const h = G.hero;
  e.coreT = Math.max(0, e.coreT - dt);
  if (e.shell) { e.shellT -= dt; if (e.shellT <= 0) e.shell = false; }
  if (e.st === 'enter') { e.x -= 160 * dt; e.face = -1; if (e.x <= W - 280) { e.st = 'walk'; banner('페이퍼컴퍼니 골렘', '유령 법인의 수호자', 1.8, '#ff9d6b'); } return; }
  if (e.st === 'walk') {
    if (adx > 170) e.x += e.face * e.def.speed * dt;
    if (e.atkCD <= 0 && overlap(enemyBox(e), hb)) { hurtHero(e.def.dmg, e.x); e.atkCD = 1; }
    e.patT -= dt;
    if (e.patT <= 0) {
      const opts = ['drop', 'drop', 'charge', 'charge'];
      if (e.lastPat !== 'shell' && !e.shell) opts.push('shell', 'shell');
      const p = pick(opts); e.lastPat = p;
      if (p === 'drop') {
        const n = 4, base = h.x;
        for (let k = 0; k < n; k++) G.hazards.push({ type: 'paperDrop', x: clamp(base + (k - 1.5) * 115 + rand(-25, 25), 40, W - 40), t: -k * 0.12, warn: 1.0 });
        sfx('warn'); e.patT = 2.6;
      } else if (p === 'charge') { e.st = 'chargeWind'; e.t = 0; e.chargeDir = e.face; textPop(e.x, GY - 420, '돌진! 벽 끝으로 피하라!', '#ff9d6b', 30); }
      else { e.shell = true; e.shellT = 6; textPop(e.x, GY - 400, '서류 철벽 모드!', '#d9b38c', 32); e.patT = 2.2; }
    }
  } else if (e.st === 'chargeWind') {
    e.x += Math.sin(e.t * 80) * 1.5;
    if (e.t >= 0.8) { e.st = 'charge'; e.t = 0; e.hitDone = false; sfx('boom'); }
  } else if (e.st === 'charge') {
    e.x += e.chargeDir * 860 * dt;
    if (Math.random() < 0.6) burst(e.x - e.chargeDir * 100, GY - 20, 'paper', 1);
    if (!e.hitDone && overlap(enemyBox(e), hb)) { e.hitDone = true; hurtHero(18, e.x); }
    if ((e.chargeDir > 0 && e.x > W - 330) || (e.chargeDir < 0 && e.x < 330)) { // 벽에 붙으면 피할 수 있게 330px 앞에서 멈춤
      e.st = 'dizzy'; e.t = 0; addShake(16); burst(e.x + e.chargeDir * 120, GY - 150, 'paper', 25); sfx('boom');
      textPop(e.x, GY - 420, '쾅! 빈틈!', '#ffcf3f', 32);
    }
  } else if (e.st === 'dizzy') {
    if (e.t >= 1.1) { e.st = 'walk'; e.patT = 1.6; }
  }
}
function aiKing(e, dt, adx) {
  const h = G.hero;
  e.y = GY + 10 + Math.sin(e.t * 1.5) * 8;
  e.x += ((W - 250) - e.x) * Math.min(1, dt * 3); // 화면 너비가 바뀌어도 오른쪽 끝 기준 자리 유지
  if (e.st === 'enter') { if (e.t > 1.4) { e.st = 'idle'; banner('이중장부 마왕', '장부는 두 권, 진실은 하나', 2, '#ffcf3f'); } return; }
  if (e.st === 'transform') {
    if (Math.random() < 0.5) burst(e.x + rand(-120, 120), GY - rand(50, 400), 'ink', 2);
    if (e.t > 2.2) { e.st = 'idle'; e.phase = 2; G.p2 = true; e.patT = 1.0; GA('setIntensity', 1); }
    return;
  }
  if (e.phase === 1 && e.hp <= e.maxHp * 0.5) {
    e.st = 'transform'; e.t = 0; G.eshots.length = 0;
    banner('"진짜 장부를 보여주지!"', '2페이즈: 장부가 뒤집혔다', 2.2, '#ff4d5e'); addShake(20); sfx('boom');
    return;
  }
  if (!G.finishPrompt && e.hp <= e.maxHp * 0.1) {
    G.finishPrompt = true; G.gauge = 100;
    if (!G.unlocked.has('ultimate')) G.unlocked.add('ultimate');
    banner('세법 게이지 MAX!', (touchMode ? '구두룡결산' : '[K] 구두룡결산') + '으로 마무리하라!', 2.6, '#ffcf3f');
  }
  e.patT -= dt;
  const fast = e.phase === 2 ? 0.7 : 1;
  if (e.st === 'idle' && e.patT <= 0) {
    const opts = e.phase === 1 ? ['pages', 'pages', 'summon', 'stomp'] : ['laser', 'laser', 'pages', 'summon', 'stomp'];
    let p = pick(opts);
    if (p === 'stomp' && adx > 420) p = 'pages';
    if (p === 'summon' && G.enemies.filter((x) => x.alive && !x.def.boss && x.def.ai !== 'tentacle').length >= 3) p = 'pages';
    if (p === 'pages') {
      const n = e.phase === 1 ? 5 : 7;
      const ox = e.x - 130, oy = GY - 300;
      const base = Math.atan2((h.y - 100) - oy, h.x - ox);
      for (let k = 0; k < n; k++) {
        const a = base + (k - (n - 1) / 2) * 0.16;
        const sp = e.phase === 1 ? 360 : 440;
        G.eshots.push({ kind: 'page', x: ox, y: oy, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp, r: 16, dmg: 8, life: 4, rot: 0 });
      }
      sfx('swing'); e.patT = 2.2 * fast;
    } else if (p === 'summon') {
      const types = e.phase === 1 ? [pick(['ghost', 'bat']), pick(['ghost', 'bat'])] : ['doppel', pick(['ghost', 'bat'])];
      types.forEach((t, k) => { const m = spawnEnemy(t, t === 'bat' ? e.x - 230 : e.x - 170 - k * 90, t === 'bat' ? 260 : undefined); m.noWave = true; burst(m.x, GY - 100, 'ink', 14); });
      textPop(e.x, GY - 480, '차명 소환!', '#c9a0ff', 32); e.patT = 2.6 * fast;
    } else if (p === 'stomp') {
      e.st = 'stompWind'; e.t = 0; e.patT = 2.0 * fast;
    } else if (p === 'laser') {
      G.hazards.push({ type: 'laser', y: GY - 45, t: 0, warn: 0.95, dur: 0.35, x: e.x - 120 }); // 점프로 확실히 피할 수 있게 (낮게·얇게·짧게)
      sfx('warn'); e.patT = 2.3 * fast;
    }
  } else if (e.st === 'stompWind') {
    if (e.t >= 0.6) {
      e.st = 'idle'; addShake(14); sfx('boom');
      G.eshots.push({ kind: 'shock', x: e.x - 140, y: GY - 28, vx: -620, vy: 0, r: 30, dmg: 12, life: 2.2 });
      burst(e.x - 140, GY - 10, 'ink', 16);
    }
  }
}
function aiTentacle(e, dt, hb) {
  const h = G.hero;
  if (e.st === 'warn') { if (e.t >= 1.2) { e.st = 'slam'; e.t = 0; addShake(12); sfx('boom'); burst(e.x, GY - 10, 'smoke', 10);
      if (Math.abs(h.x - e.x) < 95 && h.y > GY - 140) hurtHero(e.def.dmg, e.x); } }
  else if (e.st === 'slam') { if (e.t >= 0.2) { e.st = 'up'; e.t = 0; } }
  else if (e.st === 'up') { if (e.t >= 2.6) { e.st = 'down'; e.t = 0; } }
  else if (e.st === 'down') { if (e.t >= 0.4) e.alive = false; }
}

// ---------------------------------------------------------------
// 투사체, 위험요소, 아이템, 파티클
// ---------------------------------------------------------------
function updateShots(dt) {
  const h = G.hero, hb = heroBox(h);
  for (const s of G.shots) {
    s.x += s.vx * dt; s.life -= dt;
    if (Math.random() < 0.9) part({ type: 'paper', x: s.x - s.face * 40 + rand(-10, 10), y: s.y + rand(-35, 35), vx: -s.face * rand(60, 200), vy: rand(-60, 60), drag: 2, life: 0.4, size: rand(6, 11), rot: rand(0, 6), vr: 10, color: pick(['#ffffff', '#bff6ff', '#e8fbff']) });
    const box = { x: s.x - s.w / 2, y: s.y - s.h / 2, w: s.w, h: s.h };
    for (const e of G.enemies) if (e.alive && !s.hit.has(e) && overlap(box, enemyBox(e))) {
      s.hit.add(e); damageEnemy(e, s.dmg, { skill: true, bonus: s.bonus, dir: s.face, kb: 260, stun: 0.3, color: '#5ee7ff' });
    }
    if (s.x < -100 || s.x > W + 100) s.life = 0;
  }
  G.shots = G.shots.filter((s) => s.life > 0);
  for (const s of G.eshots) {
    s.x += s.vx * dt; s.y += s.vy * dt; s.life -= dt; s.rot = (s.rot || 0) + dt * 8;
    const box = s.kind === 'shock' ? { x: s.x - 40, y: GY - 60, w: 80, h: 60 } : { x: s.x - s.r, y: s.y - s.r, w: s.r * 2, h: s.r * 2 };
    if (overlap(box, hb)) { hurtHero(s.dmg, s.x); if (s.kind !== 'shock') s.life = 0; }
    if (s.kind === 'shock' && Math.random() < 0.5) burst(s.x, GY - 10, 'ink', 1);
    if (s.x < -60 || s.x > W + 60 || s.y > H + 40 || s.y < -60) s.life = 0;
  }
  G.eshots = G.eshots.filter((s) => s.life > 0);
}
function updateHazards(dt) {
  const h = G.hero;
  for (const z of G.hazards) {
    z.t += dt;
    if (z.type === 'paperDrop') {
      if (z.t >= z.warn && !z.done) {
        z.done = true; burst(z.x, GY - 30, 'paper', 14); addShake(5); sfx('hit');
        if (Math.abs(h.x - z.x) < 62 && h.y > GY - 200) hurtHero(14, z.x);
      }
      if (z.t > z.warn + 0.35) z.dead = true;
    } else if (z.type === 'laser') {
      if (z.t >= z.warn && !z.fired) { z.fired = true; addShake(10); sfx('slash'); }
      if (z.fired && z.t < z.warn + z.dur) {
        const lb = { x: 0, y: z.y - 16, w: z.x, h: 32 };
        if (overlap(lb, heroBox(h))) hurtHero(20, W);
      }
      if (z.t > z.warn + z.dur + 0.2) z.dead = true;
    }
  }
  G.hazards = G.hazards.filter((z) => !z.dead);
}
function updatePickups(dt) {
  const h = G.hero;
  for (const p of G.pickups) {
    p.t += dt; p.x = clamp(p.x, 40, W - 40);
    if (p.y < GY - 18 || p.vy < 0) { p.vy += 1400 * dt; p.y += p.vy * dt; if (p.y > GY - 18) { p.y = GY - 18; p.vy = 0; } }
    const d = Math.hypot(h.x - p.x, (h.y - 80) - p.y);
    if (d < 160 && p.t > 0.4) { p.x += (h.x - p.x) * dt * 6; p.y += ((h.y - 80) - p.y) * dt * 6; }
    if (d < 55 && p.t > 0.4) {
      p.dead = true;
      if (p.kind === 'coffee') { const v = Math.min(15, h.maxHp - h.hp); h.hp += 15; h.hp = Math.min(h.hp, h.maxHp); textPop(h.x, h.y - 210, v > 0 ? '커피 +' + v + ' HP' : '커피 한 잔!', '#9dffb0', 26); }
      else { G.score += p.value; textPop(h.x, h.y - 210, '+' + fmtWon(p.value), '#ffcf3f', 28); }
      sfx('coin');
    }
    if (p.t > 12) p.dead = true;
  }
  G.pickups = G.pickups.filter((p) => !p.dead);
}
function updateParts(dt) {
  for (const p of G.parts) {
    p.t += dt;
    if (p.drag) { const k = Math.pow(1 / (1 + p.drag), dt * 3); p.vx *= k; p.vy *= k; }
    p.vy += p.g * dt; p.x += p.vx * dt; p.y += p.vy * dt; p.rot += p.vr * dt;
  }
  G.parts = G.parts.filter((p) => p.t < p.life);
  for (const f of G.fx) {
    f.t += dt;
    if (f.type === 'ult') updateUltFx(f, dt);
    if (f.type === 'delayed' && f.t >= f.dur && !f.ran) { f.ran = true; f.run(); }
  }
  G.fx = G.fx.filter((f) => f.t < f.dur || (f.type === 'delayed' && !f.ran));
}

// ---------------------------------------------------------------
// 스테이지 진행
// ---------------------------------------------------------------
// ---------------------------------------------------------------
// 중간 저장: 각 스테이지가 시작될 때 자동 저장 (튜토리얼 제외)
// ---------------------------------------------------------------
const SAVE_VER = 1;
function loadSave() {
  const s = store.get('save', null);
  if (!s || s.v !== SAVE_VER || s.n !== C.stages.length || !(s.stageIdx > 0 && s.stageIdx < C.stages.length)) return null;
  return s;
}
function saveProgress() {
  if (C.stages[G.stageIdx].tutorial) return;
  const h = G.hero;
  store.set('save', { v: SAVE_VER, n: C.stages.length, stageIdx: G.stageIdx, time: G.time, score: G.score, kills: G.kills,
    hitsTaken: G.hitsTaken, gauge: G.gauge, hp: h.hp, maxHp: h.maxHp, reviveUsed: h.reviveUsed, upg: G.upg,
    used: [...G.used], ultCutStage: [...G.ultCutStage] });
}
function clearSave() { try { localStorage.removeItem('taxslayer.save'); } catch (e) { /* 무시 */ } }
function saveLabel(sv) { const st = C.stages[sv.stageIdx]; return st.title + ' · ' + st.sub; }

// opts.tutorial: 튜토리얼부터 / opts.save: 저장된 곳부터 / 없으면 STAGE 1부터
function startGame(opts) {
  opts = opts || {};
  ensureAudio();
  GA('pause', false);
  try { if (touchMode && document.documentElement.requestFullscreen && !document.fullscreenElement) document.documentElement.requestFullscreen().then(() => { try { screen.orientation.lock('landscape').catch(() => {}); } catch (e) {} }).catch(() => {}); } catch (e) { /* 무시 */ }
  Object.assign(G, { stageIdx: 0, time: 0, score: 0, kills: 0, hitsTaken: 0, gauge: 0, unlocked: new Set(), used: new Set(), ultCutStage: new Set(), voiceAt: {},
    cds: [0, 0, 0, 0, 0], readyPrev: [], readyFx: [0, 0, 0, 0, 0], upg: { atk: 1, cd: 1, gauge: 1, revive: false, picked: [] }, over: false, overT: 0, won: false, p2: false, finishPrompt: false });
  G.hero = newHero();
  const sv = opts.save ? loadSave() : null;
  const from = sv ? sv.stageIdx : (opts.tutorial ? 0 : 1);
  G.startIdx = opts.tutorial ? 0 : 1;
  if (C.unlockAllSkills) C.skills.forEach((s) => G.unlocked.add(s.id));
  else for (let i = 0; i < from; i++) if (C.stages[i].unlock) G.unlocked.add(C.stages[i].unlock);
  if (sv) {
    Object.assign(G, { time: sv.time || 0, score: sv.score || 0, kills: sv.kills || 0, hitsTaken: sv.hitsTaken || 0, gauge: sv.gauge || 0,
      used: new Set(sv.used || []), ultCutStage: new Set(sv.ultCutStage || []) });
    Object.assign(G.upg, sv.upg || {});
    G.upg.picked = (sv.upg && sv.upg.picked) || [];
    G.hero.maxHp = sv.maxHp || G.hero.maxHp; G.hero.hp = clamp(sv.hp || G.hero.maxHp, 1, G.hero.maxHp); G.hero.reviveUsed = !!sv.reviveUsed;
  }
  showScreen(null);
  startStage(from);
  if (sv) setTimeout(() => { if (G.stageIdx === from && G.mode === 'play') flashMsg('저장된 곳부터 이어합니다', '#9dffb0'); }, 300);
}
function startStage(idx) {
  const st = C.stages[idx];
  G.stageIdx = idx; G.waveIdx = -1; G.stageTime = 0;
  G.enemies = []; G.shots = []; G.eshots = []; G.hazards = []; G.pickups = []; G.fx = []; G.banners = [];
  G.spawnQ = []; G.boss = null; G.clearT = 0; G.krakenT = 5; G.krakenN = 0; G.p2 = false; G.finishPrompt = false;
  const h = G.hero; h.x = touchMode ? 480 : 220; h.y = GY; h.vx = h.vy = 0; h.onGround = true; h.act = null; h.face = 1; h.inv = 1;
  banner(st.title, st.sub, 2.0);
  if (st.unlock && !G.unlocked.has(st.unlock)) {
    G.unlocked.add(st.unlock);
    const s = C.skills.find((k) => k.id === st.unlock);
    setTimeout(() => { if (G.stageIdx === idx) { banner('새 기술 해금!', (touchMode ? '' : '[' + s.key + '] ') + s.name, 2.2, s.color); sfx('unlock'); } }, 900);
  }
  if (st.tutorial || (idx === 1 && G.startIdx === 1 && !G.kills)) {
    if (C.unlockAllSkills) G.hint = touchMode ? '공격 버튼으로 공격 · 기술 버튼 4개 · 게이지가 차면 궁극기' : 'J 공격 · U I O L 기술 · 게이지 100%면 K 궁극기';
    else G.hint = touchMode ? '공격 버튼으로 공격 · 증빙파동 버튼으로 기술 사용' : 'A·D 이동 · W 점프 · J 공격 · U 증빙파동';
  }
  else G.hint = '';
  G.waveDelay = 2.4;
  G.mode = 'play';
  GA('setIntensity', 0);
  GA('playBgm', st.boss ? 'boss' : 'stage');
  showScreen(null);
  updateTouchUI(true);
  saveProgress();
}
function nextWave() {
  const st = C.stages[G.stageIdx];
  G.waveIdx++;
  if (G.waveIdx >= st.waves.length) { stageCleared(); return; }
  G.spawnQ = st.waves[G.waveIdx].slice();
  G.spawnT = 0;
}
function updateWaves(dt) {
  const st = C.stages[G.stageIdx];
  if (G.clearT > 0) {
    G.clearT -= dt;
    if (G.clearT <= 0) afterStage();
    return;
  }
  if (G.waveDelay > 0) { G.waveDelay -= dt; if (G.waveDelay <= 0) nextWave(); return; }
  if (G.spawnQ.length) {
    G.spawnT -= dt;
    if (G.spawnT <= 0) { spawnFromQueue(G.spawnQ.shift()); G.spawnT = 0.6; }
  } else {
    const remaining = G.enemies.filter((e) => e.alive && !e.noWave && e.def.ai !== 'tentacle');
    if (!remaining.length && !st.boss) { G.waveDelay = 0.9; }
  }
  if (st.kraken) {
    G.krakenT -= dt;
    if (G.krakenT <= 0 && G.krakenN < 6 && !G.enemies.some((e) => e.def.ai === 'tentacle')) {
      G.krakenT = rand(6, 8); G.krakenN++;
      const t = spawnEnemy('__tentacle', clamp(G.hero.x + rand(-140, 140), 80, W - 80), GY, { noWave: true });
      t.st = 'warn'; t.hp = t.maxHp = 3; sfx('warn');
    }
  }
}
function stageCleared() {
  G.clearT = 1.8; G.slowmo = 0.6;
  for (const e of G.enemies) if (e.def.ai === 'tentacle') e.alive = false;
  G.eshots = []; G.hazards = [];
  if (G.stageIdx < C.stages.length - 1) banner(C.stages[G.stageIdx].tutorial ? '튜토리얼 완료!' : 'STAGE CLEAR', '추징 완료', 1.6, '#9dffb0');
  GA('jingle', 'clear');
}
function bossDefeated(e) {
  G.eshots = []; G.hazards = [];
  for (const m of G.enemies) if (m !== e && m.alive) { m.alive = false; burst(m.x, GY - 100, 'smoke', 10); }
  G.slowmo = 1.2;
  if (e.type === 'king') { G.won = true; banner('추징 완료!', '이중장부 마왕 처단', 2.4, '#ffcf3f'); G.clearT = 3.0; GA('stopBgm'); GA('jingle', 'victory'); }
  else { banner('보스 격파!', e.def.name + ' 추징 완료', 2.0, '#ffcf3f'); G.clearT = 2.4; GA('stopBgm'); GA('jingle', 'clear'); }
  G.spawnQ = []; G.waveIdx = 99;
}
function afterStage() {
  const st = C.stages[G.stageIdx];
  if (G.won || G.stageIdx >= C.stages.length - 1) { showResult(true); return; }
  if (st.tutorial) {
    // 저장된 진행이 있으면 덮어쓰지 않도록 연습만 하고 타이틀로
    if (loadSave()) { toTitle(); return; }
    startStage(G.stageIdx + 1); return;
  }
  openUpgrade();
}

// ---------------------------------------------------------------
// 업그레이드 / 결과 / 일시정지 화면
// ---------------------------------------------------------------
let upgradeChoices = [];
function openUpgrade() {
  G.mode = 'upgrade';
  const pool = C.upgrades.filter((u) => !(u.id === 'revive' && G.upg.revive));
  upgradeChoices = pool.sort(() => Math.random() - 0.5).slice(0, 3);
  const cards = $('cards'); cards.innerHTML = '';
  upgradeChoices.forEach((u, i) => {
    const d = document.createElement('div'); d.className = 'card'; d.tabIndex = 0;
    d.innerHTML = `<div class="k">${i + 1}</div><b>${u.name}</b><span>${u.desc}</span>`;
    d.addEventListener('click', () => chooseUpgrade(i));
    cards.appendChild(d);
  });
  showScreen('upgrade');
}
function chooseUpgrade(i) {
  if (G.mode !== 'upgrade' || !upgradeChoices[i]) return;
  const u = upgradeChoices[i], h = G.hero;
  sfx('select');
  if (u.id === 'hp') { h.maxHp = Math.round(h.maxHp * 1.2); h.hp = h.maxHp; }
  if (u.id === 'atk') G.upg.atk *= 1.15;
  if (u.id === 'cd') G.upg.cd *= 0.85;
  if (u.id === 'gauge') G.upg.gauge *= 1.25;
  if (u.id === 'revive') G.upg.revive = true;
  G.upg.picked.push(u.name);
  h.hp = Math.min(h.maxHp, h.hp + 20);
  showScreen(null);
  startStage(G.stageIdx + 1);
}
function gameOver() {
  if (G.over) return;
  G.over = true; G.slowmo = 1.5;
  GA('stopBgm'); GA('jingle', 'over');
  banner('업무 마비...', '세무사가 쓰러졌다', 2, '#ff5a5a');
  G.overT = 2.2; // 루프 안에서 줄어듦: 일시정지 중엔 멈추고, 새 판/타이틀로 가면 무효
}
function showResult(win) {
  G.mode = 'result'; G.overT = 0;
  GA('pause', false);
  const t = G.time;
  let rank, title;
  if (!win) { rank = 'C'; title = '수정신고 요망'; }
  else if (t <= 540 && G.hitsTaken <= 10) { rank = 'S'; title = '국세청장 표창'; }
  else if (t <= 600) { rank = 'A'; title = '모범 세무사'; }
  else { rank = 'B'; title = '성실 신고인'; }
  $('resHead').textContent = win ? '결산 보고서' : '게임 오버';
  $('resRank').textContent = rank; $('resTitle').textContent = title;
  const best = store.get('best', 0);
  const isBest = G.score > best;
  if (isBest) store.set('best', G.score);
  // 최고 랭크·최단 클리어 시간도 기록
  const order = 'CBAS', bestRank = store.get('bestRank', '');
  const newRank = order.indexOf(rank) > order.indexOf(bestRank);
  if (newRank) store.set('bestRank', rank);
  const bestTime = store.get('bestTime', 0), newTime = win && (!bestTime || t < bestTime);
  if (newTime) store.set('bestTime', t);
  if (win) clearSave(); // 끝까지 깨면 저장 삭제, 쓰러지면 남겨 두어 그 스테이지부터 재도전 가능
  const sv = win ? null : loadSave();
  $('resumeSaveBtn').classList.toggle('hidden', !sv);
  if (sv) $('resumeSaveBtn').textContent = C.stages[sv.stageIdx].title + ' 재도전';
  $('resStats').innerHTML = `플레이 시간 <b>${fmtTime(t)}</b> &nbsp;·&nbsp; 처치 <b>${G.kills}</b> &nbsp;·&nbsp; 피격 <b>${G.hitsTaken}회</b><br>` +
    `총 환수액 <b>₩ ${fmtWon(G.score)}</b>${isBest ? ' &nbsp;<span style="color:#9dffb0">최고 기록!</span>' : ''}` +
    (newTime || (newRank && win) ? `<br><span style="color:#9dffb0">${newTime ? '최단 클리어 ' + fmtTime(t) : ''}${newTime && newRank ? ' · ' : ''}${newRank ? '최고 랭크 ' + rank : ''} 갱신!</span>` : '') +
    (G.upg.picked.length ? `<br><small style="color:#8aa0ff">강화: ${G.upg.picked.join(', ')}</small>` : '');
  showScreen('result');
  updateTouchUI(true);
}
function togglePause() {
  if (G.mode === 'play') { G.mode = 'pause'; syncOptions(); showScreen('pause'); GA('pause', true); }
  else if (G.mode === 'pause') { G.mode = 'play'; showScreen(null); GA('pause', false); }
}
function showScreen(id) {
  ['title', 'help', 'upgrade', 'pause', 'result'].forEach((s) => $(s).classList.toggle('hidden', s !== id));
  refreshOverlayButtons();
  input.edges.clear();
}
function syncOptions() {
  document.querySelectorAll('#optCutin button').forEach((b) => b.classList.toggle('on', b.dataset.v === settings.cutin));
  document.querySelectorAll('#optSound button').forEach((b) => b.classList.toggle('on', b.dataset.v === settings.sound));
  document.querySelectorAll('#optBgm button').forEach((b) => b.classList.toggle('on', b.dataset.v === settings.bgm));
  document.querySelectorAll('#optVoice button').forEach((b) => b.classList.toggle('on', b.dataset.v === settings.voice));
}
document.querySelectorAll('#optBgm button').forEach((b) => b.addEventListener('click', () => { settings.bgm = b.dataset.v; store.set('settings', settings); syncOptions(); GA('setOptions', { bgm: settings.bgm === 'on' }); }));
document.querySelectorAll('#optVoice button').forEach((b) => b.addEventListener('click', () => { settings.voice = b.dataset.v; store.set('settings', settings); syncOptions(); GA('setOptions', { voice: settings.voice === 'on' }); if (settings.voice === 'on') GA('voice', 'wave'); }));
document.addEventListener('visibilitychange', () => {
  if (document.hidden) { if (G.mode === 'play' && !G.over) togglePause(); else GA('pause', true); }
  else if (G.mode !== 'pause') GA('pause', false);
});
document.querySelectorAll('#optCutin button').forEach((b) => b.addEventListener('click', () => { settings.cutin = b.dataset.v; store.set('settings', settings); syncOptions(); }));
document.querySelectorAll('#optSound button').forEach((b) => b.addEventListener('click', () => { settings.sound = b.dataset.v; store.set('settings', settings); syncOptions(); ensureAudio(); sfx('select'); }));
$('startBtn').addEventListener('click', () => {
  if (!loaded) return;
  const sv = loadSave();
  if (sv && !confirm('저장된 진행(' + saveLabel(sv) + ')이 있습니다.\n새 게임을 시작하면 STAGE 1을 시작할 때 덮어씁니다. 계속할까요?')) return;
  startGame();
});
$('continueBtn').addEventListener('click', () => { if (loaded) startGame({ save: true }); });
$('tutorialBtn').addEventListener('click', () => { if (loaded) startGame({ tutorial: true }); });
$('resumeSaveBtn').addEventListener('click', () => startGame({ save: true }));
$('helpBtn').addEventListener('click', () => showScreen('help'));
$('helpClose').addEventListener('click', () => showScreen('title'));
$('resumeBtn').addEventListener('click', togglePause);
$('pauseBtn').addEventListener('click', () => { ensureAudio(); togglePause(); });
$('quitBtn').addEventListener('click', toTitle);
$('retryBtn').addEventListener('click', () => startGame({ tutorial: G.startIdx === 0 }));
$('toTitleBtn').addEventListener('click', toTitle);
function toTitle() { G.over = false; G.overT = 0; GA('pause', false); GA('playBgm', 'title'); G.mode = 'title'; G.enemies = []; G.parts = []; G.fx = []; showScreen('title'); showBest(); }
function showBest() {
  const b = store.get('best', 0), r = store.get('bestRank', ''), t = store.get('bestTime', 0);
  const parts = [];
  if (r) parts.push('최고 랭크 ' + r);
  if (t) parts.push('최단 클리어 ' + fmtTime(t));
  if (b) parts.push('최고 환수액 ₩ ' + fmtWon(b));
  $('best').textContent = parts.join('  ·  ');
  const sv = loaded ? loadSave() : null;
  $('continueBtn').classList.toggle('hidden', !sv);
  if (sv) $('continueBtn').innerHTML = '이어하기<small>' + saveLabel(sv) + '</small>';
}

function flashMsg(txt, color) { G.flash = { name: txt, color: color || '#fff', t: 0, small: true }; }
function fmtWon(v) { v = Math.round(v); return v >= 10000 ? (v / 10000).toFixed(v % 10000 ? 1 : 0) + '억' : v.toLocaleString('ko-KR') + '만'; }
function fmtTime(t) { const m = Math.floor(t / 60), s = Math.floor(t % 60); return m + ':' + String(s).padStart(2, '0'); }

function debugKey(code) {
  if (code === 'KeyN') { for (const e of G.enemies) e.alive = false; G.spawnQ = []; G.waveIdx = 99; stageCleared(); }
  if (code === 'KeyG') G.gauge = 100;
  if (code === 'KeyH') G.hero.hp = G.hero.maxHp;
  if (code === 'Digit9') C.skills.forEach((s) => G.unlocked.add(s.id));
  if (code === 'KeyB' && G.boss) G.boss.hp = Math.max(2, Math.round(G.boss.maxHp * 0.12));
}

// ---------------------------------------------------------------
// 배경 (코드로 그림)
// ---------------------------------------------------------------
const BG = {};
// 원본(1280) 배경을 현재 너비로 늘린다: 가운데에 원본, 양옆은 가장자리를 거울처럼 이어 붙임
function composeBackgrounds() {
  Object.keys(bgBase).forEach((k) => {
    const src = bgBase[k];
    if (W === BASE_W) { BG[k] = src; return; }
    const off = Math.floor((W - BASE_W) / 2), c = makeCanvas(W, H), g = c.getContext('2d');
    g.drawImage(src, off, 0);
    const side = (sx, dx, w) => { g.save(); g.translate(dx + w, 0); g.scale(-1, 1); g.drawImage(src, sx, 0, w, H, 0, 0, w, H); g.restore(); };
    side(0, 0, off);                                  // 왼쪽 가장자리 거울
    side(BASE_W - (W - BASE_W - off), off + BASE_W, W - BASE_W - off); // 오른쪽 가장자리 거울
    BG[k] = c;
  });
}
function buildBackgrounds() {
  const W = BASE_W; // 배경 그림은 항상 1280 기준 좌표로 그린다
  const BG = bgBase = {};
  const make = (fn) => { const c = makeCanvas(W, H), g = c.getContext('2d'); fn(g); return c; };
  const floor = (g, top, c1, c2, lines) => {
    const gr = g.createLinearGradient(0, top, 0, H); gr.addColorStop(0, c1); gr.addColorStop(1, c2);
    g.fillStyle = gr; g.fillRect(0, top, W, H - top);
    g.strokeStyle = lines; g.lineWidth = 2;
    for (let i = 0; i < 6; i++) { const y = top + (i * i) * 4.5; g.beginPath(); g.moveTo(0, y); g.lineTo(W, y); g.stroke(); }
    for (let i = -10; i <= 20; i++) { g.beginPath(); g.moveTo(W / 2 + i * 70, top); g.lineTo(W / 2 + i * 190, H); g.stroke(); }
  };
  const sky = (g, a, b) => { const gr = g.createLinearGradient(0, 0, 0, GY); gr.addColorStop(0, a); gr.addColorStop(1, b); g.fillStyle = gr; g.fillRect(0, 0, W, H); };
  const neon = (g, txt, x, y, size, color) => {
    g.font = `900 ${size}px ${FONT}`; g.textAlign = 'center'; g.shadowColor = color; g.shadowBlur = 24;
    g.fillStyle = color; g.fillText(txt, x, y); g.shadowBlur = 0; g.textAlign = 'left';
  };
  BG.office = make((g) => {
    sky(g, '#10163a', '#1a2150');
    for (let i = 0; i < 4; i++) { // 창문
      const x = 70 + i * 300; g.fillStyle = '#0a0e26'; g.fillRect(x, 80, 240, 300);
      for (let k = 0; k < 40; k++) { g.fillStyle = pick(['#ffd96b', '#8ad1ff', '#ffffff']); g.globalAlpha = rand(0.2, 0.8); g.fillRect(x + rand(8, 230), rand(200, 370), rand(3, 7), rand(3, 7)); }
      g.globalAlpha = 1; g.strokeStyle = '#2d3570'; g.lineWidth = 8; g.strokeRect(x, 80, 240, 300); g.beginPath(); g.moveTo(x + 120, 80); g.lineTo(x + 120, 380); g.stroke();
    }
    g.fillStyle = '#151b44'; g.fillRect(0, 470, W, 130);
    for (let i = 0; i < 5; i++) { const x = 40 + i * 260; g.fillStyle = '#232b63'; g.fillRect(x, 500, 200, 18); g.fillRect(x + 10, 518, 12, 82); g.fillRect(x + 178, 518, 12, 82);
      g.fillStyle = '#0d1230'; g.fillRect(x + 60, 440, 90, 60); g.fillStyle = '#3d7bff'; g.globalAlpha = 0.5; g.fillRect(x + 66, 446, 78, 46); g.globalAlpha = 1;
      g.fillStyle = '#e8e2cf'; for (let p = 0; p < 4; p++) g.fillRect(x + 160, 494 - p * 5, 34, 4); }
    neon(g, '세무사 강정산 사무소', W / 2, 436, 26, '#ffcf3f');
    floor(g, 600, '#20285a', '#0b0f26', 'rgba(255,255,255,.06)');
  });
  BG.alley = make((g) => {
    sky(g, '#120a2a', '#2a1240');
    g.fillStyle = '#1a1030'; g.beginPath(); g.moveTo(0, 0); g.lineTo(300, 120); g.lineTo(300, 600); g.lineTo(0, 600); g.fill();
    g.beginPath(); g.moveTo(W, 0); g.lineTo(W - 300, 120); g.lineTo(W - 300, 600); g.lineTo(W, 600); g.fill();
    g.strokeStyle = 'rgba(120,70,160,.25)'; g.lineWidth = 2;
    for (let y = 140; y < 600; y += 26) { g.beginPath(); g.moveTo(0, y); g.lineTo(300, y); g.moveTo(W - 300, y); g.lineTo(W, y); g.stroke(); }
    g.fillStyle = '#0e0820'; g.fillRect(300, 150, 680, 450);
    for (let i = 0; i < 6; i++) { g.fillStyle = pick(['#ffd96b', '#ff6bd5', '#6bd9ff']); g.globalAlpha = 0.25; g.fillRect(340 + i * 105, 220 + (i % 2) * 60, 60, 80); }
    g.globalAlpha = 1;
    neon(g, '영수증', 270, 260, 54, '#ff4fd8'); neon(g, '현금만', W - 270, 300, 50, '#4fe3ff'); neon(g, '노래방', 640, 200, 40, '#ffd34d');
    floor(g, 600, '#2a1a45', '#0c0718', 'rgba(255,120,220,.08)');
    for (let i = 0; i < 30; i++) { g.save(); g.translate(rand(0, W), rand(615, 710)); g.rotate(rand(-1, 1)); g.fillStyle = 'rgba(240,235,220,.5)'; g.fillRect(-8, -5, 16, 10); g.restore(); }
  });
  BG.mall = make((g) => {
    sky(g, '#0d1f2e', '#163243');
    const signs = [['1+1 특가', '#ff6b9d'], ['쪼개기 할인', '#6dff9c'], ['현금가 10%↓', '#ffd34d'], ['영수증 없음', '#5ee7ff']];
    for (let i = 0; i < 4; i++) {
      const x = 20 + i * 315; g.fillStyle = '#0a1620'; g.fillRect(x, 150, 290, 450);
      g.fillStyle = '#1d3444'; for (let y = 250; y < 600; y += 14) g.fillRect(x + 15, y, 260, 8);
      g.fillStyle = '#081018'; g.fillRect(x, 150, 290, 90);
      neon(g, signs[i][0], x + 145, 210, 36, signs[i][1]);
    }
    floor(g, 600, '#1c3a48', '#08141c', 'rgba(120,255,220,.08)');
  });
  BG.warehouse = make((g) => {
    sky(g, '#1d140c', '#2e2114');
    for (let i = 0; i < 7; i++) { const x = i * 190 - 20; const hgt = rand(160, 360);
      for (let y = 600 - hgt; y < 600; y += 60) for (let xx = x; xx < x + 160; xx += 80) {
        g.fillStyle = pick(['#6b4a2b', '#7d5733', '#5c3e23']); g.fillRect(xx, y, 76, 56); g.fillStyle = 'rgba(230,200,140,.35)'; g.fillRect(xx + 30, y, 14, 56);
        g.strokeStyle = 'rgba(0,0,0,.35)'; g.strokeRect(xx, y, 76, 56); } }
    for (let i = 0; i < 4; i++) { const x = 160 + i * 320; const gr = g.createRadialGradient(x, 40, 10, x, 300, 380);
      gr.addColorStop(0, 'rgba(255,220,150,.35)'); gr.addColorStop(1, 'rgba(255,220,150,0)'); g.fillStyle = gr;
      g.beginPath(); g.moveTo(x - 20, 30); g.lineTo(x + 20, 30); g.lineTo(x + 220, 600); g.lineTo(x - 220, 600); g.fill(); }
    neon(g, '유령 법인 (주)페이퍼', W / 2, 215, 30, '#ff9d6b');
    floor(g, 600, '#3a2c1e', '#120c06', 'rgba(255,220,150,.06)');
  });
  BG.harbor = make((g) => {
    sky(g, '#05091f', '#14284a');
    for (let i = 0; i < 80; i++) { g.fillStyle = '#fff'; g.globalAlpha = rand(0.2, 0.9); g.fillRect(rand(0, W), rand(0, 330), 2, 2); }
    g.globalAlpha = 1; g.fillStyle = '#f4f1d0'; g.shadowColor = '#f4f1d0'; g.shadowBlur = 40; g.beginPath(); g.arc(1040, 120, 50, 0, 7); g.fill(); g.shadowBlur = 0;
    g.fillStyle = '#0a1830'; g.fillRect(0, 420, W, 180);
    g.strokeStyle = '#0d0f1c'; g.lineWidth = 10; // 크레인
    for (const x of [180, 520]) { g.beginPath(); g.moveTo(x, 420); g.lineTo(x, 180); g.lineTo(x + 230, 180); g.moveTo(x, 230); g.lineTo(x + 120, 180); g.stroke(); }
    for (let i = 0; i < 6; i++) { g.fillStyle = pick(['#7a2a2a', '#2a4a7a', '#7a6a2a']); g.fillRect(760 + (i % 3) * 140, 470 - Math.floor(i / 3) * 56, 130, 52); }
    neon(g, 'OFFSHORE', 300, 150, 40, '#5ee7ff');
    const gr = g.createLinearGradient(0, 560, 0, H); gr.addColorStop(0, '#4a3524'); gr.addColorStop(1, '#1a120a'); g.fillStyle = gr; g.fillRect(0, 560, W, H - 560);
    g.strokeStyle = 'rgba(0,0,0,.45)'; g.lineWidth = 3; for (let y = 575; y < H; y += 22) { g.beginPath(); g.moveTo(0, y); g.lineTo(W, y); g.stroke(); }
  });
  BG.throne = make((g) => {
    sky(g, '#1a0508', '#3a0c12');
    g.fillStyle = 'rgba(240,225,190,.12)'; g.beginPath(); g.moveTo(240, 520); g.quadraticCurveTo(440, 380, 640, 470); g.quadraticCurveTo(840, 380, 1040, 520); g.lineTo(1040, 160);
    g.quadraticCurveTo(840, 40, 640, 120); g.quadraticCurveTo(440, 40, 240, 160); g.fill();
    g.strokeStyle = 'rgba(255,207,63,.15)'; g.lineWidth = 2;
    for (let y = 170; y < 480; y += 24) { g.beginPath(); g.moveTo(290, y); g.lineTo(600, y + 10); g.moveTo(680, y + 10); g.lineTo(990, y); g.stroke(); }
    for (const x of [80, 1200]) { const gr = g.createLinearGradient(x - 40, 0, x + 40, 0); gr.addColorStop(0, '#5a4210'); gr.addColorStop(0.5, '#ffcf3f'); gr.addColorStop(1, '#5a4210');
      g.fillStyle = gr; g.fillRect(x - 40, 60, 80, 540); }
    floor(g, 600, '#1a0a0c', '#050203', 'rgba(255,207,63,.12)');
  });
  composeBackgrounds();
}

// ---------------------------------------------------------------
// 그리기
// ---------------------------------------------------------------
function drawSprite(key, x, yBottom, flip, opts) {
  const s = sprites[key]; if (!s) return;
  opts = opts || {};
  const dh = (opts.h || s.h) * (opts.scale || 1);
  const dw = s.w * dh / s.h;
  const src = opts.variant ? s[opts.variant] : s.c;
  ctx.save();
  ctx.translate(x, yBottom);
  if (opts.rot) ctx.rotate(opts.rot);
  ctx.scale((flip ? -1 : 1) * (opts.sx || 1), opts.sy || 1);
  if (opts.alpha !== undefined) ctx.globalAlpha = opts.alpha;
  ctx.drawImage(src, -dw / 2, -dh, dw, dh);
  ctx.restore();
}
function shadow(x, w) { ctx.fillStyle = 'rgba(0,0,0,.35)'; ctx.beginPath(); ctx.ellipse(x, GY + 4, w, w * 0.18, 0, 0, Math.PI * 2); ctx.fill(); }

function render(dt) {
  ctx.setTransform(K, 0, 0, K, 0, 0);
  ctx.imageSmoothingEnabled = true;
  const st = C.stages[G.stageIdx] || C.stages[0];
  const bg = BG[G.mode === 'title' ? 'office' : st.bg];
  let sx = 0, sy = 0;
  if (G.shake > 0) { sx = rand(-G.shake, G.shake); sy = rand(-G.shake, G.shake); }
  ctx.save();
  ctx.translate(sx, sy);
  if (bg) ctx.drawImage(bg, -20, -20, W + 40, H + 40); else { ctx.fillStyle = '#0b0f1f'; ctx.fillRect(0, 0, W, H); }
  if (st.bg === 'harbor' && G.mode !== 'title') drawWaves();
  if (G.p2) { ctx.fillStyle = 'rgba(60,0,10,.45)'; ctx.fillRect(-20, -20, W + 40, H + 40); }
  if (G.mode !== 'title' && G.hero) {
    drawHazards();
    drawPickups();
    const ents = G.enemies.slice().sort((a, b) => (a.def.boss ? -1 : 0) - (b.def.boss ? -1 : 0));
    for (const e of ents) drawEnemy(e);
    drawHero();
    drawShots();
    drawFx();
    drawParts();
  }
  ctx.restore();
  if (G.mono > 0) { ctx.save(); ctx.globalCompositeOperation = 'saturation'; ctx.fillStyle = '#000'; ctx.fillRect(0, 0, W, H); ctx.restore();
    ctx.fillStyle = 'rgba(255,255,255,.08)'; ctx.fillRect(0, 0, W, H); }
  if (G.mode !== 'title' && G.hero) drawHUD();
}
function drawWaves() {
  const t = performance.now() / 1000;
  ctx.fillStyle = 'rgba(90,160,255,.25)';
  for (let k = 0; k < 3; k++) {
    ctx.beginPath(); ctx.moveTo(0, 470 + k * 30);
    for (let x = 0; x <= W; x += 40) ctx.lineTo(x, 470 + k * 30 + Math.sin(x * 0.02 + t * (1.5 + k * 0.4) + k) * 6);
    ctx.lineTo(W, 470 + k * 30 + 4); ctx.lineTo(0, 470 + k * 30 + 4); ctx.fill();
  }
}
function drawHero() {
  const h = G.hero, a = h.act;
  if (h.inv > 0 && h.hurtT <= 0 && !a && Math.floor(h.inv * 20) % 2 === 0 && h.inv < 0.85) return;
  shadow(h.x, 42 * (h.onGround ? 1 : 0.7));
  let rot = 0, sxs = 1, sys = 1, ox = 0, oy = 0, variant = h.hurtT > 0 ? 'red' : null;
  const tt = performance.now() / 1000;
  if (!a) {
    if (h.walkT > 0) { rot = 0.07 * h.face; oy = -Math.abs(Math.sin(h.walkT * 14)) * 6; }
    else sys = 1 + Math.sin(tt * 3) * 0.012;
    if (!h.onGround) rot = (h.vy < 0 ? -0.08 : 0.06) * h.face;
  } else if (a.type === 'atk') { const p = Math.min(1, a.t / 0.1); ox = h.face * 18 * p; rot = h.face * 0.12 * p; }
  else if (a.type === 'wave') { rot = -h.face * 0.08; ox = a.t > 0.18 ? h.face * 14 : -h.face * 8; }
  else if (a.type === 'rising') { rot = h.face * 0.25; }
  else if (a.type === 'whirl') { sxs = Math.cos(a.t * 40); if (Math.abs(sxs) < 0.15) sxs = 0.15 * Math.sign(sxs || 1); }
  else if (a.type === 'iaido') { sys = 0.96; rot = h.face * 0.05; }
  else if (a.type === 'ult' || a.type === 'hold') { oy = -Math.sin(Math.min(1, (a.t || 0) / 0.3) * Math.PI / 2) * 20; }
  if (a && (a.type === 'ult' || a.type === 'wave')) {
    const g = ctx.createRadialGradient(h.x, h.y - 100, 5, h.x, h.y - 100, 140);
    g.addColorStop(0, a.type === 'ult' ? 'rgba(255,207,63,.55)' : 'rgba(94,231,255,.45)'); g.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = g; ctx.fillRect(h.x - 150, h.y - 250, 300, 300);
  }
  drawSprite('hero', h.x + ox, h.y + oy, h.face < 0, { rot, sx: sxs, sy: sys, variant });
  if (a && a.type === 'wave' && a.t < 0.2) {
    const r = 10 + a.t * 160; ctx.fillStyle = 'rgba(94,231,255,.7)'; ctx.beginPath(); ctx.arc(h.x + h.face * 50, h.y - 110, r * 0.4, 0, 7); ctx.fill();
  }
  if (a && a.type === 'whirl') {
    ctx.strokeStyle = 'rgba(109,255,156,.6)'; ctx.lineWidth = 6;
    ctx.beginPath(); ctx.ellipse(h.x, h.y - 95, 110, 40, 0, a.t * 20, a.t * 20 + 4.5); ctx.stroke();
  }
  if (a && a.type === 'rising' && a.t < 0.45) {
    ctx.strokeStyle = 'rgba(255,211,77,.75)'; ctx.lineWidth = 10; ctx.lineCap = 'round';
    ctx.beginPath();
    for (let k = 0; k <= 24; k++) { const yy = h.y + 40 - k * 12, xx = h.x + Math.sin(k * 0.5 - a.t * 25) * 55; if (k === 0) ctx.moveTo(xx, yy); else ctx.lineTo(xx, yy); }
    ctx.stroke();
  }
}
function drawEnemy(e) {
  const def = e.def;
  if (def.ai === 'tentacle') { drawTentacle(e); return; }
  const flip = (e.face > 0 && def.facesLeft) || (e.face < 0 && !def.facesLeft);
  let oy = 0, rot = 0, sxs = 1, sys = 1, alpha;
  const tt = e.t + e.bob;
  if (def.float || def.ai === 'ghost') oy = -14 + Math.sin(tt * 3) * 8;
  if (def.ai === 'bat') { sys = 1 + Math.sin(tt * 18) * 0.08; rot = e.st === 'dive' ? Math.atan2(e.vy, Math.abs(e.vx)) * 0.4 * (e.vx > 0 ? 1 : -1) : 0; }
  if (def.ai === 'slime') { if (e.onGround) { sys = 1 - Math.sin(tt * 6) * 0.05; sxs = 1 + Math.sin(tt * 6) * 0.05; } else { sys = 1.1; sxs = 0.92; } }
  if (def.ai === 'zombie' && e.st !== 'revive') rot = Math.sin(tt * 4) * 0.04;
  if (def.ai === 'zombie' && e.st === 'revive') { rot = (1 - Math.min(1, e.t / 1.2)) * -1.2 * e.face; }
  if (def.ai === 'doppel') alpha = 0.75 + Math.sin(tt * 8) * 0.15;
  if (e.st === 'windup' || e.st === 'stompWind' || e.st === 'chargeWind') { rot += -e.face * 0.12; sys *= 1.04; }
  if (e.st === 'dizzy') rot = Math.sin(e.t * 12) * 0.05;
  if (e.type === 'king' && e.st === 'enter') alpha = Math.min(1, e.t / 1.2);
  if (e.type === 'king' && e.st === 'transform') { sxs = Math.cos(e.t * 6); }
  if (def.ai !== 'bat') shadow(e.x, enemyBox(e).w * 0.6);
  let variant = e.flash > 0 ? 'white' : null;
  if (!variant && e.type === 'king' && e.phase === 2) variant = 'dark';
  drawSprite(e.type, e.x, e.y + oy, flip, { h: def.h, scale: e.scale, rot, sx: sxs, sy: sys, alpha, variant });
  const b = enemyBox(e);
  if (e.shell) { ctx.strokeStyle = 'rgba(217,179,140,.8)'; ctx.lineWidth = 6; ctx.setLineDash([14, 10]); ctx.strokeRect(b.x - 10, b.y - 10, b.w + 20, b.h + 20); ctx.setLineDash([]); }
  if (e.coreT > 0) { ctx.fillStyle = `rgba(255,60,60,${0.4 + Math.sin(e.t * 20) * 0.2})`; ctx.beginPath(); ctx.arc(e.x, b.y + b.h * 0.42, 40, 0, 7); ctx.fill(); }
  if (e.st === 'windup' || e.st === 'stompWind' || e.st === 'chargeWind') { ctx.fillStyle = '#ff4d5e'; ctx.font = `900 34px ${FONT}`; ctx.textAlign = 'center'; ctx.fillText('!', e.x, b.y - 18); }
  if (e.st === 'dizzy') { ctx.fillStyle = '#ffcf3f'; ctx.font = `900 26px ${FONT}`; ctx.textAlign = 'center'; ctx.fillText('★ ★', e.x + Math.sin(e.t * 8) * 20, b.y - 10); }
  if (!def.boss && e.hp < e.maxHp && e.st !== 'revive') {
    ctx.fillStyle = 'rgba(0,0,0,.6)'; ctx.fillRect(e.x - 34, b.y - 14, 68, 7);
    ctx.fillStyle = e.masked ? '#c9a0ff' : '#ff5a5a'; ctx.fillRect(e.x - 34, b.y - 14, 68 * Math.max(0, e.hp / e.maxHp), 7);
  }
  if (e.masked) { ctx.fillStyle = '#c9a0ff'; ctx.font = `800 16px ${FONT}`; ctx.textAlign = 'center'; ctx.fillText('가면 (피해 50%) → 발도술로 파괴', e.x, b.y - 22); }
}
function drawTentacle(e) {
  const x = e.x;
  if (e.st === 'warn') {
    const p = e.t / 1.2;
    ctx.fillStyle = `rgba(160,60,255,${0.2 + p * 0.4})`; ctx.beginPath(); ctx.ellipse(x, GY + 2, 90 * (0.5 + p * 0.5), 18, 0, 0, 7); ctx.fill();
    ctx.strokeStyle = '#c9a0ff'; ctx.lineWidth = 3; ctx.beginPath(); ctx.ellipse(x, GY + 2, 90, 18, 0, 0, 7); ctx.stroke();
    return;
  }
  let hgt = 260;
  if (e.st === 'slam') hgt = 260 * (e.t / 0.2);
  if (e.st === 'down') hgt = 260 * (1 - e.t / 0.4);
  const sway = Math.sin(e.t * 3) * 25;
  ctx.save();
  ctx.lineCap = 'round';
  for (let k = 0; k < 2; k++) {
    ctx.strokeStyle = k === 0 ? (e.flash > 0 ? '#fff' : '#5a1f8a') : '#8a3fcf';
    ctx.lineWidth = k === 0 ? 54 : 30;
    ctx.beginPath(); ctx.moveTo(x, GY + 20); ctx.quadraticCurveTo(x + sway * 2, GY - hgt * 0.5, x + sway, GY - hgt); ctx.stroke();
  }
  ctx.fillStyle = '#e6c8ff';
  for (let k = 1; k < 6; k++) { const tt = k / 6; const px = x + sway * 2 * 2 * tt * (1 - tt) + sway * tt * tt, py = GY + 20 - (hgt + 20) * tt; ctx.beginPath(); ctx.arc(px - 14, py, 6, 0, 7); ctx.fill(); }
  ctx.restore();
  ctx.fillStyle = 'rgba(0,0,0,.6)'; ctx.fillRect(x - 30, GY - hgt - 26, 60, 7);
  ctx.fillStyle = '#c9a0ff'; ctx.fillRect(x - 30, GY - hgt - 26, 60 * e.hp / e.maxHp, 7);
}
function drawShots() {
  for (const s of G.shots) {
    const g = ctx.createRadialGradient(s.x, s.y, 4, s.x, s.y, 70);
    g.addColorStop(0, '#ffffff'); g.addColorStop(0.35, 'rgba(94,231,255,.9)'); g.addColorStop(1, 'rgba(94,231,255,0)');
    ctx.fillStyle = g; ctx.beginPath(); ctx.arc(s.x, s.y, 70, 0, 7); ctx.fill();
    ctx.strokeStyle = 'rgba(255,255,255,.8)'; ctx.lineWidth = 3;
    const t = performance.now() / 60;
    ctx.beginPath(); ctx.arc(s.x, s.y, 36, t, t + 4); ctx.stroke();
  }
  for (const s of G.eshots) {
    if (s.kind === 'page') {
      ctx.save(); ctx.translate(s.x, s.y); ctx.rotate(s.rot);
      ctx.fillStyle = G.p2 ? '#ffd9d9' : '#f4ecd2'; ctx.fillRect(-16, -12, 32, 24);
      ctx.strokeStyle = G.p2 ? '#ff4d5e' : '#a8894a'; ctx.lineWidth = 2; ctx.strokeRect(-16, -12, 32, 24);
      ctx.beginPath(); for (let k = -6; k <= 6; k += 6) { ctx.moveTo(-11, k); ctx.lineTo(11, k); } ctx.stroke();
      ctx.restore();
    } else if (s.kind === 'shock') {
      ctx.fillStyle = 'rgba(20,5,20,.85)';
      ctx.beginPath(); ctx.moveTo(s.x - 50, GY); ctx.quadraticCurveTo(s.x, GY - 90, s.x + 50, GY); ctx.fill();
      ctx.strokeStyle = '#ff4d5e'; ctx.lineWidth = 3; ctx.stroke();
    }
  }
}
function drawHazards() {
  for (const z of G.hazards) {
    if (z.type === 'paperDrop') {
      if (z.t < 0) continue;
      if (z.t < z.warn) {
        const p = z.t / z.warn;
        ctx.fillStyle = `rgba(0,0,0,${0.25 + p * 0.35})`; ctx.beginPath(); ctx.ellipse(z.x, GY + 2, 60 * (0.4 + p * 0.6), 14, 0, 0, 7); ctx.fill();
        const y = -80 + (GY - 60 + 80) * p * p;
        ctx.fillStyle = '#e8e2cf'; ctx.fillRect(z.x - 45, y - 40, 90, 50); ctx.fillStyle = '#6b4a2b'; ctx.fillRect(z.x - 45, y + 10, 90, 10);
      }
    } else if (z.type === 'laser') {
      if (z.t < z.warn) {
        ctx.strokeStyle = `rgba(255,77,94,${0.4 + Math.sin(z.t * 30) * 0.3})`; ctx.lineWidth = 3; ctx.setLineDash([20, 12]);
        ctx.beginPath(); ctx.moveTo(0, z.y); ctx.lineTo(z.x, z.y); ctx.stroke(); ctx.setLineDash([]);
        ctx.fillStyle = '#ff4d5e'; ctx.font = `900 24px ${FONT}`; ctx.textAlign = 'center'; ctx.fillText('점프로 피하라!', z.x - 300, z.y - 30);
      } else if (z.t < z.warn + z.dur) {
        const g = ctx.createLinearGradient(0, z.y - 26, 0, z.y + 26);
        g.addColorStop(0, 'rgba(255,77,94,0)'); g.addColorStop(0.5, 'rgba(10,0,10,1)'); g.addColorStop(1, 'rgba(255,77,94,0)');
        ctx.fillStyle = g; ctx.fillRect(0, z.y - 26, z.x, 52);
        ctx.fillStyle = '#ff4d5e'; ctx.fillRect(0, z.y - 3, z.x, 6);
      }
    }
  }
}
function drawPickups() {
  for (const p of G.pickups) {
    const bob = Math.sin(p.t * 5) * 4;
    if (p.kind === 'coffee') {
      ctx.fillStyle = '#fff'; ctx.fillRect(p.x - 11, p.y - 14 + bob, 22, 26);
      ctx.fillStyle = '#6b3e1f'; ctx.fillRect(p.x - 11, p.y - 14 + bob, 22, 8);
      ctx.strokeStyle = '#fff'; ctx.lineWidth = 3; ctx.beginPath(); ctx.arc(p.x + 13, p.y + bob, 6, -1.4, 1.4); ctx.stroke();
    } else {
      ctx.fillStyle = '#ffcf3f'; ctx.strokeStyle = '#a87a00'; ctx.lineWidth = 2;
      ctx.beginPath(); ctx.moveTo(p.x - 26, p.y + 10 + bob); ctx.lineTo(p.x - 16, p.y - 10 + bob); ctx.lineTo(p.x + 16, p.y - 10 + bob); ctx.lineTo(p.x + 26, p.y + 10 + bob); ctx.closePath(); ctx.fill(); ctx.stroke();
    }
  }
}
function drawFx() {
  for (const f of G.fx) {
    const p = f.t / f.dur;
    if (f.type === 'slash') {
      ctx.save(); ctx.translate(f.x, f.y); ctx.scale(f.face, 1);
      ctx.strokeStyle = `rgba(255,215,90,${1 - p})`; ctx.lineWidth = f.n === 2 ? 14 : 9; ctx.lineCap = 'round';
      ctx.beginPath(); ctx.arc(-20, 0, f.n === 2 ? 95 : 75, f.n === 1 ? 0.9 : -1.2, f.n === 1 ? -0.9 : 1.1, f.n === 1); ctx.stroke();
      ctx.restore();
    } else if (f.type === 'claw') {
      ctx.strokeStyle = `rgba(255,90,90,${1 - p})`; ctx.lineWidth = 4;
      for (let k = -1; k <= 1; k++) { ctx.beginPath(); ctx.moveTo(f.x - 20 * f.face, f.y - 30 + k * 14); ctx.lineTo(f.x + 20 * f.face, f.y + 10 + k * 14); ctx.stroke(); }
    } else if (f.type === 'iaido') {
      const a = Math.min(1, (1 - p) * 2);
      ctx.fillStyle = `rgba(255,77,94,${a})`;
      const x0 = Math.min(f.x1, f.x2), w = Math.abs(f.x2 - f.x1);
      ctx.fillRect(x0, f.y - 3, w, 6);
      ctx.fillStyle = `rgba(255,255,255,${a})`; ctx.fillRect(x0, f.y - 1, w, 2);
    } else if (f.type === 'ult') drawUltFx(f);
  }
}
function drawUltFx(f) {
  const t = f.t;
  ctx.fillStyle = `rgba(0,0,0,${Math.min(0.5, t * 2) * (t > 1.4 ? (1.7 - t) / 0.3 : 1)})`; ctx.fillRect(-20, -20, W + 40, H + 40);
  if (t < 0.75) {
    for (let k = 0; k < 9; k++) {
      const ang = (k / 9) * Math.PI * 2 + 0.3;
      const p = clamp((t - 0.05 - k * 0.02) / 0.5, 0, 1);
      const r0 = 700, r = r0 * (1 - p);
      const x1 = f.x + Math.cos(ang) * r0, y1 = f.y + Math.sin(ang) * r0 * 0.6;
      const x2 = f.x + Math.cos(ang) * r, y2 = f.y + Math.sin(ang) * r * 0.6;
      ctx.strokeStyle = '#ffcf3f'; ctx.lineWidth = 16 - p * 6; ctx.lineCap = 'round'; ctx.shadowColor = '#ffcf3f'; ctx.shadowBlur = 20;
      ctx.beginPath(); ctx.moveTo(x1, y1); ctx.lineTo(x2, y2); ctx.stroke();
      ctx.fillStyle = '#fff3c4'; ctx.beginPath(); ctx.arc(x2, y2, 14, 0, 7); ctx.fill();
    }
    ctx.shadowBlur = 0;
  }
  if (t > 0.6 && t < 0.95) { const a = 1 - (t - 0.6) / 0.35; ctx.fillStyle = `rgba(255,250,220,${a})`; ctx.beginPath(); ctx.arc(f.x, f.y, 60 + (t - 0.6) * 900, 0, 7); ctx.fill(); }
  if (t > 0.75) {
    const p = clamp((t - 0.75) / 0.2, 0, 1);
    const sc = 3 - 2 * p, a = t > 1.45 ? (1.7 - t) / 0.25 : 1;
    ctx.save(); ctx.translate(f.x, f.y); ctx.scale(sc, sc); ctx.rotate(-0.15); ctx.globalAlpha = Math.max(0, a);
    ctx.strokeStyle = '#e0202f'; ctx.lineWidth = 12; ctx.beginPath(); ctx.arc(0, 0, 110, 0, 7); ctx.stroke();
    ctx.lineWidth = 4; ctx.beginPath(); ctx.arc(0, 0, 92, 0, 7); ctx.stroke();
    ctx.fillStyle = '#e0202f'; ctx.font = `900 88px ${FONT}`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillText('추징', 0, 4);
    ctx.restore(); ctx.textBaseline = 'alphabetic';
  }
}
function drawParts() {
  for (const p of G.parts) {
    const a = 1 - p.t / p.life;
    ctx.globalAlpha = Math.max(0, a);
    if (p.type === 'paper') { ctx.save(); ctx.translate(p.x, p.y); ctx.rotate(p.rot); ctx.fillStyle = p.color; ctx.fillRect(-p.size / 2, -p.size * 0.35, p.size, p.size * 0.7); ctx.restore(); }
    else if (p.type === 'coin') { ctx.fillStyle = p.color; ctx.beginPath(); ctx.arc(p.x, p.y, p.size, 0, 7); ctx.fill(); }
    else if (p.type === 'smoke') { ctx.fillStyle = p.color; ctx.beginPath(); ctx.arc(p.x, p.y, p.size * (1 + p.t / p.life), 0, 7); ctx.fill(); }
    else if (p.type === 'ring') { ctx.strokeStyle = p.color; ctx.lineWidth = p.w * a; ctx.beginPath(); ctx.arc(p.x, p.y, p.size * (p.t / p.life), 0, 7); ctx.stroke(); }
    else if (p.type === 'text') {
      ctx.font = `900 ${p.size}px ${FONT}`; ctx.textAlign = 'center'; ctx.lineWidth = 5; ctx.strokeStyle = 'rgba(0,0,0,.8)';
      const y = p.y - p.t * 60; ctx.strokeText(p.txt, p.x, y); ctx.fillStyle = p.color; ctx.fillText(p.txt, p.x, y);
    } else { ctx.strokeStyle = p.color; ctx.lineWidth = p.size; ctx.beginPath(); ctx.moveTo(p.x, p.y); ctx.lineTo(p.x - p.vx * 0.03, p.y - p.vy * 0.03); ctx.stroke(); }
  }
  ctx.globalAlpha = 1;
}
function bar(x, y, w, h, v, c1, c2, label) {
  ctx.fillStyle = 'rgba(0,0,0,.6)'; ctx.fillRect(x - 2, y - 2, w + 4, h + 4);
  const g = ctx.createLinearGradient(x, 0, x + w, 0); g.addColorStop(0, c1); g.addColorStop(1, c2);
  ctx.fillStyle = g; ctx.fillRect(x, y, w * clamp(v, 0, 1), h);
  ctx.strokeStyle = 'rgba(255,255,255,.35)'; ctx.lineWidth = 1; ctx.strokeRect(x, y, w, h);
  if (label) { ctx.font = `800 14px ${FONT}`; ctx.fillStyle = '#fff'; ctx.textAlign = 'left'; ctx.fillText(label, x + 6, y + h - 4); }
}
function drawHUD() {
  const h = G.hero;
  // 좌상단: 초상화 + HP + 게이지
  ctx.fillStyle = 'rgba(5,8,25,.65)'; ctx.fillRect(14, 12, 400, 92);
  ctx.save(); ctx.beginPath(); ctx.arc(58, 58, 38, 0, 7); ctx.fillStyle = '#1b2150'; ctx.fill(); ctx.clip();
  if (heroImg) ctx.drawImage(heroImg, heroImg.width * 0.12, 0, heroImg.width * 0.76, heroImg.width * 0.76, 20, 18, 78, 78);
  ctx.restore();
  ctx.strokeStyle = '#ffcf3f'; ctx.lineWidth = 3; ctx.beginPath(); ctx.arc(58, 58, 38, 0, 7); ctx.stroke();
  ctx.font = `900 17px ${FONT}`; ctx.fillStyle = '#fff'; ctx.textAlign = 'left'; ctx.fillText('강정산 세무사', 108, 32);
  bar(108, 40, 290, 20, h.hp / h.maxHp, '#ff3b4e', '#ff8a5a', `HP ${Math.ceil(h.hp)} / ${h.maxHp}`);
  const ultReady = G.gauge >= 100 && G.unlocked.has('ultimate');
  const pulse = ultReady ? 0.5 + Math.sin(performance.now() / 120) * 0.5 : 0;
  bar(108, 68, 290, 18, G.gauge / 100, ultReady ? `rgb(255,${180 + pulse * 60},0)` : '#b8860b', '#ffcf3f', ultReady ? (touchMode ? '궁극기 준비!' : '[K] 궁극기 준비!') : `세법 게이지 ${Math.floor(G.gauge)}%`);
  // 상단 중앙: 스테이지 + 시간
  const st = C.stages[G.stageIdx];
  ctx.textAlign = 'center'; ctx.font = `900 22px ${FONT}`; ctx.fillStyle = '#ffcf3f';
  ctx.fillText(`${st.title} · ${st.sub}`, W / 2, 34);
  ctx.font = `800 18px ${FONT}`; ctx.fillStyle = '#cdd6ff'; ctx.fillText(fmtTime(G.time), W / 2, 58);
  // 우상단: 환수액
  ctx.textAlign = 'right'; ctx.font = `800 15px ${FONT}`; ctx.fillStyle = '#9fb0ff'; ctx.fillText('환수액', W - 20, 28);
  ctx.font = `900 28px ${FONT}`; ctx.fillStyle = '#ffcf3f'; ctx.fillText('₩ ' + fmtWon(G.score), W - 20, 56);
  // 보스 HP
  if (G.boss && G.boss.alive && G.boss.st !== 'enter') {
    const b = G.boss;
    ctx.textAlign = 'center'; ctx.font = `900 18px ${FONT}`; ctx.fillStyle = '#fff';
    ctx.fillText(b.def.name + (b.shell ? '  [서류 철벽: 피해 30% → 발도술로 파괴]' : b.coreT > 0 ? '  [핵 노출: 피해 150%]' : ''), W / 2, 88);
    bar(W / 2 - 300, 96, 600, 16, b.hp / b.maxHp, b.phase === 2 ? '#7a0010' : '#c0392b', b.phase === 2 ? '#ff4d5e' : '#ff8a5a');
  }
  // 하단 기술 바 (PC)
  if (!touchMode) {
    const n = 5, sw = 92, sh = 64, gap = 10, x0 = W / 2 - (n * sw + (n - 1) * gap) / 2, y0 = H - 78;
    C.skills.forEach((s, i) => {
      const x = x0 + i * (sw + gap), cx = x + sw / 2;
      const locked = !G.unlocked.has(s.id);
      const p = skillProgress(i), ready = !locked && p >= 1, fx = G.readyFx[i] || 0;
      ctx.save();
      // 준비 완료 순간: 살짝 커졌다가 돌아옴
      if (fx > 0) { const k = 1 + 0.12 * Math.sin((fx / 0.5) * Math.PI); ctx.translate(cx, y0 + sh / 2); ctx.scale(k, k); ctx.translate(-cx, -(y0 + sh / 2)); }
      ctx.fillStyle = ready ? 'rgba(20,24,60,.9)' : 'rgba(5,8,25,.8)'; ctx.fillRect(x, y0, sw, sh);
      if (!locked && !ready) { // 충전된 만큼 기술 색으로 아래에서 위로 차오름
        ctx.globalAlpha = 0.28; ctx.fillStyle = s.color; ctx.fillRect(x, y0 + sh * (1 - p), sw, sh * p); ctx.globalAlpha = 1;
      }
      if (ready) { ctx.shadowColor = s.color; ctx.shadowBlur = 14 + (s.ultimate ? 10 * Math.abs(Math.sin(performance.now() / 180)) : 0); }
      ctx.strokeStyle = locked ? '#333a60' : ready ? s.color : '#3a4270'; ctx.lineWidth = ready ? 3 : 2; ctx.strokeRect(x, y0, sw, sh);
      ctx.shadowBlur = 0;
      ctx.textAlign = 'center';
      const dim = locked || !ready;
      ctx.font = `900 20px ${FONT}`; ctx.fillStyle = locked ? '#444b70' : ready ? '#fff' : '#7d86b0'; ctx.fillText(s.key, cx, y0 + 24);
      ctx.font = `800 12px ${FONT}`; ctx.fillStyle = locked ? '#444b70' : dim ? '#6c759c' : '#e6eaff'; ctx.fillText(locked ? '잠김' : s.name.replace('발도술·', ''), cx, y0 + 52);
      // 남은 시간(초) 또는 궁극기 %
      if (!locked && !ready) {
        const label = s.ultimate ? Math.floor(G.gauge) + '%' : String(Math.ceil(G.cds[i]));
        ctx.font = `900 30px ${FONT}`; ctx.lineWidth = 4; ctx.strokeStyle = 'rgba(0,0,0,.85)';
        ctx.strokeText(label, cx, y0 + 42); ctx.fillStyle = s.ultimate ? '#ffcf3f' : '#fff'; ctx.fillText(label, cx, y0 + 42);
      }
      // 아래 진행 막대
      ctx.fillStyle = 'rgba(255,255,255,.12)'; ctx.fillRect(x + 4, y0 + sh - 6, sw - 8, 3);
      if (!locked) { ctx.fillStyle = s.color; ctx.fillRect(x + 4, y0 + sh - 6, (sw - 8) * p, 3); }
      // 준비 완료 번쩍
      if (fx > 0) { ctx.globalAlpha = fx / 0.5 * 0.7; ctx.fillStyle = '#fff'; ctx.fillRect(x, y0, sw, sh); ctx.globalAlpha = 1; }
      ctx.restore();
      if (fx > 0.2) { ctx.textAlign = 'center'; ctx.font = `900 14px ${FONT}`; ctx.fillStyle = s.color; ctx.fillText('READY!', cx, y0 - 8 - (0.5 - fx) * 30); }
    });
  }
  // 힌트
  if (G.hint) { ctx.textAlign = 'center'; ctx.font = `800 20px ${FONT}`; ctx.fillStyle = 'rgba(0,0,0,.55)'; const tw = ctx.measureText(G.hint).width; ctx.fillRect(W / 2 - tw / 2 - 16, touchMode ? 120 : H - 122, tw + 32, 34); ctx.fillStyle = '#fff'; ctx.fillText(G.hint, W / 2, touchMode ? 144 : H - 98); }
  // 배너
  const bn = G.banners[0];
  if (bn) {
    const p = bn.t / bn.dur, a = p < 0.12 ? p / 0.12 : p > 0.85 ? (1 - p) / 0.15 : 1;
    ctx.globalAlpha = a;
    ctx.fillStyle = 'rgba(0,0,0,.55)'; ctx.fillRect(0, H / 2 - 92, W, 150);
    ctx.fillStyle = bn.color; ctx.fillRect(0, H / 2 - 92, W, 4); ctx.fillRect(0, H / 2 + 54, W, 4);
    ctx.textAlign = 'center'; ctx.font = `italic 900 64px ${FONT}`; ctx.lineWidth = 8; ctx.strokeStyle = '#000';
    const x = W / 2 + (p < 0.12 ? (1 - p / 0.12) * -200 : 0);
    ctx.strokeText(bn.text, x, H / 2 - 8); ctx.fillStyle = bn.color; ctx.fillText(bn.text, x, H / 2 - 8);
    ctx.font = `800 26px ${FONT}`; ctx.fillStyle = '#fff'; ctx.fillText(bn.sub, x, H / 2 + 36);
    ctx.globalAlpha = 1;
  }
  // 짧은 기술명 표시
  if (G.flash) {
    const f = G.flash, a = 1 - f.t / (f.small ? 1.2 : 0.7);
    ctx.globalAlpha = Math.max(0, a);
    ctx.textAlign = 'center'; ctx.font = `italic 900 ${f.small ? 24 : 44}px ${FONT}`; ctx.lineWidth = 6; ctx.strokeStyle = '#000';
    const y = f.small ? 170 : 190 - f.t * 30;
    ctx.strokeText(f.name, W / 2, y); ctx.fillStyle = f.color; ctx.fillText(f.name, W / 2, y);
    ctx.globalAlpha = 1;
  }
  if (DEBUG) { ctx.textAlign = 'left'; ctx.font = `14px monospace`; ctx.fillStyle = '#0f0'; ctx.fillText(`fps ${G.fps.toFixed(0)} ents ${G.enemies.length} parts ${G.parts.length} wave ${G.waveIdx}`, 20, H - 10); }
}

// ---------------------------------------------------------------
// 터치 UI 쿨다운 표시
// ---------------------------------------------------------------
const tbEls = [0, 1, 2, 3, 4].map((i) => document.querySelector(`#touch .tb[data-act="skill${i}"]`));
tbEls.forEach((el, i) => { if (!el) return; el.style.setProperty('--c', C.skills[i].color); const n = document.createElement('b'); n.className = 'cdn'; el.appendChild(n); });
// 0~1: 기술이 얼마나 충전됐는지 (1이면 사용 가능)
function skillProgress(i) {
  const s = C.skills[i];
  if (s.ultimate) return clamp(G.gauge / 100, 0, 1);
  const full = s.cd * G.upg.cd;
  return full > 0 ? clamp(1 - G.cds[i] / full, 0, 1) : 1;
}
// 기술이 다시 준비되는 순간을 잡아 번쩍임 + 소리
function trackSkillReady(dt) {
  C.skills.forEach((s, i) => {
    const ready = G.unlocked.has(s.id) && skillProgress(i) >= 1;
    if (ready && G.readyPrev[i] === false) {
      G.readyFx[i] = 0.5;
      sfx(s.ultimate ? 'unlock' : 'ready');
      const el = tbEls[i];
      if (el) { el.classList.remove('pop'); void el.offsetWidth; el.classList.add('pop'); }
    }
    G.readyPrev[i] = ready;
    G.readyFx[i] = Math.max(0, (G.readyFx[i] || 0) - dt);
  });
}
let lastTouchSig = '';
function updateTouchUI(force) {
  if (!touchMode && !force) return;
  let sig = '';
  C.skills.forEach((s, i) => { sig += (G.unlocked.has(s.id) ? '' : 'L') + Math.round(skillProgress(i) * 100) + (s.ultimate ? '' : Math.ceil(G.cds[i])) + ','; });
  if (sig === lastTouchSig && !force) return;
  lastTouchSig = sig;
  C.skills.forEach((s, i) => {
    const el = tbEls[i]; if (!el) return;
    const locked = !G.unlocked.has(s.id);
    const p = skillProgress(i), ready = !locked && p >= 1;
    el.classList.toggle('locked', locked);
    el.classList.toggle('cooling', !locked && !ready);
    el.classList.toggle('ready', ready);
    // 테두리 링이 기술 색으로 시계방향으로 차오름
    el.querySelector('.cd').style.background = !locked && !ready
      ? `conic-gradient(var(--c) ${p * 360}deg, rgba(255,255,255,.14) 0)` : 'none';
    el.querySelector('.cdn').textContent = !locked && !ready ? (s.ultimate ? Math.floor(G.gauge) + '%' : Math.ceil(G.cds[i])) : '';
  });
}

// ---------------------------------------------------------------
// 메인 루프
// ---------------------------------------------------------------
let last = performance.now(), loaded = false;
function update(dt) {
  G.time += dt; G.stageTime += dt;
  if (G.hint && !C.stages[G.stageIdx].tutorial && G.stageTime > 15) G.hint = ''; // STAGE 1 조작 안내는 잠깐만
  updateHero(dt);
  updateEnemies(dt);
  updateShots(dt);
  updateHazards(dt);
  updatePickups(dt);
  updateWaves(dt);
}
// 한 프레임에서 오류가 나도 게임이 멈추지 않도록 다음 프레임을 먼저 예약
function loop(now) {
  requestAnimationFrame(loop);
  try { step(now); } catch (err) { if (!loop.errShown) { loop.errShown = true; console.error(err); } }
}
function step(now) {
  let dt = Math.min((now - last) / 1000, 1 / 30);
  last = now;
  G.fps = G.fps * 0.95 + (1 / Math.max(dt, 0.001)) * 0.05;
  if (G.mode === 'play') {
    G.shake = Math.max(0, G.shake - dt * 60);
    G.mono = Math.max(0, G.mono - dt);
    if (G.flash) { G.flash.t += dt; if (G.flash.t > 1.2) G.flash = null; }
    if (G.banners.length) { G.banners[0].t += dt; if (G.banners[0].t >= G.banners[0].dur) G.banners.shift(); }
    let ran = false;
    if (G.hitstop > 0) { G.hitstop -= dt; updateParts(dt * 0.15); }
    else {
      ran = true;
      let sdt = dt;
      if (G.slowmo > 0) { G.slowmo -= dt; sdt = dt * 0.35; }
      if (!G.over) update(sdt); else { updateEnemies(sdt * 0.5); if (G.overT > 0) { G.overT -= dt; if (G.overT <= 0) showResult(false); } }
      updateParts(sdt);
    }
    if (ran) input.edges.clear(); // 히트스톱(잠깐 멈춤) 동안 누른 입력은 버리지 않고 다음 프레임에 처리
    updateTouchUI(false);
  } else if (G.mode === 'cutin') {
    G.cutin.t += dt;
    if (G.cutin.t >= G.cutin.dur) endCutin();
    input.edges.clear();
  } else {
    input.edges.clear();
  }
  render(dt);
}

// ---------------------------------------------------------------
// 시작
// ---------------------------------------------------------------
$('startBtn').disabled = true;
$('startBtn').style.opacity = 0.4;
const enableStart = () => {
  loaded = true;
  $('loading').textContent = '';
  $('startBtn').disabled = false; $('startBtn').style.opacity = 1;
  showBest();
};
loadAll((d, t) => { $('loading').textContent = `불러오는 중… ${d} / ${t}`; }).then(enableStart, (err) => {
  console.error(err); try { if (!bgBase) buildBackgrounds(); } catch (e) {} enableStart();
});
document.addEventListener('pointerdown', ensureAudio, { passive: true });
// iOS는 touchend/click 같은 '진짜' 사용자 동작에서만 소리를 다시 켤 수 있음 (전화·앱 전환 뒤 복구용)
document.addEventListener('touchend', ensureAudio, { passive: true });
document.addEventListener('click', ensureAudio, { passive: true });
document.addEventListener('keydown', ensureAudio, { passive: true });
try { if (navigator.audioSession) navigator.audioSession.type = 'playback'; } catch (e) {}
requestAnimationFrame(loop);

if ('serviceWorker' in navigator && location.protocol.startsWith('http') && !/^(localhost|127\.0\.0\.1)$/.test(location.hostname)) {
  navigator.serviceWorker.register('sw.js').catch(() => {});
}
})();
