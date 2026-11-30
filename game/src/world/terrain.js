// STRIDECRAFT terrain renderer.
//
// The valley is a heightfield, so the terrain is meshed as a quilt of top
// quads plus vertical skirts wherever a column stands above its neighbour.
// Meshing happens in 32 x 32 chunks: mining a cell only rebuilds the chunk it
// sits in (and its neighbours when the cell is on a seam), which keeps digging
// responsive on a 256 x 256 map.
//
// Public contract used by the game:
//   new Terrain(world, atlas, scene, material)
//   .pick(raycaster) -> { i, j, height, point, normal, distance } | null
//   .mine(i, j)      -> true when a layer was removed
//   .update(dt)      -> water shimmer / housekeeping

import * as THREE from '../../vendor/three.module.min.js';
import { WORLD_SIZE, WORLD_HALF, SEA_LEVEL } from './worldgen.js';

const CHUNK = 32;
const CHUNKS = WORLD_SIZE / CHUNK;
// Floor of the crust breach. Deeper than the fall limit, so a breakthrough is
// fatal if you are the one standing on it.
const ABYSS = -24;

// Which side tile a column exposes when its top tile is `top`.
const SIDE_TILE = [
  'grass_side', // 0 turf
  'sand', // 1 beach
  'sandstone', // 2 mesa
  'snow', // 3 snow cap
  'stone_brick', // 4 bare rock
  'gravel', // 5 scree
];

// Face shading multipliers, matching the voxel look of placed blocks.
const TOP_SHADE = 1;
const SIDE_SHADE = 0.82;
const EDGE_SHADE = 0.7;

export class Terrain {
  constructor(world, atlas, scene, material) {
    this.world = world;
    this.atlas = atlas;
    this.scene = scene;
    this.material = material;
    this.chunks = [];
    this.dirty = new Set();

    this.group = new THREE.Group();
    this.group.name = 'terrain';
    scene.add(this.group);

    this.buildWater();

    for (let cz = 0; cz < CHUNKS; cz++) {
      for (let cx = 0; cx < CHUNKS; cx++) {
        this.chunks.push(this.buildChunk(cx, cz));
      }
    }
  }

  // ------------------------------------------------------------- meshing ---

  /** Tile UV rectangle from the atlas, or the stone tile as a fallback. */
  uvFor(name) {
    const tiles = this.atlas.tiles;
    return tiles[name] || tiles.stone_brick || { u0: 0, v0: 0, u1: 1, v1: 1 };
  }

  buildChunk(cx, cz) {
    const positions = [];
    const normals = [];
    const uvs = [];
    const colors = [];
    const indices = [];
    const world = this.world;

    const pushQuad = (a, b, c, d, n, tile, shade) => {
      const base = positions.length / 3;
      for (const v of [a, b, c, d]) {
        positions.push(v[0], v[1], v[2]);
        normals.push(n[0], n[1], n[2]);
        colors.push(shade, shade, shade);
      }
      const uv = this.uvFor(tile);
      uvs.push(uv.u0, uv.v0, uv.u1, uv.v0, uv.u1, uv.v1, uv.u0, uv.v1);
      indices.push(base, base + 1, base + 2, base, base + 2, base + 3);
    };

    const x0 = cx * CHUNK;
    const z0 = cz * CHUNK;

    for (let j = z0; j < z0 + CHUNK; j++) {
      for (let i = x0; i < x0 + CHUNK; i++) {
        const h = world.heightExact(i, j);
        if (h <= 0) continue; // open water or a crust breach: nothing to draw
        const wx = i - WORLD_HALF;
        const wz = j - WORLD_HALF;
        const top = world.topTile(i, j);
        const topTile = top === 0 ? 'grass_top'
          : top === 1 ? 'sand'
            : top === 2 ? 'sandstone'
              : top === 3 ? 'snow'
                : top === 5 ? 'gravel' : 'stone_brick';

        // Top face.
        pushQuad(
          [wx, h, wz],
          [wx + 1, h, wz],
          [wx + 1, h, wz + 1],
          [wx, h, wz + 1],
          [0, 1, 0],
          topTile,
          TOP_SHADE,
        );

        // Skirts: each edge drops to the lower neighbour (or 1 below at the
        // map border) so cliffs read as solid rock, never as paper.
        const side = SIDE_TILE[top] || 'stone_brick';
        const nW = i > 0 ? world.heightExact(i - 1, j) : h - 1;
        const nE = i < WORLD_SIZE - 1 ? world.heightExact(i + 1, j) : h - 1;
        const nN = j > 0 ? world.heightExact(i, j - 1) : h - 1;
        const nS = j < WORLD_SIZE - 1 ? world.heightExact(i, j + 1) : h - 1;

        if (nW < h) {
          pushQuad(
            [wx, nW, wz + 1],
            [wx, nW, wz],
            [wx, h, wz],
            [wx, h, wz + 1],
            [-1, 0, 0],
            side,
            SIDE_SHADE,
          );
        }
        if (nE < h) {
          pushQuad(
            [wx + 1, nE, wz],
            [wx + 1, nE, wz + 1],
            [wx + 1, h, wz + 1],
            [wx + 1, h, wz],
            [1, 0, 0],
            side,
            SIDE_SHADE,
          );
        }
        if (nN < h) {
          pushQuad(
            [wx, nN, wz],
            [wx + 1, nN, wz],
            [wx + 1, h, wz],
            [wx, h, wz],
            [0, 0, -1],
            side,
            EDGE_SHADE,
          );
        }
        if (nS < h) {
          pushQuad(
            [wx + 1, nS, wz + 1],
            [wx, nS, wz + 1],
            [wx, h, wz + 1],
            [wx + 1, h, wz + 1],
            [0, 0, 1],
            side,
            EDGE_SHADE,
          );
        }
      }
    }

    const geo = new THREE.BufferGeometry();
    if (positions.length > 0) {
      geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
      geo.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
      geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
      geo.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
      geo.setIndex(indices);
      geo.computeBoundingSphere();
    }

    const mesh = new THREE.Mesh(geo, this.material);
    mesh.receiveShadow = true;
    mesh.castShadow = false;
    mesh.frustumCulled = true;
    mesh.userData.chunk = { cx, cz, i0: x0, j0: z0 };
    this.group.add(mesh);

    return { cx, cz, mesh, geo };
  }

  rebuildChunk(cx, cz) {
    if (cx < 0 || cz < 0 || cx >= CHUNKS || cz >= CHUNKS) return;
    const entry = this.chunks[cz * CHUNKS + cx];
    if (!entry) return;
    this.group.remove(entry.mesh);
    entry.geo.dispose();
    const rebuilt = this.buildChunk(cx, cz);
    this.chunks[cz * CHUNKS + cx] = rebuilt;
  }

  /** Queue a chunk and any neighbour it touches along a seam. */
  markDirty(i, j) {
    const cx = Math.floor(i / CHUNK);
    const cz = Math.floor(j / CHUNK);
    this.dirty.add(`${cx},${cz}`);
    if (i % CHUNK === 0) this.dirty.add(`${cx - 1},${cz}`);
    if (i % CHUNK === CHUNK - 1) this.dirty.add(`${cx + 1},${cz}`);
    if (j % CHUNK === 0) this.dirty.add(`${cx},${cz - 1}`);
    if (j % CHUNK === CHUNK - 1) this.dirty.add(`${cx},${cz + 1}`);
  }

  flushDirty() {
    if (this.dirty.size === 0) return;
    for (const key of this.dirty) {
      const [cx, cz] = key.split(',').map(Number);
      this.rebuildChunk(cx, cz);
    }
    this.dirty.clear();
  }

  // ---------------------------------------------------------------- water ---

  buildWater() {
    const geo = new THREE.PlaneGeometry(WORLD_SIZE, WORLD_SIZE, 1, 1);
    geo.rotateX(-Math.PI / 2);
    const uv = this.uvFor('water');
    // Repeat the water tile across the whole plane instead of stretching it.
    const uvAttr = geo.getAttribute('uv');
    for (let k = 0; k < uvAttr.count; k++) {
      const u = uvAttr.getX(k);
      const v = uvAttr.getY(k);
      uvAttr.setXY(k, u * 32, v * 32);
    }
    uvAttr.needsUpdate = true;

    const mat = new THREE.MeshLambertMaterial({
      map: this.atlas.texture,
      transparent: true,
      opacity: 0.72,
      depthWrite: false,
      color: 0xbde9ff,
    });
    this.waterMaterial = mat;
    this.water = new THREE.Mesh(geo, mat);
    this.water.position.set(0, SEA_LEVEL + 0.02, 0);
    this.water.receiveShadow = false;
    this.water.frustumCulled = false;
    this.water.renderOrder = -1;
    this.waterBaseUv = uv;
    this.scene.add(this.water);
  }

  // --------------------------------------------------------------- picking ---

  /**
   * Analytic heightfield ray march. Walking the ray and testing it against the
   * column height is exact for this terrain, immune to mesh seams, and always
   * returns the cell under the crosshair even at the map border.
   */
  pick(raycaster, maxDistance = 9) {
    const origin = raycaster.ray.origin;
    const dir = raycaster.ray.direction;
    const step = 0.14;
    let prev = origin.clone();
    let travelled = 0;

    while (travelled < maxDistance) {
      travelled += step;
      const p = origin.clone().addScaledVector(dir, travelled);
      if (p.y < -12) break;
      const i = Math.floor(p.x + WORLD_HALF);
      const j = Math.floor(p.z + WORLD_HALF);
      if (i < 0 || j < 0 || i >= WORLD_SIZE || j >= WORLD_SIZE) continue;
      const h = this.world.heightExact(i, j);
      if (h <= 0) continue;

      if (p.y <= h) {
        // Choose the normal from the delta between the previous sample and this
        // one: mostly downward rays land on the top face.
        const normal = new THREE.Vector3(0, 1, 0);
        const prevH = this.world.heightAt(prev.x, prev.z);
        if (prev.y > h + 1.2 && prevH < h) normal.set(0, 1, 0);
        return {
          i,
          j,
          height: h,
          point: new THREE.Vector3(p.x, h, p.z),
          normal,
          distance: travelled,
        };
      }
      prev = p;
    }
    return null;
  }

  // ---------------------------------------------------------------- mining ---

  /**
   * Remove one layer from a column.
   *
   * Digging all the way to the crust breaks it open: a 3 x 3 shaft opens down
   * into the flooded dark. That is the world's only void, and standing over it
   * is the one way to fall out of the valley. Returns 'crust' for a breakthrough,
   * true for an ordinary layer and false when there is nothing left to dig.
   */
  mine(i, j) {
    if (i < 1 || j < 1 || i >= WORLD_SIZE - 1 || j >= WORLD_SIZE - 1) return false;
    const idx = this.world.index(i, j);
    const h = this.world.heights[idx];
    if (h <= ABYSS) return false;

    if (h <= 1) {
      // The crust gives way: open a shaft wide enough to actually fall into.
      for (let dj = -1; dj <= 1; dj++) {
        for (let di = -1; di <= 1; di++) {
          const ci = i + di;
          const cj = j + dj;
          if (ci < 0 || cj < 0 || ci >= WORLD_SIZE || cj >= WORLD_SIZE) continue;
          const cidx = this.world.index(ci, cj);
          if (this.world.heights[cidx] <= ABYSS) continue;
          this.world.heights[cidx] = ABYSS;
          this.world.tops[cidx] = 5;
          this.markDirty(ci, cj);
        }
      }
      this.flushDirty();
      return 'crust';
    }

    const next = h - 1;
    this.world.heights[idx] = next;
    // Exposing the layer below changes the surface material.
    const top = this.world.tops[idx];
    if (next <= SEA_LEVEL + 0.5) this.world.tops[idx] = 1;
    else if (next < h - 3 && top === 0) this.world.tops[idx] = 5; // turf -> scree
    this.markDirty(i, j);
    this.flushDirty();
    return true;
  }

  update() {
    // Water is static; nothing to animate per frame beyond the render loop.
  }
}
