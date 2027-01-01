import { describe, expect, it } from "vitest";
import * as THREE from "three";
import { SEAS } from "../../src/games/krakens-wake/core/constants";
import { createShadow } from "../../src/games/krakens-wake/view/shadow";

const STEP = 0.05;
const sea = SEAS.old;

function advance(
  shadow: ReturnType<typeof createShadow>,
  seconds: number,
  wave = 0,
  bossHere = false,
): void {
  const steps = Math.round(seconds / STEP);
  for (let i = 0; i < steps; i += 1) {
    shadow.update(wave, bossHere, sea, i * STEP, STEP);
  }
}

function uniforms(
  shadow: ReturnType<typeof createShadow>,
): Record<string, { value: number }> {
  const material = shadow.mesh.material as THREE.ShaderMaterial;
  return material.uniforms as Record<string, { value: number }>;
}

describe("kraken's wake shadow", () => {
  it("glides past in the first wave and then vanishes until the next pass", () => {
    const scene = new THREE.Scene();
    const shadow = createShadow(scene);

    advance(shadow, 4.9);
    expect(shadow.mesh.visible).toBe(false);

    advance(shadow, 4.1);
    expect(shadow.mesh.visible).toBe(true);
    expect(Math.abs(shadow.mesh.position.x)).toBeLessThan(0.3);
    expect(uniforms(shadow).uFacing.value).toBe(1);

    advance(shadow, 5);
    expect(shadow.mesh.visible).toBe(false);

    advance(shadow, 11);
    expect(shadow.mesh.visible).toBe(true);
    expect(Math.abs(shadow.mesh.position.x)).toBeLessThan(0.3);
    expect(uniforms(shadow).uFacing.value).toBe(-1);

    shadow.dispose();
  });

  it("is invisible on the Kraken's waves and while the boss is here", () => {
    const scene = new THREE.Scene();
    const shadow = createShadow(scene);

    advance(shadow, 9);
    expect(shadow.mesh.visible).toBe(true);

    shadow.update(1, false, sea, 9, STEP);
    expect(shadow.mesh.visible).toBe(false);

    advance(shadow, 9);
    expect(shadow.mesh.visible).toBe(true);
    shadow.update(2, false, sea, 9, STEP);
    expect(shadow.mesh.visible).toBe(false);

    advance(shadow, 9);
    expect(shadow.mesh.visible).toBe(true);
    shadow.update(0, true, sea, 9, STEP);
    expect(shadow.mesh.visible).toBe(false);

    shadow.dispose();
  });

  it("starts its clock anew when the wave returns to the first", () => {
    const scene = new THREE.Scene();
    const shadow = createShadow(scene);

    advance(shadow, 25);
    expect(shadow.mesh.visible).toBe(true);
    expect(uniforms(shadow).uFacing.value).toBe(-1);

    shadow.update(1, false, sea, 25, STEP);
    expect(shadow.mesh.visible).toBe(false);

    advance(shadow, 4.9);
    expect(shadow.mesh.visible).toBe(false);

    advance(shadow, 4.1);
    expect(shadow.mesh.visible).toBe(true);
    expect(Math.abs(shadow.mesh.position.x)).toBeLessThan(0.3);
    expect(uniforms(shadow).uFacing.value).toBe(1);

    shadow.dispose();
  });

  it("ignores a non-finite dt", () => {
    const scene = new THREE.Scene();
    const shadow = createShadow(scene);

    advance(shadow, 9);
    expect(shadow.mesh.visible).toBe(true);
    const before = shadow.mesh.position.clone();
    const fade = uniforms(shadow).uFade.value;

    shadow.update(0, false, sea, 9, Number.NaN);
    expect(shadow.mesh.visible).toBe(true);
    expect(shadow.mesh.position.distanceTo(before)).toBe(0);
    expect(uniforms(shadow).uFade.value).toBe(fade);

    shadow.dispose();
  });

  it("removes its mesh from the scene when disposed", () => {
    const scene = new THREE.Scene();
    const shadow = createShadow(scene);
    expect(scene.children).toContain(shadow.mesh);

    shadow.dispose();
    expect(scene.children).not.toContain(shadow.mesh);
  });
});
