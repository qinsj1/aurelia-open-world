// AURELIA — a complete open-world action RPG in plain canvas JavaScript.
// Explore a 4800x3600 realm of five biomes on foot or horseback, take a 7-quest
// story chain from villagers, fight six monster kinds (including a boss), loot
// chests, level up, and restore the Sun Crystal. Day/night, weather, minimap,
// world map, dialogue, touch controls and localStorage saving included.
import { createWorld, isBlocked, decorBlocked, tileCenter, landmark, TILE, WORLD_W, WORLD_H, B } from './world.js';
import { createTerrainCanvas, drawScene, drawHUD, drawTitle, drawMapOverlay, drawPause, drawEnd } from './render.js';
import { applyShot } from './shots.js';
import { clamp, dist, TAU } from './random.js';

const canvas = document.getElementById('game');
const ctx = canvas.getContext('2d');
const statusEl = document.getElementById('status');
const params = new URLSearchParams(location.search);
const seed = Number(params.get('seed')) || 1;
const SAVE_KEY = 'aurelia-save-v1';

const view = { w: innerWidth, h: innerHeight };
function resize() {
  const dpr = Math.min(devicePixelRatio || 1, 2);
  view.w = innerWidth; view.h = innerHeight;
  canvas.width = Math.round(view.w * dpr); canvas.height = Math.round(view.h * dpr);
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
}
addEventListener('resize', resize); resize();

// ------------------------------------------------------------- quest chain --
const QUESTS = [
  { title: 'A Village in Shadow', desc: 'Speak with Elder Maren in Ember Village.', npc: 'elder' },
  { title: 'Moon-Herb Remedy', desc: 'Gather 5 moon-herbs in the Herb Meadow (south-east).', at: 'meadow', need: 'herbs', count: 5 },
  { title: 'Trouble in the Grove', desc: 'Defeat 6 monsters around the Whispering Grove.', at: 'grove', need: 'kills', count: 6 },
  { title: 'The Lighthouse Keeper', desc: 'Cross to the Tide Lighthouse and speak with Keeper Odile.', npc: 'keeper' },
  { title: 'Guardian of the Shard', desc: 'Defeat the Stone Golem at the Sun Ruins (far south-east).', at: 'ruins', need: 'boss' },
  { title: 'Claim the Sun Shard', desc: 'Take the Sun Shard from the ruins altar (E).', at: 'ruins', need: 'shard' },
  { title: 'Restore the Crystal', desc: 'Carry the shard to Aurelia Castle in the north-east.', at: 'castle', need: 'castle' },
];

function freshPlayer() {
  const start = tileCenter(28, 46.5);
  return { x: start.x, y: start.y, vx: 0, vy: 0, dir: -Math.PI / 2, walk: 0, moving: false,
    hp: 100, maxHp: 100, mp: 60, maxMp: 60, level: 1, xp: 0, xpNext: 60,
    gold: 12, gems: 0, herbs: 0, potions: 2, mounted: false,
    swingT: -1, swingCd: 0, boltCd: 0, dashT: 0, dashCd: 0, hurt: 0, invuln: 0 };
}

const state = {
  world: createWorld(seed), terrain: null, player: freshPlayer(),
  camera: { x: 0, y: 0 }, screen: 'title', menuIndex: 0, showHelp: false,
  hasSave: !!localStorage.getItem(SAVE_KEY),
  time: 0, dayT: 0.38, weather: 'clear', playSeconds: 0,
  questIndex: 0, questKills: 0, objective: null, questNpcId: null,
  kills: 0, chestsOpened: 0, shardClaimed: false, crystalRestored: false,
  particles: [], floats: [], projectiles: [], dialogue: null,
  prompt: null, toast: '', toastT: 0, regionName: 'Ember Village',
  touch: false, joy: null, frozen: false, camX: 0, camY: 0,
};
state.terrain = createTerrainCanvas(state.world);
state.camera.x = state.player.x; state.camera.y = state.player.y;

state.setObjective = function setObjective() {
  const q = QUESTS[state.questIndex];
  if (!q) { state.objective = null; state.questNpcId = null; return; }
  let target = null;
  if (q.npc) {
    const npc = state.world.npcs.find((n) => n.id === q.npc);
    target = { x: npc.x, y: npc.y }; state.questNpcId = q.npc;
  } else {
    const lm = landmark(q.at); target = tileCenter(lm.tx, lm.ty); state.questNpcId = null;
    if (q.need === 'boss') {
      const golem = state.world.enemies.find((e) => e.boss);
      if (golem && !golem.dead) target = { x: golem.x, y: golem.y };
    }
  }
  let desc = q.desc;
  if (q.need === 'herbs') desc += `  (${Math.min(state.player.herbs, q.count)}/${q.count})`;
  if (q.need === 'kills') desc += `  (${Math.min(state.questKills, q.count)}/${q.count})`;
  state.objective = { title: q.title, desc, target };
  statusEl.textContent = `Quest: ${q.title}. ${desc}`;
};
state.setObjective();

function toast(str) { state.toast = str; state.toastT = 3.2; }
function burst(x, y, colour, n = 14, speed = 150) {
  for (let i = 0; i < n; i++) {
    const a = Math.random() * TAU, v = speed * (0.3 + Math.random() * 0.9);
    state.particles.push({ x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v - 40,
      r: 2 + Math.random() * 3.6, colour, life: 0.55 + Math.random() * 0.4, maxLife: 0.9 });
  }
}
function floatText(x, y, str, colour = '#ffffff', size = 19) {
  state.floats.push({ x, y, str, colour, size, life: 1.05 });
}

// ------------------------------------------------------------------- save ---
function save() {
  if (state.frozen) return;
  const p = state.player;
  localStorage.setItem(SAVE_KEY, JSON.stringify({
    x: p.x, y: p.y, hp: p.hp, maxHp: p.maxHp, mp: p.mp, maxMp: p.maxMp, level: p.level,
    xp: p.xp, xpNext: p.xpNext, gold: p.gold, gems: p.gems, herbs: p.herbs, potions: p.potions,
    questIndex: state.questIndex, questKills: state.questKills, kills: state.kills,
    chestsOpened: state.chestsOpened, shardClaimed: state.shardClaimed,
    crystalRestored: state.crystalRestored, playSeconds: state.playSeconds,
    chests: state.world.chests.map((ch) => ch.opened),
    golemDead: state.world.enemies.find((e) => e.boss)?.dead || false,
  }));
  state.hasSave = true;
}
function load() {
  try {
    const s = JSON.parse(localStorage.getItem(SAVE_KEY));
    if (!s) return false;
    Object.assign(state.player, { x: s.x, y: s.y, hp: s.hp, maxHp: s.maxHp, mp: s.mp, maxMp: s.maxMp,
      level: s.level, xp: s.xp, xpNext: s.xpNext, gold: s.gold, gems: s.gems, herbs: s.herbs, potions: s.potions });
    state.questIndex = s.questIndex; state.questKills = s.questKills || 0; state.kills = s.kills || 0;
    state.chestsOpened = s.chestsOpened || 0; state.shardClaimed = !!s.shardClaimed;
    state.crystalRestored = !!s.crystalRestored; state.playSeconds = s.playSeconds || 0;
    s.chests?.forEach((opened, i) => { if (state.world.chests[i]) state.world.chests[i].opened = opened; });
    if (s.golemDead) { const g = state.world.enemies.find((e) => e.boss); if (g) g.dead = true; }
    state.camera.x = state.player.x; state.camera.y = state.player.y;
    state.setObjective();
    return true;
  } catch { return false; }
}

// ------------------------------------------------------------------ input ---
const keys = new Set();
const mouse = { x: view.w / 2, y: view.h / 2, down: false };
addEventListener('keydown', (e) => {
  const k = e.key.toLowerCase();
  if (['arrowup', 'arrowdown', 'arrowleft', 'arrowright', ' '].includes(k)) e.preventDefault();
  if (state.showHelp) { state.showHelp = false; return; }
  keys.add(k);
  handleKey(k);
});
addEventListener('keyup', (e) => keys.delete(e.key.toLowerCase()));
canvas.addEventListener('mousemove', (e) => { mouse.x = e.clientX; mouse.y = e.clientY; });
canvas.addEventListener('mousedown', (e) => {
  if (state.showHelp) { state.showHelp = false; return; }
  if (e.button === 2) { castBolt(); return; }
  mouse.down = true;
  handleClick(e.clientX, e.clientY);
});
addEventListener('mouseup', () => { mouse.down = false; });
canvas.addEventListener('contextmenu', (e) => e.preventDefault());

// Touch: left-half virtual joystick, right-side action buttons (drawn in render.js).
let joyTouch = null;
canvas.addEventListener('touchstart', (e) => {
  state.touch = true;
  for (const t of e.changedTouches) {
    if (state.screen !== 'play') { handleClick(t.clientX, t.clientY); continue; }
    if (t.clientX < view.w * 0.45 && joyTouch === null) joyTouch = t.identifier;
    else touchButton(t.clientX, t.clientY);
  }
  e.preventDefault();
}, { passive: false });
canvas.addEventListener('touchmove', (e) => {
  for (const t of e.changedTouches) {
    if (t.identifier !== joyTouch) continue;
    let dx = (t.clientX - 92) / 52, dy = (t.clientY - (view.h - 104)) / 52;
    const len = Math.hypot(dx, dy);
    if (len > 1) { dx /= len; dy /= len; }
    state.joy = { dx, dy };
  }
  e.preventDefault();
}, { passive: false });
const endTouch = (e) => {
  for (const t of e.changedTouches)
    if (t.identifier === joyTouch) { joyTouch = null; state.joy = null; }
};
canvas.addEventListener('touchend', endTouch);
canvas.addEventListener('touchcancel', endTouch);
function touchButton(x, y) {
  const near = (bx, by) => dist(x, y, bx, by) < 52;
  if (near(view.w - 76, view.h - 92)) swingSword();
  else if (near(view.w - 158, view.h - 72)) castBolt();
  else if (near(view.w - 84, view.h - 182)) interact();
  else if (near(view.w - 166, view.h - 158)) toggleHorse();
}

function menuItems() {
  return state.hasSave ? ['continue', 'new', 'help'] : ['new', 'help'];
}
function chooseMenu(index) {
  const action = menuItems()[index];
  if (action === 'help') { state.showHelp = true; return; }
  if (action === 'new') {
    localStorage.removeItem(SAVE_KEY);
    state.world = createWorld(seed); state.terrain = createTerrainCanvas(state.world);
    state.player = freshPlayer(); state.questIndex = 0; state.questKills = 0;
    state.kills = 0; state.chestsOpened = 0; state.shardClaimed = false;
    state.crystalRestored = false; state.playSeconds = 0; state.dayT = 0.38;
    state.camera.x = state.player.x; state.camera.y = state.player.y;
    state.setObjective();
    toast('✦ Welcome to Ember Village — speak with Elder Maren');
  } else if (action === 'continue') {
    load(); toast('✦ Adventure resumed');
  }
  state.screen = 'play';
}
function handleClick(x, y) {
  if (state.screen === 'title') {
    const items = menuItems(), menuY = view.h * 0.70;
    for (let i = 0; i < items.length; i++)
      if (Math.abs(y - (menuY + i * 58)) < 27 && Math.abs(x - view.w / 2) < 210) { chooseMenu(i); return; }
    return;
  }
  if (state.screen === 'map') { state.screen = 'play'; return; }
  if (state.screen === 'win') { state.screen = 'play'; toast('✦ Free roam — Aurelia is yours to explore'); return; }
  if (state.screen === 'over') { respawn(); return; }
  if (state.dialogue) { advanceDialogue(); return; }
  if (state.screen === 'play') swingSword();
}
function handleKey(k) {
  if (state.screen === 'title') {
    const items = menuItems();
    if (k === 'arrowup' || k === 'w') state.menuIndex = (state.menuIndex + items.length - 1) % items.length;
    if (k === 'arrowdown' || k === 's') state.menuIndex = (state.menuIndex + 1) % items.length;
    if (k === 'enter' || k === ' ') chooseMenu(state.menuIndex);
    return;
  }
  if (k === 'm') { state.screen = state.screen === 'map' ? 'play' : state.screen === 'play' || state.screen === 'pause' ? 'map' : state.screen; return; }
  if (k === 'p' || k === 'escape') {
    if (state.screen === 'play') state.screen = 'pause';
    else if (state.screen === 'pause' || state.screen === 'map') state.screen = 'play';
    return;
  }
  if (state.screen === 'win' && (k === 'enter' || k === ' ')) { state.screen = 'play'; return; }
  if (state.screen === 'over' && (k === 'enter' || k === ' ')) { respawn(); return; }
  if (state.screen !== 'play') return;
  if (k === 'j') swingSword();
  else if (k === 'k') castBolt();
  else if (k === 'e') interact();
  else if (k === 'f') toggleHorse();
  else if (k === 'q') drinkPotion();
}
function respawn() {
  const p = state.player, start = tileCenter(28, 46.5);
  p.x = start.x; p.y = start.y; p.hp = p.maxHp; p.mp = p.maxMp; p.mounted = false; p.hurt = 0;
  state.camera.x = p.x; state.camera.y = p.y;
  state.screen = 'play';
  toast('✦ You wake in Ember Village, patched up and ready');
  save();
}

// ----------------------------------------------------------------- combat ---
function aimDir() {
  const p = state.player;
  if (state.touch) return p.dir;
  return Math.atan2(mouse.y + state.camY - p.y, mouse.x + state.camX - p.x);
}
function swingSword() {
  const p = state.player;
  if (state.screen !== 'play' || state.dialogue || p.swingCd > 0) return;
  p.dir = aimDir(); p.swingT = 0.24; p.swingCd = 0.38;
  const dmg = 15 + p.level * 3.2;
  for (const e of state.world.enemies) {
    if (e.dead) continue;
    const d = dist(p.x, p.y, e.x, e.y);
    if (d > 104 + e.r) continue;
    let diff = Math.abs(Math.atan2(e.y - p.y, e.x - p.x) - p.dir) % TAU;
    if (diff > Math.PI) diff = TAU - diff;
    if (diff < 1.25 || d < 52) damageEnemy(e, dmg * (0.9 + Math.random() * 0.25), p.dir);
  }
}
function castBolt() {
  const p = state.player;
  if (state.screen !== 'play' || state.dialogue || p.boltCd > 0) return;
  if (p.mp < 12) { toast('Not enough mana for a bolt'); return; }
  p.mp -= 12; p.boltCd = 0.42; p.dir = aimDir();
  state.projectiles.push({ x: p.x + Math.cos(p.dir) * 26, y: p.y - 34 + Math.sin(p.dir) * 26,
    vx: Math.cos(p.dir) * 640, vy: Math.sin(p.dir) * 640, life: 0.85 });
  burst(p.x + Math.cos(p.dir) * 30, p.y - 34, '#8fe3ff', 6, 90);
}
function damageEnemy(e, dmg, fromDir) {
  e.hp -= dmg; e.hurt = 0.22; e.state = 'chase';
  e.x += Math.cos(fromDir) * (e.boss ? 4 : 16);
  e.y += Math.sin(fromDir) * (e.boss ? 4 : 16);
  floatText(e.x, e.y - e.r - 66, `-${Math.round(dmg)}`, '#ffe27a', e.boss ? 27 : 21);
  burst(e.x, e.y - 24, e.type === 'slime' ? '#a8e6a1' : '#ffd9a0', 10, 170);
  if (e.hp <= 0 && !e.dead) killEnemy(e);
}
function killEnemy(e) {
  e.dead = true; state.kills++;
  const p = state.player;
  burst(e.x, e.y - 20, '#ffffff', 22, 220);
  burst(e.x, e.y - 20, '#ffd94d', 14, 160);
  p.gold += e.gold;
  floatText(e.x, e.y - 84, `+${e.gold} gold`, '#ffd94d', 18);
  gainXp(e.xp, e.x, e.y - 104);
  if (Math.random() < 0.3)
    state.world.items.push({ kind: Math.random() < 0.5 ? 'heart' : 'coin', x: e.x + 14, y: e.y + 8, taken: false, bob: Math.random() * 6 });
  const q = QUESTS[state.questIndex];
  if (q?.need === 'kills') { state.questKills++; checkQuest(); }
  if (e.boss) {
    toast('☀ The Stone Golem crumbles! Claim the Sun Shard');
    checkQuest();
  }
  save();
}
function gainXp(amount, x, y) {
  const p = state.player;
  p.xp += amount;
  floatText(x, y, `+${amount} XP`, '#c9a8ff', 17);
  while (p.xp >= p.xpNext) {
    p.xp -= p.xpNext; p.level++; p.xpNext = Math.round(60 * Math.pow(p.level, 1.35));
    p.maxHp += 12; p.maxMp += 6; p.hp = p.maxHp; p.mp = p.maxMp;
    toast(`✦ Level ${p.level}! Health and mana restored`);
    burst(p.x, p.y - 40, '#ffd94d', 34, 240);
  }
}
function hurtPlayer(dmg, fromDir) {
  const p = state.player;
  if (p.invuln > 0 || state.screen !== 'play') return;
  p.hp -= dmg; p.hurt = 0.5; p.invuln = 0.65;
  p.x += Math.cos(fromDir) * 20; p.y += Math.sin(fromDir) * 20;
  floatText(p.x, p.y - 92, `-${Math.round(dmg)}`, '#ff8a7a', 21);
  burst(p.x, p.y - 34, '#ff8a7a', 10, 150);
  if (p.hp <= 0) { p.hp = 0; state.screen = 'over'; save(); }
}
function drinkPotion() {
  const p = state.player;
  if (p.potions <= 0) { toast('No potions left — open chests and loot monsters'); return; }
  if (p.hp >= p.maxHp) { toast('Health is already full'); return; }
  p.potions--; p.hp = Math.min(p.maxHp, p.hp + 45);
  floatText(p.x, p.y - 92, '+45 HP', '#a8e6a1', 20);
  burst(p.x, p.y - 36, '#ff8fab', 16, 130);
}

// -------------------------------------------------------------- interact ----
function nearestInteract() {
  const p = state.player, world = state.world;
  let best = null;
  const consider = (kind, obj, x, y, label) => {
    const d = dist(p.x, p.y, x, y);
    if (d < 104 && (!best || d < best.d)) best = { kind, obj, d, label };
  };
  for (const npc of world.npcs) consider('npc', npc, npc.x, npc.y, `E — Talk to ${npc.name}`);
  for (const chest of world.chests)
    if (!chest.opened) consider('chest', chest, chest.x, chest.y, 'E — Open treasure chest');
  const altar = tileCenter(82, 50);
  if (state.questIndex === 5 && !state.shardClaimed)
    consider('altar', null, altar.x, altar.y, 'E — Claim the Sun Shard ☀');
  const horse = world.horse;
  if (!p.mounted && dist(p.x, p.y, horse.x, horse.y) < 104)
    consider('horse', null, horse.x, horse.y, 'F — Ride Biscuit the horse');
  return best;
}
function interact() {
  if (state.dialogue) { advanceDialogue(); return; }
  const hit = nearestInteract();
  if (!hit) return;
  const p = state.player;
  if (hit.kind === 'npc') {
    state.dialogue = { npc: hit.obj, line: 0 };
    p.dir = Math.atan2(hit.obj.y - p.y, hit.obj.x - p.x);
  } else if (hit.kind === 'chest') {
    hit.obj.opened = true; state.chestsOpened++;
    burst(hit.obj.x, hit.obj.y - 30, '#ffd94d', 30, 230);
    if (hit.obj.loot === 'gold') { p.gold += hit.obj.amount; toast(`✦ Chest: +${hit.obj.amount} gold`); }
    if (hit.obj.loot === 'gem') { p.gems += hit.obj.amount; toast(`✦ Chest: +${hit.obj.amount} gems`); }
    if (hit.obj.loot === 'potion') { p.potions += hit.obj.amount; toast(`✦ Chest: +${hit.obj.amount} potions (Q to drink)`); }
    gainXp(25, hit.obj.x, hit.obj.y - 80);
    save();
  } else if (hit.kind === 'altar') {
    state.shardClaimed = true;
    burst(hit.obj?.x || p.x, p.y - 70, '#ffd94d', 46, 280);
    toast('☀ You hold the Sun Shard! Carry it to Aurelia Castle');
    checkQuest(); save();
  } else if (hit.kind === 'horse') toggleHorse();
}
function advanceDialogue() {
  const d = state.dialogue;
  if (!d) return;
  if (d.line < d.npc.lines.length - 1) { d.line++; return; }
  state.dialogue = null;
  const q = QUESTS[state.questIndex];
  if (q?.npc === d.npc.id) {
    if (d.npc.id === 'elder') toast('✦ Quest updated: gather 5 moon-herbs');
    if (d.npc.id === 'keeper') toast('✦ Quest updated: face the Stone Golem');
    advanceQuest();
  }
}
function toggleHorse() {
  const p = state.player, horse = state.world.horse;
  if (p.mounted) {
    p.mounted = false;
    horse.x = p.x + 44; horse.y = p.y + 18; horse.dir = p.dir;
    toast('You dismount. Biscuit waits patiently.');
  } else if (dist(p.x, p.y, horse.x, horse.y) < 120) {
    p.mounted = true;
    toast('🐴 Riding Biscuit — gallop with WASD, F to dismount');
    burst(p.x, p.y - 20, '#d8c9a8', 10, 110);
  }
}

// ------------------------------------------------------------------ quests --
function advanceQuest() {
  state.questIndex++; state.questKills = 0;
  state.setObjective(); save();
}
function checkQuest() {
  const q = QUESTS[state.questIndex], p = state.player;
  if (!q) return;
  if (q.need === 'herbs' && p.herbs >= q.count) {
    toast('✦ Herbs gathered! Elder Maren nods approvingly — on to the grove');
    advanceQuest();
  } else if (q.need === 'kills' && state.questKills >= q.count) {
    toast('✦ The grove is safe. Seek Keeper Odile at the lighthouse');
    advanceQuest();
  } else if (q.need === 'boss' && state.world.enemies.find((e) => e.boss)?.dead) {
    advanceQuest();
  } else if (q.need === 'shard' && state.shardClaimed) {
    advanceQuest();
  }
  state.setObjective();
}

// ------------------------------------------------------------------ update --
function tryMove(entity, dx, dy, r) {
  const world = state.world;
  const nx = entity.x + dx, ny = entity.y + dy;
  if (!isBlocked(world, nx, entity.y, r) && !decorBlocked(world, nx, entity.y, r)) entity.x = nx;
  if (!isBlocked(world, entity.x, ny, r) && !decorBlocked(world, entity.x, ny, r)) entity.y = ny;
}
const BIOME_NAMES = { [B.GRASS]: 'Ember Plains', [B.MEADOW]: 'Herb Meadow', [B.FOREST]: 'Whispering Forest',
  [B.SAND]: 'Sunscorch Desert', [B.SNOW]: 'Frostpeaks', [B.WATER]: 'Mirror Lake', [B.SHALLOW]: 'The Shallows',
  [B.MOUNTAIN]: 'Frostpeaks', [B.ROCK]: 'Stonefall Hills', [B.PATH]: 'The Old Road', [B.PLAZA]: 'Ember Village' };

let saveTimer = 0;
function update(dt) {
  state.time += dt;
  if (state.toastT > 0) state.toastT -= dt;
  const p = state.player, world = state.world;
  if (state.screen === 'title') {
    // Slow cinematic pan around the village behind the title.
    const c = tileCenter(28, 45);
    state.camera.x = c.x + Math.sin(state.time * 0.07) * 330;
    state.camera.y = c.y + Math.cos(state.time * 0.05) * 190;
    p.x = c.x - 60; p.y = c.y + 130; p.dir = -0.4;
    return;
  }
  if (state.screen !== 'play') return;
  state.playSeconds += dt;
  state.dayT = (state.dayT + dt / 300) % 1; // a full day every 5 minutes
  state.weather = (Math.floor(state.playSeconds / 75) % 4 === 3) ? 'rain' : 'clear';
  saveTimer += dt;
  if (saveTimer > 6) { saveTimer = 0; save(); }

  // Movement (keyboard or joystick), dash, horse speed.
  let mx = 0, my = 0;
  if (!state.dialogue) {
    if (keys.has('a') || keys.has('arrowleft')) mx -= 1;
    if (keys.has('d') || keys.has('arrowright')) mx += 1;
    if (keys.has('w') || keys.has('arrowup')) my -= 1;
    if (keys.has('s') || keys.has('arrowdown')) my += 1;
    if (state.joy && (Math.abs(state.joy.dx) > 0.14 || Math.abs(state.joy.dy) > 0.14)) { mx = state.joy.dx; my = state.joy.dy; }
  }
  const len = Math.hypot(mx, my);
  p.moving = len > 0.05;
  p.swingCd = Math.max(0, p.swingCd - dt); p.boltCd = Math.max(0, p.boltCd - dt);
  p.dashCd = Math.max(0, p.dashCd - dt); p.invuln = Math.max(0, p.invuln - dt);
  p.hurt = Math.max(0, p.hurt - dt);
  if (p.swingT >= 0) p.swingT -= dt;
  if ((keys.has('shift')) && p.dashCd <= 0 && p.moving) { p.dashT = 0.18; p.dashCd = 1.05; burst(p.x, p.y - 16, '#bfe9ff', 10, 120); }
  p.dashT = Math.max(0, p.dashT - dt);
  if (p.moving) {
    const speed = (p.mounted ? 438 : 238) * (p.dashT > 0 ? 2.25 : 1);
    const vx = (mx / (len || 1)) * speed * Math.min(1, len), vy = (my / (len || 1)) * speed * Math.min(1, len);
    p.dir = Math.atan2(vy, vx);
    p.walk += dt * (p.mounted ? 13 : 11) * (p.dashT > 0 ? 1.6 : 1);
    tryMove(p, vx * dt, vy * dt, p.mounted ? 24 : 16);
    if (p.mounted && Math.random() < 0.35)
      state.particles.push({ x: p.x - Math.cos(p.dir) * 34, y: p.y + 8, vx: -vx * 0.14, vy: -24,
        r: 3.4, colour: 'rgba(216,201,168,0.8)', life: 0.5, maxLife: 0.5 });
  }
  p.mp = Math.min(p.maxMp, p.mp + dt * 5.2);
  if (p.mounted) { world.horse.x = p.x; world.horse.y = p.y; world.horse.dir = p.dir; world.horse.moving = p.moving; world.horse.legPhase = p.walk * 1.7; }
  else world.horse.moving = false;

  // Camera follows with look-ahead.
  state.camera.x += (p.x + Math.cos(p.dir) * 44 - state.camera.x) * Math.min(1, dt * 5);
  state.camera.y += (p.y + Math.sin(p.dir) * 30 - state.camera.y) * Math.min(1, dt * 5);

  // Region label.
  let region = BIOME_NAMES[world.biome(Math.floor(p.x / TILE), Math.floor(p.y / TILE))] || 'Aurelia';
  for (const id of ['village', 'grove', 'lighthouse', 'ruins', 'shrine', 'castle', 'meadow', 'lake']) {
    const lm = landmark(id), pos = tileCenter(lm.tx, lm.ty);
    if (dist(p.x, p.y, pos.x, pos.y) < 430) { region = lm.name; break; }
  }
  state.regionName = region;

  // Castle arrival completes the story.
  const q = QUESTS[state.questIndex];
  if (q?.need === 'castle') {
    const castle = tileCenter(89, 17);
    if (dist(p.x, p.y, castle.x, castle.y) < 210) {
      state.crystalRestored = true; state.questIndex = QUESTS.length;
      state.setObjective(); state.screen = 'win';
      burst(castle.x, castle.y - 240, '#ffd94d', 70, 340);
      save();
    }
  }
  if (q?.need === 'herbs') checkQuest();

  // Pickups.
  for (const item of world.items) {
    if (item.taken || dist(p.x, p.y, item.x, item.y) > 38) continue;
    item.taken = true;
    if (item.kind === 'coin') { p.gold += 5; floatText(item.x, item.y - 26, '+5 gold', '#ffd94d', 16); }
    if (item.kind === 'gem') { p.gems += 1; floatText(item.x, item.y - 26, '+1 gem', '#7fd8ff', 16); }
    if (item.kind === 'herb') { p.herbs += 1; floatText(item.x, item.y - 26, '✿ moon-herb', '#a8e6a1', 16); checkQuest(); }
    if (item.kind === 'heart') { p.hp = Math.min(p.maxHp, p.hp + 26); floatText(item.x, item.y - 26, '+26 HP', '#ff8fab', 16); }
    if (item.kind === 'potion') { p.potions += 1; floatText(item.x, item.y - 26, '+1 potion', '#ff8fab', 16); }
    burst(item.x, item.y - 8, '#fff3b0', 8, 110);
  }

  // Projectiles.
  for (const pr of state.projectiles) {
    pr.x += pr.vx * dt; pr.y += pr.vy * dt; pr.life -= dt;
    if (Math.random() < 0.7)
      state.particles.push({ x: pr.x, y: pr.y, vx: 0, vy: 0, r: 3, colour: 'rgba(140,220,255,0.8)', life: 0.3, maxLife: 0.3 });
    for (const e of world.enemies) {
      if (e.dead || pr.life <= 0) continue;
      if (dist(pr.x, pr.y, e.x, e.y - 22) < e.r + 12) {
        damageEnemy(e, 20 + p.level * 3.6, Math.atan2(pr.vy, pr.vx));
        pr.life = 0;
      }
    }
    if (isBlocked(world, pr.x, pr.y, 4)) { burst(pr.x, pr.y, '#8fe3ff', 8, 120); pr.life = 0; }
  }
  state.projectiles = state.projectiles.filter((pr) => pr.life > 0);

  // Enemy AI: wander near home, chase inside aggro range, bite in reach.
  for (const e of world.enemies) {
    if (e.dead) continue;
    const d = dist(p.x, p.y, e.x, e.y);
    if (d > 1150) { e.state = 'wander'; continue; }
    e.hurt = Math.max(0, e.hurt - dt);
    e.attackCd = Math.max(0, e.attackCd - dt);
    e.slamT = Math.max(0, (e.slamT || 0) - dt * 1.6);
    if (d < e.aggro && !state.dialogue) e.state = 'chase';
    else if (d > e.aggro * 1.7) e.state = 'wander';
    let vx = 0, vy = 0;
    if (e.state === 'chase') {
      const a = Math.atan2(p.y - e.y, p.x - e.x);
      e.dir = a;
      if (d > e.r + 34) { vx = Math.cos(a) * e.speed; vy = Math.sin(a) * e.speed; }
      else if (e.attackCd <= 0) {
        e.attackCd = e.boss ? 1.5 : 0.95;
        if (e.boss) {
          e.slamT = 1;
          if (dist(p.x, p.y, e.x, e.y) < 150) hurtPlayer(e.dmg, a);
          burst(e.x + Math.cos(a) * 66, e.y + 16, '#d8c9a8', 26, 260);
          state.shake = 0.35;
        } else hurtPlayer(e.dmg * (0.85 + Math.random() * 0.3), a);
      }
    } else {
      e.t -= dt;
      if (e.t <= 0) { e.t = 1.6 + Math.random() * 2.6; e.dir = Math.random() * TAU; }
      const homeD = dist(e.x, e.y, e.homeX, e.homeY);
      const a = homeD > 230 ? Math.atan2(e.homeY - e.y, e.homeX - e.x) : e.dir;
      vx = Math.cos(a) * e.speed * 0.32; vy = Math.sin(a) * e.speed * 0.32;
      e.dir = a;
    }
    // Separation so packs do not stack into one sprite.
    for (const other of world.enemies) {
      if (other === e || other.dead) continue;
      const od = dist(e.x, e.y, other.x, other.y);
      if (od > 0.1 && od < e.r + other.r + 8) {
        vx += ((e.x - other.x) / od) * 60; vy += ((e.y - other.y) / od) * 60;
      }
    }
    tryMove(e, vx * dt, vy * dt, e.r * 0.8);
  }

  // Particles + floating text.
  for (const pt of state.particles) {
    pt.x += pt.vx * dt; pt.y += pt.vy * dt; pt.vy += 130 * dt; pt.life -= dt;
  }
  state.particles = state.particles.filter((pt) => pt.life > 0);
  for (const f of state.floats) { f.y -= 42 * dt; f.life -= dt; }
  state.floats = state.floats.filter((f) => f.life > 0);

  const hit = state.dialogue ? null : nearestInteract();
  state.prompt = hit ? hit.label : p.mounted ? 'F — Dismount' : null;
  state.shake = Math.max(0, (state.shake || 0) - dt);
}

// ------------------------------------------------------------------- loop ---
const shot = params.get('shot');
if (shot) applyShot(state, shot);

let last = performance.now();
function frame(now) {
  const dt = Math.min(0.05, (now - last) / 1000);
  last = now;
  if (!state.frozen) update(dt);
  ctx.save();
  if (state.shake > 0) ctx.translate((Math.random() - 0.5) * state.shake * 22, (Math.random() - 0.5) * state.shake * 22);
  drawScene(ctx, state, view);
  ctx.restore();
  if (state.screen === 'title') drawTitle(ctx, state, view);
  else if (state.screen === 'map') drawMapOverlay(ctx, state, view);
  else if (state.screen === 'pause') { drawHUD(ctx, state, view); drawPause(ctx, state, view); }
  else if (state.screen === 'win' || state.screen === 'over') { drawHUD(ctx, state, view); drawEnd(ctx, state, view); }
  else drawHUD(ctx, state, view);
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);
