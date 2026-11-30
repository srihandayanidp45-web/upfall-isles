import * as THREE from '../../vendor/three.module.min.js';

// ---------------------------------------------------------------------------
// STRIDECRAFT procedural texture atlas.
// Every surface in the game is built from these crisp 16x16 pixel-art tiles.
// No image files, no external assets: the atlas is painted into a 256x256
// canvas at boot and sampled with NearestFilter.
// ---------------------------------------------------------------------------

export const TILE = 16;
export const GRID = 16;
export const ATLAS_SIZE = TILE * GRID;

const NAMES = [
  'grass_top', 'grass_side', 'dirt', 'stone_brick', 'oak_plank', 'timber_beam',
  'iron_plate', 'brass_trim', 'water', 'sandstone', 'snow', 'pine',
  'goldstone', 'crystal_cyan', 'sail', 'sand',
  'bark', 'cloud', 'dark_iron', 'gravel',
  'window', 'leaves', 'leaves_light', 'leaves_dark', 'pine_light', 'pine_dark', 'banner_teal',
  'glass', 'lantern',
];

function mulberry32(seed) {
  let a = seed >>> 0;
  return function () {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function makeTileCtx() {
  const canvas = document.createElement('canvas');
  canvas.width = TILE;
  canvas.height = TILE;
  const ctx = canvas.getContext('2d');
  ctx.imageSmoothingEnabled = false;
  return ctx;
}

function px(ctx, x, y, color) {
  ctx.fillStyle = color;
  ctx.fillRect(x, y, 1, 1);
}

function speckle(ctx, rnd, colors, count) {
  for (let i = 0; i < count; i++) {
    px(ctx, (rnd() * TILE) | 0, (rnd() * TILE) | 0, colors[(rnd() * colors.length) | 0]);
  }
}

const PAINTERS = {
  grass_top(ctx, rnd) {
    ctx.fillStyle = '#62D926';
    ctx.fillRect(0, 0, TILE, TILE);
    speckle(ctx, rnd, ['#7BE93A', '#55C31F', '#8CF24E', '#4CB01B', '#6FE02C'], 120);
    for (let i = 0; i < 8; i++) {
      const x = (rnd() * TILE) | 0;
      const y = (rnd() * TILE) | 0;
      px(ctx, x, y, '#3F9B16');
      px(ctx, x, y - 1, '#8DF75A');
    }
  },

  grass_side(ctx, rnd) {
    // soil base
    ctx.fillStyle = '#6B4423';
    ctx.fillRect(0, 0, TILE, TILE);
    speckle(ctx, rnd, ['#7C5229', '#5B3A1D', '#8A6136'], 90);
    // grass lip with a jagged lower edge
    const lip = [];
    for (let x = 0; x < TILE; x++) lip.push(3 + ((rnd() * 3) | 0));
    for (let x = 0; x < TILE; x++) {
      for (let y = 0; y < lip[x]; y++) {
        px(ctx, x, y, y === lip[x] - 1 ? '#4CB01B' : (rnd() > 0.75 ? '#8CF24E' : '#62D926'));
      }
      px(ctx, x, lip[x], '#3F9B16');
    }
  },

  dirt(ctx, rnd) {
    ctx.fillStyle = '#6B4423';
    ctx.fillRect(0, 0, TILE, TILE);
    speckle(ctx, rnd, ['#7C5229', '#5B3A1D', '#8A6136', '#4E3219'], 120);
    for (let i = 0; i < 5; i++) {
      const x = (rnd() * 13) | 0;
      const y = (rnd() * 13) | 0;
      ctx.fillStyle = '#967048';
      ctx.fillRect(x, y, 2, 1);
      ctx.fillStyle = '#4B3018';
      ctx.fillRect(x, y + 1, 2, 1);
    }
  },

  stone_brick(ctx, rnd) {
    ctx.fillStyle = '#6B7076';
    ctx.fillRect(0, 0, TILE, TILE);
    const courses = [0, 8];
    for (let c = 0; c < courses.length; c++) {
      const y0 = courses[c];
      const offset = c % 2 === 0 ? 0 : 4;
      for (let bx = -8; bx < TILE + 8; bx += 8) {
        const x0 = bx + offset;
        ctx.fillStyle = rnd() > 0.5 ? '#8B9098' : '#848A92';
        ctx.fillRect(x0, y0, 7, 7);
        ctx.fillStyle = '#A6ACB4';
        ctx.fillRect(x0, y0, 7, 1);
        ctx.fillStyle = '#767B82';
        ctx.fillRect(x0, y0 + 6, 7, 1);
        ctx.fillStyle = '#9AA0A8';
        ctx.fillRect(x0, y0 + 1, 1, 5);
      }
    }
    speckle(ctx, rnd, ['#9BA1A9', '#7A8087'], 30);
  },

  oak_plank(ctx, rnd) {
    ctx.fillStyle = '#A9743C';
    ctx.fillRect(0, 0, TILE, TILE);
    for (let y = 0; y < TILE; y += 5) {
      ctx.fillStyle = '#7E5227';
      ctx.fillRect(0, y, TILE, 1);
      ctx.fillStyle = '#BE8A4E';
      ctx.fillRect(0, y + 1, TILE, 1);
    }
    for (let i = 0; i < 24; i++) {
      const x = (rnd() * TILE) | 0;
      const y = (rnd() * TILE) | 0;
      px(ctx, x, y, rnd() > 0.5 ? '#96632F' : '#B9854A');
      if (rnd() > 0.7) px(ctx, (x + 1) % TILE, y, '#8A5A2A');
    }
    ctx.fillStyle = '#6E4620';
    ctx.fillRect(5, 0, 1, TILE);
    ctx.fillRect(11, 5, 1, TILE);
  },

  timber_beam(ctx, rnd) {
    ctx.fillStyle = '#6B4A2A';
    ctx.fillRect(0, 0, TILE, TILE);
    for (let x = 0; x < TILE; x++) {
      if (x % 4 === 0) {
        ctx.fillStyle = '#4F351D';
        ctx.fillRect(x, 0, 1, TILE);
        ctx.fillStyle = '#7F5A33';
        ctx.fillRect(x + 1, 0, 1, TILE);
      }
    }
    speckle(ctx, rnd, ['#5A3E22', '#7C5730', '#8C6539'], 45);
    ctx.fillStyle = '#3E2916';
    ctx.fillRect(0, 0, TILE, 1);
    ctx.fillRect(0, TILE - 1, TILE, 1);
  },

  iron_plate(ctx, rnd) {
    ctx.fillStyle = '#6F7A82';
    ctx.fillRect(0, 0, TILE, TILE);
    ctx.fillStyle = '#8D99A1';
    ctx.fillRect(0, 0, TILE, 1);
    ctx.fillRect(0, 0, 1, TILE);
    ctx.fillStyle = '#54606A';
    ctx.fillRect(0, TILE - 1, TILE, 1);
    ctx.fillRect(TILE - 1, 0, 1, TILE);
    // rivets
    for (const [x, y] of [[3, 3], [12, 3], [3, 12], [12, 12]]) {
      px(ctx, x, y, '#C2CDD3');
      px(ctx, x + 1, y, '#8D99A1');
      px(ctx, x, y + 1, '#4C5862');
    }
    for (let i = 0; i < 10; i++) {
      const y = 2 + ((rnd() * 12) | 0);
      ctx.fillStyle = rnd() > 0.5 ? '#7C878F' : '#616C75';
      ctx.fillRect(2 + ((rnd() * 9) | 0), y, 3 + ((rnd() * 4) | 0), 1);
    }
  },

  brass_trim(ctx, rnd) {
    ctx.fillStyle = '#C99A3B';
    ctx.fillRect(0, 0, TILE, TILE);
    ctx.fillStyle = '#F0C860';
    ctx.fillRect(0, 0, TILE, 2);
    ctx.fillRect(0, 0, 2, TILE);
    ctx.fillStyle = '#9C7326';
    ctx.fillRect(0, TILE - 2, TILE, 2);
    ctx.fillRect(TILE - 2, 0, 2, TILE);
    speckle(ctx, rnd, ['#E0B44E', '#B2862E', '#F7DA86'], 35);
    ctx.fillStyle = '#8A6420';
    ctx.fillRect(6, 3, 1, 10);
    ctx.fillRect(10, 3, 1, 10);
  },

  water(ctx, rnd) {
    ctx.fillStyle = '#1CC5DC';
    ctx.fillRect(0, 0, TILE, TILE);
    for (let i = 0; i < 10; i++) {
      const y = (rnd() * TILE) | 0;
      const x = (rnd() * TILE) | 0;
      const len = 2 + ((rnd() * 5) | 0);
      ctx.fillStyle = rnd() > 0.45 ? '#5FE3F2' : '#139FB4';
      ctx.fillRect(x, y, len, 1);
    }
    ctx.fillStyle = '#A6F4FB';
    ctx.fillRect(3, 4, 3, 1);
    ctx.fillRect(9, 11, 4, 1);
    ctx.fillStyle = '#0E8FA3';
    ctx.fillRect(1, 13, 5, 1);
    ctx.fillRect(11, 2, 3, 1);
  },

  sandstone(ctx, rnd) {
    ctx.fillStyle = '#FF7B29';
    ctx.fillRect(0, 0, TILE, TILE);
    const bands = [0, 4, 9, 13];
    for (const y of bands) {
      ctx.fillStyle = '#E85D1A';
      ctx.fillRect(0, y, TILE, 1);
      ctx.fillStyle = '#FF9A4D';
      ctx.fillRect(0, y + 1, TILE, 1);
    }
    speckle(ctx, rnd, ['#FFA35C', '#E85D1A', '#FFC188', '#D95412'], 55);
    ctx.fillStyle = '#C74A10';
    ctx.fillRect(2, 7, 4, 1);
    ctx.fillRect(9, 11, 4, 1);
  },

  snow(ctx, rnd) {
    ctx.fillStyle = '#F7FBFF';
    ctx.fillRect(0, 0, TILE, TILE);
    speckle(ctx, rnd, ['#FFFFFF', '#DCE9F5', '#C9DCEC', '#EAF3FB'], 80);
    ctx.fillStyle = '#BBD2E6';
    ctx.fillRect(1, 9, 4, 1);
    ctx.fillRect(8, 3, 5, 1);
  },

  pine(ctx, rnd) {
    ctx.fillStyle = '#1F5E2B';
    ctx.fillRect(0, 0, TILE, TILE);
    for (let i = 0; i < 70; i++) {
      const x = (rnd() * TILE) | 0;
      const y = (rnd() * TILE) | 0;
      const c = ['#2D7A3A', '#164A21', '#3E8F46', '#256B31'][(rnd() * 4) | 0];
      px(ctx, x, y, c);
      if (rnd() > 0.6) px(ctx, x, (y + 1) % TILE, c);
    }
    // downward needle strokes
    for (let i = 0; i < 14; i++) {
      const x = (rnd() * TILE) | 0;
      const y = (rnd() * 8) | 0;
      ctx.fillStyle = '#123E1B';
      ctx.fillRect(x, y + 2, 1, 3);
      ctx.fillStyle = '#3E8F46';
      ctx.fillRect(x + 1, y + 1, 1, 3);
    }
  },

  goldstone(ctx, rnd) {
    ctx.fillStyle = '#D4AF37';
    ctx.fillRect(0, 0, TILE, TILE);
    speckle(ctx, rnd, ['#F5D96A', '#A9861F', '#FFF0B0', '#C09A2C'], 90);
    ctx.fillStyle = '#8A6B18';
    ctx.fillRect(0, 0, TILE, 1);
    ctx.fillRect(0, 0, 1, TILE);
    ctx.fillStyle = '#FFF6C9';
    ctx.fillRect(3, 3, 2, 1);
    ctx.fillRect(10, 7, 3, 1);
    ctx.fillRect(6, 12, 2, 1);
  },

  crystal_cyan(ctx, rnd) {
    ctx.fillStyle = '#38F9FF';
    ctx.fillRect(0, 0, TILE, TILE);
    for (let i = 0; i < 24; i++) {
      const x = (rnd() * TILE) | 0;
      const y = (rnd() * TILE) | 0;
      ctx.fillStyle = rnd() > 0.45 ? '#B6FDFF' : '#0FB8C8';
      ctx.fillRect(x, y, 1 + ((rnd() * 3) | 0), 1);
    }
    ctx.fillStyle = '#E9FFFF';
    ctx.fillRect(4, 4, 4, 2);
    ctx.fillRect(4, 6, 2, 2);
    ctx.fillStyle = '#0A93A3';
    ctx.fillRect(11, 11, 3, 1);
  },

  sail(ctx, rnd) {
    ctx.fillStyle = '#F4F1E4';
    ctx.fillRect(0, 0, TILE, TILE);
    for (let y = 0; y < TILE; y += 6) {
      ctx.fillStyle = '#DCD6C0';
      ctx.fillRect(0, y, TILE, 1);
      ctx.fillStyle = '#FFFFFF';
      ctx.fillRect(0, y + 1, TILE, 1);
    }
    ctx.fillStyle = '#CFC8AE';
    ctx.fillRect(7, 0, 1, TILE);
    speckle(ctx, rnd, ['#EAE5D2', '#D9D2BC'], 35);
  },

  sand(ctx, rnd) {
    ctx.fillStyle = '#F2E2A8';
    ctx.fillRect(0, 0, TILE, TILE);
    speckle(ctx, rnd, ['#FAEFC4', '#E8D493', '#E0C982', '#FFF6D8'], 110);
    ctx.fillStyle = '#D9C079';
    ctx.fillRect(2, 5, 3, 1);
    ctx.fillRect(10, 9, 3, 1);
    ctx.fillRect(6, 13, 2, 1);
  },

  bark(ctx, rnd) {
    ctx.fillStyle = '#4A3220';
    ctx.fillRect(0, 0, TILE, TILE);
    for (let x = 0; x < TILE; x += 3) {
      ctx.fillStyle = x % 6 === 0 ? '#5E4029' : '#3A2718';
      ctx.fillRect(x, 0, 1, TILE);
    }
    speckle(ctx, rnd, ['#5E4029', '#33220F', '#6B4B31'], 40);
  },

  cloud(ctx, rnd) {
    ctx.fillStyle = '#FFFFFF';
    ctx.fillRect(0, 0, TILE, TILE);
    speckle(ctx, rnd, ['#FFFFFF', '#F3F8FF', '#E4EEF8'], 50);
  },

  dark_iron(ctx, rnd) {
    ctx.fillStyle = '#4C545C';
    ctx.fillRect(0, 0, TILE, TILE);
    speckle(ctx, rnd, ['#5D666F', '#3C444B', '#6E7780'], 70);
    ctx.fillStyle = '#2E353B';
    ctx.fillRect(0, 0, TILE, 1);
    ctx.fillRect(0, TILE - 1, TILE, 1);
    for (const [x, y] of [[3, 4], [11, 4], [3, 11], [11, 11]]) px(ctx, x, y, '#9AA5AE');
  },

  gravel(ctx, rnd) {
    ctx.fillStyle = '#7B8188';
    ctx.fillRect(0, 0, TILE, TILE);
    for (let i = 0; i < 40; i++) {
      const x = (rnd() * 14) | 0;
      const y = (rnd() * 14) | 0;
      ctx.fillStyle = ['#9AA1A8', '#646A70', '#B0B6BC', '#565C62'][(rnd() * 4) | 0];
      ctx.fillRect(x, y, 2, 2);
    }
  },

  window(ctx, rnd) {
    // Warm-lit pane in a dark iron frame.
    ctx.fillStyle = '#262B31';
    ctx.fillRect(0, 0, TILE, TILE);
    for (const [x, y] of [[2, 2], [9, 2], [2, 9], [9, 9]]) {
      ctx.fillStyle = '#FFD98A';
      ctx.fillRect(x, y, 5, 5);
      ctx.fillStyle = '#F7C45C';
      ctx.fillRect(x, y + 4, 5, 1);
      ctx.fillStyle = '#FFF0C0';
      ctx.fillRect(x + 1, y + 1, 2, 2);
      ctx.fillStyle = '#2F353C';
      ctx.fillRect(x + 2, y, 1, 5);
      ctx.fillRect(x, y + 2, 5, 1);
    }
    speckle(ctx, rnd, ['#3A4047', '#4A5158'], 16);
  },

  leaves(ctx, rnd) {
    ctx.fillStyle = '#2E8B3D';
    ctx.fillRect(0, 0, TILE, TILE);
    speckle(ctx, rnd, ['#46B356', '#237A33', '#359B44', '#1E6B2C'], 130);
    ctx.fillStyle = '#58C468';
    ctx.fillRect(3, 4, 2, 1);
    ctx.fillRect(10, 11, 2, 1);
    ctx.fillStyle = '#155425';
    ctx.fillRect(6, 8, 3, 1);
  },

  leaves_light(ctx, rnd) {
    ctx.fillStyle = '#7BE05A';
    ctx.fillRect(0, 0, TILE, TILE);
    speckle(ctx, rnd, ['#9AF06E', '#5CC443', '#B4FF88', '#4FB238'], 130);
    ctx.fillStyle = '#C7FFA0';
    ctx.fillRect(4, 3, 3, 1);
    ctx.fillRect(10, 9, 2, 1);
  },

  leaves_dark(ctx, rnd) {
    ctx.fillStyle = '#1C5B2A';
    ctx.fillRect(0, 0, TILE, TILE);
    speckle(ctx, rnd, ['#27703A', '#16471F', '#215F2E', '#123A19'], 120);
    ctx.fillStyle = '#3E8F46';
    ctx.fillRect(5, 5, 2, 1);
    ctx.fillRect(11, 12, 2, 1);
  },

  pine_light(ctx, rnd) {
    ctx.fillStyle = '#3E8F46';
    ctx.fillRect(0, 0, TILE, TILE);
    speckle(ctx, rnd, ['#57A85C', '#2F7A3A', '#68B96C', '#256B31'], 130);
    ctx.fillStyle = '#7ACB7C';
    ctx.fillRect(2, 4, 3, 1);
    ctx.fillRect(9, 10, 3, 1);
  },

  pine_dark(ctx, rnd) {
    ctx.fillStyle = '#123E1B';
    ctx.fillRect(0, 0, TILE, TILE);
    speckle(ctx, rnd, ['#1A4C24', '#0E3316', '#20582A'], 120);
    ctx.fillStyle = '#2D6E36';
    ctx.fillRect(4, 6, 3, 1);
    ctx.fillRect(10, 3, 2, 1);
  },

  glass(ctx, rnd) {
    // Pale blue block glass with bright highlights and dark mullions.
    ctx.fillStyle = '#BDEFFF';
    ctx.fillRect(0, 0, TILE, TILE);
    ctx.fillStyle = '#8FD9EE';
    ctx.fillRect(0, 0, TILE, 2);
    ctx.fillRect(0, 0, 2, TILE);
    ctx.fillStyle = '#E8FBFF';
    ctx.fillRect(3, 3, 4, 3);
    ctx.fillRect(10, 8, 3, 2);
    ctx.fillStyle = '#5FB8CF';
    ctx.fillRect(0, TILE - 2, TILE, 2);
    ctx.fillRect(TILE - 2, 0, 2, TILE);
    ctx.fillRect(0, 0, 2, TILE);
    ctx.fillRect(0, 0, TILE, 2);
    speckle(ctx, rnd, ['#A6E6F7', '#7FCFE3', '#D6F6FF'], 30);
  },

  lantern(ctx, rnd) {
    // Warm glowing lantern panes in an iron cage.
    ctx.fillStyle = '#2A2F35';
    ctx.fillRect(0, 0, TILE, TILE);
    ctx.fillStyle = '#FFD98A';
    ctx.fillRect(3, 3, 10, 10);
    ctx.fillStyle = '#FFF0C0';
    ctx.fillRect(5, 5, 3, 3);
    ctx.fillRect(9, 9, 2, 2);
    ctx.fillStyle = '#F7B84B';
    ctx.fillRect(3, 10, 10, 3);
    ctx.fillStyle = '#C99A3B';
    ctx.fillRect(0, 0, 2, TILE);
    ctx.fillRect(TILE - 2, 0, 2, TILE);
    ctx.fillRect(0, 0, TILE, 2);
    ctx.fillRect(0, TILE - 2, TILE, 2);
    ctx.fillRect(7, 2, 2, 12);
    speckle(ctx, rnd, ['#FFE9AE', '#B8862A'], 12);
  },

  banner_teal(ctx, rnd) {
    // Woven teal banner cloth with gold thread and a darker hem.
    ctx.fillStyle = '#17B9CC';
    ctx.fillRect(0, 0, TILE, TILE);
    for (let x = 0; x < TILE; x += 4) {
      ctx.fillStyle = '#0E93A5';
      ctx.fillRect(x, 0, 2, TILE);
    }
    ctx.fillStyle = '#F5C94B';
    ctx.fillRect(0, 2, TILE, 1);
    ctx.fillRect(0, 13, TILE, 1);
    ctx.fillRect(7, 0, 1, TILE);
    speckle(ctx, rnd, ['#1FCCE0', '#12A6B8'], 40);
  },
};

function paintAtlas() {
  const canvas = document.createElement('canvas');
  canvas.width = ATLAS_SIZE;
  canvas.height = ATLAS_SIZE;
  const ctx = canvas.getContext('2d');
  ctx.imageSmoothingEnabled = false;
  const tiles = {};

  NAMES.forEach((name, index) => {
    const tileCtx = makeTileCtx();
    PAINTERS[name](tileCtx, mulberry32(0x51ade + index * 977));
    const col = index % GRID;
    const row = Math.floor(index / GRID);
    ctx.drawImage(tileCtx.canvas, col * TILE, row * TILE);

    const inset = 0.35 / ATLAS_SIZE;
    const u0 = (col * TILE) / ATLAS_SIZE + inset;
    const u1 = ((col + 1) * TILE) / ATLAS_SIZE - inset;
    const v1 = 1 - (row * TILE) / ATLAS_SIZE - inset;
    const v0 = 1 - ((row + 1) * TILE) / ATLAS_SIZE + inset;
    tiles[name] = { u0, v0, u1, v1 };
  });

  return { canvas, tiles };
}

export function createAtlas() {
  const { canvas, tiles } = paintAtlas();
  const texture = new THREE.CanvasTexture(canvas);
  texture.magFilter = THREE.NearestFilter;
  texture.minFilter = THREE.NearestFilter;
  texture.generateMipmaps = false;
  texture.wrapS = THREE.ClampToEdgeWrapping;
  texture.wrapT = THREE.ClampToEdgeWrapping;
  texture.colorSpace = THREE.SRGBColorSpace;

  // Water gets its own copy so it can shimmer without touching the world atlas.
  const waterTex = texture.clone();
  waterTex.needsUpdate = true;

  return { texture, waterTexture: waterTex, tiles };
}
