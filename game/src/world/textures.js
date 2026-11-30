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
    baseFill(ctx, ox, oy, '#5fbe2c');
    grain(ctx, ox, oy, rng, 70, ['#6fd736', '#79e33f', '#51a723', '#8bee52']);
    // A few short blades give the top surface a mown-turf feel.
    for (let i = 0; i < 9; i++) {
      const x = Math.floor(rng() * TILE);
      const y = Math.floor(rng() * (TILE - 3));
      speck(ctx, ox, oy, x, y, '#8bee52', 1, 2);
    }
  },

  grass_side(ctx, ox, oy, rng) {
    baseFill(ctx, ox, oy, '#7a4a24');
    grain(ctx, ox, oy, rng, 40, ['#8a5529', '#6b3f1e', '#96602f']);
    // Turf cap spilling over the top with an uneven fringe.
    ctx.fillStyle = '#5fbe2c';
    ctx.fillRect(ox, oy, TILE, 4);
    ctx.fillStyle = '#6fd736';
    ctx.fillRect(ox, oy, TILE, 2);
    for (let x = 0; x < TILE; x++) {
      const depth = 4 + Math.floor(rng() * 3);
      speck(ctx, ox, oy, x, depth - 1, '#5fbe2c', 1, 1);
      if (rng() > 0.6) speck(ctx, ox, oy, x, depth, '#4fa523', 1, 1);
    }
  },

  dirt(ctx, ox, oy, rng) {
    baseFill(ctx, ox, oy, '#7a4a24');
    grain(ctx, ox, oy, rng, 85, ['#8a5529', '#6b3f1e', '#5d3517', '#96602f']);
    for (let i = 0; i < 5; i++) {
      speck(ctx, ox, oy, Math.floor(rng() * 15), Math.floor(rng() * 15), '#4a2b12', 2, 1);
    }
  },

  stone_brick(ctx, ox, oy, rng) {
    baseFill(ctx, ox, oy, '#9aa1a9');
    grain(ctx, ox, oy, rng, 40, ['#a7aeb6', '#8b9299', '#b4bbc2']);
    // Two courses of bricks with offset joints.
    mortarRow(ctx, ox, oy, 7, '#6d747b');
    mortarRow(ctx, ox, oy, 15, '#6d747b');
    ctx.fillStyle = '#6d747b';
    ctx.fillRect(ox + 7, oy, 1, 7);
    ctx.fillRect(ox, oy + 8, 1, 8);
    ctx.fillRect(ox + 12, oy + 8, 1, 8);
    // Highlight along the top edge of each brick.
    ctx.fillStyle = '#c2c8ce';
    ctx.fillRect(ox + 1, oy + 1, 6, 1);
    ctx.fillRect(ox + 8, oy + 1, 8, 1);
    ctx.fillRect(ox + 1, oy + 9, 11, 1);
  },

  oak_plank(ctx, ox, oy, rng) {
    baseFill(ctx, ox, oy, '#b9843f');
    // Four boards with staggered end joints.
    for (let b = 0; b < 4; b++) {
      const y = b * 4;
      ctx.fillStyle = b % 2 === 0 ? '#c08b46' : '#b17b3a';
      ctx.fillRect(ox, oy + y, TILE, 3);
      ctx.fillStyle = '#8c5f2a';
      ctx.fillRect(ox, oy + y + 3, TILE, 1);
      const joint = (b * 5 + 3) % TILE;
      ctx.fillStyle = '#946529';
      ctx.fillRect(ox + joint, oy + y, 1, 3);
    }
    grain(ctx, ox, oy, rng, 24, ['#a87434', '#c99a55']);
  },

  timber_beam(ctx, ox, oy, rng) {
    baseFill(ctx, ox, oy, '#6d4a26');
    grain(ctx, ox, oy, rng, 30, ['#7d5730', '#5b3c1d', '#8a6236']);
    // Vertical grain for a beam that reads as structural at any angle.
    for (let x = 2; x < TILE; x += 3) {
      ctx.fillStyle = '#54371a';
      ctx.fillRect(ox + x, oy, 1, TILE);
    }
    bevel(ctx, ox, oy, '#8a6236', '#42290f');
  },

  iron_plate(ctx, ox, oy, rng) {
    baseFill(ctx, ox, oy, '#8e99a3');
    grain(ctx, ox, oy, rng, 26, ['#9aa5af', '#7f8a94']);
    // Riveted plate: inset border plus four corner rivets.
    ctx.strokeStyle = '#6b757e';
    ctx.lineWidth = 1;
    ctx.strokeRect(ox + 1.5, oy + 1.5, TILE - 3, TILE - 3);
    for (const [rx, ry] of [[3, 3], [12, 3], [3, 12], [12, 12]]) {
      speck(ctx, ox, oy, rx, ry, '#5c666f', 2, 2);
      speck(ctx, ox, oy, rx, ry, '#c3ccd4', 1, 1);
    }
    bevel(ctx, ox, oy, '#b6c0c9', '#616b74');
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
    baseFill(ctx, ox, oy, '#2f9fd4');
    grain(ctx, ox, oy, rng, 34, ['#3fb3e2', '#2790c4', '#57c3ea']);
    // Soft horizontal ripples.
    for (let y = 2; y < TILE; y += 5) {
      ctx.fillStyle = 'rgba(190, 240, 255, 0.35)';
      const x = Math.floor(rng() * 8);
      ctx.fillRect(ox + x, oy + y, 6, 1);
    }
  },

  sand(ctx, ox, oy, rng) {
    baseFill(ctx, ox, oy, '#e3d09a');
    grain(ctx, ox, oy, rng, 70, ['#eddcab', '#d6c188', '#f5e7bd', '#cbb47a']);
  },

  sandstone(ctx, ox, oy, rng) {
    baseFill(ctx, ox, oy, '#d9c187');
    grain(ctx, ox, oy, rng, 34, ['#e6d29c', '#cbb277']);
    // Sedimentary banding reads instantly as sandstone.
    for (let y = 2; y < TILE; y += 4) {
      ctx.fillStyle = '#c1a86c';
      ctx.fillRect(ox, oy + y, TILE, 1);
      ctx.fillStyle = '#efe0b0';
      ctx.fillRect(ox, oy + y + 1, TILE, 1);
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
    baseFill(ctx, ox, oy, '#8b8478');
    // Rounded pebbles of mixed sizes.
    for (let i = 0; i < 18; i++) {
      const x = Math.floor(rng() * 14);
      const y = Math.floor(rng() * 14);
      const s = 1 + Math.floor(rng() * 2);
      speck(ctx, ox, oy, x, y, rng() > 0.5 ? '#9e9789' : '#736d63', s, s);
    }
    grain(ctx, ox, oy, rng, 30, ['#6a655c', '#a9a294']);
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
    baseFill(ctx, ox, oy, '#3a2b16');
    // Warm glowing panes inside an iron cage.
    ctx.fillStyle = '#ffd98a';
    ctx.fillRect(ox + 3, oy + 3, 10, 10);
    ctx.fillStyle = '#fff3c4';
    ctx.fillRect(ox + 4, oy + 4, 8, 4);
    grain(ctx, ox, oy, rng, 10, ['#ffb84b', '#fff8dc'], 2);
    // Vertical cage bars and top/bottom caps.
    ctx.fillStyle = '#241a0d';
    ctx.fillRect(ox + 5, oy + 3, 1, 10);
    ctx.fillRect(ox + 10, oy + 3, 1, 10);
    ctx.fillRect(ox + 1, oy + 1, 14, 2);
    ctx.fillRect(ox + 1, oy + 13, 14, 2);
    ctx.fillStyle = '#c99a3b';
    ctx.fillRect(ox + 6, oy, 4, 1);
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
