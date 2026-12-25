# AURELIA — An Open-World Adventure

[![make.fun bounty](https://make.fun/badge/best-open-world-game-20261224-0000.svg)](https://make.fun/bounty/best-open-world-game-20261224-0000)
![rank](https://make.fun/badge/best-open-world-game-20261224-0000/qinsj1/aurelia-open-world/rank.svg)
![reward](https://make.fun/badge/best-open-world-game-20261224-0000/qinsj1/aurelia-open-world/reward.svg)


A complete open-world action RPG that runs in the browser with no libraries,
no assets and no network requests — every sprite is vector-drawn on canvas at
runtime. Built for the make.fun bounty **"Make the best open world game"**.

## The world

A 4800×3600 realm (100×75 tiles) generated deterministically from a seed:

- **Five biomes** — Ember Plains grassland, the Whispering Forest, Mirror Lake
  and the western sea, the Sunscorch Desert, and the snowy Frostpeaks, plus a
  river, mountain ridge, beaches and meadows.
- **Six landmarks joined by roads** — Ember Village, Herb Meadow, Whispering
  Grove (Elder Tree), Tide Lighthouse (rotating beam at night), Sun Ruins,
  Frost Shrine and Aurelia Castle — all labelled in-world, on the minimap and
  on the full world map (M), with a dotted golden quest route.
- **Day/night cycle** (5 minutes per day) with golden-hour light, stars, lamp
  glow, fireflies and occasional rain.

## Gameplay

- **7-quest story chain**: speak with Elder Maren → gather 5 moon-herbs →
  clear the grove → visit the lighthouse keeper → defeat the **Stone Golem**
  boss at the Sun Ruins → claim the Sun Shard → restore the crystal at the
  castle. Then free-roam.
- **Combat**: sword swings aimed with the mouse (click / J), magic bolts
  (K / right-click), dash (SHIFT), potions (Q), knockback, damage numbers,
  particles, XP and levels.
- **Six monster kinds** with wander/chase/attack AI: slimes, wolves,
  skeletons, scorpions, frost imps and the slam-attacking Stone Golem boss
  with its own health bar.
- **NPCs & dialogue** (E), treasure chests, coins/gems/herbs/hearts/potions,
  and **Biscuit the horse** at the village stable (F to mount — gallops
  roughly twice your run speed).
- **HUD**: hero portrait, HP/MP/XP bars, purse, quest tracker with distance,
  live minimap with route, region + clock, boss bar, toasts, pause stats (P),
  victory and game-over screens with respawn.
- **Touch controls**: virtual joystick plus action buttons.
- **Saving**: progress auto-saves to `localStorage`; Continue from the title.

## Controls

| Action | Keys |
| --- | --- |
| Move | WASD / arrow keys / touch joystick |
| Sword | Left mouse click or J |
| Magic bolt | K or right mouse click |
| Dash | SHIFT |
| Talk / open / claim | E |
| Mount / dismount horse | F |
| Drink potion | Q |
| World map | M |
| Pause | P or Esc |

## Run it

```sh
node serve.ts          # then open http://localhost:8080
```

Screenshot scenes (deterministic renders of the real game):
`?shot=village|combat|ruins|map&seed=1`

## Hand-in

```sh
mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts
```

`main.ts` copies `game/` and `screenshots/` to the output directory and writes
`dossier.json` with the vendored make.fun library, exactly as the kit requires.

## Layout

- `game/index.html` — page shell
- `game/src/main.js` — game rules, quests, combat, AI, input, saving
- `game/src/world.js` — seeded world generation (biomes, roads, landmarks, loot, monsters)
- `game/src/render.js` — all canvas drawing (terrain, actors, HUD, screens)
- `game/src/random.js` — deterministic PRNG and value noise
- `game/src/shots.js` — screenshot scene setup
- `screenshots/` — 4 real renders, 1280×720 JPEG (first is the cover)
- `vendor/makefun-game.ts` — kit library, unchanged
- `main.ts`, `serve.ts`, `shots.json`, `LICENSE` — kit scaffolding

MIT licensed (see `LICENSE`).
