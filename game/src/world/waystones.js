import * as THREE from '../../vendor/three.module.min.js';
import { MeshBuilder } from './mesh-builder.js';
import { BIOMES, WAYSTONE_SPOTS } from './worldgen.js';

// Five Waystone Relic shrines: stepped stone altars, four corner pillars, a
// floating rotating golden crystal and a warm golden-white sky-beam.

const SPOTS = WAYSTONE_SPOTS;
const CORE_HEIGHT = 8.2;

function buildAltar(atlas) {
  const b = new MeshBuilder(atlas);

  // Stepped plinth.
  b.addBox(0, 0.6, 0, 10.4, 1.2, 10.4, 'stone_brick', { color: 0xe9f0f7, seg: false });
  b.addBox(0, 1.7, 0, 8.8, 1.0, 8.8, 'stone_brick', { seg: false });
  b.addBox(0, 2.6, 0, 7.0, 0.8, 7.0, 'brass_trim', { seg: false });
  b.addBox(0, 3.4, 0, 5.6, 0.9, 5.6, 'goldstone', { seg: false });

  // Rune studs around the plinth.
  for (const [x, z] of [[-3.4, 0], [3.4, 0], [0, -3.4], [0, 3.4]]) {
    b.addBox(x, 2.0, z, 0.9, 0.4, 0.9, 'goldstone', { seg: false });
  }

  // Central altar block.
  b.addBox(0, 4.35, 0, 3.4, 1.5, 3.4, 'stone_brick', { seg: false });
  b.addBox(0, 5.25, 0, 2.6, 0.8, 2.6, 'goldstone', { seg: false });
  b.addBox(0, 5.95, 0, 1.7, 0.7, 1.7, 'brass_trim', { seg: false });
  b.addBox(0, 6.5, 0, 0.9, 0.4, 0.9, 'goldstone', { seg: false });

  // Four corner pillars with brass capitals.
  for (const [px, pz] of [[-3.0, -3.0], [3.0, -3.0], [-3.0, 3.0], [3.0, 3.0]]) {
    b.addBox(px, 4.05, pz, 1.7, 0.5, 1.7, 'brass_trim', { seg: false });
    b.addBox(px, 7.4, pz, 1.15, 6.4, 1.15, 'stone_brick', { seg: false });
    b.addBox(px, 8.4, pz, 1.4, 0.5, 1.4, 'goldstone', { seg: false });
    b.addBox(px, 10.85, pz, 1.8, 0.6, 1.8, 'brass_trim', { seg: false });
    b.addBox(px, 11.3, pz, 1.0, 0.45, 1.0, 'goldstone', { seg: false });
  }

  // Ornamental arcs between the pillars.
  for (const [ax, az, sx, sz] of [[0, -3, 4.4, 0.4], [0, 3, 4.4, 0.4], [-3, 0, 0.4, 4.4], [3, 0, 0.4, 4.4]]) {
    b.addBox(ax, 10.5, az, sx, 0.45, sz, 'stone_brick', { seg: false });
  }

  return b.build();
}

export class Waystones {
  constructor(world, atlas, scene, material) {
    this.world = world;
    this.scene = scene;
    this.material = material;
    this.group = new THREE.Group();
    this.group.name = 'waystones';
    scene.add(this.group);
    this.altarGeo = buildAltar(atlas);
    this.list = [];

    this.beamMaterial = new THREE.MeshBasicMaterial({
      color: 0xffe6a8,
      transparent: true,
      opacity: 0.3,
      side: THREE.DoubleSide,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      fog: false,
    });
    this.coreMaterial = new THREE.MeshBasicMaterial({ color: 0xffc94a });
    this.coreInnerMaterial = new THREE.MeshBasicMaterial({ color: 0xfff0b8 });
    this.coreGlowMaterial = new THREE.MeshBasicMaterial({
      color: 0xffdf8a,
      transparent: true,
      opacity: 0.32,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    this.build();
  }

  build() {
    const beamGeo = new THREE.CylinderGeometry(1.5, 2.9, 240, 12, 1, true);
    const glowGeo = new THREE.CylinderGeometry(3.2, 5.0, 12, 12, 1, true);
    const ringGeo = new THREE.TorusGeometry(1.9, 0.08, 6, 26);

    SPOTS.forEach((spot, index) => {
      let h = this.world.heightAt(spot.x, spot.z);
      let { x, z } = spot;
      if (h <= 5) {
        for (let r = 2; r < 24; r += 2) {
          const nx = spot.x + r;
          if (this.world.heightAt(nx, spot.z) > 6) { x = nx; break; }
        }
        h = this.world.heightAt(x, z);
      }
      const entry = {
        index,
        biome: spot.biome,
        name: BIOMES[spot.biome],
        x,
        z,
        y: h,
        collected: false,
      };

      const altar = new THREE.Mesh(this.altarGeo, this.material);
      altar.position.set(x, h, z);
      altar.castShadow = true;
      altar.receiveShadow = true;
      this.group.add(altar);

      const core = new THREE.Mesh(new THREE.OctahedronGeometry(1.1, 0), this.coreMaterial);
      core.position.set(x, h + CORE_HEIGHT, z);
      this.group.add(core);

      const inner = new THREE.Mesh(new THREE.OctahedronGeometry(0.5, 0), this.coreInnerMaterial);
      inner.position.copy(core.position);
      this.group.add(inner);

      const halo = new THREE.Mesh(new THREE.OctahedronGeometry(1.9, 0), this.coreGlowMaterial);
      halo.position.copy(core.position);
      this.group.add(halo);

      const ring = new THREE.Mesh(ringGeo, this.coreGlowMaterial);
      ring.position.copy(core.position);
      ring.rotation.x = Math.PI / 2;
      this.group.add(ring);

      const beam = new THREE.Mesh(beamGeo, this.beamMaterial.clone());
      beam.position.set(x, h + CORE_HEIGHT + 120, z);
      beam.renderOrder = 3;
      this.group.add(beam);

      const foot = new THREE.Mesh(glowGeo, this.coreGlowMaterial.clone());
      foot.position.set(x, h + 6.4, z);
      this.group.add(foot);

      const light = new THREE.PointLight(0xffb84a, 3.4, 48, 2);
      light.position.set(x, h + CORE_HEIGHT + 0.4, z);
      this.group.add(light);

      entry.core = core;
      entry.inner = inner;
      entry.halo = halo;
      entry.ring = ring;
      entry.beam = beam;
      entry.foot = foot;
      entry.light = light;
      this.list.push(entry);
    });
  }

  get collectedCount() {
    return this.list.filter((w) => w.collected).length;
  }

  get total() {
    return this.list.length;
  }

  tryCollect(x, z) {
    for (const w of this.list) {
      if (w.collected) continue;
      if (Math.hypot(x - w.x, z - w.z) < 13) {
        w.collected = true;
        w.core.material = new THREE.MeshBasicMaterial({ color: 0x9bfcff });
        w.halo.material = new THREE.MeshBasicMaterial({
          color: 0x9bfcff,
          transparent: true,
          opacity: 0.4,
          blending: THREE.AdditiveBlending,
          depthWrite: false,
        });
        w.beam.material.color.setHex(0xfff4cc);
        w.beam.material.opacity = 0.4;
        w.light.color.setHex(0xffe4a0);
        return w;
      }
    }
    return null;
  }

  update(dt, time) {
    for (const w of this.list) {
      w.core.rotation.y += dt * 1.1;
      w.inner.rotation.y -= dt * 1.6;
      w.inner.rotation.x += dt * 0.7;
      w.halo.rotation.y -= dt * 0.6;
      w.ring.rotation.z += dt * 0.9;
      const bob = Math.sin(time * 2 + w.index) * 0.22;
      w.core.position.y = w.y + CORE_HEIGHT + bob;
      w.inner.position.y = w.core.position.y;
      w.halo.position.y = w.core.position.y;
      w.ring.position.y = w.core.position.y;
      const pulse = 0.24 + Math.sin(time * 1.7 + w.index * 1.3) * 0.07;
      w.beam.material.opacity = w.collected ? pulse * 0.9 + 0.12 : pulse;
      w.light.intensity = 2.8 + Math.sin(time * 2.4 + w.index) * 0.6;
      w.foot.material.opacity = 0.2 + Math.sin(time * 2 + w.index) * 0.06;
    }
  }
}
