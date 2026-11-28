import { WaveDef } from './Encounter';

/**
 * Hand-authored encounters. TEMP content for Stage 2: one combat room, three waves.
 * Coordinates are arena positions (the die starts at 0,0; the arena radius is 15).
 * Stage 3 turns this into rooms within levels.
 */
export const FIRST_COMBAT_ROOM: WaveDef[] = [
  {
    spawns: [
      { type: 'hunter', x: -6, z: -8 },
      { type: 'hunter', x: 6, z: -8, delay: 0.4 },
      { type: 'hunter', x: 0, z: 9, delay: 1.2 },
    ],
  },
  {
    spawns: [
      { type: 'turret', x: -9, z: -6 },
      { type: 'turret', x: 9, z: 6 },
      { type: 'hunter', x: 8, z: -7, delay: 0.8 },
      { type: 'hunter', x: -8, z: 7, delay: 1.6 },
    ],
  },
  {
    spawns: [
      { type: 'brute', x: 0, z: -9 },
      { type: 'hunter', x: -9, z: 3, delay: 1.0 },
      { type: 'hunter', x: 9, z: 3, delay: 1.0 },
      { type: 'turret', x: 0, z: 11, delay: 2.0 },
    ],
  },
];
