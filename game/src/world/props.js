// STRIDECRAFT props: the living dressing of the valley.
//
// Three kinds of thing live here:
//   * trees  — instanced, mineable with the axe, and solid to the player
//   * rocks / tufts — instanced decoration with no gameplay role
//   * the Sunspire crystal — the monument that crowns the summit
//
// Trees keep a record per instance so trunk collision (solid-collision.js) and
// axe harvesting can look them up by index without scanning matrices.
//
// Public contract:
//   new Props(world, atlas, scene, material, start)
//   .trees           -> array of tree records ({ x, z, y, type, scale, alive })
//   .pickTree(ray)   -> { distance, point, tree } | null
//   .removeTree(idx) -> { type, scale, x, z } | null
//   .update(dt, time)

import * as THREE from '../../vendor/three.module.min.js';
import { MeshBuilder } from './mesh-builder.js';
import { WORLD_SIZE, WORLD_HALF, SEA_LEVEL, SUMMIT, WAYSTONE_SPOTS } from './worldgen.js';

const TREE_CAPACITY = 260;
// Minimum spacing between trunks so canopies overlap without trunks merging.
const MIN_SPACING = 5.2;

export class Props {
  constructor(world, atlas, scene, material, start) {
    this.world = world;
    this.atlas = atlas;
    this.scene = scene;
    this.material = material;
    this.start = start || { x: 0, z: 0 };

    this.trees = [];
    this.treeMeshes = [];
    this.decor = [];
    this.time = 0;

    this.group = new THREE.Group();
    this.group.name = 'props';
    scene.add(this.group);

    this.reserved = this.buildReservedList();
    this.plantTrees();
    this.scatterRocks();
    this.scatterTufts();
    this.buildSummitCrystal();
  }

  // ------------------------------------------------------------- reserved ---

  /** Cells that must stay clear: altar pads, the summit deck and spawn. */
  buildReservedList() {
    const list = [];
    for (const spot of WAYSTONE_SPOTS) list.push({ x: spot.x, z: spot.z, r: spot.pad + 5 });
    list.push({ x: SUMMIT.x, z: SUMMIT.z, r: 26 });
    list.push({ x: this.start.x, z: this.start.z, r: 14 });
    return list;
  }

  isReserved(x, z) {
    for (const r of this.reserved) {
      if (Math.hypot(x - r.x, z - r.z) < r.r) return true;
    }
    return false;
  }

  // ---------------------------------------------------------------- trees ---

  /** Build one merged geometry per tree species. */
  buildTreeGeometry(type) {
    const b = new MeshBuilder(this.atlas);
    if (type === 'pine') {
      // Tall bare trunk with stacked conical tiers: reads as a conifer silhouette.
      b.addBox(0, 5.6, 0, 1.05, 11.2, 1.05, 'bark', { seg: false });
      b.addBox(0, 0.35, 0, 1.8, 0.7, 1.8, 'bark', { seg: false });
      const tiers = [
        [7.2, 0.0, 5.4, 2.6],
        [9.4, 0.0, 4.2, 2.3],
        [11.2, 0.0, 3.0, 2.0],
        [12.6, 0.0, 1.7, 1.5],
      ];
      for (const [y, off, w, h] of tiers) {
        b.addBox(off, y, off, w, h, w, 'pine', { seg: false });
        b.addBox(off, y + h * 0.55, off, w * 0.62, h * 0.7, w * 0.62, 'pine', { seg: false, color: 0xc9f0cf });
      }
      b.addBox(0, 13.6, 0, 0.55, 1.6, 0.55, 'pine', { seg: false });
    } else {
      // Broadleaf: short fat trunk, three-lobed canopy.
      b.addBox(0, 2.8, 0, 1.5, 5.6, 1.5, 'bark', { seg: false });
      b.addBox(0, 0.35, 0, 2.2, 0.7, 2.2, 'bark', { seg: false });
      b.addBox(0, 6.3, 0, 5.4, 3.2, 5.4, 'pine', { seg: false, color: 0x9ae86a });
      b.addBox(1.9, 7.4, 0.6, 3.0, 2.2, 3.0, 'pine', { seg: false, color: 0xb4f587 });
      b.addBox(-1.8, 7.6, -0.7, 2.8, 2.0, 2.8, 'pine', { seg: false, color: 0x86d95b });
      b.addBox(0.2, 8.9, -0.2, 2.6, 1.8, 2.6, 'pine', { seg: false, color: 0xa8ef7a });
    }
    return b.build();
  }

  /** Deterministic walk over the map, planting where the ground allows. */
  plantTrees() {
    const geos = {
      pine: this.buildTreeGeometry('pine'),
      oak: this.buildTreeGeometry('oak'),
    };

    const pineMesh = new THREE.InstancedMesh(geos.pine, this.material, TREE_CAPACITY);
    const oakMesh = new THREE.InstancedMesh(geos.oak, this.material, TREE_CAPACITY);
    for (const mesh of [pineMesh, oakMesh]) {
      mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      mesh.frustumCulled = false;
      mesh.count = 0;
      this.group.add(mesh);
    }
    pineMesh.userData.species = 'pine';
    oakMesh.userData.species = 'oak';
    this.treeMeshes = [pineMesh, oakMesh];
    this.species = { pine: { mesh: pineMesh, planted: 0, records: [] }, oak: { mesh: oakMesh, planted: 0, records: [] } };

    const rng = this.makeRng(0x7a11ce);
    const dummy = new THREE.Object3D();
    const placed = [];
    let index = 0;

    // Poisson-ish sampling: try many candidates, reject crowded ones.
    for (let attempt = 0; attempt < 4200 && index < TREE_CAPACITY * 2; attempt++) {
      const wx = (rng() * 2 - 1) * (WORLD_HALF - 6);
      const wz = (rng() * 2 - 1) * (WORLD_HALF - 6);
      const i = Math.floor(wx + WORLD_HALF);
      const j = Math.floor(wz + WORLD_HALF);
      if (i < 1 || j < 1 || i >= WORLD_SIZE - 1 || j >= WORLD_SIZE - 1) continue;

      const h = this.world.heightExact(i, j);
      if (h <= SEA_LEVEL + 1) continue; // no trees in the shallows
      const top = this.world.topTile(i, j);
      if (top === 1 || top === 2) continue; // not on sand or mesa rock
      if (!this.world.isFlat(i, j, 1.5)) continue;
      if (this.isReserved(wx, wz)) continue;

      let crowded = false;
      for (const p of placed) {
        if (Math.hypot(p.x - wx, p.z - wz) < MIN_SPACING) {
          crowded = true;
          break;
        }
      }
      if (crowded) continue;

      // Species follows the biome: conifers up north and on ridges.
      const biome = this.world.biomeAt(wx, wz);
      const wantPine = biome === 1 || biome === 4 || h > 22 || rng() > 0.62;
      const species = wantPine ? 'pine' : 'oak';
      const slot = this.species[species];
      if (slot.planted >= TREE_CAPACITY) continue;

      const scale = 0.82 + rng() * 0.5;
      const rot = rng() * Math.PI * 2;
      const record = {
        index,
        type: species,
        scale,
        x: wx,
        y: h,
        z: wz,
        alive: true,
        slot: slot.planted,
        mesh: slot.mesh,
      };
      index++;

      dummy.position.set(wx, h, wz);
      dummy.rotation.set(0, rot, 0);
      dummy.scale.setScalar(scale);
      dummy.updateMatrix();
      slot.mesh.setMatrixAt(slot.planted, dummy.matrix);
      slot.mesh.count = slot.planted + 1;
      slot.mesh.instanceMatrix.needsUpdate = true;
      slot.records[slot.planted] = record;
      slot.planted++;
      this.trees.push(record);
      placed.push({ x: wx, z: wz });
    }
  }

  /** Nearest tree hit by the interaction ray, or null. */
  pickTree(raycaster) {
    const hits = raycaster.intersectObjects(this.treeMeshes, false);
    if (hits.length === 0) return null;
    const hit = hits[0];
    const species = hit.object.userData.species;
    const slot = this.species[species];
    if (!slot) return null;
    const record = slot.records[hit.instanceId];
    if (!record || !record.alive) return null;
    return { distance: hit.distance, point: hit.point.clone(), tree: record };
  }

  /** Fell a tree: collapse its instance and mark the record dead. */
  removeTree(index) {
    const record = this.trees.find((t) => t.index === index);
    if (!record || !record.alive) return null;
    record.alive = false;
    const dummy = new THREE.Object3D();
    dummy.position.set(record.x, record.y, record.z);
    dummy.scale.setScalar(0);
    dummy.updateMatrix();
    record.mesh.setMatrixAt(record.slot, dummy.matrix);
    record.mesh.instanceMatrix.needsUpdate = true;
    return { type: record.type, scale: record.scale, x: record.x, z: record.z, y: record.y };
  }

  // ------------------------------------------------------------- dressing ---

  makeRng(seed) {
    let s = seed >>> 0;
    return () => {
      s = (s * 1664525 + 1013904223) >>> 0;
      return s / 4294967296;
    };
  }

  /** Low-poly boulders: good silhouettes, cheap, no collision. */
  scatterRocks() {
    const b = new MeshBuilder(this.atlas);
    b.addBox(0, 0.35, 0, 1.5, 0.9, 1.2, 'stone_brick', { seg: false, color: 0xaeb6bd });
    b.addBox(0.35, 0.85, -0.2, 0.9, 0.7, 0.8, 'stone_brick', { seg: false, color: 0xc3cad0 });
    b.addBox(-0.4, 0.6, 0.35, 0.7, 0.5, 0.7, 'gravel', { seg: false });
    const geo = b.build();
    if (!geo) return;

    const mesh = new THREE.InstancedMesh(geo, this.material, 150);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    mesh.frustumCulled = false;
    this.group.add(mesh);
    this.decor.push(mesh);

    const rng = this.makeRng(0x2b0c4d);
    const dummy = new THREE.Object3D();
    let n = 0;
    for (let attempt = 0; attempt < 900 && n < 150; attempt++) {
      const wx = (rng() * 2 - 1) * (WORLD_HALF - 4);
      const wz = (rng() * 2 - 1) * (WORLD_HALF - 4);
      const i = Math.floor(wx + WORLD_HALF);
      const j = Math.floor(wz + WORLD_HALF);
      const h = this.world.heightExact(i, j);
      if (h <= SEA_LEVEL + 1) continue;
      if (this.isReserved(wx, wz)) continue;
      dummy.position.set(wx, h - 0.05, wz);
      dummy.rotation.set(0, rng() * Math.PI * 2, 0);
      dummy.scale.setScalar(0.5 + rng() * 0.9);
      dummy.updateMatrix();
      mesh.setMatrixAt(n, dummy.matrix);
      n++;
    }
    mesh.count = n;
    mesh.instanceMatrix.needsUpdate = true;
  }

  /** Grass tufts: tiny crossed blades that make the turf feel alive up close. */
  scatterTufts() {
    const b = new MeshBuilder(this.atlas);
    b.addBox(0, 0.28, 0, 0.16, 0.56, 0.16, 'grass_top', { seg: false, color: 0x7be93a });
    b.addBox(0.2, 0.18, 0.1, 0.13, 0.4, 0.13, 'grass_top', { seg: false, color: 0x55c31f });
    b.addBox(-0.18, 0.22, -0.1, 0.15, 0.46, 0.15, 'grass_top', { seg: false, color: 0x8cf24e });
    const geo = b.build();
    if (!geo) return;

    const mesh = new THREE.InstancedMesh(geo, this.material, 700);
    mesh.castShadow = false;
    mesh.receiveShadow = false;
    mesh.frustumCulled = false;
    this.group.add(mesh);
    this.decor.push(mesh);

    const rng = this.makeRng(0x9d3f21);
    const dummy = new THREE.Object3D();
    let n = 0;
    for (let attempt = 0; attempt < 3200 && n < 700; attempt++) {
      const wx = (rng() * 2 - 1) * (WORLD_HALF - 2);
      const wz = (rng() * 2 - 1) * (WORLD_HALF - 2);
      const i = Math.floor(wx + WORLD_HALF);
      const j = Math.floor(wz + WORLD_HALF);
      if (this.world.topTile(i, j) !== 0) continue;
      const h = this.world.heightExact(i, j);
      if (h <= SEA_LEVEL) continue;
      dummy.position.set(wx, h, wz);
      dummy.rotation.set(0, rng() * Math.PI * 2, 0);
      dummy.scale.setScalar(0.7 + rng() * 0.8);
      dummy.updateMatrix();
      mesh.setMatrixAt(n, dummy.matrix);
      n++;
    }
    mesh.count = n;
    mesh.instanceMatrix.needsUpdate = true;
  }

  // -------------------------------------------------------------- monument ---

  /** The Sunspire crystal: a faceted spire on a brass plinth. */
  buildSummitCrystal() {
    const b = new MeshBuilder(this.atlas);
    b.addBox(0, 0.5, 0, 9, 1, 9, 'stone_brick', { seg: false });
    b.addBox(0, 1.4, 0, 7, 0.8, 7, 'stone_brick', { seg: false });
    b.addBox(0, 2.1, 0, 5.4, 0.6, 5.4, 'brass_trim', { seg: false });
    // Tapering crystal core: stacked boxes shrinking upward.
    b.addBox(0, 4.4, 0, 3.4, 4.0, 3.4, 'glass', { seg: false, color: 0xbdf6ff });
    b.addBox(0, 7.4, 0, 2.4, 2.4, 2.4, 'glass', { seg: false, color: 0xd8fbff });
    b.addBox(0, 9.4, 0, 1.4, 2.4, 1.4, 'glass', { seg: false, color: 0xf0ffff });
    b.addBox(0, 11.4, 0, 0.7, 2.0, 0.7, 'brass_trim', { seg: false });
    // Four brass fins pointing at the cardinal directions.
    for (const [dx, dz] of [[3.2, 0], [-3.2, 0], [0, 3.2], [0, -3.2]]) {
      b.addBox(dx, 4.6, dz, 1.6, 2.8, 1.0, 'brass_trim', { seg: false });
    }
    const geo = b.build();
    if (!geo) return;

    const y = this.world.heightAt(SUMMIT.x, SUMMIT.z);
    const crystalMat = new THREE.MeshLambertMaterial({
      map: this.atlas.texture,
      vertexColors: true,
      transparent: true,
      opacity: 0.94,
      emissive: 0x2a6f8f,
    });
    this.crystal = new THREE.Mesh(geo, crystalMat);
    this.crystal.position.set(SUMMIT.x, y, SUMMIT.z);
    this.crystal.castShadow = true;
    this.crystal.receiveShadow = false;
    this.group.add(this.crystal);

    // A soft halo so the spire is visible from across the valley.
    const haloGeo = new THREE.SphereGeometry(9, 16, 12);
    const haloMat = new THREE.MeshBasicMaterial({
      color: 0x9fe8ff,
      transparent: true,
      opacity: 0.12,
      depthWrite: false,
    });
    this.halo = new THREE.Mesh(haloGeo, haloMat);
    this.halo.position.set(SUMMIT.x, y + 6, SUMMIT.z);
    this.group.add(this.halo);
  }

  // ---------------------------------------------------------------- update ---

  update(dt) {
    this.time += dt;
    if (this.crystal) {
      this.crystal.rotation.y = this.time * 0.18;
      this.crystal.position.y = this.world.heightAt(SUMMIT.x, SUMMIT.z) + Math.sin(this.time * 1.1) * 0.25;
    }
    if (this.halo) {
      this.halo.scale.setScalar(1 + Math.sin(this.time * 1.6) * 0.04);
    }
  }
}
