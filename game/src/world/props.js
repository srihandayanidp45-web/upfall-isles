import * as THREE from '../../vendor/three.module.min.js';
import { MeshBuilder } from './mesh-builder.js';
import { SUMMIT, SEA_LEVEL, RAMP, WAYSTONE_SPOTS } from './worldgen.js';

// Vegetation, boulders and the Sunspire monument.
// Two hero tree shapes — tall asymmetric pines and broad emerald oaks — both
// instanced, both with a clear bare bark trunk above the grass, and both
// harvestable by the saw.

function rand(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// --------------------------------------------------------------- geometry ---

function buildPineTrunk(atlas) {
  const b = new MeshBuilder(atlas);
  // A solid, clearly visible bark trunk rising well above the grass.
  b.addBox(0, 5.6, 0, 1.05, 11.2, 1.05, 'bark', { seg: false });
  b.addBox(0, 0.35, 0, 1.8, 0.7, 1.8, 'bark', { seg: false });
  b.addBox(0, 11.35, 0, 0.75, 1.0, 0.75, 'bark', { seg: false });
  return b.build();
}

function buildPineFoliage(atlas) {
  const b = new MeshBuilder(atlas);
  // Irregular, asymmetric tiers starting above four visible trunk blocks.
  b.addBox(0.0, 4.9, 0.0, 5.2, 1.8, 5.2, 'pine_dark', { seg: false });
  b.addBox(0.5, 6.1, -0.3, 4.4, 1.7, 4.2, 'pine', { seg: false });
  b.addBox(-0.4, 7.3, 0.2, 3.8, 1.6, 3.6, 'pine_light', { seg: false });
  b.addBox(0.3, 8.4, 0.0, 3.0, 1.5, 2.9, 'pine', { seg: false });
  b.addBox(-0.2, 9.4, -0.2, 2.2, 1.4, 2.1, 'pine_dark', { seg: false });
  b.addBox(0.1, 10.3, 0.0, 1.4, 1.3, 1.3, 'pine_light', { seg: false });
  // Side clusters break the cone silhouette (never below the trunk gap).
  b.addBox(2.7, 6.5, 0.4, 1.6, 1.5, 1.6, 'pine', { seg: false });
  b.addBox(-2.4, 7.7, -0.6, 1.4, 1.4, 1.4, 'pine_dark', { seg: false });
  b.addBox(0.9, 9.0, 2.1, 1.5, 1.4, 1.5, 'pine_light', { seg: false });
  b.addBox(-1.1, 10.0, -1.7, 1.2, 1.2, 1.2, 'pine', { seg: false });
  return b.build();
}

function buildOakTrunk(atlas) {
  const b = new MeshBuilder(atlas);
  b.addBox(0, 2.8, 0, 1.5, 5.6, 1.5, 'bark', { seg: false });
  b.addBox(0, 0.35, 0, 2.2, 0.7, 2.2, 'bark', { seg: false });
  b.addBox(0.9, 4.2, 0.2, 0.9, 1.8, 0.9, 'bark', { seg: false });
  b.addBox(-0.8, 4.4, -0.4, 0.8, 1.5, 0.8, 'bark', { seg: false });
  return b.build();
}

function buildOakFoliage(atlas) {
  const b = new MeshBuilder(atlas);
  // Broad, lumpy canopy with lime highlights on top.
  b.addBox(0, 6.3, 0, 6.2, 3.0, 5.8, 'leaves', { seg: false });
  b.addBox(-2.2, 6.9, -1.4, 3.2, 2.6, 3.0, 'leaves_dark', { seg: false });
  b.addBox(2.3, 7.2, 1.2, 3.4, 2.6, 3.2, 'leaves', { seg: false });
  b.addBox(0.4, 8.7, -0.7, 3.6, 2.2, 3.4, 'leaves_light', { seg: false });
  b.addBox(-1.2, 5.1, 1.9, 2.6, 2.0, 2.4, 'leaves', { seg: false });
  b.addBox(1.4, 5.9, -2.2, 2.4, 1.8, 2.2, 'leaves_dark', { seg: false });
  b.addBox(-2.9, 7.5, 0.6, 2.0, 1.8, 2.0, 'leaves_light', { seg: false });
  b.addBox(0, 9.6, 0, 1.8, 1.4, 1.8, 'leaves_light', { seg: false });
  b.addBox(2.0, 8.4, -1.9, 1.4, 1.2, 1.4, 'leaves', { seg: false });
  return b.build();
}

function buildGrassGeometry(atlas) {
  const b = new MeshBuilder(atlas);
  b.addBox(0, 0.28, 0, 0.16, 0.56, 0.16, 'grass_top', { seg: false, color: 0x7be93a });
  b.addBox(0.22, 0.18, 0.12, 0.13, 0.4, 0.13, 'grass_top', { seg: false, color: 0x55c31f });
  b.addBox(-0.2, 0.22, -0.1, 0.15, 0.46, 0.15, 'grass_top', { seg: false, color: 0x8cf24e });
  b.addBox(0.05, 0.14, -0.26, 0.12, 0.3, 0.12, 'grass_top', { seg: false, color: 0x62d926 });
  return b.build();
}

function buildRockGeometry(atlas) {
  const b = new MeshBuilder(atlas);
  b.addBox(0, 0.45, 0, 1.6, 0.9, 1.4, 'gravel', { seg: false });
  b.addBox(0.5, 0.85, -0.2, 0.9, 0.7, 0.8, 'gravel', { seg: false });
  b.addBox(-0.6, 0.3, 0.35, 0.7, 0.6, 0.7, 'stone_brick', { seg: false });
  return b.build();
}

const TREE_TYPES = {
  pine: { trunk: buildPineTrunk, foliage: buildPineFoliage },
  oak: { trunk: buildOakTrunk, foliage: buildOakFoliage },
};

export class Props {
  constructor(world, atlas, scene, material, startPoint) {
    this.world = world;
    this.atlas = atlas;
    this.scene = scene;
    this.material = material;
    this.group = new THREE.Group();
    this.group.name = 'props';
    this.trees = [];
    this.treeSets = [];
    this.treeMeshes = [];
    scene.add(this.group);

    this.buildTrees(startPoint);
    this.buildGrass(startPoint);
    this.buildRocks(startPoint);
    this.buildSunspire();
  }

  addInstanced(geometry, material, count, castShadow = true) {
    const mesh = new THREE.InstancedMesh(geometry, material, count);
    mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    mesh.castShadow = castShadow;
    mesh.receiveShadow = false;
    mesh.frustumCulled = true;
    this.group.add(mesh);
    return mesh;
  }

  buildTrees(startPoint) {
    const rnd = rand(90210);
    const cells = new Map();
    const CELL = 8;
    const MIN_DIST = 7;
    const entries = [];

    const distToRamp = (x, z) => {
      const vx = RAMP.bx - RAMP.ax;
      const vz = RAMP.bz - RAMP.az;
      const t = Math.max(0, Math.min(1, ((x - RAMP.ax) * vx + (z - RAMP.az) * vz) / (vx * vx + vz * vz)));
      return Math.hypot(x - (RAMP.ax + vx * t), z - (RAMP.az + vz * t));
    };

    const avoid = (x, z) => {
      if (startPoint && Math.hypot(x - startPoint.x, z - startPoint.z) < 34) return true;
      if (this.world.biomeAt(x, z) === 2) return true;
      if (this.world.isWater(x, z)) return true;
      if (this.world.heightAt(x, z) <= SEA_LEVEL) return true;
      if (x > 0 && x < 18 && z > -118 && z < 40) return true;
      if (distToRamp(x, z) < 12) return true;
      for (const spot of WAYSTONE_SPOTS) {
        if (Math.hypot(x - spot.x, z - spot.z) < 16) return true;
      }
      return false;
    };

    const canPlace = (x, z) => {
      const gx = Math.floor(x / CELL);
      const gz = Math.floor(z / CELL);
      for (let dx = -1; dx <= 1; dx++) {
        for (let dz = -1; dz <= 1; dz++) {
          const list = cells.get(`${gx + dx},${gz + dz}`);
          if (!list) continue;
          for (const p of list) {
            if (Math.hypot(x - p.x, z - p.z) < MIN_DIST) return false;
          }
        }
      }
      return true;
    };

    const place = (x, z, type) => {
      const key = `${Math.floor(x / CELL)},${Math.floor(z / CELL)}`;
      const list = cells.get(key) || [];
      list.push({ x, z });
      cells.set(key, list);
      entries.push({ x, z, type });
    };

    // Timber Pass: tall staggered pines.
    for (let i = 0; i < 1300; i++) {
      const x = rnd() * 250 - 125;
      const z = -(rnd() * 74 + 52);
      if (avoid(x, z) || this.world.biomeAt(x, z) !== 1) continue;
      if (!canPlace(x, z)) continue;
      place(x, z, 'pine');
    }

    // Emerald Valley: broad oaks mixed with pines.
    for (let i = 0; i < 520; i++) {
      const x = rnd() * 210 - 120;
      const z = rnd() * 130 - 55;
      if (avoid(x, z) || this.world.biomeAt(x, z) !== 0) continue;
      if (!canPlace(x, z)) continue;
      place(x, z, rnd() < 0.62 ? 'oak' : 'pine');
    }

    // Snowy pines on the summit skirts.
    for (let i = 0; i < 260; i++) {
      const a = rnd() * Math.PI * 2;
      const r = 32 + rnd() * 26;
      const x = SUMMIT.x + Math.cos(a) * r;
      const z = SUMMIT.z + Math.sin(a) * r;
      if (avoid(x, z)) continue;
      if (this.world.biomeAt(x, z) !== 4) continue;
      if (this.world.heightAt(x, z) > 30) continue;
      if (!canPlace(x, z)) continue;
      place(x, z, 'pine');
    }

    // Hero trees near the meadow so the saw has easy targets.
    const hero = startPoint
      ? [[startPoint.x - 20, startPoint.z + 6, 'oak'], [startPoint.x - 26, startPoint.z - 8, 'pine'],
        [startPoint.x + 20, startPoint.z + 20, 'pine'], [startPoint.x + 27, startPoint.z - 2, 'oak'],
        [startPoint.x - 14, startPoint.z + 24, 'oak'], [startPoint.x + 14, startPoint.z - 18, 'pine']]
      : [];
    for (const [x, z, type] of hero) {
      if (this.world.heightAt(x, z) <= SEA_LEVEL) continue;
      if (this.world.isWater(x, z)) continue;
      if (this.world.biomeAt(x, z) === 2) continue;
      if (!canPlace(x, z)) continue;
      place(x, z, type);
    }

    const dummy = new THREE.Object3D();
    for (const type of Object.keys(TREE_TYPES)) {
      const list = entries.filter((e) => e.type === type);
      if (list.length === 0) continue;
      const def = TREE_TYPES[type];
      const trunkMesh = this.addInstanced(def.trunk(this.atlas), this.material, list.length, true);
      const foliageMesh = this.addInstanced(def.foliage(this.atlas), this.material, list.length, true);
      const set = { type, trunk: trunkMesh, foliage: foliageMesh, trees: [] };
      trunkMesh.userData.treeSet = set;
      foliageMesh.userData.treeSet = set;
      this.treeMeshes.push(trunkMesh, foliageMesh);

      list.forEach((entry, index) => {
        const h = this.world.heightAt(entry.x, entry.z);
        // 0.8 - 1.2 keeps every trunk at a clear 3.2 - 4.9 block exposure.
        const scale = 0.8 + rnd() * 0.4;
        const rot = rnd() * Math.PI * 2;
        const lean = (rnd() - 0.5) * 0.06;
        dummy.position.set(entry.x, h, entry.z);
        dummy.rotation.set(lean, rot, lean * 0.7);
        dummy.scale.set(scale, scale * (0.9 + rnd() * 0.3), scale);
        dummy.updateMatrix();
        trunkMesh.setMatrixAt(index, dummy.matrix);
        foliageMesh.setMatrixAt(index, dummy.matrix);
        const tree = {
          x: entry.x,
          z: entry.z,
          y: h,
          scale,
          alive: true,
          index: this.trees.length,
          set,
          setIndex: index,
          type,
        };
        set.trees.push(tree);
        this.trees.push(tree);
      });

      trunkMesh.instanceMatrix.needsUpdate = true;
      foliageMesh.instanceMatrix.needsUpdate = true;
      this.treeSets.push(set);
    }
  }

  buildGrass(startPoint) {
    const rnd = rand(4242);
    const total = 6000;
    const geo = buildGrassGeometry(this.atlas);
    const grass = this.addInstanced(geo, this.material, total, false);
    const dummy = new THREE.Object3D();
    let n = 0;
    let guard = 0;
    while (n < total && guard < total * 12) {
      guard++;
      const meadow = startPoint && rnd() < 0.42;
      const x = meadow ? startPoint.x + (rnd() - 0.5) * 88 : rnd() * 252 - 126;
      const z = meadow ? startPoint.z + (rnd() - 0.5) * 88 : rnd() * 252 - 126;
      const biome = this.world.biomeAt(x, z);
      if (biome === 2 || biome === 3) continue;
      if (this.world.isWater(x, z)) continue;
      if (this.world.heightAt(x, z) <= SEA_LEVEL) continue;
      if (startPoint && Math.hypot(x - startPoint.x, z - startPoint.z) < 9) continue;
      const h = this.world.heightAt(x, z);
      const s = 0.7 + rnd() * 0.9;
      dummy.position.set(x, h, z);
      dummy.rotation.set(0, rnd() * Math.PI, 0);
      dummy.scale.set(s, s * (0.8 + rnd() * 0.6), s);
      dummy.updateMatrix();
      grass.setMatrixAt(n, dummy.matrix);
      n++;
    }
    grass.count = n;
    grass.instanceMatrix.needsUpdate = true;
    this.grass = grass;
  }

  buildRocks(startPoint) {
    const rnd = rand(777);
    const positions = [];
    for (let i = 0; i < 260; i++) {
      const x = rnd() * 244 - 122;
      const z = rnd() * 244 - 122;
      const biome = this.world.biomeAt(x, z);
      if (biome === 0 && rnd() < 0.72) continue;
      if (this.world.isWater(x, z) || this.world.heightAt(x, z) <= SEA_LEVEL) continue;
      if (startPoint && Math.hypot(x - startPoint.x, z - startPoint.z) < 18) continue;
      positions.push([x, z]);
    }
    const geo = buildRockGeometry(this.atlas);
    const rocks = this.addInstanced(geo, this.material, positions.length, true);
    const dummy = new THREE.Object3D();
    positions.forEach(([x, z], index) => {
      const h = this.world.heightAt(x, z);
      const s = 0.6 + rnd() * 1.6;
      dummy.position.set(x, h, z);
      dummy.rotation.set(0, rnd() * Math.PI * 2, 0);
      dummy.scale.set(s, s * (0.6 + rnd() * 0.7), s);
      dummy.updateMatrix();
      rocks.setMatrixAt(index, dummy.matrix);
    });
    rocks.instanceMatrix.needsUpdate = true;
    this.rocks = rocks;
  }

  buildSunspire() {
    const x = SUMMIT.x;
    const z = SUMMIT.z;
    const y = this.world.heightAt(x, z);
    const b = new MeshBuilder(this.atlas);
    b.addBox(0, 0.6, 0, 16, 1.2, 16, 'goldstone', { color: 0xffffff, seg: false });
    b.addBox(0, 1.8, 0, 11, 1.2, 11, 'stone_brick', { seg: false });
    b.addBox(0, 3.0, 0, 8, 1.2, 8, 'goldstone', { seg: false });
    b.addBox(0, 8, 0, 4.5, 9, 4.5, 'stone_brick', { seg: false });
    b.addBox(0, 12.5, 0, 5.6, 1.4, 5.6, 'brass_trim', { seg: false });
    b.addBox(0, 15.5, 0, 3.4, 5, 3.4, 'goldstone', { seg: false });
    b.addBox(0, 18.2, 0, 5, 1.2, 5, 'brass_trim', { seg: false });
    const mesh = new THREE.Mesh(b.build(), this.material);
    mesh.position.set(x, y, z);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    this.group.add(mesh);

    const crystalMat = new THREE.MeshBasicMaterial({ color: 0x9bfcff });
    const crystal = new THREE.Mesh(new THREE.OctahedronGeometry(1.5, 0), crystalMat);
    crystal.position.set(x, y + 23, z);
    this.group.add(crystal);
    this.summitCrystal = crystal;
    this.summitBaseY = y;
    const light = new THREE.PointLight(0x9bfcff, 2.2, 60, 2);
    light.position.copy(crystal.position);
    this.group.add(light);

    const beamMat = new THREE.MeshBasicMaterial({
      color: 0xffe2a0,
      transparent: true,
      opacity: 0.3,
      side: THREE.DoubleSide,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      fog: false,
    });
    const beam = new THREE.Mesh(new THREE.CylinderGeometry(1.2, 2.4, 200, 10, 1, true), beamMat);
    beam.position.set(x, y + 110, z);
    this.group.add(beam);
    this.summitBeam = beam;
  }

  pickTree(raycaster) {
    const hits = raycaster.intersectObjects(this.treeMeshes, false);
    for (const hit of hits) {
      const set = hit.object.userData.treeSet;
      if (!set) continue;
      const tree = set.trees[hit.instanceId];
      if (tree && tree.alive) return { tree, point: hit.point, distance: hit.distance };
    }
    return null;
  }

  removeTree(index) {
    const tree = this.trees[index];
    if (!tree || !tree.alive) return null;
    tree.alive = false;
    const dummy = new THREE.Object3D();
    dummy.scale.set(0, 0, 0);
    dummy.updateMatrix();
    tree.set.trunk.setMatrixAt(tree.setIndex, dummy.matrix);
    tree.set.foliage.setMatrixAt(tree.setIndex, dummy.matrix);
    tree.set.trunk.instanceMatrix.needsUpdate = true;
    tree.set.foliage.instanceMatrix.needsUpdate = true;
    return tree;
  }

  update(dt, time) {
    if (this.summitCrystal) {
      this.summitCrystal.rotation.y += dt * 0.8;
      this.summitCrystal.position.y = this.summitBaseY + 23 + Math.sin(time * 1.8) * 0.35;
    }
    if (this.summitBeam) {
      this.summitBeam.material.opacity = 0.24 + Math.sin(time * 1.4) * 0.06;
      this.summitBeam.rotation.y += dt * 0.15;
    }
  }
}
