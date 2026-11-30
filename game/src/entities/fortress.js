// STRIDECRAFT — the walking fortress.
//
// A voxel citadel on four mechanical legs. The legs are solved with two-bone
// inverse kinematics every frame, so each foot plants on the terrain under it
// however steep the ground is; the body averages the four foot heights and
// tilts to match the slope.
//
// Local space: the fortress root sits at the ground contact centre. +X is the
// starboard side, -Z is forward (the prow). The deck grid uses 1.25 unit cells
// addressed by integer {x, y, z}, y = 0 being the first layer above the deck.
//
// Public contract:
//   new Fortress(scene, atlas, material, world, { x, z, heading, worldBlocks })
//   .group / .position / .heading / .speed / .odometer / .anchored
//   .blocks (Map "x,y,z" -> type) / .playerBuilt
//   .drive(dt, throttle, turn) / .leap() / .update(dt, time, moving)
//   .setAnchored(bool) / .setSaw(bool) / .snapToTerrain()
//   .addBlock(cell, type) / .removeBlock(cell) / .blockCellFromHit(point, normal, mode)
//   .hullMesh / .glowMesh / .onFootLand / .onSmoke

import * as THREE from '../../vendor/three.module.min.js';
import { MeshBuilder } from '../world/mesh-builder.js';

export const BLOCK = 1.25;
const DECK_Y = 2.6;
const CELL_MIN_X = -4;
const CELL_MAX_X = 3;
const CELL_MIN_Z = -5;
const CELL_MAX_Z = 4;
const CELL_MAX_Y = 5;

const STAND_HEIGHT = 3.4;
const THIGH_LEN = 5.4;
const SHIN_LEN = 6.2;
const MAX_SPEED = 8.5;
const ACCEL = 3.2;
const TURN_RATE = 0.85;
const STRIDE = 2.9;

// Leg mounts in local space: front-left, front-right, back-left, back-right.
const LEG_MOUNTS = [
  { x: -4.5, z: -5.0, phase: 0 },
  { x: 4.5, z: -5.0, phase: Math.PI },
  { x: -4.5, z: 5.0, phase: Math.PI },
  { x: 4.5, z: 5.0, phase: 0 },
];

const TYPE_COLORS = {
  stone: 0xb9bfc7,
  plank: 0xc08b4e,
  glass: 0xd8f7ff,
  lantern: 0xffe7a4,
  grass: 0x9ae86a,
  steel: 0xa7b2ba,
  timber: 0x8a6236,
  bark: 0x6b4525,
};

export class Fortress {
  constructor(scene, atlas, material, world, opts = {}) {
    this.scene = scene;
    this.atlas = atlas;
    this.material = material;
    this.world = world;
    this.worldBlocks = opts.worldBlocks || null;

    this.position = new THREE.Vector3(opts.x ?? 0, 0, opts.z ?? 0);
    this.heading = opts.heading ?? 0;
    this.speed = 0;
    this.odometer = 0;
    this.anchored = true;
    this.airborne = 0;
    this.vy = 0;
    this.yawOffset = 0;
    this.roll = 0;
    this.pitch = 0;

    this.blocks = new Map();
    this.playerBuilt = 0;

    this.onFootLand = null;
    this.onSmoke = null;
    this.sawOn = false;
    this.sawAngle = 0;
    this.thrusterPulse = 0;
    this.time = 0;
    this.footWasDown = [false, false, false, false];

    this.group = new THREE.Group();
    this.group.name = 'fortress';
    scene.add(this.group);

    // The hull tilts with the terrain; the leg roots stay upright.
    this.hull = new THREE.Group();
    this.group.add(this.hull);

    this.buildHull();
    this.buildLegs();
    this.buildThrusters();

    this.hullMesh = this.hullCollider;
    this.glowMesh = this.thrusterGlow;

    this.blockMesh = this.buildBlockMesh();
    this.hull.add(this.blockMesh);

    this.snapToTerrain();
  }

  // ---------------------------------------------------------------- colour ---

  typeColor(type) {
    return TYPE_COLORS[type] ?? 0xffffff;
  }

  // ------------------------------------------------------------------ hull ---

  buildHull() {
    const b = new MeshBuilder(this.atlas);

    // Underside: an iron belly plate that the legs attach to.
    b.addBox(0, 0.55, 0, 10.6, 1.1, 12.6, 'dark_iron', { seg: false });
    b.addBox(0, 1.25, 0, 9.4, 0.6, 11.4, 'iron_plate', { seg: false });

    // Main deck slab.
    b.addBox(0, DECK_Y - 0.3, 0, 9.4, 0.6, 11.4, 'timber_beam', { seg: false });
    b.addBox(0, DECK_Y, 0, 8.8, 0.2, 10.8, 'oak_plank', { seg: false });

    // Railing: posts plus a brass top rail, leaving a gap at the prow.
    for (let k = -4; k <= 4; k += 2) {
      b.addBox(k, DECK_Y + 0.55, 5.4, 0.35, 1.1, 0.35, 'stone_brick', { seg: false });
      b.addBox(k, DECK_Y + 0.55, -5.4, 0.35, 1.1, 0.35, 'stone_brick', { seg: false });
    }
    for (let k = -4; k <= 4; k += 2) {
      b.addBox(-4.4, DECK_Y + 0.55, k, 0.35, 1.1, 0.35, 'stone_brick', { seg: false });
      b.addBox(4.4, DECK_Y + 0.55, k, 0.35, 1.1, 0.35, 'stone_brick', { seg: false });
    }
    b.addBox(0, DECK_Y + 1.05, 5.4, 9, 0.25, 0.35, 'brass_trim', { seg: false });
    b.addBox(0, DECK_Y + 1.05, -5.4, 9, 0.25, 0.35, 'brass_trim', { seg: false });
    b.addBox(-4.4, DECK_Y + 1.05, 0, 0.35, 0.25, 11, 'brass_trim', { seg: false });
    b.addBox(4.4, DECK_Y + 1.05, 0, 0.35, 0.25, 11, 'brass_trim', { seg: false });

    // Aft keep: a small stone tower that anchors the silhouette.
    b.addBox(0, DECK_Y + 2.2, 3.6, 4.4, 4.4, 3.4, 'stone_brick', { seg: false });
    b.addBox(0, DECK_Y + 4.7, 3.6, 5.2, 0.5, 4.2, 'brass_trim', { seg: false });
    b.addBox(0, DECK_Y + 6.4, 3.6, 3.2, 3.0, 2.6, 'stone_brick', { seg: false });
    b.addBox(0, DECK_Y + 8.2, 3.6, 3.9, 0.4, 3.2, 'brass_trim', { seg: false });
    // Lantern windows on the keep.
    b.addBox(0, DECK_Y + 2.6, 5.35, 1.1, 1.4, 0.15, 'lantern', { seg: false });
    b.addBox(-2.2, DECK_Y + 6.2, 3.6, 0.15, 1.2, 1.1, 'lantern', { seg: false });
    b.addBox(2.2, DECK_Y + 6.2, 3.6, 0.15, 1.2, 1.1, 'lantern', { seg: false });

    // Fore deck: an open build platform, the fortress's working area.
    b.addBox(0, DECK_Y + 0.15, -2.2, 6.4, 0.3, 5.6, 'oak_plank', { seg: false });

    // Prow: a wedge of timber that reads as the front of the ship-citadel.
    b.addBox(0, DECK_Y + 0.1, -6.2, 5.0, 0.4, 3.2, 'oak_plank', { seg: false });
    b.addBox(0, DECK_Y + 0.9, -6.6, 3.6, 1.2, 1.6, 'timber_beam', { seg: false });
    b.addBox(0, DECK_Y + 1.7, -6.9, 2.4, 0.6, 1.2, 'brass_trim', { seg: false });

    // Mast with a banner brace.
    b.addBox(-2.9, DECK_Y + 3.0, -2.0, 0.5, 6.0, 0.5, 'timber_beam', { seg: false });
    b.addBox(2.9, DECK_Y + 3.0, -2.0, 0.5, 6.0, 0.5, 'timber_beam', { seg: false });
    b.addBox(0, DECK_Y + 5.9, -2.0, 6.3, 0.4, 0.4, 'timber_beam', { seg: false });
    b.addBox(0, DECK_Y + 6.6, -2.0, 0.3, 1.2, 0.3, 'brass_trim', { seg: false });

    // Starboard crane arm, purely decorative but gives the hull asymmetry.
    b.addBox(4.9, DECK_Y + 1.9, 1.4, 1.2, 0.4, 0.4, 'iron_plate', { seg: false });
    b.addBox(5.4, DECK_Y + 1.1, 1.4, 0.35, 1.6, 0.35, 'dark_iron', { seg: false });

    const geo = b.build();
    const mesh = new THREE.Mesh(geo, this.material);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    this.hull.add(mesh);
    this.hullGeometry = mesh;

    // The hull doubles as the raycast target for placing / mining deck blocks.
    this.hullCollider = mesh;

    // A saw blade on the prow that spins while the trigger is held.
    const sawB = new MeshBuilder(this.atlas);
    sawB.addBox(0, 0, 0, 1.9, 1.9, 0.18, 'iron_plate', { seg: false });
    for (let k = 0; k < 8; k++) {
      const a = (k / 8) * Math.PI * 2;
      sawB.addBox(Math.cos(a) * 1.15, Math.sin(a) * 1.15, 0, 0.42, 0.42, 0.2, 'dark_iron', { seg: false });
    }
    const sawGeo = sawB.build();
    const saw = new THREE.Mesh(sawGeo, this.material);
    saw.position.set(0, DECK_Y + 0.9, -7.2);
    saw.castShadow = true;
    this.hull.add(saw);
    this.saw = saw;
  }

  // ------------------------------------------------------------------ legs ---

  buildLegs() {
    this.legs = [];
    const b = new MeshBuilder(this.atlas);
    // Upper leg: an iron beam with a brass shoulder plate.
    b.addBox(0, THIGH_LEN / 2, 0, 0.9, THIGH_LEN, 0.9, 'iron_plate', { seg: false });
    b.addBox(0, 0.15, 0, 1.5, 1.1, 1.5, 'brass_trim', { seg: false });
    b.addBox(0, THIGH_LEN * 0.55, 0, 1.1, 0.5, 1.1, 'dark_iron', { seg: false });
    const thighGeo = b.build();

    const s = new MeshBuilder(this.atlas);
    s.addBox(0, SHIN_LEN / 2, 0, 0.7, SHIN_LEN, 0.7, 'dark_iron', { seg: false });
    s.addBox(0, SHIN_LEN * 0.35, 0, 0.95, 0.4, 0.95, 'iron_plate', { seg: false });
    s.addBox(0, SHIN_LEN * 0.7, 0, 0.85, 0.35, 0.85, 'brass_trim', { seg: false });
    const shinGeo = s.build();

    const f = new MeshBuilder(this.atlas);
    f.addBox(0, -0.25, 0.15, 1.5, 0.5, 2.0, 'iron_plate', { seg: false });
    f.addBox(0, -0.5, 0.35, 1.9, 0.3, 1.2, 'dark_iron', { seg: false });
    f.addBox(0, 0.1, -0.3, 0.8, 0.4, 0.8, 'brass_trim', { seg: false });
    const footGeo = f.build();

    for (let i = 0; i < LEG_MOUNTS.length; i++) {
      const mount = LEG_MOUNTS[i];
      const root = new THREE.Group();
      root.position.set(mount.x, 1.0, mount.z);
      this.hull.add(root);

      const thighPivot = new THREE.Group();
      root.add(thighPivot);
      const thigh = new THREE.Mesh(thighGeo, this.material);
      thigh.castShadow = true;
      thigh.receiveShadow = true;
      thighPivot.add(thigh);

      const kneePivot = new THREE.Group();
      kneePivot.position.set(0, THIGH_LEN, 0);
      thighPivot.add(kneePivot);

      const shin = new THREE.Mesh(shinGeo, this.material);
      shin.castShadow = true;
      shin.receiveShadow = true;
      kneePivot.add(shin);

      const footPivot = new THREE.Group();
      footPivot.position.set(0, SHIN_LEN, 0);
      kneePivot.add(footPivot);

      const foot = new THREE.Mesh(footGeo, this.material);
      foot.castShadow = true;
      foot.receiveShadow = true;
      footPivot.add(foot);

      this.legs.push({
        index: i,
        mount,
        root,
        thighPivot,
        kneePivot,
        footPivot,
        footWorld: new THREE.Vector3(),
        target: new THREE.Vector3(),
        plantedHeight: 0,
      });
    }
  }

  // -------------------------------------------------------------- thrusters ---

  buildThrusters() {
    const b = new MeshBuilder(this.atlas);
    b.addBox(0, 0, 0, 1.0, 0.5, 1.0, 'dark_iron', { seg: false });
    b.addBox(0, -0.25, 0, 0.6, 0.35, 0.6, 'brass_trim', { seg: false });
    const nozzleGeo = b.build();

    const glowMat = new THREE.MeshBasicMaterial({
      color: 0x66e0ff,
      transparent: true,
      opacity: 0.35,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
    const coneGeo = new THREE.ConeGeometry(0.9, 2.4, 10, 1, true);

    this.thrusters = [];
    const spots = [
      [-3.4, 0.2, -3.4], [3.4, 0.2, -3.4], [-3.4, 0.2, 3.4], [3.4, 0.2, 3.4],
    ];
    for (const [x, y, z] of spots) {
      const nozzle = new THREE.Mesh(nozzleGeo, this.material);
      nozzle.position.set(x, y, z);
      this.hull.add(nozzle);

      const cone = new THREE.Mesh(coneGeo, glowMat.clone());
      cone.position.set(x, y - 1.4, z);
      cone.rotation.x = Math.PI;
      this.hull.add(cone);
      this.thrusters.push(cone);
    }

    // The collider target used for the "aim at the hull" raycasts.
    this.thrusterGlow = this.thrusters[0];
  }

  // ------------------------------------------------------------ deck blocks ---

  cellKey(cell) {
    return `${cell.x},${cell.y},${cell.z}`;
  }

  cellWorld(cell, out = new THREE.Vector3()) {
    out.set(
      (cell.x + 0.5) * BLOCK,
      DECK_Y + (cell.y + 0.5) * BLOCK,
      (cell.z + 0.5) * BLOCK,
    );
    return out;
  }

  inDeckBounds(cell) {
    return cell.x >= CELL_MIN_X && cell.x <= CELL_MAX_X
      && cell.z >= CELL_MIN_Z && cell.z <= CELL_MAX_Z
      && cell.y >= 0 && cell.y <= CELL_MAX_Y;
  }

  buildBlockMesh() {
    const b = new MeshBuilder(this.atlas);
    b.addBox(0, 0, 0, 0.001, 0.001, 0.001, 'stone_brick', { seg: false });
    const geo = b.build();
    const mesh = new THREE.Mesh(geo, this.material);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    mesh.frustumCulled = false;
    return mesh;
  }

  rebuildBlocks() {
    const b = new MeshBuilder(this.atlas);
    for (const [key, type] of this.blocks) {
      const [x, y, z] = key.split(',').map(Number);
      const pos = this.cellWorld({ x, y, z });
      const tile = type === 'stone' ? 'stone_brick'
        : type === 'plank' ? 'oak_plank'
          : type === 'glass' ? 'glass'
            : type === 'lantern' ? 'lantern'
              : type === 'grass' ? { top: 'grass_top', side: 'grass_side', bottom: 'dirt' }
                : type === 'timber' ? 'timber_beam'
                  : type === 'bark' ? 'bark' : 'iron_plate';
      b.addBox(pos.x, pos.y, pos.z, BLOCK, BLOCK, BLOCK, tile, {
        seg: false,
        color: this.typeColor(type),
      });
    }
    const geo = b.build();
    this.blockMesh.geometry.dispose();
    if (geo) this.blockMesh.geometry = geo;
    else this.blockMesh.geometry = new THREE.BufferGeometry();
  }

  /** True when a cell is free and inside the deck envelope. */
  canPlace(cell) {
    if (!this.inDeckBounds(cell)) return false;
    if (this.blocks.has(this.cellKey(cell))) return false;
    // A cell must rest on the deck or on another block (no floating cubes).
    if (cell.y === 0) return true;
    return this.blocks.has(this.cellKey({ x: cell.x, y: cell.y - 1, z: cell.z }));
  }

  addBlock(cell, type) {
    if (!this.canPlace(cell)) return false;
    this.blocks.set(this.cellKey(cell), type);
    this.playerBuilt++;
    this.rebuildBlocks();
    return true;
  }

  removeBlock(cell) {
    const key = this.cellKey(cell);
    if (!this.blocks.has(key)) return false;
    this.blocks.delete(key);
    this.rebuildBlocks();
    return true;
  }

  blockTypeAt(cell) {
    return this.blocks.get(this.cellKey(cell)) || null;
  }

  /**
   * Convert a world-space hit on the hull into the deck cell the player meant.
   * `mode` = 'build' offsets one cell along the face normal, 'mine' selects the
   * solid cell the hit point sits inside.
   */
  blockCellFromHit(point, normal, mode = 'build') {
    const local = this.group.worldToLocal(point.clone());
    const n = normal ? normal.clone().applyQuaternion(this.group.quaternion.clone().invert()) : new THREE.Vector3(0, 1, 0);
    if (mode === 'build') {
      local.addScaledVector(n, BLOCK * 0.5);
    } else {
      local.addScaledVector(n, -BLOCK * 0.2);
    }
    return {
      x: Math.floor(local.x / BLOCK),
      y: Math.floor((local.y - DECK_Y) / BLOCK),
      z: Math.floor(local.z / BLOCK),
    };
  }

  // ---------------------------------------------------------------- motion ---

  setAnchored(anchored) {
    this.anchored = anchored;
    this.speed = 0;
  }

  setSaw(on) {
    if (this.sawOn === on) return;
    this.sawOn = on;
  }

  /** Drop the body onto the terrain directly under its centre. */
  snapToTerrain() {
    const h = this.groundHeight(this.position.x, this.position.z);
    this.position.y = h;
    this.group.position.copy(this.position);
    this.updateLegTargets(0, false);
    this.solveLegs(1);
    this.settleBody(0, true);
  }

  /** Highest walkable surface at a world point: terrain or a placed block. */
  groundHeight(x, z) {
    const terrain = this.world ? this.world.heightAt(x, z) : 0;
    const placed = this.worldBlocks ? this.worldBlocks.supportHeight(x, z, 60, 100) : 0;
    return Math.max(terrain, placed);
  }

  drive(dt, throttle, turn) {
    if (!this.anchored) {
      const target = throttle * MAX_SPEED;
      this.speed += (target - this.speed) * Math.min(1, dt * ACCEL);
      if (Math.abs(this.speed) < 0.05 && throttle === 0) this.speed = 0;
      this.heading += turn * TURN_RATE * dt;
    } else {
      this.speed += (0 - this.speed) * Math.min(1, dt * 6);
      if (Math.abs(this.speed) < 0.02) this.speed = 0;
    }

    if (this.speed !== 0) {
      const step = this.speed * dt;
      this.position.x += Math.sin(this.heading) * step;
      this.position.z += Math.cos(this.heading) * step;
      this.odometer += Math.abs(step);
      // Keep the citadel inside the valley.
      this.position.x = THREE.MathUtils.clamp(this.position.x, -118, 118);
      this.position.z = THREE.MathUtils.clamp(this.position.z, -118, 118);
    }
  }

  /** Spring-loaded leap: only when the legs are awake. */
  leap() {
    if (this.anchored) return false;
    if (this.airborne > 0.35) return false;
    this.vy = 7.5;
    this.airborne = 0;
    return true;
  }

  /** Recompute where each foot should plant this frame. */
  updateLegTargets(dt, moving) {
    const stridePhase = this.odometer * 1.35;
    for (const leg of this.legs) {
      const m = leg.mount;
      // Local foot offset, rotated into world space with the same transform the
      // root group uses (local -Z is the prow), so feet land where the hull is.
      const localX = m.x;
      const localZ = m.z + (moving ? Math.sin(stridePhase + m.phase) * STRIDE * 0.5 : 0);
      const ch = Math.cos(this.heading);
      const sh = Math.sin(this.heading);
      const worldX = this.position.x - ch * localX - sh * localZ;
      const worldZ = this.position.z + sh * localX - ch * localZ;

      // Lift the swing foot so the stride reads as a step, not a slide.
      const swing = moving ? Math.max(0, Math.sin(stridePhase + m.phase)) : 0;
      const ground = this.groundHeight(worldX, worldZ);
      const lift = swing * 1.35;
      leg.footWorld.set(worldX, ground + lift, worldZ);
      leg.plantedHeight = ground;
    }
  }

  /** Two-bone IK: place both segments so the foot reaches its target. */
  solveLegs(blend = 1) {
    const up = new THREE.Vector3(0, 1, 0);
    const hipWorld = new THREE.Vector3();
    const dir = new THREE.Vector3();
    const knee = new THREE.Vector3();
    const perp = new THREE.Vector3();
    const toKnee = new THREE.Vector3();
    const toFoot = new THREE.Vector3();

    for (const leg of this.legs) {
      leg.root.getWorldPosition(hipWorld);
      dir.copy(leg.footWorld).sub(hipWorld);
      let dist = dir.length();
      if (dist < 0.001) dist = 0.001;
      dir.divideScalar(dist);

      const minReach = Math.abs(THIGH_LEN - SHIN_LEN) + 0.4;
      const maxReach = THIGH_LEN + SHIN_LEN - 0.15;
      const clamped = THREE.MathUtils.clamp(dist, minReach, maxReach);

      // Law of cosines for the knee offset along the hip->foot axis.
      const along = (THIGH_LEN * THIGH_LEN - SHIN_LEN * SHIN_LEN + clamped * clamped) / (2 * clamped);
      const height = Math.sqrt(Math.max(0, THIGH_LEN * THIGH_LEN - along * along));

      // Bend the knee forward (along the direction of travel).
      const forward = new THREE.Vector3(Math.sin(this.heading), 0, Math.cos(this.heading));
      perp.copy(forward).addScaledVector(dir, -forward.dot(dir));
      if (perp.lengthSq() < 1e-6) perp.set(1, 0, 0);
      perp.normalize();

      knee.copy(hipWorld).addScaledVector(dir, along).addScaledVector(perp, height);

      // Thigh points from hip to knee.
      toKnee.copy(knee).sub(hipWorld).normalize();
      leg.thighPivot.quaternion.setFromUnitVectors(up, toKnee);

      // Shin points from knee to foot.
      const footTarget = leg.footWorld;
      toFoot.copy(footTarget).sub(knee).normalize();
      // Compensate for the thigh rotation so the knee pivot starts aligned.
      const thighQ = leg.thighPivot.quaternion.clone();
      const shinWorldQ = new THREE.Quaternion().setFromUnitVectors(up, toFoot);
      leg.kneePivot.quaternion.copy(thighQ.invert().multiply(shinWorldQ));

      // Foot stays flat on the ground.
      const footQ = new THREE.Quaternion();
      leg.footPivot.quaternion.copy(footQ);
    }
  }

  /** Body height and tilt from the four planted feet. */
  settleBody(dt, instant = false) {
    let sum = 0;
    let minH = Infinity;
    let maxH = -Infinity;
    let frontSum = 0;
    let backSum = 0;
    let leftSum = 0;
    let rightSum = 0;
    let nFront = 0;
    let nBack = 0;
    let nLeft = 0;
    let nRight = 0;

    for (const leg of this.legs) {
      const h = leg.plantedHeight;
      sum += h;
      if (h < minH) minH = h;
      if (h > maxH) maxH = h;
      if (leg.mount.z < 0) { frontSum += h; nFront++; } else { backSum += h; nBack++; }
      if (leg.mount.x < 0) { leftSum += h; nLeft++; } else { rightSum += h; nRight++; }
    }

    const avg = sum / this.legs.length;
    const targetY = avg;
    if (this.airborne < 0.6 && this.vy <= 0.01) {
      if (instant) this.position.y = targetY;
      else this.position.y += (targetY - this.position.y) * Math.min(1, dt * 7);
    }

    // Pitch from the front/back difference, roll from the left/right pair.
    const pitchTarget = THREE.MathUtils.clamp(
      ((backSum / Math.max(1, nBack)) - (frontSum / Math.max(1, nFront))) * 0.055,
      -0.22,
      0.22,
    );
    const rollTarget = THREE.MathUtils.clamp(
      ((rightSum / Math.max(1, nRight)) - (leftSum / Math.max(1, nLeft))) * 0.055,
      -0.2,
      0.2,
    );
    const k = instant ? 1 : Math.min(1, dt * 4.5);
    this.pitch += (pitchTarget - this.pitch) * k;
    this.roll += (rollTarget - this.roll) * k;

    this.hull.rotation.x = this.pitch;
    this.hull.rotation.z = this.roll;
    this.group.rotation.y = this.heading + Math.PI;
  }

  // ---------------------------------------------------------------- update ---

  update(dt, time, moving) {
    this.time += dt;

    // Vertical ballistic motion (leap + landing).
    if (this.vy !== 0 || this.position.y > this.groundHeight(this.position.x, this.position.z) + 0.05) {
      this.vy -= 22 * dt;
      this.position.y += this.vy * dt;
      this.airborne += dt;
      const ground = this.groundHeight(this.position.x, this.position.z);
      if (this.position.y <= ground) {
        this.position.y = ground;
        if (this.vy < -4 && this.onFootLand) {
          const p = this.position.clone();
          p.y += 0.4;
          this.onFootLand(p);
        }
        this.vy = 0;
        this.airborne = 0;
      }
    }

    const walking = !this.anchored && Math.abs(this.speed) > 0.35;
    // The IK reads hip world positions, so the root must already be current.
    this.group.position.copy(this.position);
    this.group.rotation.y = this.heading + Math.PI;
    this.group.updateMatrixWorld(true);

    this.updateLegTargets(dt, walking);
    this.solveLegs(1);
    this.settleBody(dt, false);

    this.group.position.copy(this.position);

    // Foot plant events drive stomp audio and dust.
    for (const leg of this.legs) {
      const swing = walking ? Math.sin(this.odometer * 1.35 + leg.mount.phase) : 1;
      const down = swing < 0.15;
      const was = this.footWasDown[leg.index];
      if (down && !was && walking) {
        if (this.onFootLand) {
          const p = leg.footWorld.clone();
          p.y += 0.2;
          this.onFootLand(p);
        }
      }
      this.footWasDown[leg.index] = down;
    }

    // Thruster glow: brighter with speed, drifting smoke while striding.
    this.thrusterPulse += dt * (2.2 + Math.abs(this.speed) * 0.5);
    const intensity = this.anchored ? 0.1 : 0.22 + Math.min(0.5, Math.abs(this.speed) * 0.05);
    for (const cone of this.thrusters) {
      cone.material.opacity = intensity + Math.sin(this.thrusterPulse) * 0.06;
      const s = 0.7 + Math.sin(this.thrusterPulse * 1.3) * 0.18 + Math.abs(this.speed) * 0.03;
      cone.scale.set(s, s * (1 + Math.abs(this.speed) * 0.04), s);
    }

    if (!this.anchored && Math.abs(this.speed) > 2 && this.onSmoke && Math.random() < dt * 9) {
      const cone = this.thrusters[(Math.random() * this.thrusters.length) | 0];
      if (cone) {
        const p = new THREE.Vector3();
        cone.getWorldPosition(p);
        this.onSmoke(p);
      }
    }

    // Saw blade.
    if (this.sawOn) this.sawAngle += dt * 26;
    if (this.saw) this.saw.rotation.z = this.sawAngle;
  }
}
