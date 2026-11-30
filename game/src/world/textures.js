// STRIDECRAFT texture atlas — 100% procedural, painted at load time into one
// canvas. No image files, no network: every tile is drawn with 2D canvas calls
// and packed into a 16x16 grid that becomes a single THREE.CanvasTexture.
//
// Atlas contract (consumed by mesh-builder.js, blocks.js, the viewmodel and
// every world module):
//   atlas.texture  -> THREE.Texture sampled by every material
//   atlas.tiles    -> { [name]: { u0, v0, u1, v1 } } in normalised UV space
//   atlas.canvas   -> the backing canvas (handy for debugging)

import * as THREE from '../../vendor/three.module.min.js';

export const TILE = 16;
export const GRID = 16;
export const ATLAS_SIZE = TILE * GRID;

// ---------------------------------------------------------------- helpers ---

/** Small deterministic PRNG so the same seed always paints the same valley. */
function makeRng(seed) {
  let s = seed >>> 0;
  return function next() {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

/** Fill the whole 16x16 tile, then let the painter add grain on top. */
function baseFill(ctx, ox, oy, color) {
  ctx.fillStyle = color;
  ctx.fillRect(ox, oy, TILE, TILE);
}

/** One-pixel speck, aligned to the pixel grid so the texel edges stay sharp. */
function speck(ctx, ox, oy, x, y, color, w = 1, h = 1) {
  ctx.fillStyle = color;
  ctx.fillRect(ox + x, oy + y, w, h);
}

/** Scatter n single-pixel noise dots inside the tile. */
function grain(ctx, ox, oy, rng, count, colors, size = 1) {
  for (let i = 0; i < count; i++) {
    const x = Math.floor(rng() * (TILE / size)) * size;
    const y = Math.floor(rng() * (TILE / size)) * size;
    speck(ctx, ox, oy, x, y, colors[Math.floor(rng() * colors.length)], size, size);
  }
}

/** A darker 1px border reads as a bevel on block faces at distance. */
function bevel(ctx, ox, oy, light, dark) {
  ctx.fillStyle = light;
  ctx.fillRect(ox, oy, TILE, 1);
  ctx.fillRect(ox, oy, 1, TILE);
  ctx.fillStyle = dark;
  ctx.fillRect(ox, oy + TILE - 1, TILE, 1);
  ctx.fillRect(ox + TILE - 1, oy, 1, TILE);
}

/** Horizontal mortar line used by brick and plank tiles. */
function mortarRow(ctx, ox, oy, y, color, from = 0, to = TILE) {
  ctx.fillStyle = color;
  ctx.fillRect(ox + from, oy + y, to - from, 1);
}

// --------------------------------------------------------------- painters ---
// Each painter receives (ctx, ox, oy, rng) and covers exactly one 16x16 cell.

const PAINTERS = {
  grass_top(ctx, ox, oy, rng) {
    baseFill(ctx, ox, oy, '#4fae26');
    // Stratified turf: darker base, two-tone canopy, tiny blight specks.
    ctx.fillStyle = '#438f20';
    ctx.fillRect(ox, oy, TILE, TILE);
    for (let y = 0; y < TILE; y += 2) {
      ctx.fillStyle = y % 4 === 0 ? '#5fbe2c' : '#56a829';
      ctx.fillRect(ox, oy + y, TILE, 1);
    }
    grain(ctx, ox, oy, rng, 50, ['#76d846', '#6fc73a', '#3f8f1f', '#83e04c']);
    // Clustered blades read as mown turf up close.
    for (let i = 0; i < 14; i++) {
      const x = Math.floor(rng() * TILE);
      const y = Math.floor(rng() * (TILE - 4));
      const len = 2 + Math.floor(rng() * 3);
      ctx.fillStyle = rng() > 0.45 ? '#8bee52' : '#4fae26';
      ctx.fillRect(ox + x, oy + y, 1, len);
    }
    grain(ctx, ox, oy, rng, 12, ['#3a7a1c', '#2f6a18']);
  },

  grass_side(ctx, ox, oy, rng) {
    // Dirt core with turf cap and blanched underside so banks keep their shape.
    baseFill(ctx, ox, oy, '#5d3a18');
    grain(ctx, ox, oy, rng, 45, ['#6d4622', '#4a2d14', '#7a4a24']);
    for (let y = 0; y < TILE; y += 3) {
      ctx.fillStyle = y % 6 === 0 ? '#6d4622' : '#523317';
      ctx.fillRect(ox, oy + y, TILE, 1);
    }
    ctx.fillStyle = '#5fbe2c';
    ctx.fillRect(ox, oy, TILE, 5);
    ctx.fillStyle = '#6fd736';
    ctx.fillRect(ox, oy, TILE, 2);
    for (let x = 0; x < TILE; x++) {
      const depth = 5 + Math.floor(rng() * 3);
      speck(ctx, ox, oy, x, depth - 1, '#5fbe2c', 1, 1);
      if (rng() > 0.5) speck(ctx, ox, oy, x, depth, '#4fa523', 1, 1);
    }
    ctx.fillStyle = '#7a4a24';
    ctx.fillRect(ox, oy + TILE - 2, TILE, 2);
    ctx.fillStyle = '#6d4622';
    ctx.fillRect(ox, oy + TILE - 1, TILE, 1);
  },

  dirt(ctx, ox, oy, rng) {
    baseFill(ctx, ox, oy, '#7a4a24');
    grain(ctx, ox, oy, rng, 85, ['#8a5529', '#6b3f1e', '#5d3517', '#96602f']);
    for (let i = 0; i < 5; i++) {
      speck(ctx, ox, oy, Math.floor(rng() * 15), Math.floor(rng() * 15), '#4a2b12', 2, 1);
    }
  },

  stone_brick(ctx, ox, oy, rng) {
    // Two courses of chiseled brick with mortar and a craggy troweled face.
    baseFill(ctx, ox, oy, '#7e858c');
    grain(ctx, ox, oy, rng, 35, ['#9aa1a9', '#b4bbc2', '#6d747b', '#858c93']);
    // Course bed.
    mortarRow(ctx, ox, oy, 7, '#565c63');
    mortarRow(ctx, ox, oy, 15, '#565c63');
    // Vertical joints, offset each course.
    ctx.fillStyle = '#565c63';
    ctx.fillRect(ox + 7, oy, 1, 7);
    ctx.fillRect(ox, oy + 8, 1, 8);
    ctx.fillRect(ox + 12, oy + 8, 1, 8);
    // Face speckling: darker chisel hits and lighter quartz specks.
    for (let i = 0; i < 70; i++) {
      const x = Math.floor(rng() * TILE);
      const y = Math.floor(rng() * TILE);
      const c = rng() > 0.55 ? '#b9c0c7' : '#565c63';
      speck(ctx, ox, oy, x, y, c, 1, 1);
    }
    // Top-edge highlight so bricks catch light at distance.
    ctx.fillStyle = '#d6dbe1';
    ctx.fillRect(ox + 1, oy + 1, 6, 1);
    ctx.fillRect(ox + 8, oy + 1, 8, 1);
    ctx.fillRect(ox + 1, oy + 9, 11, 1);
    // Subtle bevel.
    bevel(ctx, ox, oy, '#c8ced4', '#4a5057');
  },

  oak_plank(ctx, ox, oy, rng) {
    // Four warm timber boards with grain and riveted butt joints.
    baseFill(ctx, ox, oy, '#9c6a2e');
    for (let b = 0; b < 4; b++) {
      const y = b * 4;
      ctx.fillStyle = b % 2 === 0 ? '#c08b46' : '#b17b3a';
      ctx.fillRect(ox, oy + y, TILE, 3);
      ctx.fillStyle = '#8c5f2a';
      ctx.fillRect(ox, oy + y + 3, TILE, 1);
      const joint = (b * 5 + 3) % TILE;
      ctx.fillStyle = '#73491e';
      ctx.fillRect(ox + joint, oy + y, 1, 3);
    }
    // Longitudinal grain.
    for (let y = 1; y < TILE - 1; y++) {
      ctx.fillStyle = y % 2 === 0 ? '#a87434' : '#7c5225';
      ctx.fillRect(ox + 1, oy + y, TILE - 2, 1);
    }
    grain(ctx, ox, oy, rng, 28, ['#b8842f', '#d19854']);
    // Rivets at each butt joint.
    const jointOnLastBoard = (3 * 5 + 3) % TILE;
    ctx.fillStyle = '#5c4520';
    ctx.fillRect(ox + jointOnLastBoard, oy + 12 - 1, 2, 1);
    for (const ry of [2, 6, 10, 14]) {
      ctx.fillStyle = '#d9b86a';
      ctx.fillRect(ox + 2, oy + ry, 2, 1);
      ctx.fillRect(ox + TILE - 4, oy + ry, 2, 1);
    }
    bevel(ctx, ox, oy, '#d7a962', '#5c4020');
  },

  timber_beam(ctx, ox, oy, rng) {
    // Structural timber: deep vertical grain plus cross-brace shading.
    baseFill(ctx, ox, oy, '#5a3d1c');
    grain(ctx, ox, oy, rng, 34, ['#7d5730', '#5b3c1d', '#8a6236', '#4d3218']);
    for (let x = 2; x < TILE; x += 3) {
      ctx.fillStyle = '#3c2713';
      ctx.fillRect(ox + x, oy, 1, TILE);
      ctx.fillStyle = '#7d5730';
      ctx.fillRect(ox + x + 1, oy, 1, TILE);
    }
    for (let y = 4; y < TILE; y += 5) {
      ctx.fillStyle = '#3c2713';
      ctx.fillRect(ox, oy + y, TILE, 1);
    }
    bevel(ctx, ox, oy, '#8a6236', '#2c1c0e');
  },

  iron_plate(ctx, ox, oy, rng) {
    // Forged plate: hammered grain, inset panel and bright rivets.
    baseFill(ctx, ox, oy, '#727b85');
    grain(ctx, ox, oy, rng, 34, ['#9aa5af', '#7f8a94', '#8e99a3', '#656e77']);
    // Hammered body.
    for (let i = 0; i < 50; i++) {
      const x = Math.floor(rng() * TILE);
      const y = Math.floor(rng() * TILE);
      ctx.fillStyle = rng() > 0.5 ? '#a7b0b8' : '#5c656f';
      speck(ctx, ox, oy, x, y, ctx.fillStyle, 1, 1);
    }
    // Inset panel border.
    ctx.strokeStyle = '#4c545c';
    ctx.lineWidth = 1;
    ctx.strokeRect(ox + 2, oy + 2, TILE - 4, TILE - 4);
    // Corner rivets with bright specular dots.
    for (const [rx, ry] of [[3, 3], [12, 3], [3, 12], [12, 12]]) {
      speck(ctx, ox, oy, rx, ry, '#5c666f', 2, 2);
      speck(ctx, ox, oy, rx, ry, '#c3ccd4', 1, 1);
    }
    bevel(ctx, ox, oy, '#b6c0c9', '#3a4148');
  },

  brass_trim(ctx, ox, oy, rng) {
    baseFill(ctx, ox, oy, '#c99a3b');
    grain(ctx, ox, oy, rng, 22, ['#dbb04a', '#b3862f']);
    ctx.fillStyle = '#f0d07a';
    ctx.fillRect(ox, oy + 3, TILE, 1);
    ctx.fillRect(ox, oy + TILE - 4, TILE, 1);
    ctx.fillStyle = '#8d6a1f';
    ctx.fillRect(ox, oy + 4, TILE, 1);
    ctx.fillRect(ox, oy + TILE - 3, TILE, 1);
    bevel(ctx, ox, oy, '#f6dc95', '#7d5c19');
  },

  water(ctx, ox, oy, rng) {
    // Shimmering turquoise water: stratified bands, bright crests and foam.
    baseFill(ctx, ox, oy, '#1f7fb8');
    for (let y = 0; y < TILE; y += 2) {
      ctx.fillStyle = y % 4 === 0 ? '#2f9fd4' : '#38b2d8';
      ctx.fillRect(ox, oy + y, TILE, 1);
    }
    grain(ctx, ox, oy, rng, 40, ['#57c3ea', '#3fb3e2', '#2790c4', '#7fdcef']);
    // Sunlit crests.
    for (let y = 2; y < TILE; y += 5) {
      ctx.fillStyle = 'rgba(200, 245, 255, 0.55)';
      const x = Math.floor(rng() * 9);
      ctx.fillRect(ox + x, oy + y, 5, 1);
    }
    ctx.fillStyle = 'rgba(255, 255, 255, 0.4)';
    ctx.fillRect(ox + 2, oy + 7, 4, 1);
    ctx.fillRect(ox + 9, oy + 12, 3, 1);
    ctx.fillStyle = 'rgba(140, 210, 245, 0.45)';
    ctx.fillRect(ox, oy + TILE - 2, TILE, 2);
  },

  sand(ctx, ox, oy, rng) {
    baseFill(ctx, ox, oy, '#e3d09a');
    grain(ctx, ox, oy, rng, 70, ['#eddcab', '#d6c188', '#f5e7bd', '#cbb47a']);
  },

  sandstone(ctx, ox, oy, rng) {
    // Layered sedimentary rock with grain and soft banding.
    baseFill(ctx, ox, oy, '#c9b17e');
    grain(ctx, ox, oy, rng, 40, ['#e6d29c', '#cbb277', '#b89a5e']);
    for (let y = 2; y < TILE; y += 4) {
      ctx.fillStyle = '#a9864c';
      ctx.fillRect(ox, oy + y, TILE, 1);
      ctx.fillStyle = '#f0dcb0';
      ctx.fillRect(ox, oy + y + 1, TILE, 1);
    }
    for (let i = 0; i < 30; i++) {
      const x = Math.floor(rng() * TILE);
      const y = Math.floor(rng() * TILE);
      speck(ctx, ox, oy, x, y, '#f0dcb0', 1, 1);
    }
  },

  snow(ctx, ox, oy, rng) {
    baseFill(ctx, ox, oy, '#f3f8ff');
    grain(ctx, ox, oy, rng, 60, ['#ffffff', '#e4edf8', '#dbe6f4']);
    for (let i = 0; i < 6; i++) {
      speck(ctx, ox, oy, Math.floor(rng() * 15), Math.floor(rng() * 15), '#cfe0f2', 2, 1);
    }
  },

  pine(ctx, ox, oy, rng) {
    baseFill(ctx, ox, oy, '#1f5e2b');
    grain(ctx, ox, oy, rng, 60, ['#2d7a3a', '#174a21', '#3e8f46', '#256b31']);
    // Layered needle strokes pointing down-right.
    for (let i = 0; i < 12; i++) {
      const x = Math.floor(rng() * 14);
      const y = Math.floor(rng() * 14);
      speck(ctx, ox, oy, x, y, '#46a052', 2, 1);
      speck(ctx, ox, oy, x + 1, y + 1, '#123c1a', 1, 1);
    }
  },

  bark(ctx, ox, oy, rng) {
    baseFill(ctx, ox, oy, '#5a3a1e');
    grain(ctx, ox, oy, rng, 44, ['#6b4525', '#4a2f17', '#7a5029']);
    // Vertical furrows for trunk wrap.
    for (let x = 1; x < TILE; x += 4) {
      ctx.fillStyle = '#3d2611';
      ctx.fillRect(ox + x, oy, 1, TILE);
      ctx.fillStyle = '#7d5228';
      ctx.fillRect(ox + x + 1, oy, 1, TILE);
    }
    bevel(ctx, ox, oy, '#8a5c2f', '#33200e');
  },

  cloud(ctx, ox, oy, rng) {
    baseFill(ctx, ox, oy, '#ffffff');
    grain(ctx, ox, oy, rng, 26, ['#f7fbff', '#eef6fd', '#ffffff']);
    // Barely-there grey underside so banks have depth without shading.
    ctx.fillStyle = 'rgba(214, 230, 244, 0.55)';
    ctx.fillRect(ox, oy + 11, TILE, 5);
  },

  dark_iron(ctx, ox, oy, rng) {
    baseFill(ctx, ox, oy, '#4c545c');
    grain(ctx, ox, oy, rng, 34, ['#5a636b', '#3f464d', '#68717a']);
    bevel(ctx, ox, oy, '#767f88', '#2f353b');
    // Cross-brace detail.
    ctx.fillStyle = '#333a40';
    ctx.fillRect(ox + 2, oy + 7, 12, 1);
    ctx.fillRect(ox + 7, oy + 2, 1, 12);
  },

  gravel(ctx, ox, oy, rng) {
    // Rounded mixed pebbles with shading so scree keeps its crumbly feel.
    baseFill(ctx, ox, oy, '#746d63');
    grain(ctx, ox, oy, rng, 55, ['#9e9789', '#6a655c', '#b6b0a6']);
    for (let i = 0; i < 34; i++) {
      const x = Math.floor(rng() * 14);
      const y = Math.floor(rng() * 14);
      const s = 1 + Math.floor(rng() * 2);
      const c = rng() > 0.5 ? '#9e9789' : '#6a655c';
      speck(ctx, ox, oy, x, y, c, s, s);
      if (rng() > 0.5) speck(ctx, ox, oy, x + 1, y, c, 1, 1);
    }
    bevel(ctx, ox, oy, '#a9a294', '#4e4842');
  },

  glass(ctx, ox, oy, rng) {
    // Transparent-ish pane: material opacity does the real work, but the tile
    // still needs a faint tint and a diagonal highlight to read as glass.
    ctx.clearRect(ox, oy, TILE, TILE);
    ctx.fillStyle = 'rgba(196, 238, 252, 0.30)';
    ctx.fillRect(ox, oy, TILE, TILE);
    ctx.strokeStyle = 'rgba(236, 252, 255, 0.85)';
    ctx.lineWidth = 1;
    ctx.strokeRect(ox + 0.5, oy + 0.5, TILE - 1, TILE - 1);
    ctx.fillStyle = 'rgba(255, 255, 255, 0.55)';
    ctx.fillRect(ox + 3, oy + 4, 1, 5);
    ctx.fillRect(ox + 4, oy + 3, 4, 1);
    grain(ctx, ox, oy, rng, 8, ['rgba(255,255,255,0.35)']);
  },

  lantern(ctx, ox, oy, rng) {
    // Glowing brass-cage lantern with lattice, panes and warm core.
    baseFill(ctx, ox, oy, '#2a1c0c');
    // Cage frame.
    ctx.fillStyle = '#6b4a1e';
    ctx.fillRect(ox + 1, oy + 1, TILE - 2, TILE - 2);
    ctx.fillStyle = '#3a2b16';
    ctx.fillRect(ox + 2, oy + 2, TILE - 4, TILE - 4);
    // Warm glowing panes.
    ctx.fillStyle = '#ffd98a';
    ctx.fillRect(ox + 4, oy + 4, 8, 8);
    ctx.fillStyle = '#fff3c4';
    ctx.fillRect(ox + 5, oy + 5, 6, 3);
    ctx.fillStyle = '#ffe29a';
    ctx.fillRect(ox + 5, oy + 9, 6, 2);
    grain(ctx, ox, oy, rng, 14, ['#ffb84b', '#fff8dc', '#ffe29a'], 2);
    // Lattice bars.
    ctx.fillStyle = '#241a0d';
    ctx.fillRect(ox + 7, oy + 3, 1, 10);
    ctx.fillRect(ox + 8, oy + 3, 1, 10);
    ctx.fillRect(ox + 3, oy + 3, 10, 1);
    ctx.fillRect(ox + 3, oy + 12, 10, 1);
    ctx.fillStyle = '#c99a3b';
    ctx.fillRect(ox + 5, oy, TILE - 10, 1);
    ctx.fillStyle = '#241a0d';
    ctx.fillRect(ox + 5, oy + TILE - 1, TILE - 10, 1);
    bevel(ctx, ox, oy, '#e8c47a', '#170f07');
  },
};

// ------------------------------------------------------------------ build ---

/**
 * Paint every tile into the atlas canvas and return the texture plus the UV
 * rectangles the mesh builder needs. Call once at boot.
 */
export function createAtlas() {
  const canvas = document.createElement('canvas');
  canvas.width = ATLAS_SIZE;
  canvas.height = ATLAS_SIZE;
  const ctx = canvas.getContext('2d');
  ctx.imageSmoothingEnabled = false;
  // Neutral backing so any unpainted corner samples as flat stone rather than
  // transparent black (which would flash dark on distant chunks).
  ctx.fillStyle = '#8b9299';
  ctx.fillRect(0, 0, ATLAS_SIZE, ATLAS_SIZE);

  const names = Object.keys(PAINTERS);
  const tiles = {};
  const rng = makeRng(0x51ce7a);

  names.forEach((name, index) => {
    const col = index % GRID;
    const row = Math.floor(index / GRID);
    const ox = col * TILE;
    const oy = row * TILE;

    ctx.save();
    ctx.beginPath();
    ctx.rect(ox, oy, TILE, TILE);
    ctx.clip();
    PAINTERS[name](ctx, ox, oy, rng);
    ctx.restore();

    // Canvas Y grows downward while texture V grows upward, so the row is
    // flipped when the rect is converted to UV space.
    tiles[name] = {
      u0: ox / ATLAS_SIZE,
      v0: 1 - (oy + TILE) / ATLAS_SIZE,
      u1: (ox + TILE) / ATLAS_SIZE,
      v1: 1 - oy / ATLAS_SIZE,
    };
  });

  const texture = new THREE.CanvasTexture(canvas);
  texture.magFilter = THREE.NearestFilter;
  texture.minFilter = THREE.NearestMipmapNearestFilter;
  texture.generateMipmaps = true;
  texture.wrapS = THREE.ClampToEdgeWrapping;
  texture.wrapT = THREE.ClampToEdgeWrapping;
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 1;
  texture.needsUpdate = true;

  return { texture, tiles, canvas, names };
}
