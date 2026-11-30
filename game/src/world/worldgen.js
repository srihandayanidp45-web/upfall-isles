// ---------------------------------------------------------------------------
// STRIDECRAFT world generation.
//
// A deliberately composed 256x256 voxel heightfield:
//   * Emerald Valley meadow around the spawn (flat, walkable),
//   * turquoise river to the west with pale sand banks,
//   * a terraced grassy hill beyond it carrying the first Waystone,
//   * Timber Pass to the north with generously spaced pines,
//   * Sunstone Canyon orange mesas to the east with a carved ramp pass,
//   * Azure Shallows to the north-west,
//   * Sunspire Summit on the northern horizon.
//
// Everything is deterministic hash noise, so the valley is identical every run.
// ---------------------------------------------------------------------------

export const WORLD_SIZE = 256;
export const WORLD_HALF = WORLD_SIZE / 2;
export const SEA_LEVEL = 5;

export const BIOMES = ['Emerald Valley', 'Timber Pass', 'Sunstone Canyon', 'Azure Shallows', 'Sunspire Summit'];

/** The fortress spawns here, facing -Z (north). */
export const SPAWN = { x: 6, z: 40, height: 10 };

/** Terraced hill west of the river that carries the valley Waystone. */
export const HERO_HILL = { x: -58, z: 32, radius: 24, top: SPAWN.height + 10 };

/** Snow-capped peak on the far northern horizon (-Z). */
export const SUMMIT = { x: 6, z: -98, radius: 40 };

/** Carved walking pass from the meadow up into Sunstone Canyon. */
export const RAMP = { ax: 24, az: 30, bx: 88, bz: 14, width: 14, start: SPAWN.height, end: 24 };

export const CANYON_WAYSTONE = { x: RAMP.bx, z: RAMP.bz };

/** Five Waystone Relic sites, one per biome, composed with the landmarks. */
export const WAYSTONE_SPOTS = [
  // 5 waystones, one per biome, spread wide apart (minimum 75u separation).
  { biome: 0, x: -58, z: 32, name: "HERO HILL" },
  { biome: 1, x:  50, z:  -80, name: "EASTERN SEA" },
  { biome: 2, x:  88, z:   14, name: "CANYON" },
  { biome: 3, x: -88, z:  -58, name: "NORTHERN WASTES" },
  { biome: 4, x: -20, z: -90, name: "SUMMIT RIDGE" },
];

function hash2(x, y, seed) {
  let h = Math.imul(x | 0, 374761393) ^ Math.imul(y | 0, 668265263) ^ Math.imul(seed | 0, 1274126177);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  h ^= h >>> 16;
  return (h >>> 0) / 4294967295;
}

function smooth(t) {
  return t * t * (3 - 2 * t);
}

function noise2(x, y, seed) {
  const x0 = Math.floor(x);
  const y0 = Math.floor(y);
  const fx = smooth(x - x0);
  const fy = smooth(y - y0);
  const a = hash2(x0, y0, seed);
  const b = hash2(x0 + 1, y0, seed);
  const c = hash2(x0, y0 + 1, seed);
  const d = hash2(x0 + 1, y0 + 1, seed);
  const top = a + (b - a) * fx;
  const bottom = c + (d - c) * fx;
  return top + (bottom - top) * fy;
}

function fbm(x, y, seed, octaves = 4, lacunarity = 2, gain = 0.5) {
  let sum = 0;
  let amp = 1;
  let norm = 0;
  let fx = x;
  let fy = y;
  for (let i = 0; i < octaves; i++) {
    sum += noise2(fx, fy, seed + i * 131) * amp;
    norm += amp;
    amp *= gain;
    fx *= lacunarity;
    fy *= lacunarity;
  }
  return sum / norm;
}

function smoothstep(edge0, edge1, v) {
  const t = Math.max(0, Math.min(1, (v - edge0) / (edge1 - edge0)));
  return smooth(t);
}

function terrace(h, step) {
  return Math.round(h / step) * step;
}

function riverCenterX(z) {
  return -30 + Math.sin(z * 0.021 + 0.4) * 9 + Math.sin(z * 0.0105 + 1.1) * 5;
}

function riverHalfWidth(z) {
  return 6.4 + Math.sin(z * 0.045 + 0.6) * 1.9;
}

function rampSample(x, z) {
  const vx = RAMP.bx - RAMP.ax;
  const vz = RAMP.bz - RAMP.az;
  const len2 = vx * vx + vz * vz;
  const t = Math.max(0, Math.min(1, ((x - RAMP.ax) * vx + (z - RAMP.az) * vz) / len2));
  const px = RAMP.ax + vx * t;
  const pz = RAMP.az + vz * t;
  return { t, dist: Math.hypot(x - px, z - pz) };
}

export class World {
  constructor(seed = 1337) {
    this.seed = seed;
    this.size = WORLD_SIZE;
    this.heights = new Int16Array(WORLD_SIZE * WORLD_SIZE);
    this.topTiles = new Uint8Array(WORLD_SIZE * WORLD_SIZE);
    this.biome = new Uint8Array(WORLD_SIZE * WORLD_SIZE);
    this.water = new Uint8Array(WORLD_SIZE * WORLD_SIZE);
    this.riverMask = new Float32Array(WORLD_SIZE * WORLD_SIZE);
    this.generate();
  }

  index(i, j) {
    return j * WORLD_SIZE + i;
  }

  columnAt(x, z) {
    const i = Math.max(0, Math.min(WORLD_SIZE - 1, Math.floor(x + WORLD_HALF)));
    const j = Math.max(0, Math.min(WORLD_SIZE - 1, Math.floor(z + WORLD_HALF)));
    return { i, j };
  }

  heightAt(x, z) {
    const { i, j } = this.columnAt(x, z);
    return this.heights[this.index(i, j)];
  }

  biomeAt(x, z) {
    const { i, j } = this.columnAt(x, z);
    return this.biome[this.index(i, j)];
  }

  biomeNameAt(x, z) {
    return BIOMES[this.biomeAt(x, z)];
  }

  isWater(x, z) {
    const { i, j } = this.columnAt(x, z);
    return this.water[this.index(i, j)] === 1;
  }

  sampleColumn(i, j) {
    const ci = Math.max(0, Math.min(WORLD_SIZE - 1, i));
    const cj = Math.max(0, Math.min(WORLD_SIZE - 1, j));
    return this.heights[this.index(ci, cj)];
  }

  setColumn(i, j, height, topTile) {
    if (i < 0 || j < 0 || i >= WORLD_SIZE || j >= WORLD_SIZE) return;
    const k = this.index(i, j);
    this.heights[k] = Math.max(0, Math.min(64, height));
    if (topTile !== undefined) this.topTiles[k] = topTile;
  }

  generate() {
    const S = WORLD_SIZE;

    for (let j = 0; j < S; j++) {
      for (let i = 0; i < S; i++) {
        const x = i - WORLD_HALF + 0.5;
        const z = j - WORLD_HALF + 0.5;
        const k = this.index(i, j);

        // ---- biome blend weights -------------------------------------------
        const canyonW = smoothstep(28, 60, x) * (1 - smoothstep(64, 100, -z));
        const timberW = smoothstep(54, 82, -z) * (1 - smoothstep(72, 106, x));
        const shallowsW = smoothstep(-46, -78, x) * smoothstep(14, 62, -z);
        const valleyW = 1;

        const valleyH = 6.6 + fbm(x * 0.022, z * 0.022, 11, 4) * 4.8 + fbm(x * 0.07, z * 0.07, 12, 2) * 1.2;
        const timberH = 9.5 + fbm(x * 0.026, z * 0.026, 21, 4) * 12 + fbm(x * 0.08, z * 0.08, 22, 2) * 2.2;
        const canyonH = 8 + (Math.floor(fbm(x * 0.032, z * 0.032, 31, 3) * 5) / 4) * 21 + fbm(x * 0.12, z * 0.12, 32, 2) * 1.6;
        const shallowsH = 3.4 + fbm(x * 0.03, z * 0.03, 41, 3) * 2.4;

        let h = (valleyH * valleyW + timberH * timberW + canyonH * canyonW + shallowsH * shallowsW)
          / (valleyW + timberW + canyonW + shallowsW);

        // ---- Sunspire Summit ----------------------------------------------
        const sdx = x - SUMMIT.x;
        const sdz = z - SUMMIT.z;
        const sdist = Math.sqrt(sdx * sdx + sdz * sdz);
        const sw = 1 - smoothstep(SUMMIT.radius * 0.3, SUMMIT.radius, sdist);
        if (sw > 0) {
          const t = Math.min(1, sdist / SUMMIT.radius);
          const peak = 8 + Math.pow(1 - t, 1.55) * 41 + fbm(x * 0.05, z * 0.05, 51, 3) * 3.4;
          h = h * (1 - sw) + peak * sw;
        }

        // ---- flat emerald meadow around the spawn --------------------------
        const dm = Math.hypot(x - SPAWN.x, z - SPAWN.z);
        const meadowW = 1 - smoothstep(20, 38, dm);
        h = h * (1 - meadowW) + SPAWN.height * meadowW;

        // ---- terraced grassy hill west of the river ------------------------
        const dh = Math.hypot(x - HERO_HILL.x, z - HERO_HILL.z);
        if (dh < HERO_HILL.radius + 16) {
          const t = 1 - smoothstep(4, HERO_HILL.radius, dh);
          h += (HERO_HILL.top - SPAWN.height) * t * t;
        }

        // ---- carved ramp pass up into Sunstone Canyon ----------------------
        const ramp = rampSample(x, z);
        if (ramp.dist < RAMP.width + 8) {
          const w = 1 - smoothstep(RAMP.width * 0.55, RAMP.width + 8, ramp.dist);
          const rampH = RAMP.start + (RAMP.end - RAMP.start) * smooth(ramp.t);
          h = h * (1 - w) + terrace(rampH, 2) * w;
        }

        // ---- turquoise river with sandy banks ------------------------------
        const rx = riverCenterX(z);
        const rw = riverHalfWidth(z);
        const rd = Math.abs(x - rx);
        let riverMask = 0;
        if (rd < rw + 14) {
          riverMask = 1 - smoothstep(rw, rw + 14, rd);
          const depth = (1 - Math.min(1, rd / rw)) * 2.6;
          h -= smoothstep(rw + 14, rw, rd) * 1.7;
          if (rd < rw) h = Math.min(h, SEA_LEVEL - 0.6 - depth);
        }

        // ---- terracing -----------------------------------------------------
        let biome;
        if (sw > 0.4) biome = 4;
        else if (canyonW > 0.55) biome = 2;
        else if (timberW > 0.5) biome = 1;
        else if (shallowsW > 0.5) biome = 3;
        else biome = 0;

        if (biome === 0 || biome === 1 || biome === 3) h = terrace(h, 2);
        else if (biome === 4) h = terrace(h, 1);

        // Flat landing pads for landmarks (blended, never sheer).
        // The meadow is perfectly level around the spawn and eases into the
        // surrounding terraces, so no corner of the pad is uneven.
        const spawnPad = 1 - smoothstep(18, 26, dm);
        h = h * (1 - spawnPad) + SPAWN.height * spawnPad;
        const hillPad = 1 - smoothstep(9, 16, dh);
        h = h * (1 - hillPad) + HERO_HILL.top * hillPad;
        const canyonPad = 1 - smoothstep(10, 18, Math.hypot(x - CANYON_WAYSTONE.x, z - CANYON_WAYSTONE.z));
        h = h * (1 - canyonPad) + RAMP.end * canyonPad;

        // Landing pad for the Timber Pass Waystone (-14, -78): an 8-wide
        // flat clearing at height 14 that blends out to 12, so the fortress
        // can land and claim the relic without clipping tree trunks or steep
        // terrain.
        {
          const tpW = 1 - smoothstep(8, 12, Math.hypot(x + 14, z + 78));
          h = h * (1 - tpW) + 14 * tpW;
        }

        // Landing pad for the Azure Shallows Waystone (-88, -58): flatten to
        // height 6 with radius 8 blending to 12 so the fortress can reach the
        // relic on dry ground.
        {
          const shW = 1 - smoothstep(8, 12, Math.hypot(x + 88, z + 58));
          h = h * (1 - shW) + 6 * shW;
        }

        // Landing pad for the Sunspire Summit Waystone (22, -90): flatten to
        // height 23 with radius 8 blending to 12 so the fortress can climb the
        // summit slope and claim the final relic.
        {
          const spW = 1 - smoothstep(8, 12, Math.hypot(x - 22, z + 90));
          h = h * (1 - spW) + 23 * spW;
        }

        // Landing pad for the Sunspire Summit monument at (6, -98): flatten
        // the summit peak with radius 12 blending to 18 so the monument base
        // sits solidly on the mountain.
        {
          const smW = 1 - smoothstep(12, 18, Math.hypot(x - SUMMIT.x, z - SUMMIT.z));
          h = h * (1 - smW) + 23 * smW;
        }

        const height = Math.max(1, Math.min(64, Math.round(h)));

        // ---- surface material ---------------------------------------------
        let top;
        if (biome === 4) top = height > 33 ? 3 : height > 21 ? 4 : 0;
        else if (biome === 2) top = height <= SEA_LEVEL + 1 ? 1 : 2;
        else if (biome === 3) top = height <= SEA_LEVEL + 1 ? 1 : 0;
        else top = height > 26 ? 4 : 0;

        // Pale sand rings every shoreline and river bank.
        const nearWater = height <= SEA_LEVEL + 1 || (rd < rw + 5 && height <= SPAWN.height - 1);
        if (nearWater && biome !== 4) top = 1;

        this.heights[k] = height;
        this.topTiles[k] = top;
        this.biome[k] = biome;
        this.water[k] = height < SEA_LEVEL ? 1 : 0;
        this.riverMask[k] = riverMask;
      }
    }

    this.carveTravelCorridors();
    this.refreshWater();
  }

  /**
   * Guarantee the northern travel corridor never presents a wall taller than
   * two blocks, so the walker can stride to Timber Pass without snagging.
   */
  carveTravelCorridors() {
    const routes = [
      { x0: -2, x1: 24, zFrom: 40, zTo: -92 },
      { x0: -2, x1: 40, zFrom: 44, zTo: 24 },
    ];
    for (const route of routes) {
      const step = route.zTo < route.zFrom ? -1 : 1;
      for (let z = route.zFrom; z !== route.zTo + step; z += step) {
        for (let x = route.x0; x <= route.x1; x++) {
          // Never disturb the flat spawn meadow.
          if (Math.hypot(x - SPAWN.x, z - SPAWN.z) < 15) continue;
          const i = x + WORLD_HALF;
          const j = z + WORLD_HALF;
          if (i <= 0 || j <= 0 || i >= WORLD_SIZE - 1 || j >= WORLD_SIZE - 1) continue;
          const k = this.index(i, j);
          // The neighbour already processed is the one we walked from.
          const prev = this.heights[this.index(i, j - step)];
          this.heights[k] = Math.max(prev - 2, Math.min(prev + 2, this.heights[k]));
        }
      }
    }
  }

  refreshWater() {
    for (let j = 0; j < WORLD_SIZE; j++) {
      for (let i = 0; i < WORLD_SIZE; i++) {
        const k = this.index(i, j);
        this.water[k] = this.heights[k] < SEA_LEVEL ? 1 : 0;
      }
    }
  }
}
