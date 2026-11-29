import { WaveDef } from './Encounter';

/**
 * Wave layouts. Coordinates are NORMALISED (x, z in −1…1) and get mapped into
 * whatever room shape is in play. The die enters from +z (south); droids mostly
 * come from the north and the flanks. TEMP content: add layouts freely.
 */
export const COMBAT_ENCOUNTERS: WaveDef[][] = [
  [
    { spawns: [{ type: 'hunter', x: -0.6, z: -0.7 }, { type: 'hunter', x: 0.6, z: -0.7, delay: 0.4 }, { type: 'hunter', x: 0, z: -0.2, delay: 1.2 }] },
    { spawns: [{ type: 'turret', x: -0.8, z: -0.4 }, { type: 'turret', x: 0.8, z: 0.2 }, { type: 'hunter', x: 0.7, z: -0.8, delay: 0.8 }, { type: 'hunter', x: -0.7, z: 0.6, delay: 1.6 }] },
  ],
  [
    { spawns: [{ type: 'turret', x: 0, z: -0.8 }, { type: 'hunter', x: -0.8, z: 0 }, { type: 'hunter', x: 0.8, z: 0, delay: 0.5 }] },
    { spawns: [{ type: 'brute', x: 0, z: -0.7 }, { type: 'hunter', x: -0.8, z: -0.6, delay: 1 }] },
  ],
  [
    { spawns: [{ type: 'hunter', x: -0.8, z: -0.8 }, { type: 'hunter', x: 0, z: -0.9 }, { type: 'hunter', x: 0.8, z: -0.8 }, { type: 'hunter', x: 0, z: 0.1, delay: 2 }] },
    { spawns: [{ type: 'turret', x: -0.85, z: -0.85 }, { type: 'turret', x: 0.85, z: -0.85 }, { type: 'brute', x: 0, z: -0.6, delay: 0.6 }] },
  ],
  [
    { spawns: [{ type: 'brute', x: -0.6, z: -0.6 }, { type: 'turret', x: 0.8, z: -0.8 }] },
    { spawns: [{ type: 'hunter', x: -0.8, z: 0.2 }, { type: 'hunter', x: 0.8, z: 0.2 }, { type: 'hunter', x: 0, z: -0.9, delay: 0.8 }, { type: 'turret', x: 0, z: -0.3, delay: 1.5 }] },
  ],
];

/** Harder: more droids at once, overlapping threats. Pays a bonus on clear. */
export const CHALLENGE_ENCOUNTERS: WaveDef[][] = [
  [
    { spawns: [{ type: 'brute', x: -0.5, z: -0.7 }, { type: 'brute', x: 0.5, z: -0.7, delay: 0.5 }, { type: 'turret', x: 0, z: -0.9 }] },
    { spawns: [{ type: 'hunter', x: -0.9, z: 0 }, { type: 'hunter', x: 0.9, z: 0 }, { type: 'hunter', x: -0.6, z: -0.8 }, { type: 'hunter', x: 0.6, z: -0.8 }, { type: 'turret', x: -0.85, z: -0.85, delay: 1 }, { type: 'turret', x: 0.85, z: -0.85, delay: 1 }] },
    { spawns: [{ type: 'brute', x: 0, z: -0.7 }, { type: 'hunter', x: -0.8, z: -0.4, delay: 0.5 }, { type: 'hunter', x: 0.8, z: -0.4, delay: 0.5 }, { type: 'hunter', x: 0, z: 0.2, delay: 2 }] },
  ],
  [
    { spawns: [{ type: 'turret', x: -0.8, z: -0.8 }, { type: 'turret', x: 0.8, z: -0.8 }, { type: 'turret', x: -0.8, z: 0.3 }, { type: 'turret', x: 0.8, z: 0.3 }, { type: 'hunter', x: 0, z: -0.6, delay: 1 }] },
    { spawns: [{ type: 'brute', x: -0.6, z: -0.5 }, { type: 'brute', x: 0.6, z: -0.5 }, { type: 'hunter', x: 0, z: -0.9, delay: 1 }, { type: 'hunter', x: 0, z: 0.3, delay: 2 }] },
  ],
];

/** Droids the boss summons mid-fight. */
export const BOSS_ADDS: { type: string; x: number; z: number }[] = [
  { type: 'hunter', x: -0.7, z: -0.3 },
  { type: 'hunter', x: 0.7, z: -0.3 },
];
