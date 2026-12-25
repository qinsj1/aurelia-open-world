// The world of AURELIA: a 4800x3600 open map (100x75 tiles) with five biomes,
// a village, six landmarks joined by roads, and seeded decoration, loot and monsters.
// Everything here is data generation — rendering lives in render.js, rules in main.js.
import { makeRng, fbm, hash2, clamp, dist } from './random.js';

export const TILE = 48;
export const COLS = 100, ROWS = 75;
export const WORLD_W = COLS * TILE, WORLD_H = ROWS * TILE;

// Biome codes stored in world.grid.
export const B = { GRASS: 0, FOREST: 1, SAND: 2, SNOW: 3, WATER: 4, SHALLOW: 5, MOUNTAIN: 6, PATH: 7, PLAZA: 8, MEADOW: 9, ROCK: 10 };

// Landmarks in tile coordinates. The quest route crosses the whole map:
// village -> herb meadow -> forest grove -> lighthouse -> desert ruins -> snow shrine -> castle.
export const LANDMARKS = [
  { id: 'village',    name: 'Ember Village',   tx: 28, ty: 45, icon: '⌂' },
  { id: 'meadow',     name: 'Herb Meadow',     tx: 40, ty: 56, icon: '✿' },
  { id: 'grove',      name: 'Whispering Grove',tx: 52, ty: 22, icon: '♣' },
  { id: 'lighthouse', name: 'Tide Lighthouse', tx: 9,  ty: 11, icon: '♜' },
  { id: 'lake',       name: 'Mirror Lake',     tx: 18, ty: 24, icon: '≈' },
  { id: 'ruins',      name: 'Sun Ruins',       tx: 82, ty: 50, icon: '☀' },
  { id: 'shrine',     name: 'Frost Shrine',    tx: 70, ty: 10, icon: '❄' },
  { id: 'castle',     name: 'Aurelia Castle',  tx: 89, ty: 17, icon: '♔' },
];
export const landmark = (id) => LANDMARKS.find((l) => l.id === id);
export const tileCenter = (tx, ty) => ({ x: (tx + 0.5) * TILE, y: (ty + 0.5) * TILE });

// Roads: polylines (tile coords) the player can follow between landmarks.
const ROADS = [
  [[28, 45], [34, 50], [40, 56]],                       // village -> meadow
  [[28, 45], [36, 38], [44, 30], [52, 22]],             // village -> grove
  [[28, 45], [22, 36], [18, 27], [13, 18], [9, 11]],    // village -> lake -> lighthouse
  [[40, 56], [54, 58], [68, 55], [82, 50]],             // meadow -> ruins (south road)
  [[52, 22], [61, 16], [70, 10]],                       // grove -> shrine
  [[70, 10], [80, 13], [89, 17]],                       // shrine -> castle
  [[82, 50], [86, 34], [89, 17]],                       // ruins -> castle (east road)
];

function distToSegment(px, py, ax, ay, bx, by) {
  const dx = bx - ax, dy = by - ay;
  const len2 = dx * dx + dy * dy || 1;
  const t = clamp(((px - ax) * dx + (py - ay) * dy) / len2, 0, 1);
  return dist(px, py, ax + dx * t, ay + dy * t);
}
function roadDistance(tx, ty) {
  let best = Infinity;
  for (const road of ROADS)
    for (let i = 0; i < road.length - 1; i++)
      best = Math.min(best, distToSegment(tx, ty, road[i][0], road[i][1], road[i + 1][0], road[i + 1][1]));
  return best;
}

/** Biome for one tile: geography first (coast, lake, desert east, snow north), then noise. */
function biomeAt(tx, ty, seed) {
  const n = fbm(tx * 0.055, ty * 0.055, seed);
  const m = fbm(tx * 0.04 + 40, ty * 0.04, seed + 7);
  // Western sea + Mirror Lake (ellipse) with shallow rims.
  const lakeD = ((tx - 18) / 9.5) ** 2 + ((ty - 24) / 6.5) ** 2;
  if (tx < 3.2 + n * 3 || lakeD < 0.82) return B.WATER;
  if (tx < 4.6 + n * 3 || lakeD < 1.12) return B.SHALLOW;
  // River running south from the grove, crossed by the south road at a ford.
  const riverX = 60 + Math.sin(ty * 0.16) * 3.5;
  if (ty > 26 && Math.abs(tx - riverX) < 1.15 && Math.abs(ty - 57) > 2.2) return B.WATER;
  if (ty > 26 && Math.abs(tx - riverX) < 1.9 && Math.abs(ty - 57) > 2.2) return B.SHALLOW;
  // Mountains: a northern ridge and scattered high ground.
  if ((ty < 6.5 - n * 3 && tx > 44) || n > 0.86) return B.MOUNTAIN;
  if (n > 0.80) return B.ROCK;
  // Snow country in the north-east, desert in the south-east.
  if (ty < 16 - m * 11 + Math.sin(tx * 0.35) * 1.6 && tx > 52) return B.SNOW;
  if (tx > 72 - m * 10 && ty > 34) return B.SAND;
  if (tx > 66 - m * 8 && ty > 40) return B.SAND;
  // Forest belt through the centre-north, meadows in the south.
  if (m > 0.52 && ty < 42) return B.FOREST;
  if (ty > 50 && m > 0.42) return B.MEADOW;
  return B.GRASS;
}

const HOUSE_SPOTS = [ // village houses: tile x/y, roof colour, size in tiles
  { tx: 23, ty: 40, w: 3, h: 2.4, roof: '#b5502f', wall: '#f2dfC0' },
  { tx: 30, ty: 39, w: 3.4, h: 2.6, roof: '#7a4a8c', wall: '#efe3cc' },
  { tx: 22, ty: 47, w: 3, h: 2.4, roof: '#2f6f8f', wall: '#f6e8ce' },
  { tx: 32, ty: 47, w: 3.2, h: 2.5, roof: '#c07a2a', wall: '#f2dfC0' },
  { tx: 26, ty: 51, w: 2.8, h: 2.3, roof: '#8c3b3b', wall: '#efe0c4' },
  { tx: 35, ty: 42, w: 2.6, h: 2.2, roof: '#3f7a4d', wall: '#f6e8ce' }, // stable
];

export const NPC_DEFS = [
  { id: 'elder',  name: 'Elder Maren',  tx: 28, ty: 44, colour: '#8c5aa8', hat: 'hood',
    lines: ['The Sun Crystal shattered, and monsters crept into every corner of Aurelia.',
            'Gather 5 moon-herbs from the Herb Meadow, south-east of here. Then we will talk.'] },
  { id: 'smith',  name: 'Bram the Smith', tx: 24.5, ty: 43.5, colour: '#a8542f', hat: 'cap',
    lines: ['Fine sword arm you have. Press J or click to swing, K for a magic bolt.',
            'Dash with SHIFT. Monsters drop coins — spend them on potions with Q... well, drink with Q.'] },
  { id: 'mira',   name: 'Mira', tx: 31.5, ty: 44.5, colour: '#2f8f7a', hat: 'flower',
    lines: ['My horse Biscuit is at the stable, east side of the village. Press F to ride!',
            'He gallops twice as fast as you run. The desert road is long — take him.'] },
  { id: 'keeper', name: 'Keeper Odile', tx: 10.5, ty: 13, colour: '#31517d', hat: 'hood',
    lines: ['The lighthouse beam keeps the coast safe. You cleared the grove? Brave soul.',
            'The Sun Ruins lie far south-east. A stone golem guards the crystal shard there.'] },
  { id: 'sage',   name: 'Sage Yuki', tx: 70, ty: 12.5, colour: '#d8e6f2', hat: 'hood',
    lines: ['Cold up here, warm heart. The Frost Shrine blesses travellers who reach it.',
            'Take the east road to Aurelia Castle when you carry both shards.'] },
];

const ENEMY_TYPES = {
  slime:    { hp: 30,  speed: 52,  dmg: 7,  xp: 14, gold: 6,  r: 17, aggro: 230 },
  wolf:     { hp: 46,  speed: 118, dmg: 10, xp: 22, gold: 9,  r: 18, aggro: 300 },
  skeleton: { hp: 70,  speed: 66,  dmg: 13, xp: 34, gold: 16, r: 17, aggro: 280 },
  scorpion: { hp: 58,  speed: 92,  dmg: 12, xp: 30, gold: 14, r: 18, aggro: 260 },
  frostimp: { hp: 62,  speed: 84,  dmg: 14, xp: 38, gold: 18, r: 16, aggro: 290 },
  golem:    { hp: 420, speed: 46,  dmg: 24, xp: 220, gold: 160, r: 34, aggro: 340, boss: true },
};

/** Build the whole world deterministically from a seed. */
export function createWorld(seed = 1) {
  const rng = makeRng(seed * 7919 + 13);
  const grid = new Uint8Array(COLS * ROWS);
  for (let ty = 0; ty < ROWS; ty++)
    for (let tx = 0; tx < COLS; tx++) grid[ty * COLS + tx] = biomeAt(tx, ty, seed);

  // Roads and the village plaza override terrain (but never pave the sea).
  for (let ty = 0; ty < ROWS; ty++) for (let tx = 0; tx < COLS; tx++) {
    const i = ty * COLS + tx;
    if (grid[i] === B.WATER || grid[i] === B.MOUNTAIN) continue;
    if (dist(tx, ty, 28, 45) < 4.6) grid[i] = B.PLAZA;
    else if (roadDistance(tx + 0.5, ty + 0.5) < 1.05) grid[i] = B.PATH;
  }
  // Landmark clearings so quest spots are reachable and readable.
  for (const lm of LANDMARKS) {
    if (lm.id === 'lake' || lm.id === 'village') continue;
    for (let ty = lm.ty - 3; ty <= lm.ty + 3; ty++) for (let tx = lm.tx - 3; tx <= lm.tx + 3; tx++) {
      if (tx < 0 || ty < 0 || tx >= COLS || ty >= ROWS) continue;
      const i = ty * COLS + tx;
      if (dist(tx, ty, lm.tx, lm.ty) < 3.2 && grid[i] !== B.WATER)
        grid[i] = lm.id === 'ruins' ? B.SAND : lm.id === 'shrine' ? B.SNOW : lm.id === 'meadow' ? B.MEADOW : B.GRASS;
    }
  }

  const biome = (tx, ty) => (tx < 0 || ty < 0 || tx >= COLS || ty >= ROWS) ? B.WATER : grid[ty * COLS + tx];
  const clearOf = (x, y, r) => LANDMARKS.every((lm) => dist(x, y, (lm.tx + .5) * TILE, (lm.ty + .5) * TILE) > r)
    && HOUSE_SPOTS.every((h) => dist(x, y, (h.tx + h.w / 2) * TILE, (h.ty + h.h / 2) * TILE) > r * 0.8);

  // Decoration: trees, pines, cacti, rocks, flowers, grass tufts, reeds, ruins pillars.
  const decor = [];
  for (let ty = 1; ty < ROWS - 1; ty++) for (let tx = 1; tx < COLS - 1; tx++) {
    const b = biome(tx, ty), r = rng();
    const x = (tx + 0.2 + rng() * 0.6) * TILE, y = (ty + 0.2 + rng() * 0.6) * TILE;
    if (!clearOf(x, y, 150) && b !== B.PLAZA) continue;
    if (b === B.FOREST && r < 0.52) decor.push({ kind: 'tree', x, y, s: 0.85 + rng() * 0.55, hue: rng(), solid: 13 });
    else if (b === B.GRASS && r < 0.07) decor.push({ kind: 'tree', x, y, s: 0.8 + rng() * 0.5, hue: rng(), solid: 13 });
    else if (b === B.SNOW && r < 0.20) decor.push({ kind: 'pine', x, y, s: 0.85 + rng() * 0.5, hue: rng(), solid: 12 });
    else if (b === B.SAND && r < 0.10) decor.push({ kind: 'cactus', x, y, s: 0.8 + rng() * 0.5, hue: rng(), solid: 11 });
    else if ((b === B.ROCK || b === B.SAND || b === B.SNOW) && r < 0.16) decor.push({ kind: 'rock', x, y, s: 0.6 + rng() * 0.9, hue: rng(), solid: 14 });
    else if ((b === B.MEADOW || b === B.GRASS) && r < 0.34) decor.push({ kind: 'flowers', x, y, s: 0.7 + rng() * 0.7, hue: rng(), solid: 0 });
    else if (b === B.SHALLOW && r < 0.22) decor.push({ kind: 'reeds', x, y, s: 0.8 + rng() * 0.5, hue: rng(), solid: 0 });
    else if ((b === B.GRASS || b === B.MEADOW || b === B.FOREST) && r < 0.62) decor.push({ kind: 'tuft', x, y, s: 0.7 + rng() * 0.8, hue: rng(), solid: 0 });
  }
  // Ruins pillars + shrine stones + castle keep are landmark dressing with collision.
  const ruins = tileCenter(82, 50);
  for (const [dx, dy] of [[-150, -110], [150, -110], [-150, 110], [150, 110], [-190, 0], [190, 0]])
    decor.push({ kind: 'pillar', x: ruins.x + dx, y: ruins.y + dy, s: 1, hue: 0.5, solid: 20 });
  const shrine = tileCenter(70, 10);
  for (let i = 0; i < 7; i++) {
    const a = (i / 7) * Math.PI * 2;
    decor.push({ kind: 'standingStone', x: shrine.x + Math.cos(a) * 120, y: shrine.y + Math.sin(a) * 95, s: 1, hue: i / 7, solid: 16 });
  }

  const houses = HOUSE_SPOTS.map((h) => ({
    x: h.tx * TILE, y: h.ty * TILE, w: h.w * TILE, h: h.h * TILE, roof: h.roof, wall: h.wall,
  }));

  // Loot scattered by biome + guaranteed quest herbs in the meadow.
  const items = [];
  const drop = (kind, tx, ty) => items.push({ kind, x: (tx + rng()) * TILE, y: (ty + rng()) * TILE, taken: false, bob: rng() * 6.28 });
  for (let i = 0; i < 9; i++) drop('herb', 36 + rng() * 9, 52 + rng() * 8);
  for (let i = 0; i < 46; i++) {
    const tx = 4 + rng() * 92, ty = 3 + rng() * 68, b = biome(tx | 0, ty | 0);
    if (b === B.WATER || b === B.MOUNTAIN || b === B.PLAZA) continue;
    drop(rng() < 0.55 ? 'coin' : rng() < 0.6 ? 'gem' : rng() < 0.5 ? 'heart' : 'potion', tx, ty);
  }
  const chests = [
    { ...tileCenter(52, 20), opened: false, loot: 'gem', amount: 6 },
    { ...tileCenter(9, 14), opened: false, loot: 'gold', amount: 90 },
    { ...tileCenter(70, 8), opened: false, loot: 'gem', amount: 8 },
    { ...tileCenter(89, 20), opened: false, loot: 'gold', amount: 140 },
    { ...tileCenter(18, 31), opened: false, loot: 'potion', amount: 3 },
  ];

  // Monsters by region, kept away from the village so the opening is safe.
  const enemies = [];
  const spawn = (type, tx, ty) => {
    const t = ENEMY_TYPES[type], p = tileCenter(tx, ty);
    enemies.push({ type, x: p.x, y: p.y, homeX: p.x, homeY: p.y, hp: t.hp, maxHp: t.hp,
      vx: 0, vy: 0, dir: rng() * 6.28, state: 'wander', t: rng() * 3, hurt: 0, attackCd: 0, dead: false, ...t });
  };
  const scatter = (type, n, x0, x1, y0, y1) => {
    for (let i = 0, guard = 0; i < n && guard < 200; guard++) {
      const tx = x0 + rng() * (x1 - x0), ty = y0 + rng() * (y1 - y0);
      const b = biome(tx | 0, ty | 0);
      if (b === B.WATER || b === B.MOUNTAIN || b === B.PLAZA || dist(tx, ty, 28, 45) < 11) continue;
      spawn(type, tx, ty); i++;
    }
  };
  scatter('slime', 14, 34, 58, 46, 66);
  scatter('wolf', 10, 42, 66, 12, 40);
  scatter('skeleton', 9, 58, 92, 24, 44);
  scatter('scorpion', 10, 70, 96, 40, 68);
  scatter('frostimp', 9, 56, 94, 4, 20);
  spawn('golem', 82, 47); // boss of the Sun Ruins

  const npcs = NPC_DEFS.map((d) => ({ ...d, ...tileCenter(d.tx, d.ty), bob: rng() * 6.28 }));
  const horse = { ...tileCenter(36.5, 44), dir: -0.6, mounted: false, legPhase: 0 };

  // Spatial index of solid decoration so collision stays cheap with thousands of trees.
  const solidGrid = new Map();
  for (const d of decor) {
    if (!d.solid) continue;
    const key = `${Math.floor(d.x / 96)},${Math.floor(d.y / 96)}`;
    if (!solidGrid.has(key)) solidGrid.set(key, []);
    solidGrid.get(key).push(d);
  }
  return { seed, grid, biome, decor, houses, items, chests, enemies, npcs, horse, solidGrid,
           hash: (tx, ty) => hash2(tx, ty, seed) };
}

/** Is a world point blocked for a circle of radius r? Water, mountains, houses, solid decor. */
export function isBlocked(world, x, y, r) {
  if (x < r + 8 || y < r + 8 || x > WORLD_W - r - 8 || y > WORLD_H - r - 8) return true;
  const tx = Math.floor(x / TILE), ty = Math.floor(y / TILE);
  for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
    const b = world.biome(tx + dx, ty + dy);
    if (b !== B.WATER && b !== B.MOUNTAIN) continue;
    const cx = clamp(x, (tx + dx) * TILE, (tx + dx + 1) * TILE);
    const cy = clamp(y, (ty + dy) * TILE, (ty + dy + 1) * TILE);
    if (dist(x, y, cx, cy) < r * 0.72) return true;
  }
  for (const h of world.houses)
    if (x > h.x - r * 0.6 && x < h.x + h.w + r * 0.6 && y > h.y + h.h * 0.25 - r * 0.6 && y < h.y + h.h + r * 0.6) return true;
  return false;
}

/** Solid decoration near a point (trees, pillars, rocks) — checked against a coarse grid in main. */
export function decorBlocked(world, x, y, r) {
  const gx = Math.floor(x / 96), gy = Math.floor(y / 96);
  for (let j = gy - 1; j <= gy + 1; j++) for (let i = gx - 1; i <= gx + 1; i++) {
    const cell = world.solidGrid.get(`${i},${j}`);
    if (!cell) continue;
    for (const d of cell) {
      const dx = d.x - x, dy = d.y - y, rr = d.solid + r * 0.55;
      if (dx * dx + dy * dy < rr * rr) return true;
    }
  }
  return false;
}
