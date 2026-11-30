import * as THREE from '../../vendor/three.module.min.js';
import { MeshBuilder } from '../world/mesh-builder.js';

// ---------------------------------------------------------------------------
// STRIDECRAFT's walking fortress.
// A multi-tiered voxel citadel: corner turrets, a raised helm keep, an open
// heart-core shrine, exhaust stacks, a boom-mounted harvester saw and four
// heavily armored mechanical legs. Hull blocks live in a small integer grid so
// the player can still saw pieces off and bolt new blocks on.
// ---------------------------------------------------------------------------

export const BLOCK = 1.25;

const TILE_OF = {
  stone: 'stone_brick',
  timber: 'timber_beam',
  plank: 'oak_plank',
  iron: 'iron_plate',
  brass: 'brass_trim',
  gold: 'goldstone',
  crystal: 'crystal_cyan',
  sail: 'sail',
  bark: 'bark',
  window: 'window',
  lamp: 'window',
  glass: 'glass',
  lantern: 'lantern',
  steel: 'iron_plate',
  grass: { top: 'grass_top', side: 'grass_side', bottom: 'dirt' },
};

const LEGS = [
  { id: 'FL', sx: -1, sz: -1, phase: 0.0, side: -1 },
  { id: 'FR', sx: 1, sz: -1, phase: 0.5, side: 1 },
  { id: 'BL', sx: -1, sz: 1, phase: 0.5, side: -1 },
  { id: 'BR', sx: 1, sz: 1, phase: 0.0, side: 1 },
];

function key(x, y, z) {
  return `${x},${y},${z}`;
}

function upTo(a, b) {
  return new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), b.clone().sub(a).normalize());
}

const AXIS_Z = new THREE.Vector3(0, 0, 1);
const AXIS_Y = new THREE.Vector3(0, 1, 0);

export class Fortress {
  constructor(scene, atlas, material, world, opts = {}) {
    this.scene = scene;
    this.atlas = atlas;
    this.material = material;
    this.world = world;
    this.group = new THREE.Group();
    this.group.name = 'fortress';
    scene.add(this.group);

    this.blocks = new Map();
    this.playerBuilt = 0;
    this.playerBuiltKeys = new Set();
    this.heading = opts.heading ?? 0;
    this.position = new THREE.Vector3(opts.x ?? 0, 0, opts.z ?? 0);
    this.heightOffset = 5.9;
    this.speed = 0;
    this.odometer = 0;
    this.anchored = true;
    this.boost = 0;
    this.hop = 0;
    this.hopVel = 0;
    this.sawActive = false;
    this.sawSpeed = 0;
    this.onFootLand = null;
    this.onSawDebris = null;
    this.onSmoke = null;
    this.footWorld = [new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()];
    this.legPrevLift = [0, 0, 0, 0];
    this.bodyTilt = new THREE.Vector2();
    this.smokeTimer = 0;
    this._qY = new THREE.Quaternion().setFromAxisAngle(AXIS_Y, Math.PI / 2);
    this._qSpin = new THREE.Quaternion();
    this._tmp = new THREE.Vector3();

    this.glowMaterial = new THREE.MeshBasicMaterial({ map: this.atlas.texture, vertexColors: true });

    this.buildStartingHull();
    this.buildHullMesh();
    this.buildBanner();
    this.buildLegs();
    this.buildSaw();
    this.buildThrusters();
    this.buildHeartCore();

    this.smokeAnchors = [-5, 5].map((x) => {
      const anchor = new THREE.Object3D();
      anchor.position.set(x * BLOCK, 11.4 * BLOCK, 4.5 * BLOCK);
      this.group.add(anchor);
      return anchor;
    });

    this.group.position.copy(this.position);
    this.group.rotation.y = this.heading;
    this.snapToTerrain();
    this.updateLegs(0.016, 0, 0);
  }

  // ---------------------------------------------------------------- hull ---
  buildStartingHull() {
    const add = (x, y, z, type = 'stone') => {
      this.blocks.set(key(x, y, z), type);
    };

    // Iron-strapped stone hull with an oak deck floor.
    for (let x = -6; x <= 6; x++) {
      for (let z = -8; z <= 8; z++) add(x, 0, z, 'stone');
    }
    for (let x = -5; x <= 5; x++) {
      for (let z = -7; z <= 7; z++) add(x, 0, z, 'plank');
    }
    for (let y = 1; y <= 4; y++) {
      for (let x = -6; x <= 6; x++) {
        add(x, y, -8, 'stone');
        add(x, y, 8, 'stone');
      }
      for (let z = -7; z <= 7; z++) {
        add(-6, y, z, 'stone');
        add(6, y, z, 'stone');
      }
    }

    // Stone corner quoins with brass banding.
    for (const [cx, cz] of [[-6, -8], [6, -8], [-6, 8], [6, 8]]) {
      for (let y = 1; y <= 4; y++) add(cx, y, cz, y % 2 === 0 ? 'brass' : 'stone');
    }

    // Timber framing: posts, rails, belt course.
    for (const z of [-8, -4, 0, 4, 8]) {
      for (let y = 1; y <= 4; y++) {
        add(-6, y, z, 'timber');
        add(6, y, z, 'timber');
      }
    }
    for (const x of [-6, -3, 0, 3, 6]) {
      for (let y = 1; y <= 4; y++) {
        add(x, y, -8, 'timber');
        add(x, y, 8, 'timber');
      }
    }
    for (let x = -6; x <= 6; x++) {
      add(x, 4, -8, 'timber');
      add(x, 4, 8, 'timber');
    }
    for (let z = -7; z <= 7; z++) {
      add(-6, 4, z, 'timber');
      add(6, 4, z, 'timber');
    }

    // External buttresses give the hull silhouette depth.
    for (const x of [-7, 7]) {
      for (const z of [-6, -2, 2, 6]) {
        add(x, 0, z, 'stone');
        add(x, 1, z, 'timber');
        if (Math.abs(z) === 2) add(x, 2, z, 'timber');
      }
    }
    for (const z of [-9, 9]) {
      for (const x of [-4, 0, 4]) {
        add(x, 0, z, 'stone');
        add(x, 1, z, 'timber');
      }
    }

    // Deck with the open heart chamber.
    for (let x = -6; x <= 6; x++) {
      for (let z = -8; z <= 8; z++) {
        if (x >= -2 && x <= 2 && z >= -2 && z <= 2) continue;
        add(x, 5, z, 'plank');
      }
    }
    for (let x = -3; x <= 3; x++) {
      for (let z = -3; z <= 3; z++) {
        const rim = Math.abs(x) === 3 || Math.abs(z) === 3;
        const hole = Math.abs(x) <= 2 && Math.abs(z) <= 2;
        if (rim && !hole) add(x, 5, z, 'gold');
      }
    }

    // Deck battlements.
    for (let x = -6; x <= 6; x += 2) {
      add(x, 6, -8, 'stone');
      add(x, 6, 8, 'stone');
    }
    for (let z = -8; z <= 8; z += 2) {
      add(-6, 6, z, 'stone');
      add(6, 6, z, 'stone');
    }

    // Four raised corner turret towers.
    for (const [sx, sz] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) {
      const cx = sx * 5;
      const cz = sz * 7;
      for (let y = 6; y <= 10; y++) {
        for (let dx = -1; dx <= 1; dx++) {
          for (let dz = -1; dz <= 1; dz++) {
            if (Math.abs(dx) !== 1 && Math.abs(dz) !== 1) continue;
            const X = cx + dx;
            const Z = cz + dz;
            if (Math.abs(X) > 6 || Math.abs(Z) > 8) continue;
            add(X, y, Z, y === 9 ? 'timber' : 'stone');
          }
        }
      }
      // Crenellations.
      for (let dx = -1; dx <= 1; dx += 2) {
        for (let dz = -1; dz <= 1; dz += 2) {
          const X = cx + dx;
          const Z = cz + dz;
          if (Math.abs(X) <= 6 && Math.abs(Z) <= 8) add(X, 11, Z, 'stone');
        }
      }
      add(cx, 11, cz, 'brass');
      add(cx, 12, cz, 'gold');
      // Glowing turret window on the outer face.
      const wx = cx + sx;
      const wz = cz + sz;
      if (Math.abs(wx) <= 6) add(wx, 8, cz, 'window');
      if (Math.abs(wz) <= 8) add(cx, 8, wz, 'window');
    }

    // Rear-center helm keep / command bridge.
    for (let y = 6; y <= 10; y++) {
      for (let x = -3; x <= 3; x++) {
        for (let z = 5; z <= 8; z++) {
          const edge = Math.abs(x) === 3 || z === 5 || z === 8;
          if (!edge) continue;
          add(x, y, z, y === 6 ? 'stone' : y === 10 ? 'timber' : 'plank');
        }
      }
    }
    // Keep windows and doorway.
    for (const wx of [-2, 0, 2]) add(wx, 8, 5, 'window');
    for (const wz of [6, 7]) {
      add(-3, 8, wz, 'window');
      add(3, 8, wz, 'window');
    }
    this.blocks.delete(key(0, 6, 5));
    this.blocks.delete(key(0, 7, 5));
    // Balcony overhang with brass rail.
    for (let x = -4; x <= 4; x++) add(x, 8, 4, 'plank');
    for (const x of [-4, -2, 0, 2, 4]) add(x, 9, 4, 'brass');
    for (const x of [-4, 4]) add(x, 7, 4, 'timber');

    // Sloped keep roof.
    for (let x = -4; x <= 4; x++) {
      for (let z = 4; z <= 9; z++) add(x, 11, z, 'timber');
    }
    for (let x = -3; x <= 3; x++) {
      for (let z = 5; z <= 8; z++) add(x, 12, z, 'timber');
    }
    for (let x = -2; x <= 2; x++) {
      for (let z = 6; z <= 8; z++) add(x, 13, z, 'timber');
    }
    for (let x = -1; x <= 1; x++) {
      for (let z = 6; z <= 7; z++) add(x, 14, z, 'brass');
    }
    add(0, 15, 6, 'gold');

    // Twin exhaust stacks.
    for (const x of [-5, 5]) {
      for (let z = 4; z <= 5; z++) {
        for (let y = 6; y <= 10; y++) add(x, y, z, 'iron');
        add(x, 9, z, 'brass');
        add(x, 10, z, 'iron');
      }
    }

    // Mast and yardarms.
    for (let y = 6; y <= 15; y++) add(0, y, 2, 'timber');
    for (let x = -3; x <= 3; x++) add(x, 12, 2, 'timber');
    for (const x of [-2, 2]) add(x, 11, 2, 'timber');

    // Lantern sconces along the hull walls.
    for (const z of [-6, -2, 2, 6]) {
      add(-6, 3, z, 'lamp');
      add(6, 3, z, 'lamp');
    }
    for (const x of [-3, 0, 3]) {
      add(x, 3, -8, 'lamp');
      add(x, 3, 8, 'lamp');
    }

    // Heart-core shrine: iron pit, corner posts and brass rails.
    for (let x = -2; x <= 2; x++) {
      for (let z = -2; z <= 2; z++) add(x, 4, z, 'iron');
    }
    for (const [px, pz] of [[-2, -2], [2, -2], [-2, 2], [2, 2]]) {
      for (let y = 5; y <= 7; y++) add(px, y, pz, 'iron');
      add(px, 8, pz, 'brass');
    }
    for (let x = -2; x <= 2; x++) {
      add(x, 7, -2, 'brass');
      add(x, 7, 2, 'brass');
    }
    for (let z = -2; z <= 2; z++) {
      add(-2, 7, z, 'brass');
      add(2, 7, z, 'brass');
    }
    add(0, 5, 0, 'gold');
    add(0, 6, 0, 'brass');

    // Ship-like prow.
    for (let y = 0; y <= 4; y++) {
      for (let x = -4; x <= 4; x++) {
        if (y <= 3 || Math.abs(x) <= 3) add(x, y, -9, y === 4 ? 'plank' : 'stone');
      }
    }
    for (let y = 0; y <= 3; y++) {
      for (let x = -3; x <= 3; x++) {
        if (y <= 2 || Math.abs(x) <= 2) add(x, y, -10, y === 3 ? 'plank' : 'stone');
      }
    }
    for (let y = 0; y <= 2; y++) {
      for (let x = -1; x <= 1; x++) add(x, y, -11, y === 2 ? 'brass' : 'stone');
    }
    add(0, 3, -11, 'gold');
    for (let x = -4; x <= 4; x += 2) add(x, 5, -9, 'stone');
    for (const x of [-4, 4]) {
      add(x, 5, -9, 'timber');
      add(x, 6, -9, 'stone');
    }
  }

  buildHullMesh() {
    if (this.hullMesh) {
      this.group.remove(this.hullMesh);
      this.hullMesh.geometry.dispose();
    }
    if (this.glowMesh) {
      this.group.remove(this.glowMesh);
      this.glowMesh.geometry.dispose();
    }

    const b = new MeshBuilder(this.atlas);
    const glow = new MeshBuilder(this.atlas);
    for (const [k, type] of this.blocks) {
      const [x, y, z] = k.split(',').map(Number);
      const cx = (x + 0.5) * BLOCK;
      const cy = (y + 0.5) * BLOCK;
      const cz = (z + 0.5) * BLOCK;
      const size = BLOCK * 0.995;
      if (type === 'window' || type === 'lamp') {
        glow.addBox(cx, cy, cz, size, size, size, 'window', { seg: false });
      } else {
        b.addBox(cx, cy, cz, size, size, size, TILE_OF[type] || 'stone_brick', { seg: false });
      }
    }

    // Rigging, square sail and mast-top details (separate meshes so they can
    // be hidden when the hull is empty).
    const sailB = new MeshBuilder(this.atlas);
    sailB.addBox(0, 9.7 * BLOCK, 3.0 * BLOCK, 7.0 * BLOCK, 4.8 * BLOCK, 0.22 * BLOCK, 'sail', { seg: false });
    const sailGeo = sailB.build();
    if (sailGeo) {
      const sail = new THREE.Mesh(sailGeo, this.material);
      sail.castShadow = true;
      sail.name = 'fortress_sail';
      this.group.add(sail);
      this.sailMesh = sail;
    }

    const riggingB = new MeshBuilder(this.atlas);
    riggingB.addBox(0, 12.5 * BLOCK, 2.5 * BLOCK, 8.6 * BLOCK, 0.34 * BLOCK, 0.34 * BLOCK, 'timber_beam', { seg: false });
    riggingB.addBox(0, 12.0 * BLOCK, 3.0 * BLOCK, 7.0 * BLOCK, 0.22 * BLOCK, 0.22 * BLOCK, 'timber_beam', { seg: false });
    riggingB.addBox(0, 15.15 * BLOCK, 2 * BLOCK, 1.3 * BLOCK, 0.5 * BLOCK, 1.3 * BLOCK, 'brass_trim', { seg: false });
    riggingB.addBox(0, 15.6 * BLOCK, 2 * BLOCK, 0.4 * BLOCK, 0.9 * BLOCK, 0.4 * BLOCK, 'goldstone', { seg: false });
    const riggingGeo = riggingB.build();
    if (riggingGeo) {
      const rigging = new THREE.Mesh(riggingGeo, this.material);
      rigging.castShadow = true;
      rigging.name = 'fortress_rigging';
      this.group.add(rigging);
      this.riggingMesh = rigging;
    }

    // Windlass on the foredeck.
    b.addBox(0, 5.9 * BLOCK, -6.4 * BLOCK, 0.4 * BLOCK, 0.4 * BLOCK, 1.8 * BLOCK, 'brass_trim', { seg: false });

    const hullGeo = b.build();
    this.hullMesh = new THREE.Mesh(hullGeo || new THREE.BufferGeometry(), this.material);
    this.hullMesh.castShadow = true;
    this.hullMesh.receiveShadow = true;
    this.hullMesh.name = 'fortress_hull';
    this.group.add(this.hullMesh);
    this.updateRiggingVisibility();

    const glowGeo = glow.build();
    if (this.glowMesh) {
      this.group.remove(this.glowMesh);
      this.glowMesh.geometry.dispose();
    }
    if (glowGeo) {
      this.glowMesh = new THREE.Mesh(
        glowGeo,
        this.glowMaterial,
      );
      this.glowMesh.name = 'fortress_glow';
      this.group.add(this.glowMesh);
    } else {
      this.glowMesh = null;
    }
    this.updateRiggingVisibility();
  }

  updateRiggingVisibility() {
    const empty = this.blocks.size === 0;
    if (this.sailMesh) this.sailMesh.visible = !empty;
    if (this.riggingMesh) this.riggingMesh.visible = !empty;
    if (this.banner) this.banner.visible = !empty;
  }


  buildBanner() {
    const b = new MeshBuilder(this.atlas);
    const stripes = 6;
    for (let i = 0; i < stripes; i++) {
      b.addBox(-2.4 + i * 0.8 + 0.4, -0.95, 0, 0.8, 1.9, 0.16, i % 2 === 0 ? 'goldstone' : 'banner_teal', { seg: false });
    }
    b.addBox(-1.2, -2.15, 0, 0.7, 0.6, 0.14, 'banner_teal', { seg: false });
    b.addBox(0.7, -2.05, 0, 0.6, 0.5, 0.14, 'goldstone', { seg: false });
    b.addBox(0, 0.12, 0, 4.9, 0.18, 0.22, 'brass_trim', { seg: false });
    const mesh = new THREE.Mesh(b.build(), this.material);
    mesh.castShadow = true;
    const banner = new THREE.Group();
    banner.position.set(0, 14.4 * BLOCK, 3.0 * BLOCK);
    banner.add(mesh);
    this.group.add(banner);
    this.banner = banner;
  }

  blockCellFromHit(point, normal, mode) {
    const inv = this.group.quaternion.clone().invert();
    const local = this.group.worldToLocal(point.clone());
    const n = normal.clone().applyQuaternion(inv);
    const push = mode === 'build' ? BLOCK * 0.45 : -BLOCK * 0.45;
    local.addScaledVector(n, push);
    return {
      x: Math.floor(local.x / BLOCK),
      y: Math.floor(local.y / BLOCK),
      z: Math.floor(local.z / BLOCK),
    };
  }

  addBlock(cell, type = 'stone') {
    const k = key(cell.x, cell.y, cell.z);
    if (this.blocks.has(k)) return false;
    if (cell.y < -3 || cell.y > 24 || Math.abs(cell.x) > 16 || Math.abs(cell.z) > 18) return false;
    this.blocks.set(k, type);
    this.playerBuiltKeys.add(k);
    this.playerBuilt++;
    this.buildHullMesh();
    return true;
  }

  removeBlock(cell) {
    const k = key(cell.x, cell.y, cell.z);
    if (!this.blocks.has(k)) return false;
    this.blocks.delete(k);
    if (this.playerBuiltKeys.has(k)) {
      this.playerBuiltKeys.delete(k);
      this.playerBuilt--;
    }
    this.buildHullMesh();
    return true;
  }

  get blockCount() {
    return this.blocks.size;
  }

  // ---------------------------------------------------------------- legs ---
  buildLegs() {
    const upper = new MeshBuilder(this.atlas);
    upper.addBox(0, 0, 0, 1.4, 1, 1.4, 'iron_plate', { seg: false });
    upper.addBox(0, 0.43, 0, 1.65, 0.16, 1.65, 'brass_trim', { seg: false });
    upper.addBox(0, -0.43, 0, 1.6, 0.18, 1.6, 'brass_trim', { seg: false });
    upper.addBox(0, 0.1, 0, 1.75, 0.55, 0.6, 'brass_trim', { seg: false });
    upper.addBox(0, 0.1, 0, 0.6, 0.55, 1.75, 'brass_trim', { seg: false });
    upper.addBox(0, 0.28, 0, 1.15, 0.24, 1.15, 'dark_iron', { seg: false });
    this.upperGeo = upper.build();

    const lower = new MeshBuilder(this.atlas);
    lower.addBox(0, 0, 0, 1.05, 1, 1.05, 'iron_plate', { seg: false });
    lower.addBox(0, 0.44, 0, 1.38, 0.22, 1.38, 'brass_trim', { seg: false });
    lower.addBox(0, -0.44, 0, 1.32, 0.24, 1.32, 'brass_trim', { seg: false });
    lower.addBox(0.48, 0, 0.48, 0.2, 1, 0.2, 'dark_iron', { seg: false });
    lower.addBox(-0.48, 0, 0.48, 0.2, 1, 0.2, 'dark_iron', { seg: false });
    lower.addBox(0.48, 0, -0.48, 0.2, 1, 0.2, 'brass_trim', { seg: false });
    lower.addBox(-0.48, 0, -0.48, 0.2, 1, 0.2, 'brass_trim', { seg: false });
    lower.addBox(0, 0.18, 0, 1.15, 0.32, 1.15, 'stone_brick', { seg: false });
    this.lowerGeo = lower.build();

    const foot = new MeshBuilder(this.atlas);
    foot.addBox(0, 0, 0, 2.5, 0.6, 3.0, 'iron_plate', { seg: false });
    foot.addBox(0, 0.42, 0, 1.9, 0.32, 2.3, 'stone_brick', { seg: false });
    foot.addBox(0, 0.72, 0, 1.2, 0.6, 1.2, 'brass_trim', { seg: false });
    for (const fx of [-0.85, 0, 0.85]) {
      foot.addBox(fx, -0.05, -1.75, 0.55, 0.5, 1.0, 'dark_iron', { seg: false });
      foot.addBox(fx, -0.2, -2.15, 0.42, 0.3, 0.5, 'brass_trim', { seg: false });
    }
    foot.addBox(0, -0.02, 1.6, 1.9, 0.5, 0.7, 'dark_iron', { seg: false });
    for (const fx of [-1.22, 1.22]) {
      foot.addBox(fx, 0.1, 0, 0.18, 0.5, 2.0, 'brass_trim', { seg: false });
    }
    this.footGeo = foot.build();

    // Knee gear / joint disc.
    const gear = new MeshBuilder(this.atlas);
    for (let i = 0; i < 12; i++) {
      const a = (i / 12) * Math.PI * 2;
      gear.addBox(Math.cos(a) * 0.92, Math.sin(a) * 0.92, 0, 0.58, 0.58, 0.5, 'brass_trim', { seg: false });
    }
    gear.addBox(0, 0, 0, 0.95, 0.95, 0.7, 'dark_iron', { seg: false });
    gear.addBox(0, 0, 0.36, 0.45, 0.45, 0.2, 'goldstone', { seg: false });
    this.gearGeo = gear.build();

    const bracket = new MeshBuilder(this.atlas);
    bracket.addBox(0, 0, 0, 2.3, 1.6, 2.3, 'brass_trim', { seg: false });
    bracket.addBox(0, 0.2, 0, 1.9, 0.8, 2.6, 'dark_iron', { seg: false });
    bracket.addBox(0, -0.55, 0, 2.7, 0.35, 2.7, 'brass_trim', { seg: false });
    this.bracketGeo = bracket.build();

    this.legs = LEGS.map((def) => {
      const hip = new THREE.Vector3(def.sx * 6.9 * BLOCK, 0.35, def.sz * 6.2 * BLOCK);
      const bracket = new THREE.Mesh(this.bracketGeo, this.material);
      bracket.castShadow = true;
      bracket.position.copy(hip);
      this.group.add(bracket);

      const upperMesh = new THREE.Mesh(this.upperGeo, this.material);
      const lowerMesh = new THREE.Mesh(this.lowerGeo, this.material);
      const footMesh = new THREE.Mesh(this.footGeo, this.material);
      const gearMesh = new THREE.Mesh(this.gearGeo, this.material);
      for (const m of [upperMesh, lowerMesh, footMesh, gearMesh]) {
        m.castShadow = true;
        m.receiveShadow = true;
        this.group.add(m);
      }
      gearMesh.position.copy(hip);
      const base = new THREE.Vector3(def.sx * 8.7 * BLOCK, 0, def.sz * 6.4 * BLOCK);
      return {
        ...def,
        hip,
        base,
        upper: upperMesh,
        lower: lowerMesh,
        foot: footMesh,
        gear: gearMesh,
        bracket,
      };
    });
  }

  updateLegs(dt, time, moving) {
    const yaw = this.heading;
    const cos = Math.cos(yaw);
    const sin = Math.sin(yaw);
    const stride = moving ? 1.55 : 0;
    const lift = moving ? 1.25 : 0;

    // Gather per-foot ground heights to dynamically reduce body heightOffset on
    // uneven slopes and prevent legs from floating.
    const footGrounds = [];
    for (let i = 0; i < this.legs.length; i++) {
      const leg = this.legs[i];
      const phase = (this.odometer + leg.phase) % 1;
      const angle = phase * Math.PI * 2;

      const localX = leg.base.x;
      const localZ = leg.base.z + Math.cos(angle) * stride;
      const wx = this.position.x + localX * cos - localZ * sin;
      const wz = this.position.z + localX * sin + localZ * cos;
      const ground = this.world.heightAt(wx, wz);
      footGrounds.push(ground);

      // Increase leg reach so legs can span uneven ground without floating.
      let targetY = ground + 0.35 - this.group.position.y;
      const liftAmount = moving ? Math.max(0, Math.sin(angle)) * lift : 0;
      targetY += liftAmount;
      // Dynamically reduce body heightOffset based on ground height spread.
      if (this.anchored) {
        const minGround = Math.min(...footGrounds);
        const maxGround = Math.max(...footGrounds);
        const spread = maxGround - minGround;
        const adjustedOffset = this.heightOffset - spread * 0.5;
        targetY = Math.min(targetY, -adjustedOffset + 0.45);
      }
      targetY = Math.max(-11, Math.min(-1, targetY));

      const target = new THREE.Vector3(localX, targetY, localZ);
      this.footWorld[i].set(wx, ground, wz);

      const hip = leg.hip;
      const d = target.clone().sub(hip);
      const dist = Math.min(d.length(), 11.0);
      const dir = d.clone().normalize();
      const outward = new THREE.Vector3(leg.side, -0.15, 0).normalize();
      const perp = outward.clone().sub(dir.clone().multiplyScalar(outward.dot(dir)));
      if (perp.lengthSq() < 1e-4) perp.set(0, 0, 1);
      perp.normalize();

      const l1 = 4.5;
      const l2 = 5.0;
      const a = (l1 * l1 - l2 * l2 + dist * dist) / (2 * dist);
      const hgt = Math.sqrt(Math.max(0.2, l1 * l1 - a * a));
      const kneePos = hip.clone().addScaledVector(dir, a).addScaledVector(perp, hgt);
      const ankle = hip.clone().addScaledVector(dir, dist);

      leg.upper.position.copy(hip).add(kneePos).multiplyScalar(0.5);
      leg.upper.quaternion.copy(upTo(hip, kneePos));
      leg.upper.scale.set(1, hip.distanceTo(kneePos), 1);

      leg.lower.position.copy(kneePos).add(ankle).multiplyScalar(0.5);
      leg.lower.quaternion.copy(upTo(kneePos, ankle));
      leg.lower.scale.set(1, kneePos.distanceTo(ankle), 1);

      leg.gear.position.copy(kneePos);
      this._qSpin.setFromAxisAngle(AXIS_Z, -(this.odometer * Math.PI * 2 + i * 0.7));
      leg.gear.quaternion.copy(this._qY).multiply(this._qSpin);

      leg.foot.position.copy(ankle);
      leg.foot.position.y += 0.1;
      leg.foot.rotation.set(0, 0, 0);

      const sinNow = Math.sin(angle);
      if (moving && this.legPrevLift[i] > 0.35 && sinNow <= 0.35 && this.onFootLand) {
        this.onFootLand(this.footWorld[i].clone());
      }
      this.legPrevLift[i] = moving ? sinNow : 0;
    }
  }

  // ----------------------------------------------------------------- saw ---
  buildSaw() {
    // Boom arms reaching out over the prow.
    const boom = new MeshBuilder(this.atlas);
    for (const sx of [-1, 1]) {
      boom.addBox(sx * 2.2, 0.95, -14.6, 0.72, 0.72, 5.8, 'iron_plate', { seg: false });
      boom.addBox(sx * 2.2, 1.55, -14.0, 0.45, 0.45, 4.6, 'brass_trim', { seg: false });
      for (let k = 0; k < 4; k++) {
        boom.addBox(sx * 2.2, 0.55 - k * 0.16, -12.1 - k * 0.4, 0.55, 0.55, 0.6, 'dark_iron', { seg: false });
      }
      boom.addBox(sx * 2.2, 0.4, -12.0, 0.9, 0.9, 0.9, 'stone_brick', { seg: false });
    }
    boom.addBox(0, 1.2, -16.5, 4.9, 0.6, 0.6, 'brass_trim', { seg: false });
    boom.addBox(0, 0.7, -12.6, 4.6, 0.65, 0.65, 'timber_beam', { seg: false });
    // Metal top guard arcing over the blade.
    for (let k = 0; k <= 6; k++) {
      const a = Math.PI * (0.1 + (0.8 * k) / 6);
      boom.addBox(Math.cos(a) * 3.95, 1.0 + Math.sin(a) * 3.95, -17.1, 1.05, 1.05, 1.45, 'dark_iron', { seg: false });
    }
    boom.addBox(-3.6, 2.5, -16.3, 0.35, 0.35, 2.8, 'brass_trim', { seg: false });
    boom.addBox(3.6, 2.5, -16.3, 0.35, 0.35, 2.8, 'brass_trim', { seg: false });
    const boomMesh = new THREE.Mesh(boom.build(), this.material);
    boomMesh.castShadow = true;
    boomMesh.receiveShadow = true;
    this.group.add(boomMesh);
    this.boomMesh = boomMesh;

    const saw = new THREE.Group();
    saw.position.set(0, 1.0, -17.2);
    const spin = new THREE.Group();
    saw.add(spin);

    const blade = new MeshBuilder(this.atlas);
    for (let i = 0; i < 14; i++) {
      const a = (i / 14) * Math.PI * 2;
      blade.addBox(Math.cos(a) * 2.1, Math.sin(a) * 2.1, 0, 1.15, 1.15, 0.34, 'dark_iron', { seg: false });
      blade.addBox(Math.cos(a) * 2.75, Math.sin(a) * 2.75, 0, 1.0, 1.0, 0.26, 'iron_plate', { seg: false });
    }
    for (let i = 0; i < 16; i++) {
      const a = (i / 16) * Math.PI * 2;
      blade.addBox(Math.cos(a) * 3.15, Math.sin(a) * 3.15, 0, 0.62, 0.62, 0.24, 'iron_plate', { seg: false });
      blade.addBox(Math.cos(a) * 3.5, Math.sin(a) * 3.5, 0, 0.3, 0.3, 0.2, 'brass_trim', { seg: false });
    }
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2 + 0.3;
      blade.addBox(Math.cos(a) * 1.2, Math.sin(a) * 1.2, 0, 1.0, 1.0, 0.38, 'iron_plate', { seg: false });
    }
    blade.addBox(0, 0, 0, 1.7, 1.7, 0.5, 'brass_trim', { seg: false });
    blade.addBox(0, 0, 0.3, 0.8, 0.8, 0.22, 'goldstone', { seg: false });
    const bladeMesh = new THREE.Mesh(blade.build(), this.material);
    bladeMesh.castShadow = true;
    spin.add(bladeMesh);

    this.saw = saw;
    this.sawSpin = spin;
    this.sawDisc = bladeMesh;
    this.group.add(saw);
    this.sawTip = new THREE.Vector3(0, 1.0, -17.2);
  }

  setSaw(active) {
    this.sawActive = active;
  }

  // ------------------------------------------------------------ thrusters ---
  buildThrusters() {
    this.thrusters = [];
    const nozzleBuilder = new MeshBuilder(this.atlas);
    nozzleBuilder.addBox(0, 0, 0, 1.9, 1.9, 3.0, 'iron_plate', { seg: false });
    nozzleBuilder.addBox(0, 0, -1.45, 2.3, 2.3, 0.55, 'brass_trim', { seg: false });
    nozzleBuilder.addBox(0, 0, 1.5, 2.0, 2.0, 0.32, 'dark_iron', { seg: false });
    nozzleBuilder.addBox(0, 0, 0.2, 2.35, 0.34, 2.3, 'brass_trim', { seg: false });
    const nozzleGeo = nozzleBuilder.build();

    const plumeMat = new THREE.MeshBasicMaterial({
      color: 0x5cf6ff,
      transparent: true,
      opacity: 0.5,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      side: THREE.DoubleSide,
    });

    // Only the two rear nozzles carry a point light, keeping the scene's
    // light count (and shader cost) unchanged from the cheaper model.
    const mounts = [
      { pos: [-3.4, 1.5, 9.9], rot: 0, scale: 1.0, phase: 0, lit: true },
      { pos: [3.4, 1.5, 9.9], rot: 0, scale: 1.0, phase: 1.7, lit: true },
      { pos: [-4.6, -0.9, 6.2], rot: -0.75, scale: 0.78, phase: 0.8, lit: false },
      { pos: [4.6, -0.9, 6.2], rot: -0.75, scale: 0.78, phase: 2.4, lit: false },
    ];

    for (const mount of mounts) {
      const g = new THREE.Group();
      g.position.set(...mount.pos);
      g.rotation.x = mount.rot;
      g.scale.setScalar(mount.scale);
      const nozzle = new THREE.Mesh(nozzleGeo, this.material);
      nozzle.castShadow = true;
      g.add(nozzle);

      const glow = new THREE.Mesh(new THREE.CircleGeometry(0.85, 14), new THREE.MeshBasicMaterial({ color: 0x9ffdff }));
      glow.position.z = 1.68;
      g.add(glow);

      const plume = new THREE.Mesh(new THREE.ConeGeometry(0.95, 5.2, 10, 1, true), plumeMat.clone());
      plume.rotation.x = Math.PI / 2;
      plume.position.z = 4.4;
      g.add(plume);

      let light = null;
      if (mount.lit) {
        light = new THREE.PointLight(0x38f9ff, 1.8, 24, 2);
        light.position.z = 2.0;
        g.add(light);
      }

      this.group.add(g);
      this.thrusters.push({ group: g, plume, glow, light, phase: mount.phase });
    }
  }

  // ----------------------------------------------------------- heart core ---
  buildHeartCore() {
    const coreGroup = new THREE.Group();
    coreGroup.position.set(0, 7.35 * BLOCK, 0);

    const shell = new THREE.Mesh(
      new THREE.OctahedronGeometry(1.75, 0),
      new THREE.MeshBasicMaterial({ color: 0x38f9ff }),
    );
    shell.name = 'heart_core';
    coreGroup.add(shell);

    const inner = new THREE.Mesh(
      new THREE.OctahedronGeometry(0.85, 0),
      new THREE.MeshBasicMaterial({ color: 0xffd76a }),
    );
    coreGroup.add(inner);

    const halo = new THREE.Mesh(
      new THREE.OctahedronGeometry(2.5, 0),
      new THREE.MeshBasicMaterial({
        color: 0x7ff4ff,
        transparent: true,
        opacity: 0.18,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      }),
    );
    coreGroup.add(halo);

    const ring = new THREE.Mesh(
      new THREE.TorusGeometry(2.15, 0.1, 6, 26),
      new THREE.MeshBasicMaterial({ color: 0x9bfcff, transparent: true, opacity: 0.8 }),
    );
    ring.rotation.x = Math.PI / 2;
    ring.position.y = -0.9;
    coreGroup.add(ring);

    const ringGold = new THREE.Mesh(
      new THREE.TorusGeometry(1.45, 0.07, 6, 22),
      new THREE.MeshBasicMaterial({ color: 0xffd76a, transparent: true, opacity: 0.75 }),
    );
    ringGold.rotation.set(Math.PI / 2, 0, 0);
    coreGroup.add(ringGold);

    const light = new THREE.PointLight(0x38f9ff, 6.5, 36, 2);
    coreGroup.add(light);

    this.core = { group: coreGroup, shell, inner, halo, ring, ringGold, light };
    this.group.add(coreGroup);
  }

  // -------------------------------------------------------------- motion ---
  snapToTerrain() {
    const h = this.world.heightAt(this.position.x, this.position.z);
    this.position.y = h + this.heightOffset;
    this.group.position.copy(this.position);
    this.group.rotation.y = this.heading;
  }

  forwardVector(out = new THREE.Vector3()) {
    return out.set(-Math.sin(this.heading), 0, -Math.cos(this.heading));
  }

  drive(dt, throttle, turn) {
    if (this.anchored) {
      this.speed = 0;
      return;
    }
    this.heading += turn * 1.15 * dt;
    const targetSpeed = throttle * 6.4;
    this.speed += (targetSpeed - this.speed) * Math.min(1, dt * 4.5);
    if (Math.abs(this.speed) < 0.05) this.speed = 0;

    const fwd = this.forwardVector();
    this.position.x += fwd.x * this.speed * dt;
    this.position.z += fwd.z * this.speed * dt;
    this.position.x = Math.max(-120, Math.min(120, this.position.x));
    this.position.z = Math.max(-120, Math.min(120, this.position.z));

    const ground = this.world.heightAt(this.position.x, this.position.z);
    const targetY = ground + this.heightOffset - this.boost * 0.9;
    this.position.y += (targetY - this.position.y) * Math.min(1, dt * 4.0);
    this.group.position.copy(this.position);
    this.group.rotation.y = this.heading;

    const ahead = this.world.heightAt(this.position.x + fwd.x * 8, this.position.z + fwd.z * 8);
    const behind = this.world.heightAt(this.position.x - fwd.x * 8, this.position.z - fwd.z * 8);
    const slope = (ahead - behind) / 16;
    this.bodyTilt.x += (THREE.MathUtils.clamp(-slope, -0.13, 0.13) - this.bodyTilt.x) * Math.min(1, dt * 3);
    this.group.rotation.x = this.bodyTilt.x;
    this.group.rotation.y = this.heading;
  }

  leap() {
    if (this.hop > 0.05) return false;
    this.hopVel = 8.6;
    this.boost = 1;
    return true;
  }

  update(dt, time, moving) {
    this.odometer += Math.abs(this.speed) * dt * 0.42;

    // Thruster-assisted leap arc.
    if (this.hop > 0 || this.hopVel !== 0) {
      this.hopVel -= 25 * dt;
      this.hop += this.hopVel * dt;
      if (this.hop <= 0) {
        this.hop = 0;
        this.hopVel = 0;
      }
    }
    this.group.position.y = this.position.y + this.hop;

    // Saw spin.
    const sawTarget = this.sawActive ? 15 : 3.4;
    this.sawSpeed += (sawTarget - this.sawSpeed) * Math.min(1, dt * 5);
    if (this.sawSpin) this.sawSpin.rotation.z -= this.sawSpeed * dt;

    // Thrusters: idle anchored, bright while striding, flaring on a leap.
    for (const t of this.thrusters) {
      const base = this.anchored ? 0.22 : 1;
      const strength = this.boost > 0.05 ? 1.7 : base;
      const flicker = 0.82 + Math.sin(time * 24 + t.phase) * 0.14;
      t.plume.scale.set(0.7 + strength * 0.45, 0.85 + strength * 0.95, 0.7 + strength * 0.45);
      t.plume.material.opacity = Math.min(0.8, (0.05 + strength * 0.34) * flicker);
      t.glow.scale.setScalar(0.7 + strength * 0.45);
      if (t.light) t.light.intensity = 0.3 + strength * 2.7;
    }

    // Heart core.
    if (this.core) {
      this.core.shell.rotation.y += dt * 0.9;
      this.core.shell.rotation.x += dt * 0.25;
      this.core.inner.rotation.y -= dt * 1.5;
      this.core.inner.rotation.x += dt * 0.7;
      this.core.halo.rotation.y -= dt * 0.5;
      this.core.halo.rotation.z += dt * 0.2;
      this.core.ring.rotation.z += dt * 0.8;
      this.core.ringGold.rotation.z -= dt * 1.2;
      const pulse = 1 + Math.sin(time * 2.4) * 0.05;
      this.core.shell.scale.setScalar(pulse);
      this.core.light.intensity = 5.6 + Math.sin(time * 2.4) * 1.4;
    }

    // Banner sway.
    if (this.banner) {
      this.banner.rotation.y = Math.sin(time * 2.2) * 0.16;
      this.banner.rotation.z = Math.sin(time * 1.7 + 0.8) * 0.05;
    }

    // Exhaust smoke while striding.
    if (this.onSmoke && !this.anchored && Math.abs(this.speed) > 0.6) {
      this.smokeTimer -= dt;
      if (this.smokeTimer <= 0) {
        this.smokeTimer = 0.16;
        for (const anchor of this.smokeAnchors) {
          anchor.getWorldPosition(this._tmp);
          this._tmp.x += (Math.random() - 0.5) * 0.4;
          this._tmp.z += (Math.random() - 0.5) * 0.4;
          this.onSmoke(this._tmp.clone());
        }
      }
    }

    this.updateLegs(dt, time, moving);
    if (this.boost > 0) this.boost = Math.max(0, this.boost - dt * 0.7);
  }

  setAnchored(anchored) {
    this.anchored = anchored;
  }
}
