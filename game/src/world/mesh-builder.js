import * as THREE from '../../vendor/three.module.min.js';

// Shared voxel geometry builder. Every block face is a quad with atlas UVs and
// baked face shading in vertex colors, so the whole world can share one
// material and one draw call per chunk / structure.

const FACES = {
  px: { n: [1, 0, 0], o: [0.5, -0.5, 0.5], u: [0, 0, -1], v: [0, 1, 0], du: 'sz', dv: 'sy', shade: 0.94 },
  nx: { n: [-1, 0, 0], o: [-0.5, -0.5, -0.5], u: [0, 0, 1], v: [0, 1, 0], du: 'sz', dv: 'sy', shade: 0.88 },
  py: { n: [0, 1, 0], o: [-0.5, 0.5, 0.5], u: [1, 0, 0], v: [0, 0, -1], du: 'sx', dv: 'sz', shade: 1.0 },
  ny: { n: [0, -1, 0], o: [-0.5, -0.5, -0.5], u: [1, 0, 0], v: [0, 0, 1], du: 'sx', dv: 'sz', shade: 0.72 },
  pz: { n: [0, 0, 1], o: [-0.5, -0.5, 0.5], u: [1, 0, 0], v: [0, 1, 0], du: 'sx', dv: 'sy', shade: 0.9 },
  nz: { n: [0, 0, -1], o: [0.5, -0.5, -0.5], u: [-1, 0, 0], v: [0, 1, 0], du: 'sx', dv: 'sy', shade: 0.96 },
};

function asColor(c) {
  if (c === undefined) return [1, 1, 1];
  if (typeof c === 'number') {
    return [((c >> 16) & 255) / 255, ((c >> 8) & 255) / 255, (c & 255) / 255];
  }
  return c;
}

export class MeshBuilder {
  constructor(atlas) {
    this.atlas = atlas;
    this.positions = [];
    this.normals = [];
    this.uvs = [];
    this.colors = [];
    this.indices = [];
    this.count = 0;
  }

  get empty() {
    return this.count === 0;
  }

  _quad(origin, uAxis, vAxis, normal, tile, color, shade) {
    if (!tile || !tile.u0 && tile.u0 !== 0) {
      console.warn(`MeshBuilder._quad: missing tile spec`, tile);
      return;
    }
    const { u0, v0, u1, v1 } = tile;
    const p = this.positions;
    const base = this.count;
    const corners = [
      [origin[0], origin[1], origin[2], u0, v0],
      [origin[0] + uAxis[0], origin[1] + uAxis[1], origin[2] + uAxis[2], u1, v0],
      [origin[0] + uAxis[0] + vAxis[0], origin[1] + uAxis[1] + vAxis[1], origin[2] + uAxis[2] + vAxis[2], u1, v1],
      [origin[0] + vAxis[0], origin[1] + vAxis[1], origin[2] + vAxis[2], u0, v1],
    ];
    for (const [x, y, z, u, v] of corners) {
      p.push(x, y, z);
      this.normals.push(normal[0], normal[1], normal[2]);
      this.uvs.push(u, v);
      this.colors.push(color[0] * shade, color[1] * shade, color[2] * shade);
    }
    this.indices.push(base, base + 1, base + 2, base, base + 2, base + 3);
    this.count += 4;
  }

  /** Add an axis-aligned voxel box centred at (cx,cy,cz). */
  addBox(cx, cy, cz, sx, sy, sz, tileSpec, opts = {}) {
    const size = { sx, sy, sz };
    const color = asColor(opts.color);
    const seg = opts.seg !== false;
    const tiles = typeof tileSpec === 'string'
      ? { px: tileSpec, nx: tileSpec, py: tileSpec, ny: tileSpec, pz: tileSpec, nz: tileSpec }
      : {
        py: tileSpec.top ?? tileSpec.side,
        ny: tileSpec.bottom ?? tileSpec.side,
        px: tileSpec.east ?? tileSpec.side,
        nx: tileSpec.west ?? tileSpec.side,
        pz: tileSpec.south ?? tileSpec.side,
        nz: tileSpec.north ?? tileSpec.side,
      };

    for (const key in FACES) {
      const f = FACES[key];
      const tileName = tiles[key];
      if (!tileName) continue;
      const tile = this.atlas.tiles[tileName];
      if (!tile) continue;
      const uLen = size[f.du];
      const vLen = size[f.dv];
      const uSegs = seg ? Math.max(1, Math.round(uLen)) : 1;
      const vSegs = seg ? Math.max(1, Math.round(vLen)) : 1;
      const shadow = opts.shade ?? f.shade;
      for (let i = 0; i < uSegs; i++) {
        for (let j = 0; j < vSegs; j++) {
          const fu = i / uSegs;
          const fv = j / vSegs;
          const ou = uLen / uSegs;
          const ov = vLen / vSegs;
          const origin = [
            cx + f.o[0] * sx + f.u[0] * (fu * uLen) + f.v[0] * (fv * vLen),
            cy + f.o[1] * sy + f.u[1] * (fu * uLen) + f.v[1] * (fv * vLen),
            cz + f.o[2] * sz + f.u[2] * (fu * uLen) + f.v[2] * (fv * vLen),
          ];
          const uAxis = [f.u[0] * ou, f.u[1] * ou, f.u[2] * ou];
          const vAxis = [f.v[0] * ov, f.v[1] * ov, f.v[2] * ov];
          this._quad(origin, uAxis, vAxis, f.n, tile, color, shadow);
        }
      }
    }
  }

  /** Add a flat quad in a horizontal plane (used for water surfaces). */
  addPlane(cx, cy, cz, sx, sz, tileName, opts = {}) {
    const tile = this.atlas.tiles[tileName];
    if (!tile) return;
    const color = asColor(opts.color);
    const segs = opts.seg ? Math.max(1, Math.round(sx)) : 1;
    const segsZ = opts.seg ? Math.max(1, Math.round(sz)) : 1;
    for (let i = 0; i < segs; i++) {
      for (let j = 0; j < segsZ; j++) {
        this._quad(
          [cx - sx / 2 + (i * sx) / segs, cy, cz + sz / 2 - (j * sz) / segsZ],
          [sx / segs, 0, 0],
          [0, 0, -sz / segsZ],
          [0, 1, 0],
          tile,
          color,
          opts.shade ?? 1,
        );
      }
    }
  }

  build() {
    if (this.count === 0) return null;
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(this.positions, 3));
    geo.setAttribute('normal', new THREE.Float32BufferAttribute(this.normals, 3));
    geo.setAttribute('uv', new THREE.Float32BufferAttribute(this.uvs, 2));
    geo.setAttribute('color', new THREE.Float32BufferAttribute(this.colors, 3));
    geo.setIndex(this.indices);
    geo.computeBoundingSphere();
    return geo;
  }

  dispose() {
    this.positions.length = 0;
    this.normals.length = 0;
    this.uvs.length = 0;
    this.colors.length = 0;
    this.indices.length = 0;
    this.count = 0;
  }
}

export function makeAtlasMaterial(atlas) {
  return new THREE.MeshLambertMaterial({
    map: atlas.texture,
    vertexColors: true,
  });
}
