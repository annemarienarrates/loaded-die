import { ArenaStyle } from '../world/Arena';
import { ArenaShape } from '../world/shape';

/**
 * Level structure. Each level is a list of steps; each step offers one or two
 * room choices (shown as gates when the previous room is cleared). The last step
 * is always the boss. TEMP content — edit freely; the game reads it as data.
 */
export type RoomKind = 'combat' | 'challenge' | 'reward' | 'shop' | 'boss';

export interface LevelDef {
  name: string;
  /** Multiplies droid health. */
  difficulty: number;
  accent: number;
  steps: RoomKind[][];
  boss: {
    name: string;
    health: number;
    /** Faces restored on defeat (spec: 2–4, depends on the boss). */
    heal: number;
    pips: number;
  };
}

export const LEVELS: LevelDef[] = [
  {
    name: 'THE SHATTERED PLAIN',
    difficulty: 1,
    accent: 0x5b3a7a,
    steps: [['combat'], ['combat', 'challenge'], ['reward', 'shop'], ['combat'], ['challenge', 'combat'], ['shop'], ['boss']],
    boss: { name: 'THE ARBITER', health: 620, heal: 3, pips: 60 },
  },
  {
    name: 'THE IRON ORRERY',
    difficulty: 1.4,
    accent: 0x2f6f7a,
    steps: [['combat'], ['challenge', 'reward'], ['combat'], ['shop', 'combat'], ['challenge'], ['shop', 'reward'], ['boss']],
    boss: { name: 'THE ARBITER, REFORGED', health: 900, heal: 4, pips: 90 },
  },
];

/** Room layouts. Picked per room so consecutive rooms feel different. */
const COMBAT_SHAPES: ArenaShape[] = [
  { kind: 'circle', radius: 14 },
  { kind: 'rect', width: 26, depth: 20 },
  { kind: 'circle', radius: 10.5 },
  { kind: 'rect', width: 15, depth: 30 },
  { kind: 'rect', width: 20, depth: 20 },
];

export function arenaFor(kind: RoomKind, level: LevelDef, rng: () => number): { shape: ArenaShape; style: ArenaStyle } {
  const style: ArenaStyle = { accent: level.accent, dial: true };
  switch (kind) {
    case 'shop':
      return { shape: { kind: 'circle', radius: 9 }, style: { ...style, accent: 0x2f8f86, wreckage: 10 } };
    case 'reward':
      return { shape: { kind: 'circle', radius: 8 }, style: { ...style, accent: 0x9a7a2a, wreckage: 8 } };
    case 'boss':
      return { shape: { kind: 'circle', radius: 15 }, style: { ...style, accent: 0x7a2fa0, wreckage: 40 } };
    case 'challenge':
      return {
        shape: rng() < 0.5 ? { kind: 'circle', radius: 12 } : { kind: 'rect', width: 22, depth: 22 },
        style: { ...style, accent: 0x8a1f2a },
      };
    default:
      return { shape: COMBAT_SHAPES[Math.floor(rng() * COMBAT_SHAPES.length)], style };
  }
}
