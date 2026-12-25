// All drawing for AURELIA: pre-rendered terrain, painterly actors and landmarks,
// day/night light, HUD, minimap, title, world map and end screens. Pure canvas 2D,
// no images, no libraries — every sprite is vector-drawn at runtime.
import { TILE, COLS, ROWS, WORLD_W, WORLD_H, B, LANDMARKS, tileCenter } from './world.js';
import { clamp, lerp, dist, TAU, hash2, fbm } from './random.js';

const FONT = '"Trebuchet MS", Verdana, system-ui, sans-serif';
const SERIF = 'Georgia, "Times New Roman", serif';

// ---------------------------------------------------------------- terrain ---
const BIOME_COLOURS = {
  [B.GRASS]: ['#69a84f', '#5d9c46', '#74b257'],
  [B.MEADOW]: ['#7fb95a', '#8fc465', '#74ad52'],
  [B.FOREST]: ['#4a7d3c', '#406f34', '#548a44'],
  [B.SAND]: ['#e6c98a', '#dec07c', '#eed49a'],
  [B.SNOW]: ['#eef4f8', '#e2edf5', '#f7fbfd'],
  [B.WATER]: ['#2e6da8', '#2a64a0', '#3578b5'],
  [B.SHALLOW]: ['#5fa8c9', '#6db3d2', '#549ec2'],
  [B.MOUNTAIN]: ['#8d8fa3', '#7d7f94', '#9a9cb0'],
  [B.ROCK]: ['#9a958c', '#8d8880', '#a8a29a'],
  [B.PATH]: ['#c9a86f', '#bfa066', '#d4b47c'],
  [B.PLAZA]: ['#cbb489', '#c2ab84', '#d6bf97'],
};

/** Pre-render the whole terrain once at half scale; each frame blits the visible crop. */
export function createTerrainCanvas(world) {
  const scale = 0.5, ts = TILE * scale;
  const canvas = document.createElement('canvas');
  canvas.width = WORLD_W * scale; canvas.height = WORLD_H * scale;
  const c = canvas.getContext('2d');
  for (let ty = 0; ty < ROWS; ty++) for (let tx = 0; tx < COLS; tx++) {
    const b = world.biome(tx, ty);
    const colours = BIOME_COLOURS[b];
    c.fillStyle = colours[Math.min(colours.length - 1, Math.floor(fbm(tx * 0.09, ty * 0.09, world.seed + 31) * colours.length * 1.25))];
    c.fillRect(tx * ts - 0.5, ty * ts - 0.5, ts + 1, ts + 1);
    // Speckle texture so flat tiles read as ground, grass, sand or snow.
    const n = 5;
    for (let i = 0; i < n; i++) {
      const hx = hash2(tx * 7 + i, ty * 13, world.seed + 3), hy = hash2(tx * 11, ty * 7 + i, world.seed + 5);
      c.fillStyle = hash2(tx + i, ty, world.seed + 9) > 0.5 ? 'rgba(255,255,255,0.07)' : 'rgba(0,0,0,0.07)';
      const r = 1 + hx * 2.4;
      c.beginPath(); c.arc((tx + hx) * ts, (ty + hy) * ts, r, 0, TAU); c.fill();
    }
    if (b === B.PLAZA || b === B.PATH) { // cobble / wheel-rut hints
      c.strokeStyle = 'rgba(90,70,40,0.18)'; c.lineWidth = 1;
      c.beginPath(); c.arc((tx + 0.5) * ts, (ty + 0.5) * ts, ts * 0.34, 0, TAU); c.stroke();
    }
    if (b === B.MOUNTAIN) { // snow-capped peak glyph
      const x = tx * ts, y = ty * ts;
      c.fillStyle = 'rgba(70,72,92,0.55)';
      c.beginPath(); c.moveTo(x + 2, y + ts - 2); c.lineTo(x + ts / 2, y + 3); c.lineTo(x + ts - 2, y + ts - 2); c.closePath(); c.fill();
      c.fillStyle = 'rgba(255,255,255,0.9)';
      c.beginPath(); c.moveTo(x + ts * 0.38, y + ts * 0.30); c.lineTo(x + ts / 2, y + 3); c.lineTo(x + ts * 0.62, y + ts * 0.30);
      c.lineTo(x + ts * 0.54, y + ts * 0.24); c.lineTo(x + ts * 0.46, y + ts * 0.32); c.closePath(); c.fill();
    }
  }
  // Soft biome blending: translucent blobs over hard tile borders.
  for (let i = 0; i < 900; i++) {
    const tx = hash2(i, 1, world.seed) * COLS, ty = hash2(i, 2, world.seed) * ROWS;
    const b = world.biome(tx | 0, ty | 0);
    if (b === B.WATER || b === B.PATH || b === B.PLAZA) continue;
    c.fillStyle = BIOME_COLOURS[b][0] + '2e';
    c.beginPath(); c.arc(tx * ts, ty * ts, 14 + hash2(i, 3, world.seed) * 30, 0, TAU); c.fill();
  }
  return canvas;
}

// ------------------------------------------------------------- primitives ---
function rr(c, x, y, w, h, r) {
  c.beginPath();
  c.moveTo(x + r, y); c.arcTo(x + w, y, x + w, y + h, r); c.arcTo(x + w, y + h, x, y + h, r);
  c.arcTo(x, y + h, x, y, r); c.arcTo(x, y, x + w, y, r); c.closePath();
}
function shadow(c, x, y, rx, ry, alpha = 0.28) {
  c.fillStyle = `rgba(20,30,20,${alpha})`;
  c.beginPath(); c.ellipse(x, y, rx, ry, 0, 0, TAU); c.fill();
}
function circle(c, x, y, r, fill) { c.fillStyle = fill; c.beginPath(); c.arc(x, y, r, 0, TAU); c.fill(); }
function text(c, str, x, y, size, colour, align = 'left', weight = '700', font = FONT) {
  c.font = `${weight} ${size}px ${font}`; c.textAlign = align; c.textBaseline = 'middle';
  c.fillStyle = 'rgba(0,0,0,0.45)'; c.fillText(str, x + 1.5, y + 1.5);
  c.fillStyle = colour; c.fillText(str, x, y);
}

// ----------------------------------------------------------------- decor ----
function drawTree(c, d, t) {
  const s = d.s, sway = Math.sin(t * 0.9 + d.x * 0.01) * 2.2;
  shadow(c, d.x + 14 * s, d.y + 6, 30 * s, 10 * s, 0.22);
  c.fillStyle = '#6d4a2f';
  c.fillRect(d.x - 4 * s, d.y - 26 * s, 8 * s, 28 * s);
  const greens = ['#2f6b33', '#3a7d3c', '#478f45', '#57a24e'];
  const base = Math.floor(d.hue * 2);
  for (let i = 0; i < 5; i++) {
    const a = i * 1.256 + d.hue * 3, r = (i === 0 ? 0 : 17 * s);
    circle(c, d.x + Math.cos(a) * r + sway, d.y - 44 * s + Math.sin(a) * r * 0.55, (i === 0 ? 27 : 20) * s, greens[(base + i) % 4]);
  }
  circle(c, d.x - 9 * s + sway, d.y - 56 * s, 12 * s, 'rgba(255,255,220,0.20)');
  if (d.hue > 0.72) for (let i = 0; i < 5; i++) // apple trees
    circle(c, d.x + (hash2(i, d.x | 0) - 0.5) * 42 * s + sway, d.y - 44 * s + (hash2(d.y | 0, i) - 0.5) * 30 * s, 3.4 * s, '#d94f3d');
}
function drawPine(c, d) {
  const s = d.s;
  shadow(c, d.x + 10 * s, d.y + 5, 22 * s, 8 * s, 0.2);
  c.fillStyle = '#5d4030'; c.fillRect(d.x - 3.5 * s, d.y - 18 * s, 7 * s, 20 * s);
  for (let i = 0; i < 3; i++) {
    const w = (34 - i * 8) * s, y = d.y - (16 + i * 20) * s;
    c.fillStyle = ['#2c5d4a', '#35705a', '#3f8268'][i];
    c.beginPath(); c.moveTo(d.x - w / 2, y); c.lineTo(d.x, y - 30 * s); c.lineTo(d.x + w / 2, y); c.closePath(); c.fill();
    c.fillStyle = 'rgba(255,255,255,0.75)';
    c.beginPath(); c.moveTo(d.x - w * 0.18, y - 19 * s); c.lineTo(d.x, y - 30 * s); c.lineTo(d.x + w * 0.18, y - 19 * s); c.closePath(); c.fill();
  }
}
function drawDecor(c, d, t) {
  const s = d.s;
  switch (d.kind) {
    case 'tree': drawTree(c, d, t); break;
    case 'pine': drawPine(c, d); break;
    case 'cactus': {
      shadow(c, d.x + 8 * s, d.y + 4, 15 * s, 6 * s, 0.2);
      c.strokeStyle = '#3e8a5a'; c.lineCap = 'round'; c.lineWidth = 11 * s;
      c.beginPath(); c.moveTo(d.x, d.y); c.lineTo(d.x, d.y - 42 * s); c.stroke();
      c.lineWidth = 8 * s;
      c.beginPath(); c.moveTo(d.x, d.y - 26 * s); c.lineTo(d.x - 15 * s, d.y - 26 * s); c.lineTo(d.x - 15 * s, d.y - 38 * s); c.stroke();
      c.beginPath(); c.moveTo(d.x, d.y - 32 * s); c.lineTo(d.x + 15 * s, d.y - 32 * s); c.lineTo(d.x + 15 * s, d.y - 46 * s); c.stroke();
      circle(c, d.x, d.y - 46 * s, 4 * s, '#e86a92');
      break;
    }
    case 'rock': {
      shadow(c, d.x + 6 * s, d.y + 4, 18 * s, 7 * s, 0.22);
      c.fillStyle = '#8f8b94';
      c.beginPath(); c.moveTo(d.x - 18 * s, d.y); c.lineTo(d.x - 10 * s, d.y - 17 * s); c.lineTo(d.x + 4 * s, d.y - 24 * s);
      c.lineTo(d.x + 18 * s, d.y - 9 * s); c.lineTo(d.x + 15 * s, d.y); c.closePath(); c.fill();
      c.fillStyle = 'rgba(255,255,255,0.28)';
      c.beginPath(); c.moveTo(d.x - 10 * s, d.y - 17 * s); c.lineTo(d.x + 4 * s, d.y - 24 * s); c.lineTo(d.x + 8 * s, d.y - 10 * s); c.lineTo(d.x - 2 * s, d.y - 8 * s); c.closePath(); c.fill();
      break;
    }
    case 'flowers': {
      const cols = ['#ff7fa5', '#ffd166', '#c39bff', '#ffffff', '#ff9d5c'];
      for (let i = 0; i < 7; i++) {
        const fx = d.x + (hash2(i, d.x | 0) - 0.5) * 44 * s, fy = d.y + (hash2(d.y | 0, i) - 0.5) * 26 * s;
        c.strokeStyle = 'rgba(50,110,50,0.8)'; c.lineWidth = 1.6;
        c.beginPath(); c.moveTo(fx, fy + 6); c.lineTo(fx, fy); c.stroke();
        circle(c, fx, fy - 2, 3.6 * s, cols[(i + Math.floor(d.hue * 5)) % 5]);
        circle(c, fx, fy - 2, 1.4 * s, '#fff3b0');
      }
      break;
    }
    case 'tuft': {
      c.strokeStyle = 'rgba(46,102,44,0.75)'; c.lineWidth = 2; c.lineCap = 'round';
      for (let i = -2; i <= 2; i++) {
        const sway = Math.sin(t * 1.6 + d.x * 0.05 + i) * 2;
        c.beginPath(); c.moveTo(d.x + i * 4 * s, d.y);
        c.quadraticCurveTo(d.x + i * 5 * s, d.y - 9 * s, d.x + i * 6.5 * s + sway, d.y - 15 * s); c.stroke();
      }
      break;
    }
    case 'reeds': {
      c.strokeStyle = '#4a7d5a'; c.lineWidth = 2.4; c.lineCap = 'round';
      for (let i = -2; i <= 2; i++) {
        c.beginPath(); c.moveTo(d.x + i * 5 * s, d.y + 4);
        c.quadraticCurveTo(d.x + i * 6 * s, d.y - 16 * s, d.x + i * 8 * s, d.y - 30 * s); c.stroke();
        c.fillStyle = '#7a5a35'; c.fillRect(d.x + i * 8 * s - 2, d.y - 38 * s, 4, 11 * s);
      }
      break;
    }
    case 'pillar': {
      shadow(c, d.x + 16, d.y + 6, 30, 10, 0.25);
      const broken = d.hue > 0.4;
      c.fillStyle = '#d9c49a'; c.fillRect(d.x - 15, d.y - 96, 30, 96);
      c.fillStyle = '#c8ae7e'; c.fillRect(d.x - 15, d.y - 96, 9, 96);
      c.fillStyle = '#e8d8b4'; c.fillRect(d.x - 20, d.y - 108, 40, 14); c.fillRect(d.x - 20, d.y - 8, 40, 10);
      c.strokeStyle = 'rgba(120,95,55,0.5)'; c.lineWidth = 2;
      for (let i = 1; i < 4; i++) { c.beginPath(); c.moveTo(d.x - 15, d.y - 96 + i * 24); c.lineTo(d.x + 15, d.y - 96 + i * 24); c.stroke(); }
      if (broken) { c.fillStyle = '#e8d8b4'; c.beginPath(); c.moveTo(d.x - 15, d.y - 96); c.lineTo(d.x - 4, d.y - 112); c.lineTo(d.x + 8, d.y - 100); c.lineTo(d.x + 15, d.y - 108); c.lineTo(d.x + 15, d.y - 96); c.closePath(); c.fill(); }
      break;
    }
    case 'standingStone': {
      shadow(c, d.x + 10, d.y + 5, 20, 8, 0.22);
      c.fillStyle = '#aebfd0';
      c.beginPath(); c.moveTo(d.x - 13, d.y); c.lineTo(d.x - 9, d.y - 58); c.lineTo(d.x + 7, d.y - 66); c.lineTo(d.x + 14, d.y); c.closePath(); c.fill();
      c.fillStyle = 'rgba(255,255,255,0.85)';
      c.beginPath(); c.moveTo(d.x - 9, d.y - 58); c.lineTo(d.x + 7, d.y - 66); c.lineTo(d.x + 10, d.y - 52); c.lineTo(d.x - 4, d.y - 46); c.closePath(); c.fill();
      circle(c, d.x, d.y - 34, 4, 'rgba(140,220,255,0.9)');
      break;
    }
  }
}

// -------------------------------------------------------------- buildings ---
function drawHouse(c, h, t) {
  shadow(c, h.x + h.w / 2 + 16, h.y + h.h + 8, h.w * 0.58, 16, 0.25);
  const wallY = h.y + h.h * 0.34;
  c.fillStyle = h.wall; c.fillRect(h.x, wallY, h.w, h.h * 0.66);
  c.fillStyle = 'rgba(120,90,60,0.35)';
  for (let i = 0; i < 4; i++) c.fillRect(h.x + (i * h.w) / 3 - 3, wallY, 6, h.h * 0.66);
  // Roof with ridge shading and chimney smoke.
  const grad = c.createLinearGradient(h.x, h.y, h.x, wallY + 14);
  grad.addColorStop(0, h.roof); grad.addColorStop(1, shade(h.roof, -38));
  c.fillStyle = grad;
  c.beginPath();
  c.moveTo(h.x - 14, wallY + 12); c.lineTo(h.x + h.w * 0.5, h.y - 26); c.lineTo(h.x + h.w + 14, wallY + 12);
  c.lineTo(h.x + h.w - 6, wallY + 22); c.lineTo(h.x + 6, wallY + 22); c.closePath(); c.fill();
  c.strokeStyle = 'rgba(0,0,0,0.18)'; c.lineWidth = 2;
  for (let i = 1; i < 4; i++) {
    c.beginPath(); c.moveTo(h.x - 14 + i * (h.w + 28) / 4, wallY + 12 - Math.sin(i / 4 * Math.PI) * (h.h * 0.34 + 24));
    c.lineTo(h.x + 6 + i * (h.w - 12) / 4, wallY + 22); c.stroke();
  }
  c.fillStyle = '#8a8a92'; c.fillRect(h.x + h.w * 0.72, h.y - 34, 16, 30);
  for (let i = 0; i < 3; i++) {
    const ph = (t * 0.35 + i / 3) % 1;
    circle(c, h.x + h.w * 0.72 + 8 + Math.sin(ph * 9 + h.x) * 7, h.y - 40 - ph * 44, 5 + ph * 9, `rgba(255,255,255,${0.34 - ph * 0.3})`);
  }
  // Door + glowing windows.
  c.fillStyle = '#6d4a2f'; rr(c, h.x + h.w / 2 - 13, h.y + h.h - 46, 26, 46, 10); c.fill();
  circle(c, h.x + h.w / 2 + 7, h.y + h.h - 23, 2.6, '#ffd166');
  for (const wx of [h.x + 18, h.x + h.w - 42]) {
    c.fillStyle = '#ffe9a8'; rr(c, wx, wallY + 20, 24, 24, 4); c.fill();
    c.strokeStyle = '#6d4a2f'; c.lineWidth = 3; rr(c, wx, wallY + 20, 24, 24, 4); c.stroke();
    c.beginPath(); c.moveTo(wx + 12, wallY + 20); c.lineTo(wx + 12, wallY + 44); c.stroke();
  }
}
function shade(hex, amt) {
  const n = parseInt(hex.slice(1), 16);
  const r = clamp((n >> 16) + amt, 0, 255), g = clamp(((n >> 8) & 255) + amt, 0, 255), b = clamp((n & 255) + amt, 0, 255);
  return `rgb(${r},${g},${b})`;
}

function drawLandmark(c, lm, t, state) {
  const { x, y } = tileCenter(lm.tx, lm.ty);
  if (lm.id === 'lighthouse') {
    shadow(c, x + 20, y + 8, 46, 14, 0.25);
    for (let i = 0; i < 5; i++) {
      c.fillStyle = i % 2 ? '#e8e2d4' : '#c94f42';
      const wBot = 52 - i * 5, wTop = 52 - (i + 1) * 5, yBot = y - i * 34, yTop = y - (i + 1) * 34;
      c.beginPath(); c.moveTo(x - wBot / 2, yBot); c.lineTo(x - wTop / 2, yTop); c.lineTo(x + wTop / 2, yTop); c.lineTo(x + wBot / 2, yBot); c.closePath(); c.fill();
    }
    c.fillStyle = '#37415c'; c.fillRect(x - 20, y - 196, 40, 26);
    circle(c, x, y - 183, 11, '#ffeeb0');
    c.fillStyle = '#c94f42';
    c.beginPath(); c.moveTo(x - 26, y - 196); c.lineTo(x, y - 228); c.lineTo(x + 26, y - 196); c.closePath(); c.fill();
    // Rotating beam, strongest at dusk/night.
    const beamA = t * 0.45, dark = darkness(state.dayT);
    if (dark > 0.04) {
      const grad = c.createRadialGradient(x, y - 183, 10, x, y - 183, 460);
      grad.addColorStop(0, `rgba(255,240,170,${0.34 * dark + 0.06})`); grad.addColorStop(1, 'rgba(255,240,170,0)');
      c.fillStyle = grad;
      c.beginPath(); c.moveTo(x, y - 183);
      c.arc(x, y - 183, 460, beamA - 0.16, beamA + 0.16); c.closePath(); c.fill();
    }
  } else if (lm.id === 'castle') {
    shadow(c, x + 30, y + 14, 130, 26, 0.28);
    c.fillStyle = '#b9bdc9'; c.fillRect(x - 105, y - 120, 210, 120);
    c.fillStyle = '#a3a8ba'; c.fillRect(x - 105, y - 120, 34, 120);
    for (const tx of [-105, 63]) { // twin towers
      c.fillStyle = '#c3c8d4'; c.fillRect(x + tx, y - 190, 42, 190);
      c.fillStyle = '#5a4a8c';
      c.beginPath(); c.moveTo(x + tx - 8, y - 190); c.lineTo(x + tx + 21, y - 252); c.lineTo(x + tx + 50, y - 190); c.closePath(); c.fill();
      c.fillStyle = '#ffe9a8'; rr(c, x + tx + 13, y - 160, 16, 24, 7); c.fill();
    }
    c.fillStyle = '#8f96ab';
    for (let i = 0; i < 7; i++) c.fillRect(x - 105 + i * 31, y - 138, 18, 20); // battlements
    c.fillStyle = '#5a4a8c';
    c.beginPath(); c.moveTo(x - 46, y - 120); c.lineTo(x, y - 196); c.lineTo(x + 46, y - 120); c.closePath(); c.fill();
    c.strokeStyle = '#e8e2d4'; c.lineWidth = 3;
    c.beginPath(); c.moveTo(x, y - 196); c.lineTo(x, y - 232); c.stroke();
    c.fillStyle = '#e8b93d';
    c.beginPath(); c.moveTo(x, y - 232); c.lineTo(x + 34 + Math.sin(t * 5) * 4, y - 222); c.lineTo(x, y - 212); c.closePath(); c.fill();
    c.fillStyle = '#4a3b2a'; rr(c, x - 24, y - 62, 48, 62, 22); c.fill();
    for (const wx of [-72, -40, 40, 72]) { c.fillStyle = '#ffe9a8'; rr(c, x + wx - 8, y - 92, 16, 26, 7); c.fill(); }
    if (state.crystalRestored) { // Sun Crystal blazing above the keep
      const pulse = 1 + Math.sin(t * 3) * 0.12;
      const grad = c.createRadialGradient(x, y - 270, 4, x, y - 270, 90 * pulse);
      grad.addColorStop(0, 'rgba(255,220,120,0.85)'); grad.addColorStop(1, 'rgba(255,180,60,0)');
      circle(c, x, y - 270, 90 * pulse, grad);
      c.fillStyle = '#ffd94d';
      c.beginPath(); c.moveTo(x, y - 306); c.lineTo(x + 20, y - 270); c.lineTo(x, y - 234); c.lineTo(x - 20, y - 270); c.closePath(); c.fill();
    }
  } else if (lm.id === 'ruins') {
    // Altar with the crystal shard (until the golem falls and it is claimed).
    shadow(c, x + 10, y + 8, 62, 16, 0.28);
    c.fillStyle = '#d9c49a'; rr(c, x - 58, y - 26, 116, 30, 6); c.fill();
    c.fillStyle = '#c8ae7e'; rr(c, x - 44, y - 46, 88, 24, 6); c.fill();
    if (!state.shardClaimed) {
      const bob = Math.sin(t * 2.2) * 6;
      const grad = c.createRadialGradient(x, y - 92 + bob, 4, x, y - 92 + bob, 74);
      grad.addColorStop(0, 'rgba(255,214,110,0.8)'); grad.addColorStop(1, 'rgba(255,170,50,0)');
      circle(c, x, y - 92 + bob, 74, grad);
      c.fillStyle = '#ffd94d';
      c.beginPath(); c.moveTo(x, y - 128 + bob); c.lineTo(x + 17, y - 92 + bob); c.lineTo(x, y - 58 + bob); c.lineTo(x - 17, y - 92 + bob); c.closePath(); c.fill();
      c.fillStyle = 'rgba(255,255,255,0.75)';
      c.beginPath(); c.moveTo(x, y - 128 + bob); c.lineTo(x + 8, y - 92 + bob); c.lineTo(x, y - 70 + bob); c.lineTo(x - 6, y - 94 + bob); c.closePath(); c.fill();
    }
  } else if (lm.id === 'shrine') {
    const bob = Math.sin(t * 1.8) * 5;
    const grad = c.createRadialGradient(x, y - 66 + bob, 4, x, y - 66 + bob, 86);
    grad.addColorStop(0, 'rgba(160,225,255,0.75)'); grad.addColorStop(1, 'rgba(120,190,255,0)');
    circle(c, x, y - 66 + bob, 86, grad);
    c.fillStyle = '#bfe9ff';
    c.beginPath(); c.moveTo(x, y - 108 + bob); c.lineTo(x + 15, y - 66 + bob); c.lineTo(x, y - 28 + bob); c.lineTo(x - 15, y - 66 + bob); c.closePath(); c.fill();
    for (let i = 0; i < 10; i++) { // orbiting frost motes
      const a = t * 0.9 + i * 0.628;
      circle(c, x + Math.cos(a) * 58, y - 66 + bob + Math.sin(a) * 26, 3, 'rgba(220,245,255,0.9)');
    }
  } else if (lm.id === 'grove') {
    // The Elder Tree: one huge canopy over the clearing.
    shadow(c, x + 34, y + 12, 105, 28, 0.26);
    c.fillStyle = '#5d4030';
    c.beginPath(); c.moveTo(x - 20, y); c.quadraticCurveTo(x - 10, y - 90, x - 26, y - 140);
    c.lineTo(x + 26, y - 140); c.quadraticCurveTo(x + 12, y - 80, x + 20, y); c.closePath(); c.fill();
    const greens = ['#2c6330', '#37753a', '#438744', '#529b4c'];
    for (let i = 0; i < 9; i++) {
      const a = i * 0.7, r = i === 0 ? 0 : 62;
      circle(c, x + Math.cos(a) * r + Math.sin(t * 0.7 + i) * 3, y - 176 + Math.sin(a) * r * 0.5, i === 0 ? 78 : 52, greens[i % 4]);
    }
    for (let i = 0; i < 14; i++) { // fireflies / pollen motes
      const a = t * 0.5 + i * 1.7;
      circle(c, x + Math.cos(a) * (60 + (i % 4) * 22), y - 120 + Math.sin(a * 1.3) * 46, 2.6, 'rgba(255,240,160,0.85)');
    }
  } else if (lm.id === 'village') {
    // Village well + market stalls + lamp posts around the plaza.
    shadow(c, x + 8, y + 52, 34, 10, 0.25);
    c.fillStyle = '#9aa0ae'; c.beginPath(); c.ellipse(x, y + 44, 32, 15, 0, 0, TAU); c.fill();
    c.fillStyle = '#3d6f9e'; c.beginPath(); c.ellipse(x, y + 41, 25, 11, 0, 0, TAU); c.fill();
    c.strokeStyle = '#6d4a2f'; c.lineWidth = 5;
    c.beginPath(); c.moveTo(x - 28, y + 44); c.lineTo(x - 28, y - 6); c.moveTo(x + 28, y + 44); c.lineTo(x + 28, y - 6); c.stroke();
    c.fillStyle = '#b5502f';
    c.beginPath(); c.moveTo(x - 40, y - 4); c.lineTo(x, y - 34); c.lineTo(x + 40, y - 4); c.closePath(); c.fill();
  }
}

/** 0 at noon, 1 in deep night — drives tint, lamps and the lighthouse beam. */
export function darkness(dayT) {
  const sun = Math.sin(dayT * TAU - Math.PI / 2) * 0.5 + 0.5; // 1 at noon
  return clamp(1.15 - sun * 1.5, 0, 1);
}

// ----------------------------------------------------------------- actors ---
/** A little cloaked hero/villager with walk cycle, facing flip and optional sword swing. */
function drawPerson(c, x, y, opts) {
  const { colour, hat, dir = 0, walk = 0, moving = false, swing = -1, hurt = 0, scale = 1, name = null, marker = null, t = 0 } = opts;
  const flip = Math.cos(dir) < 0 ? -1 : 1;
  const bob = moving ? Math.abs(Math.sin(walk)) * 3.2 : Math.sin(t * 2 + x * 0.01) * 0.9;
  shadow(c, x, y + 3, 16 * scale, 6 * scale, 0.3);
  c.save(); c.translate(x, y - bob); c.scale(flip * scale, scale);
  // Legs + boots.
  const legSwing = moving ? Math.sin(walk) * 9 : 0;
  c.strokeStyle = '#4a3b52'; c.lineWidth = 6.5; c.lineCap = 'round';
  c.beginPath(); c.moveTo(-4, -14); c.lineTo(-4 + legSwing, -1); c.stroke();
  c.beginPath(); c.moveTo(5, -14); c.lineTo(5 - legSwing, -1); c.stroke();
  // Cloak body with gradient + belt + satchel.
  const grad = c.createLinearGradient(0, -46, 0, -8);
  grad.addColorStop(0, shade(colour.startsWith('#') ? colour : '#888888', 26));
  grad.addColorStop(1, shade(colour.startsWith('#') ? colour : '#888888', -30));
  c.fillStyle = hurt > 0 ? '#ff8a7a' : grad;
  c.beginPath();
  c.moveTo(-11, -12); c.quadraticCurveTo(-14, -38, -7, -46); c.lineTo(8, -46);
  c.quadraticCurveTo(14, -36, 11, -12); c.quadraticCurveTo(0, -7, -11, -12); c.closePath(); c.fill();
  c.fillStyle = '#6d4a2f'; c.fillRect(-10, -24, 20, 5);
  circle(c, 0, -21.5, 3, '#ffd166');
  c.fillStyle = '#8a6238'; rr(c, -16, -30, 9, 11, 3); c.fill();
  // Scarf.
  c.fillStyle = '#e8b93d';
  c.beginPath(); c.moveTo(-7, -45); c.lineTo(8, -45); c.lineTo(6, -39); c.lineTo(-5, -39); c.closePath(); c.fill();
  c.beginPath(); c.moveTo(-6, -42); c.quadraticCurveTo(-16, -36 + Math.sin(t * 6 + x) * 2, -19, -26); c.lineTo(-11, -27); c.quadraticCurveTo(-9, -34, -3, -38); c.closePath(); c.fill();
  // Head, hair, face.
  circle(c, 1, -55, 10.5, '#f2c49b');
  c.fillStyle = '#5d4030';
  c.beginPath(); c.arc(0, -58, 10.5, Math.PI * 0.95, Math.PI * 2.05); c.quadraticCurveTo(11, -50, 7, -47); c.lineTo(-6, -47); c.quadraticCurveTo(-11, -52, -10, -58); c.closePath(); c.fill();
  circle(c, 5.5, -54, 1.7, '#2b2b33');
  c.strokeStyle = 'rgba(120,70,50,0.8)'; c.lineWidth = 1.6;
  c.beginPath(); c.arc(6, -49.5, 3, 0.2, 1.6); c.stroke();
  if (hat === 'hood') {
    c.fillStyle = shade(colour, -14);
    c.beginPath(); c.arc(0, -56, 13.5, Math.PI * 0.82, Math.PI * 2.18); c.quadraticCurveTo(13, -42, 8, -40);
    c.lineTo(-8, -40); c.quadraticCurveTo(-14, -46, -13, -56); c.closePath(); c.fill();
    circle(c, 1, -55, 9.5, '#f2c49b'); circle(c, 5.5, -54, 1.7, '#2b2b33');
  } else if (hat === 'cap') {
    c.fillStyle = '#7a4a2a'; c.beginPath(); c.arc(0, -59, 11, Math.PI, TAU); c.closePath(); c.fill();
    c.fillRect(2, -61, 15, 4);
  } else if (hat === 'flower') {
    for (let i = 0; i < 5; i++) circle(c, -6 + i * 4.4, -64 + Math.sin(i * 1.4) * 2, 3, ['#ff7fa5', '#ffd166', '#c39bff'][i % 3]);
  }
  // Sword arm: idle at side, or sweeping through the swing arc.
  c.strokeStyle = '#f2c49b'; c.lineWidth = 5.5;
  let handX = 13, handY = -26, bladeA = 0.9;
  if (swing >= 0) {
    const a = lerp(-2.2, 0.75, swing);
    handX = 8 + Math.cos(a) * 13; handY = -38 + Math.sin(a) * 13; bladeA = a + 0.5;
    // Motion arc.
    c.strokeStyle = 'rgba(210,240,255,0.55)'; c.lineWidth = 7;
    c.beginPath(); c.arc(8, -38, 34, a - 0.85, a + 0.1); c.stroke();
  }
  c.beginPath(); c.moveTo(8, -40); c.lineTo(handX, handY); c.stroke();
  if (opts.sword) {
    c.save(); c.translate(handX, handY); c.rotate(bladeA);
    c.fillStyle = '#6d4a2f'; c.fillRect(-2, -3, 4, 11);
    c.fillStyle = '#e8b93d'; c.fillRect(-6, -5, 12, 3.4);
    const bg = c.createLinearGradient(0, -38, 0, -4);
    bg.addColorStop(0, '#f4fbff'); bg.addColorStop(1, '#9fb8cc');
    c.fillStyle = bg;
    c.beginPath(); c.moveTo(-3, -5); c.lineTo(0, -40); c.lineTo(3, -5); c.closePath(); c.fill();
    c.restore();
  }
  c.restore();
  if (name) text(c, name, x, y - 82 * scale, 13, '#ffffff', 'center');
  if (marker) {
    const my = y - 104 * scale + Math.sin(t * 3.4) * 4;
    circle(c, x, my, 11, '#ffd94d');
    c.strokeStyle = '#a8741a'; c.lineWidth = 2; c.beginPath(); c.arc(x, my, 11, 0, TAU); c.stroke();
    text(c, marker, x, my + 0.5, 15, '#6d4a00', 'center', '900');
  }
}

function drawHorse(c, horse, t, rider) {
  const { x, y } = horse, flip = Math.cos(horse.dir) < 0 ? -1 : 1;
  const gallop = horse.moving ? Math.sin(horse.legPhase) : 0;
  shadow(c, x, y + 6, 42, 12, 0.3);
  c.save(); c.translate(x, y - (horse.moving ? Math.abs(gallop) * 4 : 0)); c.scale(flip, 1);
  c.strokeStyle = '#7a5230'; c.lineWidth = 7; c.lineCap = 'round';
  for (const [lx, ph] of [[-26, 0], [-16, 0.5], [20, 3.1], [30, 3.6]]) {
    const sw = horse.moving ? Math.sin(horse.legPhase + ph) * 16 : 0;
    c.beginPath(); c.moveTo(lx, -26); c.lineTo(lx + sw, -2); c.stroke();
  }
  const grad = c.createLinearGradient(0, -62, 0, -20);
  grad.addColorStop(0, '#a06a3c'); grad.addColorStop(1, '#7a4e28');
  c.fillStyle = grad;
  c.beginPath(); c.ellipse(0, -40, 40, 21, 0, 0, TAU); c.fill();
  // Neck + head + mane + tail.
  c.beginPath(); c.moveTo(28, -52); c.quadraticCurveTo(48, -74, 58, -70); c.lineTo(64, -52);
  c.quadraticCurveTo(50, -40, 34, -32); c.closePath(); c.fill();
  c.beginPath(); c.ellipse(60, -58, 15, 9, 0.5, 0, TAU); c.fill();
  circle(c, 56, -64, 2.4, '#241a12');
  c.fillStyle = '#4a2f1a';
  c.beginPath(); c.moveTo(30, -58); c.quadraticCurveTo(44, -84, 54, -76); c.quadraticCurveTo(42, -62, 38, -44); c.closePath(); c.fill();
  c.strokeStyle = '#4a2f1a'; c.lineWidth = 8;
  c.beginPath(); c.moveTo(-38, -48); c.quadraticCurveTo(-54, -34 + gallop * 5, -50, -12); c.stroke();
  // Saddle + blanket.
  c.fillStyle = '#b5502f'; rr(c, -17, -64, 36, 17, 5); c.fill();
  c.fillStyle = '#6d4a2f'; rr(c, -11, -70, 24, 12, 5); c.fill();
  c.restore();
  if (rider) drawPerson(c, x, y - 46, { colour: '#2f6f8f', hat: 'none', dir: horse.dir, walk: 0, moving: false, swing: rider.swing, hurt: rider.hurt, sword: true, t });
}

const ENEMY_STYLE = {
  slime: '#58c96b', wolf: '#8a8fa3', skeleton: '#e8e4d8', scorpion: '#c96a3d', frostimp: '#7fc4e8', golem: '#8d8578',
};
function drawEnemy(c, e, t) {
  const flash = e.hurt > 0;
  const col = flash ? '#ffffff' : ENEMY_STYLE[e.type];
  shadow(c, e.x, e.y + 4, e.r * 1.05, e.r * 0.36, 0.3);
  const flip = Math.cos(e.dir) < 0 ? -1 : 1;
  const bob = Math.abs(Math.sin(t * 6 + e.homeX)) * (e.state === 'chase' ? 4 : 1.6);
  c.save(); c.translate(e.x, e.y - bob); c.scale(flip, 1);
  if (e.type === 'slime') {
    const squash = 1 + Math.sin(t * 7 + e.homeX) * 0.12;
    c.fillStyle = col;
    c.beginPath(); c.ellipse(0, -13 * squash, 19 / squash, 16 * squash, 0, Math.PI, TAU); c.closePath(); c.fill();
    c.fillRect(-19 / squash, -14 * squash, 38 / squash, 13 * squash);
    circle(c, -6, -20 * squash, 5, 'rgba(255,255,255,0.45)');
    circle(c, 5, -15 * squash, 2.6, '#173d20'); circle(c, 13, -15 * squash, 2.6, '#173d20');
    c.strokeStyle = '#173d20'; c.lineWidth = 2;
    c.beginPath(); c.arc(9, -9 * squash, 4, 0.15, Math.PI - 0.6); c.stroke();
  } else if (e.type === 'wolf') {
    c.strokeStyle = shade('#8a8fa3', flash ? 90 : -18); c.lineWidth = 6; c.lineCap = 'round';
    const run = e.state === 'chase' ? Math.sin(t * 13 + e.homeX) * 10 : 0;
    for (const [lx, ph] of [[-16, 0], [-8, 3.1], [13, 3.1], [20, 0]]) {
      c.beginPath(); c.moveTo(lx, -18); c.lineTo(lx + (ph ? -run : run), -1); c.stroke();
    }
    c.fillStyle = col; c.beginPath(); c.ellipse(0, -27, 27, 14, 0, 0, TAU); c.fill();
    c.beginPath(); c.ellipse(26, -36, 13, 9.5, 0.35, 0, TAU); c.fill();
    c.beginPath(); c.moveTo(16, -44); c.lineTo(20, -56); c.lineTo(26, -45); c.closePath(); c.fill();
    c.beginPath(); c.moveTo(28, -46); c.lineTo(34, -57); c.lineTo(37, -44); c.closePath(); c.fill();
    circle(c, 30, -38, 2.4, '#c0392b');
    c.fillStyle = '#ffffff';
    c.beginPath(); c.moveTo(34, -30); c.lineTo(37, -24); c.lineTo(40, -30); c.closePath(); c.fill();
    c.strokeStyle = shade('#8a8fa3', -30); c.lineWidth = 7;
    c.beginPath(); c.moveTo(-25, -32); c.quadraticCurveTo(-40, -40, -42, -24); c.stroke();
  } else if (e.type === 'skeleton' || e.type === 'frostimp') {
    const robe = e.type === 'frostimp' ? '#3d6f9e' : '#4a4458';
    c.fillStyle = flash ? '#ffffff' : robe;
    c.beginPath(); c.moveTo(-12, -4); c.quadraticCurveTo(-13, -36, -6, -44); c.lineTo(8, -44);
    c.quadraticCurveTo(13, -34, 11, -4); c.quadraticCurveTo(0, 1, -12, -4); c.closePath(); c.fill();
    circle(c, 1, -54, 11, col);
    circle(c, -3, -55, 3.2, '#1c1c26'); circle(c, 6, -55, 3.2, '#1c1c26');
    circle(c, -3, -55, 1.3, e.type === 'frostimp' ? '#8fe3ff' : '#ff5a4d');
    circle(c, 6, -55, 1.3, e.type === 'frostimp' ? '#8fe3ff' : '#ff5a4d');
    c.strokeStyle = 'rgba(30,30,40,0.7)'; c.lineWidth = 1.8;
    for (let i = 0; i < 3; i++) { c.beginPath(); c.moveTo(-3 + i * 4, -46); c.lineTo(-3 + i * 4, -41); c.stroke(); }
    if (e.type === 'frostimp') {
      c.fillStyle = '#bfe9ff';
      c.beginPath(); c.moveTo(-6, -63); c.lineTo(-11, -78); c.lineTo(-1, -66); c.closePath(); c.fill();
      c.beginPath(); c.moveTo(7, -63); c.lineTo(12, -78); c.lineTo(2, -66); c.closePath(); c.fill();
    }
    // Rusty blade raised when close.
    const raise = e.state === 'chase' ? Math.sin(t * 5 + e.homeX) * 0.5 : 0.4;
    c.save(); c.translate(13, -34); c.rotate(-0.7 + raise);
    c.fillStyle = '#c8ccd4'; c.beginPath(); c.moveTo(-2.5, 0); c.lineTo(0, -30); c.lineTo(2.5, 0); c.closePath(); c.fill();
    c.restore();
  } else if (e.type === 'scorpion') {
    c.strokeStyle = shade('#c96a3d', flash ? 80 : -24); c.lineWidth = 5; c.lineCap = 'round';
    for (let i = 0; i < 3; i++) for (const side of [-1, 1]) {
      c.beginPath(); c.moveTo(-8 + i * 9, -12);
      c.lineTo(-14 + i * 11, -12 + side * 15); c.lineTo(-18 + i * 12, -2 + side * 19); c.stroke();
    }
    c.fillStyle = col; c.beginPath(); c.ellipse(0, -15, 24, 13, 0, 0, TAU); c.fill();
    c.beginPath(); c.ellipse(20, -17, 12, 9, 0, 0, TAU); c.fill();
    circle(c, 24, -21, 2.2, '#2b1408'); circle(c, 24, -13, 2.2, '#2b1408');
    for (const side of [-1, 1]) { // claws
      c.beginPath(); c.ellipse(34, -17 + side * 14, 11, 7, side * 0.6, 0, TAU); c.fill();
    }
    c.strokeStyle = col; c.lineWidth = 8;
    c.beginPath(); c.moveTo(-22, -18); c.quadraticCurveTo(-40, -34, -30, -52); c.stroke();
    c.fillStyle = '#8c3b1e';
    c.beginPath(); c.moveTo(-30, -52); c.lineTo(-20, -64); c.lineTo(-24, -48); c.closePath(); c.fill();
  } else if (e.type === 'golem') {
    const step = e.state === 'chase' ? Math.sin(t * 4.4) * 7 : 0;
    c.fillStyle = shade('#8d8578', flash ? 70 : -22);
    rr(c, -26 + step, -34, 19, 34, 7); c.fill(); rr(c, 8 - step, -34, 19, 34, 7); c.fill();
    const grad = c.createLinearGradient(0, -118, 0, -28);
    grad.addColorStop(0, flash ? '#ffffff' : '#a89d8c'); grad.addColorStop(1, flash ? '#dddddd' : '#776d5e');
    c.fillStyle = grad; rr(c, -38, -118, 76, 92, 18); c.fill();
    c.strokeStyle = 'rgba(60,52,40,0.55)'; c.lineWidth = 3;
    c.beginPath(); c.moveTo(-30, -88); c.lineTo(-8, -72); c.lineTo(-18, -50); c.stroke();
    c.beginPath(); c.moveTo(26, -96); c.lineTo(12, -78); c.stroke();
    // Glowing crystal core + eyes.
    const pulse = 1 + Math.sin(t * 4) * 0.15;
    circle(c, 0, -76, 15 * pulse, 'rgba(255,180,60,0.35)');
    c.fillStyle = '#ffb03d';
    c.beginPath(); c.moveTo(0, -92); c.lineTo(10, -76); c.lineTo(0, -60); c.lineTo(-10, -76); c.closePath(); c.fill();
    circle(c, -11, -104, 4, '#ffb03d'); circle(c, 12, -104, 4, '#ffb03d');
    // Massive arms; the right one slams when attacking.
    const slam = e.slamT > 0 ? Math.sin((1 - e.slamT) * Math.PI) : 0;
    c.fillStyle = shade('#8d8578', flash ? 70 : -14);
    rr(c, -62, -112, 24, 76, 11); c.fill();
    c.save(); c.translate(50, -108); c.rotate(-slam * 0.72);
    rr(c, -12, 0, 26, 80, 12); c.fill(); circle(c, 1, 84, 17, shade('#8d8578', flash ? 70 : -26));
    c.restore();
    c.fillStyle = '#6f9e4a'; // moss
    circle(c, -26, -116, 11, '#6f9e4a'); circle(c, 24, -112, 8, '#7fb35a');
  }
  c.restore();
  // Health bar once damaged / aggroed.
  if (e.hp < e.maxHp && !e.dead) {
    const w = Math.max(42, e.r * 2.1), x = e.x - w / 2, y = e.y - e.r - 52;
    c.fillStyle = 'rgba(0,0,0,0.55)'; rr(c, x - 1.5, y - 1.5, w + 3, 8, 4); c.fill();
    c.fillStyle = e.boss ? '#ff8a3d' : '#e84d3d';
    rr(c, x, y, w * clamp(e.hp / e.maxHp, 0, 1), 5, 2.5); c.fill();
  }
}

function drawItem(c, item, t) {
  const bob = Math.sin(t * 3 + item.bob) * 3.5;
  shadow(c, item.x, item.y + 8, 10, 4, 0.22);
  const y = item.y + bob;
  if (item.kind === 'coin') {
    const squish = Math.abs(Math.cos(t * 4 + item.bob)) * 0.75 + 0.25;
    c.save(); c.translate(item.x, y); c.scale(squish, 1);
    circle(c, 0, 0, 9, '#ffd94d'); circle(c, 0, 0, 6.4, '#f2b93d');
    text(c, '¢', 0, 0.5, 10, '#a8741a', 'center', '900');
    c.restore();
  } else if (item.kind === 'gem') {
    const grad = c.createLinearGradient(item.x, y - 13, item.x, y + 13);
    grad.addColorStop(0, '#b8f2ff'); grad.addColorStop(1, '#2f9ed8');
    c.fillStyle = grad;
    c.beginPath(); c.moveTo(item.x, y - 14); c.lineTo(item.x + 10, y - 3); c.lineTo(item.x, y + 14); c.lineTo(item.x - 10, y - 3); c.closePath(); c.fill();
    c.fillStyle = 'rgba(255,255,255,0.8)';
    c.beginPath(); c.moveTo(item.x, y - 14); c.lineTo(item.x + 5, y - 3); c.lineTo(item.x, y + 4); c.lineTo(item.x - 5, y - 3); c.closePath(); c.fill();
  } else if (item.kind === 'herb') {
    c.strokeStyle = '#3f8a4a'; c.lineWidth = 3; c.lineCap = 'round';
    for (let i = -2; i <= 2; i++) {
      c.beginPath(); c.moveTo(item.x, item.y + 8);
      c.quadraticCurveTo(item.x + i * 6, y - 4, item.x + i * 9, y - 15 - Math.abs(2 - Math.abs(i)) * 3); c.stroke();
    }
    circle(c, item.x, y - 19, 5.5, '#d8f7ff');
    circle(c, item.x, y - 19, 10, 'rgba(170,230,255,0.30)');
  } else if (item.kind === 'heart') {
    c.fillStyle = '#e84d6b';
    c.beginPath();
    c.moveTo(item.x, y + 11);
    c.bezierCurveTo(item.x - 17, y - 3, item.x - 9, y - 15, item.x, y - 6);
    c.bezierCurveTo(item.x + 9, y - 15, item.x + 17, y - 3, item.x, y + 11);
    c.fill();
    circle(c, item.x - 5, y - 6, 3.4, 'rgba(255,255,255,0.55)');
  } else if (item.kind === 'potion') {
    c.fillStyle = '#8a6238'; c.fillRect(item.x - 4, y - 17, 8, 7);
    circle(c, item.x, y + 1, 11, '#c94f7a');
    circle(c, item.x - 4, y - 3, 4, 'rgba(255,255,255,0.5)');
    c.strokeStyle = 'rgba(90,30,50,0.6)'; c.lineWidth = 2;
    c.beginPath(); c.arc(item.x, y + 1, 11, 0, TAU); c.stroke();
  }
}

function drawChest(c, chest, t) {
  shadow(c, chest.x, chest.y + 10, 30, 10, 0.28);
  c.fillStyle = '#7a4e28'; rr(c, chest.x - 26, chest.y - 16, 52, 30, 5); c.fill();
  c.fillStyle = '#8f6234';
  if (chest.opened) {
    c.save(); c.translate(chest.x - 26, chest.y - 16); c.rotate(-1.9); rr(c, 0, -15, 52, 16, 7); c.fill(); c.restore();
    circle(c, chest.x, chest.y - 18, 16, 'rgba(255,220,130,0.35)');
  } else {
    c.beginPath(); c.arc(chest.x, chest.y - 14, 26, Math.PI, TAU); c.closePath(); c.fill();
    const glow = 0.5 + Math.sin(t * 3.4) * 0.3;
    circle(c, chest.x, chest.y - 30, 13, `rgba(255,220,130,${glow * 0.4})`);
  }
  c.fillStyle = '#e8b93d';
  c.fillRect(chest.x - 26, chest.y - 19, 52, 5);
  rr(c, chest.x - 6, chest.y - 22, 12, 15, 3); c.fill();
  circle(c, chest.x, chest.y - 14, 3, '#6d4a00');
}

// ------------------------------------------------------------------ scene ---
/** Draw the world for one frame. view = {w, h} in CSS pixels; camera centres the player. */
export function drawScene(c, state, view) {
  const { world, camera, time: t } = state;
  const camX = clamp(camera.x - view.w / 2, 0, Math.max(0, WORLD_W - view.w));
  const camY = clamp(camera.y - view.h / 2, 0, Math.max(0, WORLD_H - view.h));
  state.camX = camX; state.camY = camY;
  c.fillStyle = '#2e6da8'; c.fillRect(0, 0, view.w, view.h);
  // Terrain crop from the pre-rendered half-scale canvas.
  c.drawImage(state.terrain, camX * 0.5, camY * 0.5, view.w * 0.5, view.h * 0.5, 0, 0, view.w, view.h);

  c.save(); c.translate(-camX, -camY);
  // Animated water sparkle + drifting cloud shadows.
  c.strokeStyle = 'rgba(255,255,255,0.35)'; c.lineWidth = 2; c.lineCap = 'round';
  const tx0 = Math.floor(camX / TILE), ty0 = Math.floor(camY / TILE);
  for (let ty = ty0; ty < ty0 + view.h / TILE + 1; ty++) for (let tx = tx0; tx < tx0 + view.w / TILE + 1; tx++) {
    const b = world.biome(tx, ty);
    if (b !== B.WATER && b !== B.SHALLOW) continue;
    const ph = hash2(tx, ty, 4) * TAU + t * 1.7;
    const x = (tx + 0.5) * TILE + Math.sin(ph) * 9, y = (ty + 0.5) * TILE + Math.cos(ph * 0.8) * 6;
    c.beginPath(); c.moveTo(x - 11, y); c.quadraticCurveTo(x, y - 4, x + 11, y); c.stroke();
  }
  for (let i = 0; i < 7; i++) {
    const cx = ((i * 977 + t * 26) % (WORLD_W + 700)) - 350;
    const cy = (i * 613) % WORLD_H;
    if (cx < camX - 320 || cx > camX + view.w + 320 || cy < camY - 200 || cy > camY + view.h + 200) continue;
    c.fillStyle = 'rgba(30,45,70,0.10)';
    c.beginPath(); c.ellipse(cx, cy, 240, 78, 0.3, 0, TAU); c.fill();
    c.beginPath(); c.ellipse(cx + 130, cy + 26, 160, 56, 0.3, 0, TAU); c.fill();
  }

  // Quest route: a dotted golden trail from the player to the objective.
  if (state.objective?.target && state.screen === 'play') {
    const p = state.player, target = state.objective.target;
    const d = dist(p.x, p.y, target.x, target.y);
    if (d > 130) {
      c.fillStyle = 'rgba(255,217,77,0.9)';
      const steps = Math.min(26, Math.floor(d / 64));
      for (let i = 1; i <= steps; i++) {
        const f = i / (steps + 1);
        const x = lerp(p.x, target.x, f), y = lerp(p.y, target.y, f) + Math.sin(t * 4 - i * 0.7) * 4;
        if (x < camX - 20 || x > camX + view.w + 20 || y < camY - 20 || y > camY + view.h + 20) continue;
        circle(c, x, y, 4.2 - f * 1.4, 'rgba(255,217,77,0.85)');
      }
    }
    // Pulsing beacon at the objective.
    const pulse = (t * 0.9) % 1;
    c.strokeStyle = `rgba(255,217,77,${0.85 - pulse * 0.7})`; c.lineWidth = 4;
    c.beginPath(); c.ellipse(target.x, target.y + 6, 26 + pulse * 44, (26 + pulse * 44) * 0.42, 0, 0, TAU); c.stroke();
    const my = target.y - 96 + Math.sin(t * 3.2) * 6;
    c.fillStyle = '#ffd94d';
    c.beginPath(); c.moveTo(target.x, my + 20); c.lineTo(target.x - 11, my); c.lineTo(target.x + 11, my); c.closePath(); c.fill();
    circle(c, target.x, my - 8, 12, '#ffd94d');
    text(c, '!', target.x, my - 7.5, 16, '#6d4a00', 'center', '900');
  }

  for (const item of world.items) {
    if (item.taken || item.x < camX - 60 || item.x > camX + view.w + 60 || item.y < camY - 60 || item.y > camY + view.h + 60) continue;
    drawItem(c, item, t);
  }
  for (const chest of world.chests) drawChest(c, chest, t);

  // Y-sorted drawables so actors pass behind trees, houses and towers.
  const drawables = [];
  for (const d of world.decor)
    if (d.x > camX - 140 && d.x < camX + view.w + 140 && d.y > camY - 160 && d.y < camY + view.h + 90)
      drawables.push({ y: d.y, draw: () => drawDecor(c, d, t) });
  for (const h of world.houses) drawables.push({ y: h.y + h.h, draw: () => drawHouse(c, h, t) });
  for (const lm of LANDMARKS) {
    const p = tileCenter(lm.tx, lm.ty);
    if (p.x < camX - 340 || p.x > camX + view.w + 340 || p.y < camY - 380 || p.y > camY + view.h + 160) continue;
    drawables.push({ y: p.y + (lm.id === 'village' ? 46 : 6), draw: () => drawLandmark(c, lm, t, state) });
  }
  for (const npc of world.npcs)
    drawables.push({ y: npc.y, draw: () => drawPerson(c, npc.x, npc.y, {
      colour: npc.colour, hat: npc.hat, dir: Math.sin(t * 0.4 + npc.bob) * 0.7, t,
      name: npc.name, marker: state.questNpcId === npc.id ? '!' : null }) });
  for (const e of world.enemies) {
    if (e.dead || e.x < camX - 160 || e.x > camX + view.w + 160 || e.y < camY - 200 || e.y > camY + view.h + 120) continue;
    drawables.push({ y: e.y, draw: () => drawEnemy(c, e, t) });
  }
  const p = state.player;
  if (!p.mounted) drawables.push({ y: world.horse.y, draw: () => drawHorse(c, world.horse, t, null) });
  else drawables.push({ y: p.y + 4, draw: () => drawHorse(c, { ...world.horse, x: p.x, y: p.y, dir: p.dir, moving: p.moving, legPhase: p.walk * 1.7 }, t, p) });
  if (!p.mounted && state.screen !== 'over')
    drawables.push({ y: p.y, draw: () => drawPerson(c, p.x, p.y, {
      colour: '#2f6f8f', hat: 'none', dir: p.dir, walk: p.walk, moving: p.moving,
      swing: p.swingT >= 0 ? 1 - p.swingT / 0.24 : -1, hurt: p.hurt, sword: true, t }) });
  drawables.sort((a, b) => a.y - b.y);
  for (const d of drawables) d.draw();

  // Magic bolts, particles, floating combat text.
  for (const pr of state.projectiles) {
    circle(c, pr.x, pr.y, 13, 'rgba(140,220,255,0.35)');
    circle(c, pr.x, pr.y, 6.5, '#b8f2ff');
    circle(c, pr.x, pr.y, 3, '#ffffff');
  }
  for (const pt of state.particles) {
    c.globalAlpha = clamp(pt.life / pt.maxLife, 0, 1);
    circle(c, pt.x, pt.y, pt.r, pt.colour);
  }
  c.globalAlpha = 1;
  for (const f of state.floats)
    text(c, f.str, f.x, f.y, f.size, f.colour, 'center', '900');

  // Landmark name plates when nearby (or always, small, for orientation).
  for (const lm of LANDMARKS) {
    const pos = tileCenter(lm.tx, lm.ty);
    if (pos.x < camX - 200 || pos.x > camX + view.w + 200 || pos.y < camY - 60 || pos.y > camY + view.h + 60) continue;
    const near = dist(p.x, p.y, pos.x, pos.y) < 620;
    c.globalAlpha = near ? 0.95 : 0.55;
    const label = `${lm.icon} ${lm.name}`;
    c.font = `700 ${near ? 17 : 13}px ${FONT}`;
    const w = c.measureText(label).width + 22;
    c.fillStyle = 'rgba(16,24,38,0.62)'; rr(c, pos.x - w / 2, pos.y + 58, w, 27, 13); c.fill();
    text(c, label, pos.x, pos.y + 72, near ? 17 : 13, '#ffeec2', 'center');
    c.globalAlpha = 1;
  }
  c.restore();

  drawLight(c, state, view, camX, camY);
}

/** Day/night tint, sunset warmth, lamp glows, fireflies and a soft vignette. */
function drawLight(c, state, view, camX, camY) {
  const dark = darkness(state.dayT);
  const sun = Math.sin(state.dayT * TAU - Math.PI / 2) * 0.5 + 0.5;
  if (sun > 0.18 && sun < 0.55) { // golden hour wash
    c.fillStyle = `rgba(255,150,70,${(0.55 - sun) * 0.34})`;
    c.fillRect(0, 0, view.w, view.h);
  }
  if (dark > 0.02) {
    c.fillStyle = `rgba(10,16,48,${dark * 0.52})`;
    c.fillRect(0, 0, view.w, view.h);
    // Stars.
    if (dark > 0.45) for (let i = 0; i < 90; i++) {
      const x = hash2(i, 21) * view.w, y = hash2(i, 22) * view.h * 0.7;
      c.globalAlpha = (dark - 0.45) * (0.5 + hash2(i, 23) * 0.9) * (0.7 + Math.sin(state.time * 2 + i) * 0.3);
      circle(c, x, y, 1.4, '#ffffff');
    }
    c.globalAlpha = 1;
    // Warm glows: player lantern, village windows, lighthouse.
    const glow = (x, y, r, a) => {
      const g = c.createRadialGradient(x, y, 4, x, y, r);
      g.addColorStop(0, `rgba(255,205,110,${a * dark})`); g.addColorStop(1, 'rgba(255,180,80,0)');
      circle(c, x, y, r, g);
    };
    glow(state.player.x - camX, state.player.y - camY - 30, 190, 0.5);
    for (const h of state.world.houses) glow(h.x + h.w / 2 - camX, h.y + h.h * 0.6 - camY, 150, 0.42);
    const lh = tileCenter(9, 11); glow(lh.x - camX, lh.y - 183 - camY, 240, 0.55);
    // Fireflies in the grove and meadow.
    for (let i = 0; i < 26; i++) {
      const base = i < 14 ? tileCenter(52, 22) : tileCenter(40, 56);
      const x = base.x + Math.sin(state.time * 0.6 + i * 2.4) * 260 - camX;
      const y = base.y + Math.cos(state.time * 0.45 + i * 1.9) * 170 - camY;
      if (x < 0 || x > view.w || y < 0 || y > view.h) continue;
      circle(c, x, y, 2.6, `rgba(255,240,150,${0.5 + Math.sin(state.time * 3 + i) * 0.4})`);
    }
  }
  if (state.weather === 'rain') {
    c.strokeStyle = 'rgba(180,215,255,0.5)'; c.lineWidth = 1.6; c.lineCap = 'round';
    c.beginPath();
    for (let i = 0; i < 130; i++) {
      const x = (hash2(i, 31) * view.w + state.time * 190) % view.w;
      const y = (hash2(i, 32) * view.h + state.time * 620) % view.h;
      c.moveTo(x, y); c.lineTo(x - 5, y + 15);
    }
    c.stroke();
    c.fillStyle = 'rgba(60,80,110,0.16)'; c.fillRect(0, 0, view.w, view.h);
  }
  const vig = c.createRadialGradient(view.w / 2, view.h / 2, Math.min(view.w, view.h) * 0.42, view.w / 2, view.h / 2, Math.max(view.w, view.h) * 0.78);
  vig.addColorStop(0, 'rgba(0,0,0,0)'); vig.addColorStop(1, 'rgba(8,10,24,0.34)');
  c.fillStyle = vig; c.fillRect(0, 0, view.w, view.h);
  if (state.player.hurt > 0.12) {
    c.fillStyle = `rgba(220,50,40,${(state.player.hurt - 0.12) * 0.5})`;
    c.fillRect(0, 0, view.w, view.h);
  }
}

// -------------------------------------------------------------------- HUD ---
function panel(c, x, y, w, h, alpha = 0.72) {
  c.fillStyle = `rgba(13,20,34,${alpha})`; rr(c, x, y, w, h, 14); c.fill();
  c.strokeStyle = 'rgba(255,217,120,0.4)'; c.lineWidth = 1.6; rr(c, x, y, w, h, 14); c.stroke();
}
function bar(c, x, y, w, h, frac, colour, label) {
  c.fillStyle = 'rgba(0,0,0,0.55)'; rr(c, x, y, w, h, h / 2); c.fill();
  if (frac > 0) {
    const g = c.createLinearGradient(x, y, x, y + h);
    g.addColorStop(0, shade(colour, 44)); g.addColorStop(1, colour);
    c.fillStyle = g; rr(c, x + 1.5, y + 1.5, Math.max(h - 3, (w - 3) * clamp(frac, 0, 1)), h - 3, (h - 3) / 2); c.fill();
  }
  if (label) text(c, label, x + w / 2, y + h / 2 + 0.5, 12.5, '#ffffff', 'center', '800');
}

export function drawHUD(c, state, view) {
  const p = state.player, t = state.time;
  // Hero card: portrait, level, HP / MP / XP.
  panel(c, 16, 16, 300, 104);
  const pg = c.createRadialGradient(52, 58, 6, 52, 58, 40);
  pg.addColorStop(0, '#ffe9b8'); pg.addColorStop(1, '#d99a4e');
  circle(c, 52, 62, 34, pg);
  c.strokeStyle = '#ffd94d'; c.lineWidth = 3; c.beginPath(); c.arc(52, 62, 34, 0, TAU); c.stroke();
  c.save(); c.beginPath(); c.arc(52, 62, 32, 0, TAU); c.clip();
  drawPerson(c, 52, 104, { colour: '#2f6f8f', hat: 'none', dir: 0.35, sword: true, t });
  c.restore();
  circle(c, 82, 94, 15, '#2f6f8f');
  c.strokeStyle = '#ffd94d'; c.lineWidth = 2.4; c.beginPath(); c.arc(82, 94, 15, 0, TAU); c.stroke();
  text(c, String(p.level), 82, 94.5, 16, '#ffffff', 'center', '900');
  text(c, 'AURELIA HERO', 100, 36, 15, '#ffeec2');
  bar(c, 100, 48, 200, 19, p.hp / p.maxHp, '#e84d3d', `${Math.ceil(p.hp)} / ${p.maxHp}`);
  bar(c, 100, 72, 200, 15, p.mp / p.maxMp, '#3d8fd8', `${Math.floor(p.mp)} / ${p.maxMp}`);
  bar(c, 100, 92, 200, 10, p.xp / p.xpNext, '#b07fe8');
  // Purse row.
  panel(c, 16, 130, 300, 40);
  const purse = [['●', '#ffd94d', p.gold], ['◆', '#7fd8ff', p.gems], ['✿', '#a8e6a1', p.herbs], ['♥', '#ff8fab', p.potions]];
  purse.forEach(([icon, colour, value], i) => {
    text(c, icon, 40 + i * 66, 151, 17, colour, 'center', '900');
    text(c, String(value), 56 + i * 66, 151, 16, '#ffffff');
  });
  text(c, 'Q', 300, 151, 12, '#bcd2e8', 'right', '800');

  drawMinimap(c, state, view);

  // Quest tracker under the minimap.
  if (state.objective) {
    const w = 288, x = view.w - w - 16, y = 196;
    panel(c, x, y, w, 86);
    text(c, '✦ QUEST', x + 16, y + 20, 13, '#ffd94d');
    text(c, state.objective.title, x + 16, y + 42, 17.5, '#ffffff');
    wrapText(c, state.objective.desc, x + 16, y + 63, w - 32, 15.5, '#cfe0f2', 2);
    if (state.objective.target) {
      const d = Math.round(dist(p.x, p.y, state.objective.target.x, state.objective.target.y) / TILE * 10);
      text(c, `${d} m`, x + w - 16, y + 20, 14, '#ffeec2', 'right', '800');
    }
  }

  // Clock + region name, top centre.
  const region = state.regionName || '';
  const hh = Math.floor(state.dayT * 24), mm = Math.floor((state.dayT * 24 - hh) * 60);
  const clock = `${state.dayT > 0.27 && state.dayT < 0.76 ? '☀' : '☾'} ${String(hh).padStart(2, '0')}:${String(mm).padStart(2, '0')}`;
  c.font = `800 16px ${FONT}`;
  const label = region ? `${region}   ·   ${clock}` : clock;
  const w = c.measureText(label).width + 36;
  panel(c, view.w / 2 - w / 2, 16, w, 38, 0.6);
  text(c, label, view.w / 2, 36, 16, '#ffeec2', 'center', '800');

  // Boss bar.
  const boss = state.world.enemies.find((e) => e.boss && !e.dead && e.state === 'chase');
  if (boss) {
    const bw = Math.min(560, view.w - 120), x = view.w / 2 - bw / 2, y = view.h - 74;
    text(c, '☠  STONE GOLEM, GUARDIAN OF THE SUN SHARD', view.w / 2, y - 22, 16, '#ffb03d', 'center', '900');
    bar(c, x, y, bw, 20, boss.hp / boss.maxHp, '#ff8a3d', `${Math.ceil(boss.hp)} / ${boss.maxHp}`);
  }

  // Interact prompt + toast + controls hint.
  if (state.prompt) {
    c.font = `800 16px ${FONT}`;
    const w = c.measureText(state.prompt).width + 40;
    panel(c, view.w / 2 - w / 2, view.h - 128, w, 40, 0.85);
    text(c, state.prompt, view.w / 2, view.h - 107, 16, '#ffffff', 'center', '800');
  }
  if (state.toastT > 0) {
    c.globalAlpha = clamp(state.toastT, 0, 1);
    c.font = `800 19px ${FONT}`;
    const w = c.measureText(state.toast).width + 48;
    panel(c, view.w / 2 - w / 2, 70, w, 46, 0.88);
    text(c, state.toast, view.w / 2, 94, 19, '#ffeec2', 'center', '800');
    c.globalAlpha = 1;
  }
  if (!state.touch)
    text(c, 'WASD move · Mouse/J sword · K bolt · SHIFT dash · E talk · F horse · M map · P pause',
      18, view.h - 20, 13.5, 'rgba(255,255,255,0.82)', 'left', '600');
  if (state.dialogue) drawDialogue(c, state, view);
  if (state.touch) drawTouch(c, state, view);
}

function wrapText(c, str, x, y, maxW, size, colour, maxLines = 3) {
  c.font = `600 ${size}px ${FONT}`; c.textAlign = 'left'; c.textBaseline = 'middle';
  const words = str.split(' '); let line = '', lines = 0;
  for (const word of words) {
    if (c.measureText(line + word).width > maxW && line) {
      c.fillStyle = 'rgba(0,0,0,0.45)'; c.fillText(line, x + 1.5, y + 1.5);
      c.fillStyle = colour; c.fillText(line, x, y);
      y += size + 5; line = ''; lines++;
      if (lines >= maxLines) return;
    }
    line += word + ' ';
  }
  if (line) { c.fillStyle = colour; c.fillText(line.trim(), x, y); }
}

function drawMinimap(c, state, view) {
  const w = 288, h = 162, x = view.w - w - 16, y = 16;
  panel(c, x - 5, y - 5, w + 10, h + 10, 0.8);
  c.save(); rr(c, x, y, w, h, 10); c.clip();
  c.drawImage(state.terrain, 0, 0, state.terrain.width, state.terrain.height, x, y, w, h);
  const sx = w / WORLD_W, sy = h / WORLD_H;
  // Route line player -> objective.
  if (state.objective?.target) {
    c.strokeStyle = 'rgba(255,217,77,0.95)'; c.lineWidth = 2.4; c.setLineDash([6, 5]);
    c.lineDashOffset = -state.time * 26;
    c.beginPath();
    c.moveTo(x + state.player.x * sx, y + state.player.y * sy);
    c.lineTo(x + state.objective.target.x * sx, y + state.objective.target.y * sy);
    c.stroke(); c.setLineDash([]);
    const pulse = 5 + Math.sin(state.time * 5) * 2;
    circle(c, x + state.objective.target.x * sx, y + state.objective.target.y * sy, pulse + 4, 'rgba(255,217,77,0.4)');
    circle(c, x + state.objective.target.x * sx, y + state.objective.target.y * sy, 5, '#ffd94d');
  }
  for (const lm of LANDMARKS) {
    const pos = tileCenter(lm.tx, lm.ty);
    circle(c, x + pos.x * sx, y + pos.y * sy, 3.4, '#ffffff');
    circle(c, x + pos.x * sx, y + pos.y * sy, 2.2, '#8a6238');
  }
  // Player arrow.
  const px = x + state.player.x * sx, py = y + state.player.y * sy;
  c.save(); c.translate(px, py); c.rotate(state.player.dir);
  c.fillStyle = '#ffffff';
  c.beginPath(); c.moveTo(9, 0); c.lineTo(-6, -6); c.lineTo(-3, 0); c.lineTo(-6, 6); c.closePath(); c.fill();
  c.strokeStyle = '#2f6f8f'; c.lineWidth = 1.6; c.stroke();
  c.restore();
  c.restore();
  text(c, 'M — world map', x + w - 8, y + h - 12, 11.5, 'rgba(255,255,255,0.9)', 'right', '700');
}

function drawDialogue(c, state, view) {
  const { npc, line } = state.dialogue;
  const w = Math.min(760, view.w - 60), h = 132, x = view.w / 2 - w / 2, y = view.h - h - 34;
  panel(c, x, y, w, h, 0.92);
  const pg = c.createRadialGradient(x + 56, y + 58, 6, x + 56, y + 58, 46);
  pg.addColorStop(0, '#ffe9b8'); pg.addColorStop(1, '#d99a4e');
  circle(c, x + 56, y + 62, 40, pg);
  c.save(); c.beginPath(); c.arc(x + 56, y + 62, 38, 0, TAU); c.clip();
  drawPerson(c, x + 56, y + 112, { colour: npc.colour, hat: npc.hat, dir: 0.3, t: state.time });
  c.restore();
  text(c, npc.name, x + 116, y + 32, 19, '#ffd94d');
  wrapText(c, npc.lines[line], x + 116, y + 60, w - 146, 17, '#ffffff', 3);
  text(c, line < npc.lines.length - 1 ? 'E / click ▸' : 'E / click ✕', x + w - 22, y + h - 20, 14, '#bcd2e8', 'right', '800');
}

function drawTouch(c, state, view) {
  const joy = state.joy;
  c.globalAlpha = 0.5;
  circle(c, 92, view.h - 104, 56, 'rgba(20,30,50,0.8)');
  c.strokeStyle = 'rgba(255,255,255,0.6)'; c.lineWidth = 2;
  c.beginPath(); c.arc(92, view.h - 104, 56, 0, TAU); c.stroke();
  circle(c, 92 + (joy?.dx || 0) * 34, view.h - 104 + (joy?.dy || 0) * 34, 25, 'rgba(255,255,255,0.85)');
  const buttons = [['⚔', view.w - 76, view.h - 92], ['✦', view.w - 158, view.h - 72], ['E', view.w - 84, view.h - 182], ['F', view.w - 166, view.h - 158]];
  for (const [label, x, y] of buttons) {
    circle(c, x, y, 34, 'rgba(20,30,50,0.8)');
    c.strokeStyle = 'rgba(255,217,120,0.7)'; c.beginPath(); c.arc(x, y, 34, 0, TAU); c.stroke();
    text(c, label, x, y + 1, 22, '#ffffff', 'center', '900');
  }
  c.globalAlpha = 1;
}

// ---------------------------------------------------------------- screens ---
export function drawTitle(c, state, view) {
  // The live village at golden hour is the backdrop; a gradient scrim carries the type.
  const grad = c.createLinearGradient(0, 0, 0, view.h);
  grad.addColorStop(0, 'rgba(10,16,40,0.42)');
  grad.addColorStop(0.45, 'rgba(10,16,40,0.10)');
  grad.addColorStop(1, 'rgba(8,12,30,0.78)');
  c.fillStyle = grad; c.fillRect(0, 0, view.w, view.h);
  const cx = view.w / 2, top = view.h * 0.13;
  // Sun Crystal emblem.
  const bob = Math.sin(state.time * 1.8) * 6;
  const glow = c.createRadialGradient(cx, top + bob, 6, cx, top + bob, 120);
  glow.addColorStop(0, 'rgba(255,220,120,0.85)'); glow.addColorStop(1, 'rgba(255,180,60,0)');
  circle(c, cx, top + bob, 120, glow);
  c.fillStyle = '#ffd94d';
  c.beginPath(); c.moveTo(cx, top - 52 + bob); c.lineTo(cx + 30, top + bob); c.lineTo(cx, top + 52 + bob); c.lineTo(cx - 30, top + bob); c.closePath(); c.fill();
  c.fillStyle = 'rgba(255,255,255,0.8)';
  c.beginPath(); c.moveTo(cx, top - 52 + bob); c.lineTo(cx + 13, top + bob); c.lineTo(cx, top + 26 + bob); c.lineTo(cx - 10, top + bob); c.closePath(); c.fill();
  for (let i = 0; i < 8; i++) {
    const a = state.time * 0.7 + i * 0.785;
    circle(c, cx + Math.cos(a) * 86, top + bob + Math.sin(a) * 40, 3.4, 'rgba(255,240,170,0.95)');
  }
  const titleSize = Math.min(118, view.w * 0.14);
  c.font = `900 ${titleSize}px ${SERIF}`; c.textAlign = 'center'; c.textBaseline = 'middle';
  c.fillStyle = 'rgba(60,35,0,0.65)'; c.fillText('A U R E L I A', cx + 4, top + 118 + 4);
  const tg = c.createLinearGradient(0, top + 66, 0, top + 172);
  tg.addColorStop(0, '#fff6d8'); tg.addColorStop(0.55, '#ffd94d'); tg.addColorStop(1, '#e89a3d');
  c.fillStyle = tg; c.fillText('A U R E L I A', cx, top + 118);
  text(c, '—  A N   O P E N - W O R L D   A D V E N T U R E  —', cx, top + 118 + titleSize * 0.62, Math.min(21, view.w * 0.026), '#eaf3ff', 'center', '800');
  text(c, 'Cross five biomes on foot or horseback · Take quests · Slay the Stone Golem · Restore the Sun Crystal',
    cx, top + 118 + titleSize * 0.62 + 34, Math.min(17, view.w * 0.021), 'rgba(230,242,255,0.92)', 'center', '600');

  const items = state.hasSave ? ['▶  Continue Adventure', '✦  New Adventure', '☰  How to Play'] : ['▶  Begin Adventure', '☰  How to Play'];
  const menuY = view.h * 0.70;
  items.forEach((label, i) => {
    const y = menuY + i * 58, selected = state.menuIndex === i;
    if (selected) {
      panel(c, cx - 190, y - 24, 380, 48, 0.85);
      text(c, '◆', cx - 158, y + 1, 17, '#ffd94d', 'center', '900');
    }
    text(c, label, cx, y + 1, 23, selected ? '#ffeec2' : 'rgba(255,255,255,0.88)', 'center', '800');
  });
  text(c, 'WASD / arrows move · Mouse or J sword · K magic bolt · E talk · F ride horse · M map',
    cx, view.h - 34, 14.5, 'rgba(255,255,255,0.85)', 'center', '600');
  if (state.showHelp) drawHelp(c, view);
}

function drawHelp(c, view) {
  const w = Math.min(680, view.w - 50), h = 430, x = view.w / 2 - w / 2, y = view.h / 2 - h / 2;
  panel(c, x, y, w, h, 0.96);
  text(c, 'HOW TO PLAY', view.w / 2, y + 42, 27, '#ffd94d', 'center', '900', SERIF);
  const rows = [
    ['Move', 'WASD / arrow keys / touch joystick'],
    ['Sword', 'Left mouse click or J — aim with the mouse'],
    ['Magic bolt', 'K or right click (costs mana)'],
    ['Dash', 'SHIFT — brief burst, dodges bites'],
    ['Talk / open', 'E near villagers, chests and the altar'],
    ['Horse', 'F near Biscuit at the stable to mount / dismount'],
    ['Potion', 'Q drinks a potion (+45 HP)'],
    ['Map / pause', 'M world map · P or Esc pause'],
    ['Goal', 'Follow the golden trail through 7 quests, defeat the'],
    ['', 'Stone Golem at the Sun Ruins and restore the crystal.'],
    ['Save', 'Progress auto-saves in your browser (localStorage).'],
  ];
  rows.forEach(([k, v], i) => {
    text(c, k, x + 46, y + 92 + i * 29, 16.5, '#ffeec2', 'left', '800');
    text(c, v, x + 176, y + 92 + i * 29, 16.5, '#ffffff', 'left', '600');
  });
  text(c, 'Click or press any key to close', view.w / 2, y + h - 28, 14, '#bcd2e8', 'center', '700');
}

export function drawMapOverlay(c, state, view) {
  c.fillStyle = 'rgba(8,12,26,0.82)'; c.fillRect(0, 0, view.w, view.h);
  const w = Math.min(view.w - 90, (view.h - 170) * (WORLD_W / WORLD_H));
  const h = w * (WORLD_H / WORLD_W), x = view.w / 2 - w / 2, y = (view.h - h) / 2 + 18;
  text(c, '✦  THE REALM OF AURELIA  ✦', view.w / 2, y - 42, 30, '#ffd94d', 'center', '900', SERIF);
  panel(c, x - 10, y - 10, w + 20, h + 20, 0.9);
  c.save(); rr(c, x, y, w, h, 12); c.clip();
  c.drawImage(state.terrain, 0, 0, state.terrain.width, state.terrain.height, x, y, w, h);
  const sx = w / WORLD_W, sy = h / WORLD_H;
  // Biome captions.
  const captions = [['FROSTPEAKS', 60, 5.5], ['WHISPERING FOREST', 47, 14],
    ['EMBER PLAINS', 34, 66], ['SUNSCORCH DESERT', 84, 66], ['THE WESTERN SEA', 9.5, 50]];
  for (const [label, tx, ty] of captions)
    text(c, label, x + tx * TILE * sx, y + ty * TILE * sy, 14, 'rgba(255,255,255,0.78)', 'center', '900');
  if (state.objective?.target) {
    c.strokeStyle = 'rgba(255,217,77,0.95)'; c.lineWidth = 3; c.setLineDash([9, 7]);
    c.lineDashOffset = -state.time * 34;
    c.beginPath();
    c.moveTo(x + state.player.x * sx, y + state.player.y * sy);
    c.lineTo(x + state.objective.target.x * sx, y + state.objective.target.y * sy);
    c.stroke(); c.setLineDash([]);
    const txp = x + state.objective.target.x * sx, typ = y + state.objective.target.y * sy;
    circle(c, txp, typ, 15 + Math.sin(state.time * 5) * 3, 'rgba(255,217,77,0.4)');
    text(c, '!', txp, typ + 1, 22, '#ffd94d', 'center', '900');
  }
  for (const lm of LANDMARKS) {
    const pos = tileCenter(lm.tx, lm.ty);
    const lx = x + pos.x * sx, ly = y + pos.y * sy;
    circle(c, lx, ly, 13, 'rgba(13,20,34,0.85)');
    c.strokeStyle = '#ffd94d'; c.lineWidth = 2; c.beginPath(); c.arc(lx, ly, 13, 0, TAU); c.stroke();
    text(c, lm.icon, lx, ly + 1, 15, '#ffeec2', 'center', '900');
    text(c, lm.name, lx, ly + 27, 14.5, '#ffffff', 'center', '800');
  }
  const px = x + state.player.x * sx, py = y + state.player.y * sy;
  c.save(); c.translate(px, py); c.rotate(state.player.dir);
  c.fillStyle = '#ffffff';
  c.beginPath(); c.moveTo(15, 0); c.lineTo(-10, -10); c.lineTo(-5, 0); c.lineTo(-10, 10); c.closePath(); c.fill();
  c.strokeStyle = '#2f6f8f'; c.lineWidth = 2.4; c.stroke();
  c.restore();
  text(c, 'YOU', px, py - 24, 13, '#ffffff', 'center', '900');
  c.restore();
  text(c, 'M / Esc / click to return to the adventure', view.w / 2, y + h + 44, 15, '#bcd2e8', 'center', '700');
}

export function drawPause(c, state, view) {
  c.fillStyle = 'rgba(8,12,26,0.66)'; c.fillRect(0, 0, view.w, view.h);
  const w = 430, h = 360, x = view.w / 2 - w / 2, y = view.h / 2 - h / 2;
  panel(c, x, y, w, h, 0.96);
  text(c, 'PAUSED', view.w / 2, y + 52, 36, '#ffd94d', 'center', '900', SERIF);
  const p = state.player;
  const stats = [
    ['Level', p.level], ['Gold', p.gold], ['Gems', p.gems], ['Monsters slain', state.kills],
    ['Chests opened', `${state.chestsOpened} / ${state.world.chests.length}`],
    ['Quests done', `${Math.min(state.questIndex, 7)} / 7`],
    ['Time played', formatTime(state.playSeconds)],
  ];
  stats.forEach(([k, v], i) => {
    text(c, k, x + 56, y + 108 + i * 30, 16.5, '#bcd2e8', 'left', '700');
    text(c, String(v), x + w - 56, y + 108 + i * 30, 16.5, '#ffffff', 'right', '800');
  });
  text(c, 'P / Esc resume · M map · progress auto-saved', view.w / 2, y + h - 30, 14, '#bcd2e8', 'center', '700');
}

export function formatTime(seconds) {
  const m = Math.floor(seconds / 60), s = Math.floor(seconds % 60);
  return `${m}:${String(s).padStart(2, '0')}`;
}

export function drawEnd(c, state, view) {
  const win = state.screen === 'win';
  c.fillStyle = win ? 'rgba(30,24,8,0.55)' : 'rgba(26,8,12,0.68)';
  c.fillRect(0, 0, view.w, view.h);
  const w = Math.min(620, view.w - 50), h = 440, x = view.w / 2 - w / 2, y = view.h / 2 - h / 2;
  panel(c, x, y, w, h, 0.96);
  if (win) {
    const bob = Math.sin(state.time * 2) * 5;
    const glow = c.createRadialGradient(view.w / 2, y + 84 + bob, 6, view.w / 2, y + 84 + bob, 110);
    glow.addColorStop(0, 'rgba(255,220,120,0.9)'); glow.addColorStop(1, 'rgba(255,180,60,0)');
    circle(c, view.w / 2, y + 84 + bob, 110, glow);
    c.fillStyle = '#ffd94d';
    c.beginPath(); c.moveTo(view.w / 2, y + 36 + bob); c.lineTo(view.w / 2 + 27, y + 84 + bob);
    c.lineTo(view.w / 2, y + 132 + bob); c.lineTo(view.w / 2 - 27, y + 84 + bob); c.closePath(); c.fill();
  }
  text(c, win ? '☀ THE SUN CRYSTAL SHINES AGAIN ☀' : 'THE HERO FALLS…',
    view.w / 2, y + (win ? 176 : 84), win ? 27 : 38, win ? '#ffd94d' : '#ff8a7a', 'center', '900', SERIF);
  wrapText(c, win
    ? 'You crossed desert, frost and forest, felled the Stone Golem and set the shard back into the crown of Aurelia Castle. Monsters flee the light, the village feasts, and Biscuit gets an extra carrot.'
    : 'The wilds of Aurelia are unforgiving — but Ember Village will always take you in. Rest, drink a potion, and try the road again.',
    x + 52, y + (win ? 216 : 140), w - 104, 17, '#eaf3ff', 4);
  const p = state.player;
  const stats = [['Level reached', p.level], ['Gold', p.gold], ['Gems', p.gems],
    ['Monsters slain', state.kills], ['Time', formatTime(state.playSeconds)]];
  stats.forEach(([k, v], i) => {
    const sx = x + 70 + (i % 3) * ((w - 140) / 2), sy = y + h - 128 + Math.floor(i / 3) * 52;
    text(c, String(v), sx, sy, 26, '#ffeec2', 'center', '900');
    text(c, k, sx, sy + 26, 13, '#bcd2e8', 'center', '700');
  });
  text(c, win ? 'Enter / click — keep exploring the open world' : 'Enter / click — wake up in Ember Village',
    view.w / 2, y + h - 30, 15.5, '#ffffff', 'center', '800');
}
