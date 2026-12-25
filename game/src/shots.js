// Deterministic screenshot scenes behind ?shot=village|combat|ruins|map&seed=1.
// Each scene arranges the real game state (position, quest, enemies, time of day)
// and freezes the clock, so the frame is an honest render of the game's own code.
import { tileCenter, landmark } from './world.js';

export function applyShot(state, name) {
  const p = state.player;
  state.frozen = true;
  state.hasSave = false;
  const place = (tx, ty) => { const c = tileCenter(tx, ty); p.x = c.x; p.y = c.y; state.camera.x = c.x; state.camera.y = c.y; };
  const arrange = (type, dx, dy, hpFrac = 1) => {
    const e = state.world.enemies.find((en) => en.type === type && !en.placed);
    if (!e) return;
    e.placed = true; e.x = p.x + dx; e.y = p.y + dy; e.homeX = e.x; e.homeY = e.y;
    e.dir = Math.atan2(p.y - e.y, p.x - e.x); e.state = 'chase';
    e.hp = Math.round(e.maxHp * hpFrac);
  };
  const burst = (x, y, colour, n = 16) => {
    for (let i = 0; i < n; i++) {
      const a = (i / n) * Math.PI * 2;
      state.particles.push({ x: x + Math.cos(a) * 26, y: y + Math.sin(a) * 18, vx: 0, vy: 0,
        r: 3 + (i % 4), colour, life: 0.8, maxLife: 1 });
    }
  };

  if (name === 'title') {
    state.screen = 'title'; state.dayT = 0.70; state.time = 42;
    place(28, 47); p.dir = -0.5;
  } else if (name === 'village') {
    state.screen = 'play'; state.dayT = 0.40; state.time = 30;
    state.questIndex = 0; state.setObjective();
    place(26.4, 46.1); p.dir = -0.35; p.level = 2; p.gold = 35; p.potions = 2;
    state.world.horse.x = p.x + 190; state.world.horse.y = p.y + 66; state.world.horse.dir = 0.15;
    state.toast = '✦ Welcome to Ember Village'; state.toastT = 3;
  } else if (name === 'combat') {
    state.screen = 'play'; state.dayT = 0.47; state.time = 64;
    state.questIndex = 2; state.questKills = 3; state.setObjective();
    place(51.4, 23.2); p.dir = 0.25; p.level = 5; p.hp = 92; p.maxHp = 128; p.mp = 54;
    p.gold = 148; p.gems = 4; p.herbs = 5; p.potions = 3; p.xp = 120; p.xpNext = 300;
    p.swingT = 0.11; p.moving = true; p.walk = 2.2;
    arrange('slime', 86, 26, 0.45); arrange('slime', 150, -70); arrange('wolf', -150, 60, 0.7);
    arrange('wolf', 230, 90); arrange('skeleton', -90, -120); arrange('slime', -230, -30);
    burst(p.x + 84, p.y + 8, '#a8e6a1'); burst(p.x + 84, p.y + 8, '#ffd94d', 8);
    state.floats.push({ x: p.x + 92, y: p.y - 58, str: '-31', colour: '#ffe27a', size: 24, life: 1 });
    state.floats.push({ x: p.x - 140, y: p.y + 6, str: '+22 XP', colour: '#c9a8ff', size: 19, life: 1 });
    state.projectiles.push({ x: p.x + 190, y: p.y - 46, vx: 0, vy: 0, life: 1 });
  } else if (name === 'ruins') {
    state.screen = 'play'; state.dayT = 0.715; state.time = 96;
    state.questIndex = 4; state.setObjective();
    place(80.6, 50.6); p.dir = -0.15; p.level = 8; p.hp = 118; p.maxHp = 164; p.mp = 66; p.maxMp = 92;
    p.gold = 386; p.gems = 11; p.potions = 4; p.xp = 260; p.xpNext = 480;
    p.swingT = 0.10; p.moving = true; p.walk = 1.1;
    const golem = state.world.enemies.find((e) => e.boss);
    golem.x = p.x + 215; golem.y = p.y - 26; golem.dir = Math.PI; golem.state = 'chase';
    golem.hp = 268; golem.slamT = 0.55;
    arrange('scorpion', -170, 84, 0.6); arrange('scorpion', 90, 150); arrange('skeleton', -240, -70);
    burst(p.x + 150, p.y - 60, '#ffb03d', 20); burst(p.x + 150, p.y - 60, '#fff3b0', 10);
    state.floats.push({ x: p.x + 205, y: p.y - 168, str: '-38', colour: '#ffe27a', size: 27, life: 1 });
    state.toast = '☠ The Stone Golem awakens!'; state.toastT = 3;
  } else if (name === 'map') {
    state.screen = 'map'; state.dayT = 0.45; state.time = 80;
    state.questIndex = 4; state.setObjective();
    place(52, 22); p.dir = 0.5; p.level = 7;
  } else if (name === 'lake') {
    state.screen = 'play'; state.dayT = 0.74; state.time = 55;
    state.questIndex = 3; state.setObjective();
    place(16.5, 29.5); p.dir = -2.2; p.level = 6; p.gold = 220; p.gems = 6;
    state.world.horse.x = p.x + 130; state.world.horse.y = p.y + 40; state.world.horse.dir = 3.0;
  }
  state.regionName = name === 'ruins' ? 'Sun Ruins' : name === 'combat' ? 'Whispering Grove'
    : name === 'lake' ? 'Mirror Lake' : 'Ember Village';
  return state;
}
