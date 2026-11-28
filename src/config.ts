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
    /** Cooldown after a dodge ends. Spec: ~0.5–1 s. */
    cooldown: 0.65,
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
  debugHazard: {
    /** TEMP test turret used only in the Stage 1 arena. */
    fireInterval: 2.2,
    telegraphTime: 0.9,
    projectileSpeed: 9,
  },
} as const;
