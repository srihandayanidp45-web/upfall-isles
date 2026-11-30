import * as THREE from '../../vendor/three.module.min.js';
import { MeshBuilder } from './mesh-builder.js';
import { WORLD_SIZE, WORLD_HALF, SEA_LEVEL } from './worldgen.js';

const CHUNK = 16;
const TOP_NAMES = ['grass_top', 'sand', 'sandstone', 'snow', 'stone_brick', 'gravel'];

function sideTile(top, depth) {
  if (top === 0) return depth === 0 ? 'grass_side' : depth <= 3 ? 'dirt' : 'stone_brick';
  if (top === 1) return depth <= 2 ? 'sand' : 'stone_brick';
  if (top === 2) return depth <= 3 ? 'sandstone' : 'stone_brick';
  if (top === 3) return depth === 0 ? 'snow' : 'stone_brick';
  return 'stone_brick';
}

// Side quad layout (origin, u, v, normal) for one unit-tall cliff face.
const SIDES = [
  { di: 1, dj: 0, o: [0.5, 0, 0.5], u: [0, 0, -1], n: [1, 0, 0], shade: 0.93 },
  { di: -1, dj: 0, o: [-0.5, 0, -0.5], u: [0, 0, 1], n: [-1, 0, 0], shade: 0.87 },
  { di: 0, dj: 1, o: [-0.5, 0, 0.5], u: [1, 0, 0], n: [0, 0, 1], shade: 0.9 },
  { di: 0, dj: -1, o: [0.5, 0, -0.5], u: [-1, 0, 0], n: [0, 0, -1], shade: 0.97 },
];

function columnTint(i, j) {
  const n = Math.sin(i * 12.9898 + j * 78.233) * 43758.5453;
  return 0.93 + (n - Math.floor(n)) * 0.13;
}

export class Terrain {
  constructor(world, atlas, scene, material) {
    this.world = world;
    this.atlas = atlas;
    this.scene = scene;
    this.material = material;
    this.chunks = new Map();
    this.chunkMeshes = [];
    this.waterDirty = true;
    this.waterMesh = null;

    const waterMat = new THREE.MeshPhongMaterial({
      map: atlas.waterTexture,
      transparent: true,
      opacity: 0.86,
      shininess: 60,
      specular: 0xa8ffff,
      vertexColors: true,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
    this.waterMaterial = waterMat;

    this.buildAll();
  }

  buildAll() {
    const chunksPerAxis = WORLD_SIZE / CHUNK;
    for (let cz = 0; cz < chunksPerAxis; cz++) {
      for (let cx = 0; cx < chunksPerAxis; cx++) {
        const mesh = this.buildChunk(cx, cz);
        this.chunks.set(`${cx},${cz}`, mesh);
        this.chunkMeshes.push(mesh);
      }
    }
    this.rebuildWater();
  }

  buildChunk(cx, cz) {
    const world = this.world;
    const b = new MeshBuilder(this.atlas);
    const maxChunk = WORLD_SIZE / CHUNK;
    if (cx < 0 || cx >= maxChunk || cz < 0 || cz >= maxChunk) {
      console.warn(`Terrain.buildChunk out of range: cx=${cx} cz=${cz}`);
      const geo = new THREE.BufferGeometry();
      const mesh = new THREE.Mesh(geo, this.material);
      mesh.name = `chunk_${cx}_${cz}`;
      mesh.userData.chunk = { cx, cz };
      return mesh;
    }
    const startI = cx * CHUNK;
    const startJ = cz * CHUNK;

    for (let lj = 0; lj < CHUNK; lj++) {
      for (let li = 0; li < CHUNK; li++) {
        const i = startI + li;
        const j = startJ + lj;
        const k = world.index(i, j);
        const h = world.heights[k];
        if (h <= 0) continue;
        const top = world.topTiles[k];
        const tint = columnTint(i, j);
        const x = i - WORLD_HALF + 0.5;
        const z = j - WORLD_HALF + 0.5;

        // Top surface.
        const topTile = this.atlas.tiles[TOP_NAMES[top]];
        b._quad(
          [x - 0.5, h, z + 0.5],
          [1, 0, 0],
          [0, 0, -1],
          [0, 1, 0],
          topTile,
          [tint, tint, tint],
          1,
        );

        // Exposed cliff faces down to neighbouring columns.
        for (const s of SIDES) {
          const nh = world.sampleColumn(i + s.di, j + s.dj);
          if (nh >= h) continue;
          for (let y = nh; y < h; y++) {
            const depth = h - 1 - y;
            const tile = this.atlas.tiles[sideTile(top, depth)];
            b._quad(
              [x + s.o[0], y, z + s.o[2]],
              s.u,
              [0, 1, 0],
              s.n,
              tile,
              [tint, tint, tint],
              s.shade,
            );
          }
        }
      }
    }

    const geo = b.build();
    const mesh = new THREE.Mesh(geo || new THREE.BufferGeometry(), this.material);
    mesh.castShadow = false;
    mesh.receiveShadow = true;
    mesh.name = `chunk_${cx}_${cz}`;
    mesh.userData.chunk = { cx, cz };
    this.scene.add(mesh);
    return mesh;
  }

  rebuildChunk(cx, cz) {
    const key = `${cx},${cz}`;
    const old = this.chunks.get(key);
    if (old) {
      this.scene.remove(old);
      old.geometry.dispose();
      const idx = this.chunkMeshes.indexOf(old);
      if (idx >= 0) this.chunkMeshes.splice(idx, 1);
    }
    const mesh = this.buildChunk(cx, cz);
    this.chunks.set(key, mesh);
    this.chunkMeshes.push(mesh);
  }

  rebuildWater() {
    if (this.waterMesh) {
      this.scene.remove(this.waterMesh);
      this.waterMesh.geometry.dispose();
      this.waterMesh = null;
    }
    const world = this.world;
    const b = new MeshBuilder(this.atlas);
    let any = false;
    for (let j = 0; j < WORLD_SIZE; j++) {
      for (let i = 0; i < WORLD_SIZE; i++) {
        const k = world.index(i, j);
        if (!world.water[k]) continue;
        any = true;
        const x = i - WORLD_HALF + 0.5;
        const z = j - WORLD_HALF + 0.5;
        const tint = 0.9 + world.riverMask[k] * 0.15;
        b.addPlane(x, SEA_LEVEL + 0.28, z, 1, 1, 'water', { color: [tint, tint, tint], seg: false });
      }
    }
    if (!any) return;
    const geo = b.build();
    const mesh = new THREE.Mesh(geo, this.waterMaterial);
    mesh.renderOrder = 2;
    mesh.receiveShadow = false;
    this.scene.add(mesh);
    this.waterMesh = mesh;
  }

  /** Rebuild the chunk owning (i,j) plus any neighbouring chunk it touches. */
  updateColumn(i, j) {
    const cx = Math.floor(i / CHUNK);
    const cz = Math.floor(j / CHUNK);
    this.rebuildChunk(cx, cz);
    if (i % CHUNK === 0 && cx > 0) this.rebuildChunk(cx - 1, cz);
    if (i % CHUNK === CHUNK - 1 && cx < WORLD_SIZE / CHUNK - 1) this.rebuildChunk(cx + 1, cz);
    if (j % CHUNK === 0 && cz > 0) this.rebuildChunk(cx, cz - 1);
    if (j % CHUNK === CHUNK - 1 && cz < WORLD_SIZE / CHUNK - 1) this.rebuildChunk(cx, cz + 1);
    this.waterDirty = true;
  }

  /** Raycast the terrain, returning the hit column and surface info. */
  pick(raycaster) {
    const hits = raycaster.intersectObjects(this.chunkMeshes, false);
    if (hits.length === 0) return null;
    const hit = hits[0];
    const col = this.world.columnAt(hit.point.x, hit.point.z);
    return {
      point: hit.point,
      normal: hit.face ? hit.face.normal.clone() : new THREE.Vector3(0, 1, 0),
      distance: hit.distance,
      i: col.i,
      j: col.j,
      height: this.world.heights[this.world.index(col.i, col.j)],
    };
  }

  /** Lower a column by one block (mining). */
  mine(i, j) {
    const k = this.world.index(i, j);
    const h = this.world.heights[k];
    if (h <= 1) return false;
    this.world.heights[k] = h - 1;
    this.world.topTiles[k] = this.world.topTiles[k];
    this.world.water[k] = h - 1 < SEA_LEVEL ? 1 : 0;
    this.updateColumn(i, j);
    return true;
  }

  /** Raise a column by one block (placing world blocks). */
  place(i, j) {
    const k = this.world.index(i, j);
    const h = this.world.heights[k];
    if (h >= 64) return false;
    this.world.heights[k] = h + 1;
    this.world.water[k] = 0;
    this.updateColumn(i, j);
    return true;
  }

  update(dt) {
    if (this.waterDirty) {
      this.waterDirty = false;
      this.rebuildWater();
    }
  }
}
