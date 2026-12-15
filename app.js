'use strict';
/* Painel LED — escreve um texto e mostra-o como um painel de LEDs a correr em loop. */

const CAP_ROWS = 15;           // altura das maiúsculas, em LEDs
const TOP_ROWS = 4;            // espaço para acentos (Á, Ê…)
const BOTTOM_ROWS = 4;         // espaço para Ç, g, j, p, q, y
const TEXT_ROWS = TOP_ROWS + CAP_ROWS + BOTTOM_ROWS;
const STORE_KEY = 'led-panel-settings';
const RAINBOW_STEPS = 36;

const $ = (id) => document.getElementById(id);
const els = {
  text: $('text'), speed: $('speed'), size: $('size'), speedOut: $('speedOut'), sizeOut: $('sizeOut'),
  colors: $('colors'), preview: $('preview'), go: $('go'), stage: $('stage'), panel: $('panel'),
};

const settings = Object.assign(
  { text: els.text.value, speed: 5, size: 7, color: '#ff2a1a' },
  safeLoad()
);

function safeLoad() {
  try { return JSON.parse(localStorage.getItem(STORE_KEY)) || {}; } catch (e) { return {}; }
}
function save() {
  try { localStorage.setItem(STORE_KEY, JSON.stringify(settings)); } catch (e) { /* ignore */ }
}

/* ---------- Texto -> bitmap de LEDs ---------- */

const FONT = '"Arial Black", "Helvetica Neue", Arial, system-ui, sans-serif';
const textCanvas = document.createElement('canvas');
const textCtx = textCanvas.getContext('2d', { willReadFrequently: true });

function buildBitmap(text) {
  const SCALE = 8; // desenha em alta resolução e reduz, para letras mais limpas
  const H = TEXT_ROWS * SCALE;
  // tamanho da letra tal que a altura do "H" seja exatamente CAP_ROWS LEDs
  textCtx.font = `800 100px ${FONT}`;
  const capRef = textCtx.measureText('H').actualBoundingBoxAscent || 72;
  const fontPx = (CAP_ROWS * SCALE) * 100 / capRef;
  textCtx.font = `800 ${fontPx}px ${FONT}`;
  const m = textCtx.measureText(text);
  const wCols = Math.max(1, Math.ceil(m.width / SCALE) + 2);

  textCanvas.width = wCols * SCALE;
  textCanvas.height = H;
  textCtx.font = `800 ${fontPx}px ${FONT}`;
  textCtx.fillStyle = '#fff';
  textCtx.textBaseline = 'alphabetic';
  textCtx.fillText(text, SCALE, (TOP_ROWS + CAP_ROWS) * SCALE);

  const data = textCtx.getImageData(0, 0, textCanvas.width, H).data;
  const bits = new Uint8Array(wCols * TEXT_ROWS);
  for (let r = 0; r < TEXT_ROWS; r++) {
    for (let c = 0; c < wCols; c++) {
      let sum = 0;
      for (let y = 0; y < SCALE; y++) {
        const row = (r * SCALE + y) * textCanvas.width;
        for (let x = 0; x < SCALE; x++) sum += data[(row + c * SCALE + x) * 4 + 3];
      }
      bits[r * wCols + c] = sum / (SCALE * SCALE) > 110 ? 1 : 0;
    }
  }
  // Letras redondas (O, C, S, G…) passam um pouco acima e abaixo da linha das
  // maiúsculas. Em alguns ecrãs (iPhone) isso acende um LED solto em cima e em
  // baixo, e o C parece um Ç. Apaga esses LEDs, mas mantém acentos e cedilhas,
  // que continuam para lá dessa linha.
  const capTop = TOP_ROWS, base = TOP_ROWS + CAP_ROWS;
  const near = (r, c) => {
    for (let d = -1; d <= 1; d++) {
      const cc = c + d;
      if (cc >= 0 && cc < wCols && bits[r * wCols + cc]) return true;
    }
    return false;
  };
  for (let c = 0; c < wCols; c++) {
    if (bits[(capTop - 1) * wCols + c] && !near(capTop - 2, c)) bits[(capTop - 1) * wCols + c] = 0;
    if (bits[base * wCols + c] && !near(base + 1, c)) bits[base * wCols + c] = 0;
  }

  // corta colunas vazias no fim
  let last = wCols - 1;
  outer: for (; last > 0; last--) for (let r = 0; r < TEXT_ROWS; r++) if (bits[r * wCols + last]) break outer;
  const width = last + 1;
  const trimmed = new Uint8Array(width * TEXT_ROWS);
  for (let r = 0; r < TEXT_ROWS; r++) trimmed.set(bits.subarray(r * wCols, r * wCols + width), r * width);
  return { bits: trimmed, width };
}

/* ---------- Sprites dos LEDs ---------- */

const spriteCache = new Map();
function ledSprite(color, px) {
  const key = color + '|' + px;
  if (spriteCache.has(key)) return spriteCache.get(key);
  const size = Math.ceil(px * 2);
  const c = document.createElement('canvas');
  c.width = c.height = size;
  const g = c.getContext('2d');
  const mid = size / 2, r = px * 0.42;
  const glow = g.createRadialGradient(mid, mid, r * 0.4, mid, mid, px);
  glow.addColorStop(0, hexA(color, 0.55));
  glow.addColorStop(1, hexA(color, 0));
  g.fillStyle = glow;
  g.fillRect(0, 0, size, size);
  const core = g.createRadialGradient(mid - r * 0.25, mid - r * 0.25, 0, mid, mid, r);
  core.addColorStop(0, '#ffffff');
  core.addColorStop(0.35, color);
  core.addColorStop(1, color);
  g.fillStyle = core;
  g.beginPath(); g.arc(mid, mid, r, 0, Math.PI * 2); g.fill();
  if (spriteCache.size > 200) spriteCache.clear();
  spriteCache.set(key, c);
  return c;
}

function hexA(color, a) {
  if (color.startsWith('hsl')) return color.replace('hsl(', 'hsla(').replace(')', `,${a})`);
  const n = parseInt(color.slice(1), 16);
  return `rgba(${n >> 16},${(n >> 8) & 255},${n & 255},${a})`;
}

const rainbowColors = Array.from({ length: RAINBOW_STEPS }, (_, i) => `hsl(${Math.round(i * 360 / RAINBOW_STEPS)},100%,55%)`);

/* ---------- Painel ---------- */

class Panel {
  constructor(canvas, { allowRotate }) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d');
    this.allowRotate = allowRotate;
    this.bg = document.createElement('canvas');
    this.bitmap = null;
    this.pos = 0;
    this.layoutKey = '';
  }

  setBitmap(bm) { this.bitmap = bm; this.pos = 0; }

  layout() {
    const dpr = Math.min(window.devicePixelRatio || 1, 3);
    const cssW = this.canvas.clientWidth, cssH = this.canvas.clientHeight;
    if (!cssW || !cssH) return false;
    const rotate = this.allowRotate && cssH > cssW;
    const W = rotate ? cssH : cssW, H = rotate ? cssW : cssH;
    const key = [cssW, cssH, dpr, settings.size, settings.color].join('|');
    if (key === this.layoutKey) return true;
    this.layoutKey = key;

    this.canvas.width = Math.round(cssW * dpr);
    this.canvas.height = Math.round(cssH * dpr);
    const frac = 0.28 + 0.72 * (settings.size - 1) / 9; // altura do texto / altura do ecrã
    const pitch = (H * frac) / TEXT_ROWS;
    const rows = Math.max(TEXT_ROWS, Math.floor(H / pitch));
    const cols = Math.ceil(W / pitch);
    Object.assign(this, {
      dpr, rotate, W, H, pitch, rows, cols,
      offX: (W - cols * pitch) / 2 + pitch / 2,
      offY: (H - rows * pitch) / 2 + pitch / 2,
      textRow: Math.floor((rows - TEXT_ROWS) / 2),
    });

    // fundo com os LEDs apagados
    const bg = this.bg;
    bg.width = Math.round(W * dpr); bg.height = Math.round(H * dpr);
    const g = bg.getContext('2d');
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
    g.fillStyle = '#000'; g.fillRect(0, 0, W, H);
    const tint = settings.color === 'rainbow' ? '#ffffff' : settings.color;
    g.fillStyle = hexA(tint, 0.09);
    const r = pitch * 0.4;
    g.beginPath();
    for (let y = 0; y < rows; y++) for (let x = 0; x < cols; x++) {
      const cx = this.offX + x * pitch, cy = this.offY + y * pitch;
      g.moveTo(cx + r, cy); g.arc(cx, cy, r, 0, Math.PI * 2);
    }
    g.fill();
    return true;
  }

  draw(dt, time) {
    if (!this.bitmap || !this.layout()) return;
    const { ctx, dpr, pitch, cols, bitmap } = this;
    const colsPerSec = 6 + (settings.speed - 1) * 5;
    const loop = bitmap.width + cols;
    this.pos = (this.pos + dt * colsPerSec) % loop;
    const step = Math.floor(this.pos);

    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.fillStyle = '#000';
    ctx.fillRect(0, 0, this.canvas.width, this.canvas.height);
    if (this.rotate) ctx.setTransform(0, dpr, -dpr, 0, this.canvas.width, 0);
    else ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.drawImage(this.bg, 0, 0, this.W, this.H);

    const spritePx = pitch * dpr;
    const rainbow = settings.color === 'rainbow';
    const solid = rainbow ? null : ledSprite(settings.color, spritePx);
    const half = pitch; // o sprite tem 2x o pitch
    const bw = bitmap.width, bits = bitmap.bits;
    for (let x = 0; x < cols; x++) {
      const tx = ((x + step) % loop) - cols;
      if (tx < 0 || tx >= bw) continue;
      const sprite = solid || ledSprite(rainbowColors[(Math.floor(x * 1.5 + time * 18) % RAINBOW_STEPS + RAINBOW_STEPS) % RAINBOW_STEPS], spritePx);
      const cx = this.offX + x * pitch - half;
      for (let r = 0; r < TEXT_ROWS; r++) {
        if (!bits[r * bw + tx]) continue;
        const cy = this.offY + (this.textRow + r) * pitch - half;
        ctx.drawImage(sprite, cx, cy, pitch * 2, pitch * 2);
      }
    }
  }
}

const preview = new Panel(els.preview, { allowRotate: false });
const panel = new Panel(els.panel, { allowRotate: true });

/* ---------- UI ---------- */

const SPEED_LABELS = ['muito lenta', 'lenta', 'lenta', 'média', 'média', 'média', 'rápida', 'rápida', 'muito rápida', 'turbo'];
const SIZE_LABELS = ['pequena', 'pequena', 'pequena', 'média', 'média', 'média', 'grande', 'grande', 'enorme', 'ecrã inteiro'];

function displayText() {
  const t = settings.text.replace(/\s+/g, ' ').trim();
  return t || 'ESCREVA ALGO';
}

function refreshText() {
  const bm = buildBitmap(displayText());
  preview.setBitmap(bm);
  panel.setBitmap(bm);
}

function refreshLabels() {
  els.speedOut.textContent = SPEED_LABELS[settings.speed - 1];
  els.sizeOut.textContent = SIZE_LABELS[settings.size - 1];
  for (const b of els.colors.children) b.setAttribute('aria-checked', String(b.dataset.color === settings.color));
}

els.text.value = settings.text;
els.speed.value = settings.speed;
els.size.value = settings.size;
for (const b of els.colors.children) b.setAttribute('role', 'radio');

els.text.addEventListener('input', () => { settings.text = els.text.value; refreshText(); save(); });
els.speed.addEventListener('input', () => { settings.speed = +els.speed.value; refreshLabels(); save(); });
els.size.addEventListener('input', () => { settings.size = +els.size.value; refreshLabels(); save(); });
els.colors.addEventListener('click', (e) => {
  const b = e.target.closest('button[data-color]');
  if (!b) return;
  settings.color = b.dataset.color; refreshLabels(); save();
});

/* ---------- Ecrã inteiro + paisagem ---------- */

let wakeLock = null;
let showing = false;

async function show() {
  showing = true;
  els.stage.hidden = false;
  panel.pos = 0;
  panel.layoutKey = '';
  const root = document.documentElement;
  try {
    if (root.requestFullscreen) await root.requestFullscreen({ navigationUI: 'hide' });
    else if (root.webkitRequestFullscreen) root.webkitRequestFullscreen();
  } catch (e) { /* iOS Safari: sem ecrã inteiro, o painel roda sozinho */ }
  try { await screen.orientation.lock('landscape'); } catch (e) { /* não suportado */ }
  try { wakeLock = await navigator.wakeLock.request('screen'); } catch (e) { /* ignore */ }
}

async function hide() {
  if (!showing) return;
  showing = false;
  els.stage.hidden = true;
  try { screen.orientation.unlock(); } catch (e) { /* ignore */ }
  try { if (wakeLock) await wakeLock.release(); } catch (e) { /* ignore */ }
  wakeLock = null;
  const fsEl = document.fullscreenElement || document.webkitFullscreenElement;
  try {
    if (fsEl) await (document.exitFullscreen ? document.exitFullscreen() : document.webkitExitFullscreen());
  } catch (e) { /* ignore */ }
}

els.go.addEventListener('click', show);
els.stage.addEventListener('click', hide);
document.addEventListener('keydown', (e) => { if (e.key === 'Escape' || (showing && e.key === ' ')) hide(); });
const onFsChange = () => { if (!(document.fullscreenElement || document.webkitFullscreenElement) && showing) hide(); };
document.addEventListener('fullscreenchange', onFsChange);
document.addEventListener('webkitfullscreenchange', onFsChange);
document.addEventListener('visibilitychange', async () => {
  if (showing && document.visibilityState === 'visible') {
    try { wakeLock = await navigator.wakeLock.request('screen'); } catch (e) { /* ignore */ }
  }
});

/* ---------- Loop ---------- */

let last = performance.now();
function frame(now) {
  const dt = Math.min(0.1, (now - last) / 1000);
  last = now;
  const t = now / 1000;
  if (showing) panel.draw(dt, t);
  else preview.draw(dt, t);
  requestAnimationFrame(frame);
}

refreshLabels();
(document.fonts ? document.fonts.ready : Promise.resolve()).then(() => {
  refreshText();
  requestAnimationFrame(frame);
});
