# LOADED DIE

> THE DROIDS CAME TO THE LAND. EVERY DIE WAS SHATTERED. TAKE REVENGE.

A 3D action game about a black D20. Three.js + TypeScript + Vite. Browser first; desktop builds (Tauri or Electron) later.

## Run it

Requires Node.js 20+.

```bash
npm install
npm run dev        # open the printed localhost URL
npm test           # unit tests for geometry, rolling, dodge, health rules
npm run build      # production build into dist/
```

Click the game window once to capture the mouse for camera look. Esc releases it.

## Controls

| Action | Keyboard / mouse | Controller (Xbox / PlayStation) |
|---|---|---|
| Roll | WASD | Left stick |
| Dodge roll | Shift | A / Cross (also LB / L1) |
| Camera | Mouse | Right stick |
| Ranged sword | Left mouse (hold to keep firing) | RT / R2 |
| Melee sword | Right mouse | X / Square (also RB / R1) |

Test keys: **H** take a hit · **R** restore 3 faces.

## Rules as implemented

- **20 faces = 20 health.** Fixed numbers 1–20; opposite faces sum to 21. The numbering is frozen by a unit test.
- **Normal rolling** tips the die edge over edge (a real tumble, not a sliding sphere). It never changes the attack number. When you stop, the die hops and flicks the **active face** upright.
- **Dodge roll**: 3 fast tumbles, invulnerable throughout (+50 ms grace), 0.65 s cooldown. Whatever face lands on top becomes the new attack number. Land on a hole and you keep the old number.
- **Getting hit** destroys the **active face**: it cracks, shatters into black fragments, and leaves a permanent hole. The attack number then **drops to your lowest surviving face**.
- **5 faces or fewer**: the die shakes, worse with each loss. Still fully controllable.
- **0 faces**: the die dissolves into the void and you return to the main menu.
- **Getting hit** also gives 0.8 s of invulnerability (the die flickers), so one burst can't strip several faces.
- **Sword**: damage = your active attack number. Melee hits every droid in a 150° arc in front; ranged fires a crescent that hits one droid. The sword aims where the die last moved. No attacking mid-dodge.
- **Healing** (boss rewards later) restores the most recently lost faces first, with their original numbers. Max 20; excess is wasted.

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
src/game/rooms.ts        hand-authored wave lists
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

**Adding a droid:** write a class extending `Enemy` in `src/enemies/`, add one line to `ENEMY_TYPES` in `EnemyManager.ts`, and use its name in a wave in `rooms.ts`. All stats live in `src/config.ts`.

## Roadmap

1. ✅ D20 geometry and face tracking
2. ✅ Normal roll vs dodge roll
3. ✅ Active attack number
4. ✅ Face destruction and missing-face geometry
5. ✅ Sword (ranged + melee), droids, turrets, enemy health bars, telegraphed attacks
6. ⬜ Rooms, levels, bosses, shops, currency
7. ⬜ Saving, permanent upgrades, full menus and settings, audio
8. ⬜ Graphics and animation polish, desktop build
