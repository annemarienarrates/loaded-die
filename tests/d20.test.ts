import { describe, expect, it } from 'vitest';
import { Quaternion, Vector3 } from 'three';
import {
  D20_FACES,
  DIHEDRAL,
  FACE_COUNT,
  INRADIUS_RATIO,
  bottomFace,
  faceByNumber,
  orientationWithFaceUp,
  topFace,
  worldNormal,
} from '../src/die/d20';

describe('D20 geometry', () => {
  it('has 20 triangular faces, 12 vertices, each face with 3 neighbours', () => {
    expect(FACE_COUNT).toBe(20);
    const ids = new Set(D20_FACES.flatMap((f) => f.vertexIds));
    expect(ids.size).toBe(12);
    for (const f of D20_FACES) {
      expect(f.vertices).toHaveLength(3);
      expect(f.neighbors).toHaveLength(3);
      for (const n of f.neighbors) expect(D20_FACES[n].neighbors).toContain(f.index);
    }
  });

  it('faces wind outward and have the correct inradius', () => {
    for (const f of D20_FACES) {
      const [a, b, c] = f.vertices;
      const n = new Vector3().subVectors(b, a).cross(new Vector3().subVectors(c, a)).normalize();
      expect(n.dot(f.normal)).toBeGreaterThan(0.999);
      expect(f.centroid.length()).toBeCloseTo(INRADIUS_RATIO, 6);
    }
  });

  it('dihedral angle is ~138.19°', () => {
    expect((DIHEDRAL * 180) / Math.PI).toBeCloseTo(138.19, 1);
  });

  it('numbers 1..20 appear exactly once and opposite faces sum to 21', () => {
    const nums = D20_FACES.map((f) => f.number).sort((a, b) => a - b);
    expect(nums).toEqual([...Array(20).keys()].map((i) => i + 1));
    for (const f of D20_FACES) {
      expect(D20_FACES[f.opposite].normal.dot(f.normal)).toBeCloseTo(-1, 6);
      expect(f.number + D20_FACES[f.opposite].number).toBe(21);
    }
  });

  it('face numbering is frozen (fixed original numbers never change)', () => {
    expect(D20_FACES.map((f) => f.number)).toMatchInlineSnapshot(`
      [
        4,
        13,
        9,
        3,
        10,
        16,
        1,
        19,
        14,
        15,
        7,
        18,
        12,
        20,
        11,
        8,
        2,
        6,
        5,
        17,
      ]
    `);
  });

  it('orientationWithFaceUp puts exactly that face on top', () => {
    const q = new Quaternion().setFromAxisAngle(new Vector3(1, 2, 3).normalize(), 1.234);
    for (let num = 1; num <= 20; num++) {
      const f = faceByNumber(num);
      const o = orientationWithFaceUp(f.index, q);
      expect(topFace(o)).toBe(f.index);
      expect(worldNormal(f.index, o).y).toBeCloseTo(1, 6);
      expect(bottomFace(o)).toBe(f.opposite);
    }
  });
});
