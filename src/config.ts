/**
 * Every tunable number in one place. Balance lives here, not in gameplay code.
 * Values marked TEMP are placeholders from spec section 15 ("details still to clarify").
 */
export const CONFIG = {
  die: {
    /** Circumradius of the D20 in world units. */
    radius: 0.9,
    /** Thickness of each face plate (the shell the holes are punched through). */
    plateThickness: 0.07,
    maxFaces: 20,
    /** Attack number the die starts each run with. TEMP. */
    startNumber: 20,
    /** At or below this many faces the die visibly shakes. */
    shakeThreshold: 5,
    shakeAmplitude: 0.035,
  },
  movement: {
    /** Seconds per single edge-tumble during normal movement. Lower = faster walking. */
    normalTumbleTime: 0.15,
    /** Seconds the stop-and-flick-upright takes. */
    flickTime: 0.26,
    flickHopHeight: 0.55,
    /** Idle time after the last tumble before the die flicks upright. */
    flickDelay: 0.06,
  },
  dodge: {
    /** Number of rapid tumbles in one dodge (dodge distance). TEMP; upgradeable later. */
    tumbles: 3,
    /** Seconds per tumble while dodging. */
    tumbleTime: 0.065,
    /** Cooldown after a dodge ends. Shortened from the spec's 0.5–1 s after playtesting. */
    cooldown: 0.35,
    /** Extra invulnerability after landing, to forgive frame-perfect timing. */
    graceAfter: 0.05,
  },
  camera: {
    distance: 7.5,
    height: 4.2,
    lookHeight: 0.6,
    followLerp: 8,
    mouseSensitivity: 0.0025,
    stickSensitivity: 2.6,
    minPitch: -0.15,
    maxPitch: 0.9,
  },
  destruction: {
    /** Seconds before face fragments are fully gone. */
    shardLifetime: 2.6,
    shardSubdivisions: 3,
  },
  death: {
    dissolveTime: 2.4,
    returnToMenuDelay: 1.2,
  },
  player: {
    /** Invulnerability after losing a face, so one burst can't strip several faces at once. */
    hitInvulnerability: 0.8,
  },
  sword: {
    /** Damage = active attack number × multiplier. */
    meleeMultiplier: 1,
    rangedMultiplier: 1,
    meleeCooldown: 0.38,
    meleeRange: 2.7,
    /** Total swing arc in degrees. */
    meleeArc: 150,
    meleeSwingTime: 0.16,
    rangedCooldown: 0.45,
    rangedSpeed: 20,
    rangedLifetime: 1.1,
    rangedRadius: 0.4,
  },
  /** TEMP enemy stats. All droids live here so balancing never touches behaviour code. */
  enemies: {
    hunter: {
      health: 30,
      radius: 0.6,
      speed: 3.4,
      attackRange: 3.6,
      windup: 0.6,
      lungeTime: 0.28,
      lungeSpeed: 15,
      recover: 0.8,
    },
    turret: {
      health: 40,
      radius: 0.85,
      fireInterval: 2.6,
      telegraph: 0.9,
      boltSpeed: 10,
      boltRadius: 0.25,
    },
    brute: {
      health: 95,
      radius: 1.15,
      speed: 1.7,
      attackRange: 2.8,
      windup: 1.05,
      slamRadius: 3.4,
      recover: 1.3,
    },
    spawnTime: 0.8,
  },
  encounter: {
    pauseBetweenWaves: 1.4,
  },
  /** TEMP economy. Pips are the currency: earned per run, lost on death. */
  economy: {
    pipsPerKill: { hunter: 4, turret: 5, brute: 12 } as Record<string, number>,
    challengeBonus: 40,
    rewardPips: 60,
    faceRepairBase: 25,
    faceRepairStep: 15,
    /** Seconds before dropped pips fly to the die on their own. */
    pipAutoCollect: 1.6,
    pipMagnetRange: 4,
  },
  /** TEMP permanent-upgrade values. Costs are per level, in pips. */
  upgrades: {
    swordEdge: { perLevel: 0.15, costs: [60, 110, 170] },
    longDodge: { perLevel: 1, costs: [70, 140] },
    quickDodge: { perLevel: 0.06, costs: [50, 100] },
    shockwave: { costs: [150], radius: 4.8, damageMultiplier: 1.5, cooldown: 8 },
  },
  boss: {
    radius: 1.9,
    hoverHeight: 2.4,
    novaBolts: 18,
    novaSpeed: 7.5,
    slamRadius: 3.6,
    slamWindup: 1.15,
    volleyShots: 3,
    windupScalePhase2: 0.75,
    keepDistance: 6,
    speed: 2.2,
  },
} as const;
