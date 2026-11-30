import * as THREE from '../../vendor/three.module.min.js';

// Lightweight voxel dust and debris pool (one instanced draw call).

const MAX = 420;

export class Particles {
  constructor(scene) {
    const geo = new THREE.BoxGeometry(1, 1, 1);
    const mat = new THREE.MeshLambertMaterial({ color: 0xffffff });
    this.mesh = new THREE.InstancedMesh(geo, mat, MAX);
    this.mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.mesh.frustumCulled = false;
    this.mesh.castShadow = false;
    this.mesh.receiveShadow = false;
    this.mesh.renderOrder = 1;
    scene.add(this.mesh);
    this.mesh.geometry = geo;

    this.items = [];
    for (let i = 0; i < MAX; i++) {
      this.items.push({
        alive: false,
        pos: new THREE.Vector3(),
        vel: new THREE.Vector3(),
        life: 0,
        maxLife: 1,
        size: 0.4,
        spin: 0,
        rot: 0,
        gravity: 12,
        groundY: 0,
        color: new THREE.Color(1, 1, 1),
      });
      this.mesh.setColorAt(i, new THREE.Color(1, 1, 1));
    }
    this.dummy = new THREE.Object3D();
    this.cursor = 0;
    this.mesh.count = MAX;
    this.hideAll();
  }

  hideAll() {
    this.dummy.scale.setScalar(0);
    this.dummy.updateMatrix();
    for (let i = 0; i < MAX; i++) this.mesh.setMatrixAt(i, this.dummy.matrix);
    this.mesh.instanceMatrix.needsUpdate = true;
  }

  spawn(pos, opts = {}) {
    const item = this.items[this.cursor];
    this.cursor = (this.cursor + 1) % MAX;
    item.alive = true;
    item.pos.copy(pos);
    const spread = opts.spread ?? 3;
    item.vel.set(
      (Math.random() - 0.5) * spread + (opts.vx ?? 0),
      (opts.vy ?? 2.5) + Math.random() * (opts.vyRange ?? 2),
      (Math.random() - 0.5) * spread + (opts.vz ?? 0),
    );
    item.life = item.maxLife = (opts.life ?? 1) * (0.7 + Math.random() * 0.6);
    item.size = (opts.size ?? 0.35) * (0.7 + Math.random() * 0.7);
    item.gravity = opts.gravity ?? 14;
    item.spin = (Math.random() - 0.5) * 9;
    item.rot = Math.random() * Math.PI;
    if (opts.color !== undefined) item.color.set(opts.color);
    else item.color.setHSL(0.09, 0.35, 0.62);
    if (opts.palette) {
      item.color.set(opts.palette[(Math.random() * opts.palette.length) | 0]);
    }
    item.color.multiplyScalar(0.8 + Math.random() * 0.4);
    item.groundY = Math.max(0, pos.y);
    return item;
  }

  dust(pos, direction) {
    for (let i = 0; i < 7; i++) {
      this.spawn(pos, {
        size: 0.5,
        life: 0.7,
        spread: 3.4,
        vy: 1.1,
        vyRange: 1.8,
        gravity: 2.2,
        palette: [0xd9c8a4, 0xc9b389, 0xefe0bc],
        vx: direction ? direction.x * 1.5 : 0,
        vz: direction ? direction.z * 1.5 : 0,
      });
    }
  }

  debris(pos, palette) {
    for (let i = 0; i < 10; i++) {
      this.spawn(pos, {
        size: 0.3,
        life: 1.2,
        spread: 6.5,
        vy: 2.4,
        vyRange: 3.4,
        gravity: 16,
        palette,
      });
    }
  }

  smoke(pos) {
    for (let i = 0; i < 2; i++) {
      this.spawn(pos, {
        size: 0.55,
        life: 1.5,
        spread: 1.0,
        vy: 2.6,
        vyRange: 1.0,
        gravity: -1.8,
        palette: [0xdfe6ec, 0xc9d3db, 0xf2f6fa, 0xaeb8c0],
      });
    }
  }

  spark(pos) {
    for (let i = 0; i < 8; i++) {
      this.spawn(pos, {
        size: 0.18,
        life: 0.6,
        spread: 4.5,
        vy: 2,
        vyRange: 2,
        gravity: 6,
        palette: [0xe9ffff, 0x38f9ff, 0x8ffcff],
      });
    }
  }

  update(dt) {
    const dummy = this.dummy;
    let dirty = false;
    for (let i = 0; i < MAX; i++) {
      const it = this.items[i];
      if (!it.alive) continue;
      dirty = true;
      it.life -= dt;
      if (it.life <= 0) {
        it.alive = false;
        dummy.scale.setScalar(0);
        dummy.position.set(0, -999, 0);
        dummy.updateMatrix();
        this.mesh.setMatrixAt(i, dummy.matrix);
        continue;
      }
      it.vel.y -= it.gravity * dt;
      it.pos.addScaledVector(it.vel, dt);
      if (it.pos.y < it.groundY) {
        it.pos.y = it.groundY;
        it.vel.y *= -0.3;
        it.vel.x *= 0.7;
        it.vel.z *= 0.7;
      }
      it.rot += it.spin * dt;
      const t = it.life / it.maxLife;
      const scale = it.size * Math.min(1, t * 2.4);
      dummy.position.copy(it.pos);
      dummy.rotation.set(it.rot, it.rot * 0.7, 0);
      dummy.scale.setScalar(scale);
      dummy.updateMatrix();
      this.mesh.setMatrixAt(i, dummy.matrix);
      this.mesh.setColorAt(i, it.color);
    }
    if (dirty) {
      this.mesh.instanceMatrix.needsUpdate = true;
      if (this.mesh.instanceColor) this.mesh.instanceColor.needsUpdate = true;
    }
  }
}
