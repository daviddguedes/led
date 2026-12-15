'use strict';
/* Painel LED — escreve um texto e mostra-o a brilhar, a correr em loop, em ecrã inteiro. */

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

/* ---------- Painel ---------- */

const FONT = 'system-ui, -apple-system, "Helvetica Neue", Roboto, Arial, sans-serif';
const WEIGHT = 800;
const measureCtx = document.createElement('canvas').getContext('2d');

function hexA(color, a) {
  const n = parseInt(color.slice(1), 16);
  return `rgba(${n >> 16},${(n >> 8) & 255},${n & 255},${a})`;
}

class Panel {
  constructor(canvas, { allowRotate }) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d');
    this.allowRotate = allowRotate;
    this.text = '';
    this.pos = 0;
    this.layoutKey = '';
  }

  setText(t) { this.text = t; this.pos = 0; this.layoutKey = ''; }

  layout() {
    const dpr = Math.min(window.devicePixelRatio || 1, 3);
    const cssW = this.canvas.clientWidth, cssH = this.canvas.clientHeight;
    if (!cssW || !cssH) return false;
    const rotate = this.allowRotate && cssH > cssW;
    const W = rotate ? cssH : cssW, H = rotate ? cssW : cssH;
    const key = [cssW, cssH, dpr, settings.size, this.text].join('|');
    if (key === this.layoutKey) return true;
    this.layoutKey = key;
    this.canvas.width = Math.round(cssW * dpr);
    this.canvas.height = Math.round(cssH * dpr);

    // altura das maiúsculas: de 20% a 70% do ecrã (sobra espaço para acentos e Ç/g/j)
    const capH = H * (0.2 + 0.5 * (settings.size - 1) / 9);
    measureCtx.font = `${WEIGHT} 100px ${FONT}`;
    const capRef = measureCtx.measureText('H').actualBoundingBoxAscent || 72;
    const fontPx = capH * 100 / capRef;
    const font = `${WEIGHT} ${fontPx}px ${FONT}`;
    measureCtx.font = font;
    const textW = measureCtx.measureText(this.text).width;
    Object.assign(this, { dpr, rotate, W, H, fontPx, font, textW, baseline: (H + capH) / 2 });
    return true;
  }

  draw(dt, time) {
    if (!this.layout()) return;
    const { ctx, dpr, W, fontPx, textW } = this;
    const pxPerSec = fontPx * (0.35 + (settings.speed - 1) * 0.3);
    const loop = W + textW;
    this.pos = (this.pos + dt * pxPerSec) % loop;
    const x = W - this.pos;

    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.fillStyle = '#000';
    ctx.fillRect(0, 0, this.canvas.width, this.canvas.height);
    if (this.rotate) ctx.setTransform(0, dpr, -dpr, 0, this.canvas.width, 0);
    else ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    let fill, glow;
    if (settings.color === 'rainbow') {
      const g = ctx.createLinearGradient(x, 0, x + Math.max(W, textW), 0);
      const shift = (time * 60) % 360;
      for (let i = 0; i <= 6; i++) g.addColorStop(i / 6, `hsl(${(shift + i * 60) % 360},100%,60%)`);
      fill = g; glow = 'rgba(255,255,255,0.45)';
    } else {
      fill = settings.color; glow = hexA(settings.color, 0.85);
    }
    ctx.font = this.font;
    ctx.textBaseline = 'alphabetic';
    ctx.fillStyle = fill;
    // brilho à volta das letras
    ctx.shadowColor = glow;
    ctx.shadowBlur = fontPx * 0.18 * dpr;
    ctx.fillText(this.text, x, this.baseline);
    // letras por cima, mais nítidas, com o centro mais claro
    ctx.shadowBlur = fontPx * 0.05 * dpr;
    ctx.fillText(this.text, x, this.baseline);
    ctx.shadowBlur = 0;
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
  const t = displayText();
  preview.setText(t);
  panel.setText(t);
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
