import * as THREE from "three";
import type { MatchState } from "../core/match";
import type { PickupKind } from "../core/pickups";
import { toWorld, type Field } from "./camera";

type Tracked = {
  trackGeometry: <T extends THREE.BufferGeometry>(geometry: T) => T;
  trackMaterial: <T extends THREE.Material>(material: T) => T;
};

type PickupSlot = {
  group: THREE.Group;
  top: THREE.Group;
  disc: THREE.Mesh;
  icon: THREE.Group;
  glow: THREE.Mesh;
  label: THREE.Sprite | null;
  kind: PickupKind | null;
};

type CatchRing = {
  mesh: THREE.Mesh;
  material: THREE.MeshBasicMaterial;
  age: number;
};

export interface PickupsView {
  update(
    state: MatchState,
    field: Field,
    dt: number,
    time: number,
    reducedMotion: boolean,
  ): void;
  catch(kind: PickupKind, boatX: number, boatZ: number): void;
  dispose(): void;
}

const BARREL_RADIUS = 0.16;
const BARREL_LENGTH = 0.38;
const DISC_RADIUS = 0.425;
const DISC_HEIGHT = 0.045;
const DISC_Y = 0.75;
const FLOAT_Y = 0.42;
const ICON_DEPTH = 0.06;
const TILT = (-58 * Math.PI) / 180;
const CATCH_DURATION = 0.5;
const MAX_CATCH_RINGS = 6;

const DISC_COLORS: Record<PickupKind, number> = {
  multiball: 0xf6c14a,
  wide_paddle: 0x7fe08a,
  slow_motion: 0x8fc7ff,
};

const GLOW_COLORS: Record<PickupKind, number> = {
  multiball: 0xfff0b8,
  wide_paddle: 0x7fe08a,
  slow_motion: 0x8fc7ff,
};

const PICKUP_LABELS: Record<PickupKind, string> = {
  multiball: "More cannonballs",
  wide_paddle: "Bigger boat",
  slow_motion: "Slow seas",
};

const PICKUP_KINDS: readonly PickupKind[] = [
  "multiball",
  "wide_paddle",
  "slow_motion",
];

function makeLabelTexture(text: string): THREE.CanvasTexture | null {
  if (typeof document === "undefined") {
    return null;
  }
  const canvas = document.createElement("canvas");
  canvas.width = 512;
  canvas.height = 112;
  const ctx = canvas.getContext("2d");
  if (!ctx) {
    return null;
  }

  ctx.clearRect(0, 0, 512, 112);
  ctx.fillStyle = "rgb(14, 28, 48)";
  const radius = 56;
  const width = 512;
  const height = 112;
  ctx.beginPath();
  ctx.moveTo(radius, 0);
  ctx.arcTo(width, 0, width, height, radius);
  ctx.arcTo(width, height, 0, height, radius);
  ctx.arcTo(0, height, 0, 0, radius);
  ctx.arcTo(0, 0, width, 0, radius);
  ctx.closePath();
  ctx.fill();

  ctx.fillStyle = "#fff6dc";
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  let size = 60;
  while (size > 10) {
    ctx.font = `bold ${size}px monospace`;
    if (ctx.measureText(text).width <= width - 32) {
      break;
    }
    size -= 1;
  }
  ctx.font = `bold ${size}px monospace`;
  ctx.fillText(text, width / 2, height / 2);

  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
}

function wideArrowShape(): THREE.Shape {
  const halfW = 0.3;
  const halfH = 0.07;
  const shaftHalfH = 0.035;
  const headW = 0.12;
  const shape = new THREE.Shape();
  shape.moveTo(-halfW, 0);
  shape.lineTo(-halfW + headW, halfH);
  shape.lineTo(-halfW + headW, shaftHalfH);
  shape.lineTo(halfW - headW, shaftHalfH);
  shape.lineTo(halfW - headW, halfH);
  shape.lineTo(halfW, 0);
  shape.lineTo(halfW - headW, -halfH);
  shape.lineTo(halfW - headW, -shaftHalfH);
  shape.lineTo(-halfW + headW, -shaftHalfH);
  shape.lineTo(-halfW + headW, -halfH);
  shape.closePath();
  return shape;
}

function hourglassShape(top: boolean): THREE.Shape {
  const shape = new THREE.Shape();
  const sign = top ? 1 : -1;
  const outer = 0.25;
  const inner = 0.015;
  shape.moveTo(-0.2, outer * sign);
  shape.lineTo(0.2, outer * sign);
  shape.lineTo(0, inner * sign);
  shape.closePath();
  return shape;
}

function extrudeIcon(shape: THREE.Shape): THREE.ExtrudeGeometry {
  return new THREE.ExtrudeGeometry(shape, {
    depth: ICON_DEPTH,
    bevelEnabled: false,
    curveSegments: 1,
  });
}

export function createPickups(
  scene: THREE.Scene,
  tracked: Tracked,
): PickupsView {
  const { trackGeometry, trackMaterial } = tracked;

  const barrelGeo = trackGeometry(
    new THREE.CylinderGeometry(BARREL_RADIUS, BARREL_RADIUS, BARREL_LENGTH, 14),
  );
  const hoopGeo = trackGeometry(
    new THREE.TorusGeometry(BARREL_RADIUS * 1.04, 0.018, 8, 18),
  );
  const r = DISC_RADIUS;
  const h = DISC_HEIGHT / 2;
  const bevel = 0.018;
  const discProfile = [
    new THREE.Vector2(0, -h),
    new THREE.Vector2(r - bevel, -h),
    new THREE.Vector2(r, -h + bevel),
    new THREE.Vector2(r, h - bevel),
    new THREE.Vector2(r - bevel, h),
    new THREE.Vector2(0, h),
  ];
  const discGeometry = new THREE.LatheGeometry(discProfile, 32);
  discGeometry.rotateX(Math.PI / 2);
  const discGeo = trackGeometry(discGeometry);
  const edgeGeo = trackGeometry(
    new THREE.TorusGeometry(DISC_RADIUS, 0.025, 8, 40),
  );
  const glowGeo = trackGeometry(new THREE.RingGeometry(0.18, 0.38, 40));
  const catchGeo = trackGeometry(new THREE.RingGeometry(0.15, 0.32, 48));
  const multiballGeo = trackGeometry(new THREE.SphereGeometry(0.1, 12, 10));
  const wideArrowGeo = trackGeometry(extrudeIcon(wideArrowShape()));
  const hourglassTopGeo = trackGeometry(extrudeIcon(hourglassShape(true)));
  const hourglassBottomGeo = trackGeometry(extrudeIcon(hourglassShape(false)));

  const barrelMat = trackMaterial(
    new THREE.MeshStandardMaterial({
      color: 0x9a5a32,
      roughness: 0.76,
      metalness: 0.06,
    }),
  );
  const hoopMat = trackMaterial(
    new THREE.MeshStandardMaterial({
      color: 0x2a2420,
      roughness: 0.55,
      metalness: 0.35,
    }),
  );
  const darkMat = trackMaterial(
    new THREE.MeshStandardMaterial({
      color: 0x1a1a1e,
      roughness: 0.4,
      metalness: 0.2,
    }),
  );
  const edgeMat = trackMaterial(
    new THREE.MeshStandardMaterial({
      color: 0xffc24a,
      emissive: 0xa86a10,
      roughness: 0.7,
      metalness: 0.15,
    }),
  );

  const discMats: Record<PickupKind, THREE.MeshStandardMaterial> = {
    multiball: trackMaterial(
      new THREE.MeshStandardMaterial({
        color: DISC_COLORS.multiball,
        emissive: DISC_COLORS.multiball,
        emissiveIntensity: 0.45,
        roughness: 0.6,
        metalness: 0.05,
      }),
    ),
    wide_paddle: trackMaterial(
      new THREE.MeshStandardMaterial({
        color: DISC_COLORS.wide_paddle,
        emissive: DISC_COLORS.wide_paddle,
        emissiveIntensity: 0.45,
        roughness: 0.6,
        metalness: 0.05,
      }),
    ),
    slow_motion: trackMaterial(
      new THREE.MeshStandardMaterial({
        color: DISC_COLORS.slow_motion,
        emissive: DISC_COLORS.slow_motion,
        emissiveIntensity: 0.45,
        roughness: 0.6,
        metalness: 0.05,
      }),
    ),
  };

  const glowMats: Record<PickupKind, THREE.MeshBasicMaterial> = {
    multiball: trackMaterial(
      new THREE.MeshBasicMaterial({
        color: GLOW_COLORS.multiball,
        transparent: true,
        opacity: 0.35,
        depthWrite: false,
        side: THREE.DoubleSide,
        blending: THREE.AdditiveBlending,
      }),
    ),
    wide_paddle: trackMaterial(
      new THREE.MeshBasicMaterial({
        color: GLOW_COLORS.wide_paddle,
        transparent: true,
        opacity: 0.35,
        depthWrite: false,
        side: THREE.DoubleSide,
        blending: THREE.AdditiveBlending,
      }),
    ),
    slow_motion: trackMaterial(
      new THREE.MeshBasicMaterial({
        color: GLOW_COLORS.slow_motion,
        transparent: true,
        opacity: 0.35,
        depthWrite: false,
        side: THREE.DoubleSide,
        blending: THREE.AdditiveBlending,
      }),
    ),
  };

  const labelTextures: THREE.CanvasTexture[] = [];
  const labelMaterials = new Map<PickupKind, THREE.SpriteMaterial>();
  for (const kind of PICKUP_KINDS) {
    const texture = makeLabelTexture(PICKUP_LABELS[kind]);
    if (!texture) {
      continue;
    }
    labelTextures.push(texture);
    const material = trackMaterial(
      new THREE.SpriteMaterial({
        map: texture,
        transparent: true,
        depthTest: false,
        toneMapped: false,
      }),
    );
    labelMaterials.set(kind, material);
  }

  function makeIcon(kind: PickupKind): THREE.Group {
    const group = new THREE.Group();

    if (kind === "multiball") {
      const offsets: Array<[number, number]> = [
        [0, 0.14],
        [-0.15, -0.13],
        [0.15, -0.13],
      ];
      for (const [x, y] of offsets) {
        const ball = new THREE.Mesh(multiballGeo, darkMat);
        ball.position.set(x, y, -0.04);
        group.add(ball);
      }
    } else if (kind === "wide_paddle") {
      const bar = new THREE.Mesh(wideArrowGeo, darkMat);
      group.add(bar);
    } else {
      const top = new THREE.Mesh(hourglassTopGeo, darkMat);
      const bottom = new THREE.Mesh(hourglassBottomGeo, darkMat);
      group.add(top);
      group.add(bottom);
    }

    return group;
  }

  const iconBuilders: Record<PickupKind, () => THREE.Group> = {
    multiball: () => makeIcon("multiball"),
    wide_paddle: () => makeIcon("wide_paddle"),
    slow_motion: () => makeIcon("slow_motion"),
  };

  const slots: PickupSlot[] = [];
  const catchRings: CatchRing[] = [];

  function makeSlot(): PickupSlot {
    const group = new THREE.Group();
    group.visible = false;

    const barrel = new THREE.Mesh(barrelGeo, barrelMat);
    barrel.rotation.x = Math.PI / 2;
    barrel.castShadow = true;
    barrel.receiveShadow = true;
    group.add(barrel);

    const hoopA = new THREE.Mesh(hoopGeo, hoopMat);
    hoopA.position.z = -BARREL_LENGTH * 0.28;
    group.add(hoopA);
    const hoopB = new THREE.Mesh(hoopGeo, hoopMat);
    hoopB.position.z = BARREL_LENGTH * 0.28;
    group.add(hoopB);

    const top = new THREE.Group();
    top.position.y = DISC_Y;
    top.rotation.x = TILT;
    group.add(top);

    const disc = new THREE.Mesh(discGeo, discMats.multiball);
    disc.castShadow = true;
    disc.receiveShadow = true;
    top.add(disc);

    const discEdge = new THREE.Mesh(edgeGeo, edgeMat);
    top.add(discEdge);

    const icon = new THREE.Group();
    icon.position.z = DISC_HEIGHT / 2 + 0.002;
    top.add(icon);

    const glow = new THREE.Mesh(glowGeo, glowMats.multiball);
    glow.rotation.x = -Math.PI / 2;
    glow.visible = false;
    scene.add(glow);

    let label: THREE.Sprite | null = null;
    const anyLabelMaterial =
      labelMaterials.get("multiball") ??
      labelMaterials.get("wide_paddle") ??
      labelMaterials.get("slow_motion");
    if (anyLabelMaterial) {
      label = new THREE.Sprite(anyLabelMaterial);
      label.scale.set(3.0, 0.66, 1);
      label.position.set(1.95, DISC_Y, 0);
      label.renderOrder = 5;
      label.visible = false;
      group.add(label);
    }

    scene.add(group);
    return { group, top, disc, icon, glow, label, kind: null };
  }

  function ensureSlot(index: number): PickupSlot {
    while (slots.length <= index) {
      slots.push(makeSlot());
    }
    return slots[index];
  }

  function setSlotKind(slot: PickupSlot, kind: PickupKind): void {
    if (slot.kind === kind) {
      return;
    }
    for (let i = slot.icon.children.length - 1; i >= 0; i -= 1) {
      slot.icon.remove(slot.icon.children[i]);
    }
    const built = iconBuilders[kind]();
    const children = [...built.children];
    for (const child of children) {
      built.remove(child);
      slot.icon.add(child);
    }
    slot.disc.material = discMats[kind];
    slot.glow.material = glowMats[kind];
    const labelMaterial = labelMaterials.get(kind);
    if (slot.label) {
      if (labelMaterial) {
        slot.label.material = labelMaterial;
        slot.label.visible = slot.group.visible;
      } else {
        slot.label.visible = false;
      }
    }
    slot.kind = kind;
  }

  function hideSlot(slot: PickupSlot): void {
    slot.group.visible = false;
    slot.glow.visible = false;
    if (slot.label) {
      slot.label.visible = false;
    }
  }

  for (const kind of PICKUP_KINDS) {
    const slot = makeSlot();
    setSlotKind(slot, kind);
    hideSlot(slot);
    slots.push(slot);
  }

  function spawnCatchRing(kind: PickupKind, x: number, z: number): void {
    let ring: CatchRing | undefined;
    for (const r of catchRings) {
      if (r.age >= CATCH_DURATION) {
        ring = r;
        break;
      }
    }
    if (!ring) {
      if (catchRings.length < MAX_CATCH_RINGS) {
        const material = trackMaterial(
          new THREE.MeshBasicMaterial({
            color: GLOW_COLORS[kind],
            transparent: true,
            opacity: 0.9,
            depthWrite: false,
            side: THREE.DoubleSide,
            blending: THREE.AdditiveBlending,
          }),
        );
        const mesh = new THREE.Mesh(catchGeo, material);
        mesh.rotation.x = -Math.PI / 2;
        mesh.visible = false;
        mesh.frustumCulled = false;
        scene.add(mesh);
        ring = { mesh, material, age: CATCH_DURATION };
        catchRings.push(ring);
      } else {
        ring = catchRings[0];
      }
    }
    ring.age = 0;
    ring.material.color.setHex(GLOW_COLORS[kind]);
    ring.material.opacity = 0.9;
    ring.mesh.visible = true;
    ring.mesh.position.set(x, 0.04, z);
    ring.mesh.scale.set(1, 1, 1);
  }

  function updateCatchRings(dt: number): void {
    for (const ring of catchRings) {
      if (ring.age >= CATCH_DURATION) {
        ring.mesh.visible = false;
        continue;
      }
      ring.age += dt;
      const t = Math.min(1, ring.age / CATCH_DURATION);
      const scale = 0.6 + t * 3.4;
      ring.mesh.scale.set(scale, scale, scale);
      ring.material.opacity = 0.85 * (1 - t);
      if (ring.age >= CATCH_DURATION) {
        ring.mesh.visible = false;
      }
    }
  }

  function update(
    state: MatchState,
    field: Field,
    dt: number,
    time: number,
    reducedMotion: boolean,
  ): void {
    const pickups = state.pickups;

    for (let i = 0; i < pickups.length; i += 1) {
      const p = pickups[i];
      const slot = ensureSlot(i);
      setSlotKind(slot, p.kind);
      slot.group.visible = true;
      slot.glow.visible = true;
      if (slot.label) {
        slot.label.visible = labelMaterials.has(p.kind);
      }

      const [wx, wz] = toWorld(field, p.x, p.y);
      const bob = reducedMotion ? 0 : Math.sin(time * 2.2 + p.x * 0.01) * 0.05;

      slot.group.position.set(wx, FLOAT_Y + bob, wz);
      slot.group.rotation.y = 0;
      slot.top.rotation.x = TILT;
      slot.top.rotation.z = 0;

      if (slot.label) {
        const side = wx + 3.5 > field.width / 200 ? -1 : 1;
        slot.label.position.x = side * 1.95;
        slot.label.position.y = DISC_Y;
      }

      slot.glow.position.set(wx, 0.01, wz);
      const pulse = reducedMotion
        ? 1
        : 0.85 + Math.sin(time * 2.4 + p.y * 0.03) * 0.2;
      slot.glow.scale.set(pulse, pulse, pulse);
      const glowMat = slot.glow.material as THREE.MeshBasicMaterial;
      glowMat.opacity = reducedMotion ? 0.28 : 0.22 + (pulse - 0.85) * 0.6;
    }

    for (let i = pickups.length; i < slots.length; i += 1) {
      hideSlot(slots[i]);
    }

    updateCatchRings(dt);
  }

  function dispose(): void {
    for (const slot of slots) {
      scene.remove(slot.group);
      scene.remove(slot.glow);
    }
    for (const ring of catchRings) {
      scene.remove(ring.mesh);
    }
    for (const texture of labelTextures) {
      texture.dispose();
    }
    slots.length = 0;
    catchRings.length = 0;
    labelTextures.length = 0;
  }

  return {
    update,
    catch: spawnCatchRing,
    dispose,
  };
}
