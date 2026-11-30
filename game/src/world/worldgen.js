// STRIDECRAFT world generation.
//
// A 256 x 256 heightfield valley split into five biomes, carved by two rivers
// and flattened into wide pads where the five Waystone altars and the Sunspire
// Summit stand. Everything is deterministic from one integer seed, so the same
// valley is regenerated on every load and every `?seed=` variant.
//
// Public contract (used by terrain, props, player physics and the game):
//   World(seed)      .heightAt(x, z) -> continuous surface height
//                    .heightExact(i, j) -> integer column height
//                    .topTile(i, j) / .topTiles
//                    .isWater(x, z)
//                    .biomeAt(x, z) -> biome index
//                    .index(i, j) -> flat array index

export const WORLD_SIZE = 256;
export const WORLD_HALF = WORLD_SIZE / 2;
export const SEA_LEVEL = 5;

export const BIOMES = [
  'Emerald Valley',
  'Timber Pass',
  'Sunstone Canyon',
  'Azure Shallows',
  'Sunspire Summit',
];

export const SPAWN = { x: 6, z: 40 };
export const SUMMIT = { x: 6, z: -98, radius: 40 };
export const HERO_HILL = { x: -58, z: 32, radius: 24 };

// Where the five relic altars stand. Each entry keeps its own pad radius so the
// bigger summit apron never eats the smaller altar shelves.
export const WAYSTONE_SPOTS = [
  { name: 'Verdant Stone', x: -44, z: 62, biome: 0, pad: 8 },
  { name: 'Timber Stone', x: 74, z: 34, biome: 1, pad: 9 },
  { name: 'Canyon Stone', x: 96, z: -44, biome: 2, pad: 8 },
  { name: 'Tide Stone', x: -86, z: -22, biome: 3, pad: 9 },
  { name: 'Summit Stone', x: 6, z: -66, biome: 4, pad: 12 },
];

export const CANYON_WAYSTONE = WAYSTONE_SPOTS[2];

// ------------------------------------------------------------- noise tools ---

/** Integer hash -> [0,1). Cheap and stable across platforms. */
function hash2(ix, iz, seed) {
  let h = ix * 374761393 + iz * 668265263 + seed * 1442695041;
  h = (h ^ (h >>> 13)) >>> 0;
  h = (h * 1274126177) >>> 0;
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

function smooth(t) {
  return t * t * (3 - 2 * t);
}

/** Bilinear value noise on the unit lattice. */
function valueNoise(x, z, seed) {
  const x0 = Math.floor(x);
  const z0 = Math.floor(z);
  const fx = smooth(x - x0);
  const fz = smooth(z - z0);
  const a = hash2(x0, z0, seed);
  const b = hash2(x0 + 1, z0, seed);
  const c = hash2(x0, z0 + 1, seed);
  const d = hash2(x0 + 1, z0 + 1, seed);
  const top = a + (b - a) * fx;
  const bottom = c + (d - c) * fx;
  return top + (bottom - top) * fz;
}

/** Layered noise: broad landforms plus fine ridge detail. */
function fbm(x, z, seed, octaves = 4) {
  let sum = 0;
  let amp = 1;
  let freq = 1;
  let norm = 0;
  for (let o = 0; o < octaves; o++) {
    sum += valueNoise(x * freq, z * freq, seed + o * 97) * amp;
    norm += amp;
    amp *= 0.5;
    freq *= 2.07;
  }
  return sum / norm;
}

function clamp(v, lo, hi) {
  return v < lo ? lo : v > hi ? hi : v;
}

function smoothstep(edge0, edge1, x) {
  const t = clamp((x - edge0) / (edge1 - edge0), 0, 1);
  return t * t * (3 - 2 * t);
}

// ------------------------------------------------------------------ world ---

export class World {
  constructor(seed = 1337) {
    this.seed = seed >>> 0;
    this.size = WORLD_SIZE;
    this.half = WORLD_HALF;
    this.heights = new Float32Array(WORLD_SIZE * WORLD_SIZE);
    this.tops = new Uint8Array(WORLD_SIZE * WORLD_SIZE);
    this.biomes = new Uint8Array(WORLD_SIZE * WORLD_SIZE);

    this.generate();
  }

  /** Flat index for integer cell coordinates, clamped to the map. */
  index(i, j) {
    const x = clamp(i, 0, WORLD_SIZE - 1) | 0;
    const z = clamp(j, 0, WORLD_SIZE - 1) | 0;
    return z * WORLD_SIZE + x;
  }

  inBounds(x, z) {
    return x >= -WORLD_HALF && x < WORLD_HALF && z >= -WORLD_HALF && z < WORLD_HALF;
  }

  // ------------------------------------------------------------- shaping ---

  /** Raw landform height before rivers and pads are applied. */
  shapeHeight(x, z) {
    const s = this.seed;
    // Two scales: a slow rolling base and a sharper ridge layer.
    const base = fbm(x * 0.0125, z * 0.0125, s, 4);
    const ridge = fbm(x * 0.045, z * 0.045, s + 501, 3);

    let h = 7 + base * 16 + (ridge - 0.5) * 4;

    // Emerald Valley: the spawn bowl, kept open and walkable.
    const dSpawn = Math.hypot(x - SPAWN.x, z - SPAWN.z);
    h -= (1 - smoothstep(0, 78, dSpawn)) * 4.5;

    // Timber Pass: a ridge band across the north that funnels the player.
    const passBand = smoothstep(20, -10, z) * smoothstep(60, 20, Math.abs(x));
    h += passBand * 9;

    // Sunstone Canyon: stepped mesas to the east.
    const canyon = smoothstep(20, 70, x) * smoothstep(30, -60, z);
    if (canyon > 0.05) {
      const step = Math.round(h / 6) * 6;
      h += (step - h) * canyon * 0.85 + canyon * 5;
    }

    // Azure Shallows: low islands and open water to the west.
    const shallows = smoothstep(-20, -80, x) * smoothstep(40, -40, z);
    if (shallows > 0.05) {
      h -= shallows * 7;
      const island = fbm(x * 0.05 + 11, z * 0.05 - 7, s + 733, 2);
      h += shallows * island * 8;
    }

    // Hero hill near spawn: a small landmark the title camera can frame.
    const dHero = Math.hypot(x - HERO_HILL.x, z - HERO_HILL.z);
    h += (1 - smoothstep(0, HERO_HILL.radius, dHero)) * 9;

    // Sunspire: a tall cone that dominates the far north.
    const dSummit = Math.hypot(x - SUMMIT.x, z - SUMMIT.z);
    const coneT = 1 - smoothstep(0, 62, dSummit);
    h += coneT * coneT * 34;

    return h;
  }

  /** Rivers: carve two sinuous channels and let them fall to the sea. */
  carveRivers(x, z, h) {
    const carve = (pathX, width, depth) => {
      const d = Math.abs(x - pathX);
      if (d > width) return h;
      const fall = 1 - smoothstep(0, width, d);
      return h - fall * depth;
    };
    // A north-south river bending around the spawn bowl...
    const riverA = Math.sin((z + 20) * 0.045) * 26 - 12;
    h = carve(riverA, 9, 7);
    // ...and an east-west tributary feeding the shallows.
    const riverB = Math.sin((x - 30) * 0.05) * 18 - 46;
    const dTrib = Math.abs(z - riverB);
    if (dTrib < 7) h -= (1 - smoothstep(0, 7, dTrib)) * 5.5;
    return h;
  }

  /** Flatten a disc so an altar or the summit deck sits perfectly level. */
  applyPad(x, z, h, cx, cz, radius, targetH, feather = 3) {
    const d = Math.hypot(x - cx, z - cz);
    if (d > radius + feather) return h;
    const t = 1 - smoothstep(radius, radius + feather, d);
    return h + (targetH - h) * t;
  }

  // ----------------------------------------------------------- generation ---

  generate() {
    const pads = [];

    // Altar shelves: sample the raw land, then freeze that height under each
    // pad so the altar geometry never floats or sinks.
    for (const spot of WAYSTONE_SPOTS) {
      let raw = this.carveRivers(spot.x, spot.z, this.shapeHeight(spot.x, spot.z));
      raw = Math.max(raw, SEA_LEVEL + 2);
      pads.push({ x: spot.x, z: spot.z, radius: spot.pad, height: Math.round(raw) });
    }
    // Summit deck is wide and high: the fortress parks on it.
    const summitH = Math.max(28, Math.round(this.shapeHeight(SUMMIT.x, SUMMIT.z)));
    pads.push({ x: SUMMIT.x, z: SUMMIT.z, radius: 18, height: summitH });

    for (let j = 0; j < WORLD_SIZE; j++) {
      const z = j - WORLD_HALF;
      for (let i = 0; i < WORLD_SIZE; i++) {
        const x = i - WORLD_HALF;

        let h = this.shapeHeight(x, z);
        h = this.carveRivers(x, z, h);

        for (const pad of pads) {
          h = this.applyPad(x, z, h, pad.x, pad.z, pad.radius, pad.height);
        }

        // Gentle terrace pass: quantise very shallow slopes so walking reads as
        // deliberate steps rather than a constant ramp.
        if (h > SEA_LEVEL + 1) h = Math.round(h * 2) / 2;

        const idx = j * WORLD_SIZE + i;
        this.heights[idx] = h;
        this.biomes[idx] = this.biomeAt(x, z);
        this.tops[idx] = this.pickTopTile(x, z, h, this.biomes[idx]);
      }
    }

    this.summitHeight = summitH;
    this.pads = pads;
  }

  // ---------------------------------------------------------------- biome ---

  biomeAt(x, z) {
    const dSummit = Math.hypot(x - SUMMIT.x, z - SUMMIT.z);
    if (dSummit < SUMMIT.radius) return 4;
    if (x < -34) return 3;
    if (x > 34 && z < 30) return 2;
    if (z < 20) return 1;
    return 0;
  }

  pickTopTile(x, z, h, biome) {
    if (h <= SEA_LEVEL + 0.5) return 1; // sand shoreline under water
    if (biome === 4) return h > 30 ? 3 : 4; // snow crown, stone shoulders
    if (biome === 3) return h < SEA_LEVEL + 3 ? 1 : 0; // sand bars, turf islands
    if (biome === 2) return h > 24 ? 2 : 1; // sandstone mesas over pale sand
    if (biome === 1) return h > 26 ? 3 : 0; // snowy ridge tops, turf below
    const rough = fbm(x * 0.09, z * 0.09, this.seed + 991, 2);
    if (rough > 0.72) return 5; // gravel patches in the valley
    return 0;
  }

  // ------------------------------------------------------------- sampling ---

  /** Column height in world space, bilinearly smoothed for player motion. */
  heightAt(x, z) {
    const fx = x + WORLD_HALF;
    const fz = z + WORLD_HALF;
    if (fx < 0 || fz < 0 || fx >= WORLD_SIZE - 1 || fz >= WORLD_SIZE - 1) {
      // Outside the map: fall away into deep water instead of a hard wall.
      return 0;
    }
    const i0 = Math.floor(fx);
    const j0 = Math.floor(fz);
    const tx = fx - i0;
    const tz = fz - j0;
    const h00 = this.heights[j0 * WORLD_SIZE + i0];
    const h10 = this.heights[j0 * WORLD_SIZE + i0 + 1];
    const h01 = this.heights[(j0 + 1) * WORLD_SIZE + i0];
    const h11 = this.heights[(j0 + 1) * WORLD_SIZE + i0 + 1];
    const top = h00 + (h10 - h00) * tx;
    const bottom = h01 + (h11 - h01) * tx;
    return top + (bottom - top) * tz;
  }

  /** Exact integer column height for meshing and block placement. */
  heightExact(i, j) {
    return this.heights[this.index(i, j)];
  }

  topTile(i, j) {
    return this.tops[this.index(i, j)];
  }

  get topTiles() {
    return this.tops;
  }

  biomeAtIndex(i, j) {
    return this.biomes[this.index(i, j)];
  }

  /** Water fills every column at or below sea level, plus flattened riverbeds. */
  isWater(x, z) {
    return this.heightAt(x, z) <= SEA_LEVEL;
  }

  /** Deepest water in the valley, used to size the water plane. */
  get waterLevel() {
    return SEA_LEVEL;
  }

  /** True when a cell is flat enough to plant a prop without it floating. */
  isFlat(i, j, tolerance = 1) {
    const h = this.heightExact(i, j);
    const east = Math.abs(this.heightExact(i + 1, j) - h);
    const south = Math.abs(this.heightExact(i, j + 1) - h);
    return east <= tolerance && south <= tolerance;
  }
}
