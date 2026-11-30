// STRIDECRAFT Waystone altars.
//
// Five relic shrines mark the biomes. Each is a stepped stone plinth with a
// brass ring, a floating relic above it and a tall light beam that can be seen
// from the other side of the valley. Walking the fortress onto the altar claims
// the relic.
//
// Public contract:
//   new Waystones(world, atlas, scene, material)
//   .list             -> [{ name, x, y, z, collected, group, beam, relic }]
//   .total            -> 5
//   .collectedCount
//   .tryCollect(x, z) -> { name, x, y, z } | null
//   .update(dt, time)

import * as THREE from '../../vendor/three.module.min.js';
import { MeshBuilder } from './mesh-builder.js';
import { WAYSTONE_SPOTS } from './worldgen.js';

const CLAIM_RADIUS = 11;
const BEAM_HEIGHT = 64;

export class Waystones {
  constructor(world, atlas, scene, material) {
    this.world = world;
    this.atlas = atlas;
    this.scene = scene;
    this.material = material;
    this.list = [];
    this.collectedCount = 0;
    this.time = 0;

    this.group = new THREE.Group();
    this.group.name = 'waystones';
    scene.add(this.group);

    this.altarGeo = this.buildAltarGeometry();
    this.relicGeo = this.buildRelicGeometry();
    this.beamGeo = new THREE.CylinderGeometry(1.15, 2.2, BEAM_HEIGHT, 12, 1, true);

    for (const spot of WAYSTONE_SPOTS) this.spawn(spot);
  }

  get total() {
    return this.list.length;
  }

  // ------------------------------------------------------------- geometry ---

  /** Stepped plinth with a brass band and four corner posts. */
  buildAltarGeometry() {
    const b = new MeshBuilder(this.atlas);
    b.addBox(0, 0.6, 0, 10.4, 1.2, 10.4, 'stone_brick', { seg: false, color: 0xe9f0f7 });
    b.addBox(0, 1.7, 0, 8.8, 1.0, 8.8, 'stone_brick', { seg: false });
    b.addBox(0, 2.55, 0, 7.0, 0.7, 7.0, 'brass_trim', { seg: false });
    b.addBox(0, 3.2, 0, 5.2, 0.6, 5.2, 'stone_brick', { seg: false });
    b.addBox(0, 4.1, 0, 3.0, 1.2, 3.0, 'stone_brick', { seg: false, color: 0xf2f7fc });
    b.addBox(0, 5.05, 0, 3.6, 0.5, 3.6, 'brass_trim', { seg: false });

    // Four pillars, each capped in brass, framing the relic.
    for (const [px, pz] of [[3.6, 3.6], [-3.6, 3.6], [3.6, -3.6], [-3.6, -3.6]]) {
      b.addBox(px, 4.6, pz, 0.9, 6.4, 0.9, 'stone_brick', { seg: false });
      b.addBox(px, 8.05, pz, 1.5, 0.5, 1.5, 'brass_trim', { seg: false });
    }
    // Low arch connecting the pillars.
    b.addBox(0, 8.3, 3.6, 7.4, 0.7, 1.1, 'stone_brick', { seg: false });
    b.addBox(0, 8.3, -3.6, 7.4, 0.7, 1.1, 'stone_brick', { seg: false });
    return b.build();
  }

  /** The relic itself: a faceted brass-cored crystal. */
  buildRelicGeometry() {
    const b = new MeshBuilder(this.atlas);
    b.addBox(0, 0, 0, 1.9, 2.4, 1.9, 'glass', { seg: false, color: 0xfff2c0 });
    b.addBox(0, 1.5, 0, 1.1, 1.4, 1.1, 'glass', { seg: false, color: 0xffffff });
    b.addBox(0, -1.6, 0, 0.9, 1.2, 0.9, 'brass_trim', { seg: false });
    return b.build();
  }

  // ----------------------------------------------------------------- spawn ---

  spawn(spot) {
    const y = this.world.heightAt(spot.x, spot.z);

    const group = new THREE.Group();
    group.position.set(spot.x, y, spot.z);
    this.group.add(group);

    const altar = new THREE.Mesh(this.altarGeo, this.material);
    altar.castShadow = true;
    altar.receiveShadow = true;
    group.add(altar);

    // Floating relic.
    const relicMat = new THREE.MeshLambertMaterial({
      map: this.atlas.texture,
      vertexColors: true,
      emissive: 0x6b4f12,
      transparent: true,
      opacity: 0.96,
    });
    const relic = new THREE.Mesh(this.relicGeo, relicMat);
    relic.position.set(0, 6.6, 0);
    relic.castShadow = false;
    group.add(relic);

    // Glow shell around the relic.
    const glow = new THREE.Mesh(
      new THREE.SphereGeometry(2.4, 14, 10),
      new THREE.MeshBasicMaterial({ color: 0xffd977, transparent: true, opacity: 0.16, depthWrite: false }),
    );
    glow.position.copy(relic.position);
    group.add(glow);

    // The tall beam: two nested open cylinders, additive, no depth write.
    const beamMat = new THREE.MeshBasicMaterial({
      color: 0xffcf5c,
      transparent: true,
      opacity: 0.2,
      depthWrite: false,
      side: THREE.DoubleSide,
      blending: THREE.AdditiveBlending,
    });
    const beam = new THREE.Mesh(this.beamGeo, beamMat);
    beam.position.set(0, BEAM_HEIGHT / 2 + 4, 0);
    group.add(beam);

    const beamCoreMat = beamMat.clone();
    beamCoreMat.opacity = 0.4;
    beamCoreMat.color.setHex(0xfff3c4);
    const coreGeo = new THREE.CylinderGeometry(0.35, 0.7, BEAM_HEIGHT, 8, 1, true);
    const beamCore = new THREE.Mesh(coreGeo, beamCoreMat);
    beamCore.position.copy(beam.position);
    group.add(beamCore);

    const record = {
      name: spot.name,
      x: spot.x,
      y,
      z: spot.z,
      biome: spot.biome,
      pad: spot.pad,
      collected: false,
      group,
      altar,
      relic,
      glow,
      beam,
      beamCore,
      phase: Math.random() * Math.PI * 2,
    };
    this.list.push(record);
  }

  // -------------------------------------------------------------- claiming ---

  /** Claim the nearest uncollected relic within the fortress footprint. */
  tryCollect(x, z) {
    for (const w of this.list) {
      if (w.collected) continue;
      if (Math.hypot(x - w.x, z - w.z) > CLAIM_RADIUS) continue;
      w.collected = true;
      this.collectedCount++;
      w.beam.visible = false;
      w.beamCore.visible = false;
      w.glow.material.opacity = 0.05;
      w.relic.material.emissive.setHex(0x203040);
      w.relic.material.color?.setHex(0x9fb4c4);
      return { name: w.name, x: w.x, y: w.y, z: w.z };
    }
    return null;
  }

  /** Index of the closest relic to a point, collected or not. */
  nearest(x, z) {
    let best = null;
    let bestD = Infinity;
    for (const w of this.list) {
      const d = Math.hypot(x - w.x, z - w.z);
      if (d < bestD) {
        bestD = d;
        best = w;
      }
    }
    return best ? { waystone: best, distance: bestD } : null;
  }

  // ---------------------------------------------------------------- update ---

  update(dt) {
    this.time += dt;
    for (const w of this.list) {
      const t = this.time + w.phase;
      if (!w.collected) {
        w.relic.position.y = 6.6 + Math.sin(t * 1.4) * 0.35;
        w.relic.rotation.y = t * 0.9;
        w.glow.position.y = w.relic.position.y;
        w.glow.scale.setScalar(1 + Math.sin(t * 2.1) * 0.08);
        w.beam.material.opacity = 0.16 + Math.sin(t * 1.7) * 0.05;
        w.beam.rotation.y = t * 0.25;
        w.beamCore.rotation.y = -t * 0.4;
      } else {
        w.relic.rotation.y = t * 0.25;
      }
    }
  }
}
