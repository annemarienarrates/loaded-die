# LOADED DIE

> THE DROIDS CAME TO THE LAND. EVERY DIE WAS SHATTERED. TAKE REVENGE.

A 3D action game about a black D20. Three.js + TypeScript + Vite. Browser first; desktop builds (Tauri or Electron) later.

## Play it

**Online:** https://annemarienarrates.github.io/loaded-die/ (once GitHub Pages is switched on — see below).

**On your computer** (Node.js 20+):

```bash
npm install
npm run dev        # open the printed localhost URL
npm test           # unit tests
npm run build      # production build into dist/
```

Click the game once to capture the mouse for camera look. Esc releases it.

## Controls

| Action | Keyboard / mouse | Controller (Xbox / PlayStation) |
|---|---|---|
| Roll | WASD | Left stick |
| Dodge roll | Shift | A / Cross (also LB / L1) |
| Camera | Mouse | Right stick |
| Ranged sword | Left mouse (hold) | RT / R2 |
| Melee sword | Right mouse | X / Square (also RB / R1) |
| Take / buy | E | Y / Triangle |
| Shockwave (once unlocked) | Q | B / Circle |

Test keys: **H** take a hit · **R** restore 3 faces · **K** clear the room · **P** +100 pips.

## Rules as implemented

- **20 faces = 20 health.** Fixed numbers 1–20; opposite faces sum to 21. The numbering is frozen by a unit test.
- **Normal rolling** pivots over an edge *or a corner* (9 choices per step), picking whichever keeps the die on a straight line. It never changes the attack number. When you stop, the die hops and flicks the **active face** upright.
- **Dodge roll**: 3 fast rolls, invulnerable throughout, 0.35 s cooldown. Whatever face lands on top becomes the new attack number. Land on a hole and you keep the old number.
- **Getting hit** destroys the **active face** (cracks, shatters, permanent hole). The die then **re-rolls: a random surviving face becomes active.** 0.8 s of invulnerability follows.
- **5 faces or fewer**: the die shakes. **0 faces**: it dissolves into the void → main menu.
- **Sword**: damage = attack number × upgrades. Melee hits everything in a 150° arc; ranged fires a crescent. Aims where the die last moved. No attacking mid-dodge.

## Levels and rooms

Two levels, seven rooms each. Clearing a room opens one or two **gates**, labelled with what's behind them — that's your route choice.

| Room | What happens |
|---|---|
| Combat | Fixed waves of droids, then the gates open. Droids drop **pips**. |
| Challenge | Harder waves; bonus pips on clear. |
| Reward | Two altars — take the pip hoard *or* mend a face. Not both. |
| Shop | Face repair (this run) and permanent upgrades. Roll up to a pedestal, press E / Y. |
| Boss | **The Arbiter.** Nova rings (slip through the gap), a falling slam (watch the red circle), aimed volleys, and it calls hunters at 60% and 30%. Defeat restores 3 faces (level 2: 4); healing past 20 is wasted. |

**Economy:** pips are per run and lost on death. Permanent upgrades (Honed Edge, Long Roll, Quick Recovery, Shockwave) are saved in the browser and survive death. Face repair gets pricier each time you buy it in a run.

**Saving:** automatic, to the browser's local storage — upgrades plus run stats. It's validated on load, so a damaged save falls back to a fresh one instead of crashing.

## Code map

```
src/config.ts            every tunable number (balance lives here)
src/die/d20.ts           icosahedron geometry, numbering, adjacency, top/bottom face queries
src/die/DieState.ts      health + attack-number rules (pure logic)
src/die/tumble.ts        edge-tumble physics (exact pivot rotations)
src/die/DieController.ts motion state machine: idle / rolling / dodging / flicking / dead
src/die/DieView.ts       rendering: 20 bevelled face plates, holes, shards, shake, dissolve
src/input/Input.ts       keyboard, mouse, gamepad → actions
src/world/               arena, third-person camera
src/ui/                  HUD, title menu
src/combat/              sword, projectiles, pure hit tests
src/enemies/             Enemy base class, Hunter, Turret, Brute, EnemyManager (type registry)
src/game/Encounter.ts    finite waves for a room (no endless spawning)
src/game/encounters.ts   wave layouts (normalised, fit any room shape)
src/game/levels.ts       level structure, room choices, bosses, room shapes
src/game/Room.ts         one room: floor, droids/pedestals/boss, gates
src/game/Run.ts          run state: level, step, pips
src/game/shop.ts         offers, prices, buying (pure rules)
src/game/upgrades.ts     permanent upgrades → player stats
src/save/SaveSystem.ts   validated local save
src/world/shape.ts       circle / rectangle floor math
src/enemies/Arbiter.ts   the boss
src/fx/Debris.ts         droid wreckage and hit flashes
src/game/Game.ts         wires it all together
tests/                   vitest unit tests
```

Gameplay logic (`d20`, `DieState`, `tumble`, `DieController`) has no rendering dependencies and is unit tested. Rendering never feeds back into rules.

## Droids

| Droid | Behaviour | Tell |
|---|---|---|
| Hunter | Chases, then lunges | Visor flares, a red lane paints the lunge path |
| Turret | Stationary, fires bolts | Eye charges, a red line locks onto you |
| Brute | Slow and tanky, ground slam | Fists rise, a red circle fills from the centre; slam when it's full |
| The Arbiter (boss) | Nova, slam, volley, summons | Halo burns red · red circle under you · targeting line |

**Adding a droid:** write a class extending `Enemy` in `src/enemies/`, add one line to `ENEMY_TYPES` in `EnemyManager.ts`, and use its name in a wave in `encounters.ts`. All stats live in `src/config.ts`.

## Roadmap

1. ✅ D20 geometry and face tracking
2. ✅ Normal roll vs dodge roll
3. ✅ Active attack number
4. ✅ Face destruction and missing-face geometry
5. ✅ Sword (ranged + melee), droids, turrets, enemy health bars, telegraphed attacks
6. ✅ Rooms, levels, bosses, shops, currency (and permanent upgrades + autosave)
7. ⬜ Full menus and settings, audio
8. ⬜ Graphics and animation polish, desktop build
