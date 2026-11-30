import * as THREE from '../../vendor/three.module.min.js';
import { MeshBuilder } from './mesh-builder.js';

// Player-placed world voxels. These are anchored to the world (never to the
// fortress) and let the player build houses, bridges, stairs and towers
// anywhere on the 256x256 map, on top of the heightfield terrain or on other
// placed blocks.

const CAPACITY = 420;

const DEFS = {
  stone: { tile: 'stone_brick', material: 'solid' },
  plank: { tile: 'oak_plank', material: 'solid' },
  glass: { tile: 'glass', material: 'glass' },
  lantern: { tile: 'lantern', material: 'glow' },
  grass: { tile: { top: 'grass_top', side: 'grass_side', bottom: 'dirt' }, material: 'solid' },
  steel: { tile: 'iron_plate', material: 'solid' },
};

export const WORLD_BLOCK_TYPES = Object.keys(DEFS);

function keyOf(x, y, z) {
  return `${x},${y},${z}`;
}

export class WorldBlocks {
  constructor(scene, atlas) {
    this.scene = scene;
    this.atlas = atlas;
    this.sets = {};
    this.byKey = new Map();
    this.columns = new Map();
    this.dummy = new THREE.Object3D();
    this._m4 = new THREE.Matrix4();

    this.solidMaterial = new THREE.MeshLambertMaterial({ map: atlas.texture, vertexColors: true });
    this.glassMaterial = new THREE.MeshLambertMaterial({
      map: atlas.texture,
      vertexColors: true,
      transparent: true,
      opacity: 0.55,
      depthWrite: false,
    });
    this.glowMaterial = new THREE.MeshBasicMaterial({ map: atlas.texture, vertexColors: true });

    for (const [type, def] of Object.entries(DEFS)) this.createSet(type, def);
    this.meshes = Object.values(this.sets).map((set) => set.mesh);
  }

  createSet(type, def) {
    const builder = new MeshBuilder(this.atlas);
    builder.addBox(0, 0, 0, 1, 1, 1, def.tile, { seg: false });
    const geometry = builder.build();
    const material = def.material === 'glass'
      ? this.glassMaterial
      : def.material === 'glow'
        ? this.glowMaterial
        : this.solidMaterial;

    // Guard: if the geometry built empty (should not happen for a 1x1x1 box)
    // fall back to a tiny non-null geometry so THREE.InstancedMesh never sees
    // null and computeBoundingSphere never throws.
    const safeGeo = geometry || new THREE.BoxGeometry(0.01, 0.01, 0.01);
    const mesh = new THREE.InstancedMesh(safeGeo, material, CAPACITY);
    mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    mesh.castShadow = false;
    mesh.receiveShadow = true;
    mesh.frustumCulled = false;
    mesh.count = 0;
    mesh.userData.blockType = type;
    this.scene.add(mesh);

    // Dense instance list (remove swaps the last instance into the hole) so
    // raycasting only tests blocks that actually exist.
    this.sets[type] = { mesh, keys: [] };
  }

  get count() {
    return this.byKey.size;
  }

  has(x, y, z) {
    return this.byKey.has(keyOf(x, y, z));
  }

  add(x, y, z, type) {
    x = Math.floor(x);
    y = Math.floor(y);
    z = Math.floor(z);
    const def = DEFS[type];
    if (!def) return false;
    if (y < 0 || y > 96) return false;
    if (Math.abs(x) > 127 || Math.abs(z) > 127) return false;
    const key = keyOf(x, y, z);
    if (this.byKey.has(key)) return false;

    const set = this.sets[type];
    const index = set.keys.length;
    if (index >= CAPACITY) return false;
    this.dummy.position.set(x + 0.5, y + 0.5, z + 0.5);
    this.dummy.scale.setScalar(1);
    this.dummy.updateMatrix();
    set.mesh.setMatrixAt(index, this.dummy.matrix);
    set.mesh.instanceMatrix.needsUpdate = true;
    set.mesh.count = index + 1;
    set.keys.push(key);
    this.byKey.set(key, { type, index });

    const colKey = `${x},${z}`;
    let column = this.columns.get(colKey);
    if (!column) {
      column = new Map();
      this.columns.set(colKey, column);
    }
    column.set(y, type);
    return true;
  }

  removeByKey(key) {
    const rec = this.byKey.get(key);
    if (!rec) return null;
    const set = this.sets[rec.type];
    const last = set.keys.length - 1;
    if (rec.index !== last) {
      const lastKey = set.keys[last];
      set.mesh.getMatrixAt(last, this._m4);
      set.mesh.setMatrixAt(rec.index, this._m4);
      set.keys[rec.index] = lastKey;
      const moved = this.byKey.get(lastKey);
      if (moved) moved.index = rec.index;
    }
    set.keys.pop();
    set.mesh.count = set.keys.length;
    set.mesh.instanceMatrix.needsUpdate = true;
    this.byKey.delete(key);

    const [x, y, z] = key.split(',').map(Number);
    const colKey = `${x},${z}`;
    const column = this.columns.get(colKey);
    if (column) {
      column.delete(y);
      if (column.size === 0) this.columns.delete(colKey);
    }
    return { x, y, z, type: rec.type };
  }

  /** Highest placed-block surface in a column, or 0 when empty. */
  columnTop(x, z) {
    const column = this.columns.get(`${Math.floor(x)},${Math.floor(z)}`);
    if (!column) return 0;
    let top = 0;
    for (const y of column.keys()) if (y + 1 > top) top = y + 1;
    return top;
  }

  /**
   * Standable surface near the feet: only block tops within step range count,
   * so walking under a bridge or high tower never teleports the player up.
   * Returns -Infinity when no solid block supports the player.
   */
  supportHeight(x, z, feetY, step = 1.05) {
    const column = this.columns.get(`${Math.floor(x)},${Math.floor(z)}`);
    if (!column) return -Infinity;
    let best = -Infinity;
    const limit = feetY + step;
    for (const y of column.keys()) {
      const top = y + 1;
      if (top <= limit && top > best) best = top;
    }
    return best;
  }

  pick(raycaster) {
    const hits = raycaster.intersectObjects(this.meshes, false);
    if (hits.length === 0) return null;
    const hit = hits[0];
    const set = this.sets[hit.object.userData.blockType];
    if (!set) return null;
    const key = set.keys[hit.instanceId];
    if (!key) return null;
    const [x, y, z] = key.split(',').map(Number);
    return {
      key,
      x,
      y,
      z,
      type: hit.object.userData.blockType,
      point: hit.point,
      normal: hit.face ? hit.face.normal.clone() : new THREE.Vector3(0, 1, 0),
      distance: hit.distance,
    };
  }
}
