import * as THREE from '../../vendor/three.module.min.js';
import { MeshBuilder } from '../world/mesh-builder.js';

// First-person held-item viewmodel. A small unlit voxel model parented to the
// camera, with walk bob and a crisp swing on every mine / place action.

const BASE_POS = new THREE.Vector3(0.46, -0.42, -0.8);
const BASE_ROT = new THREE.Euler(0.06, -0.34, 0.1);

export class ViewModel {
  constructor(camera, atlas) {
    this.camera = camera;
    this.atlas = atlas;
    this.group = new THREE.Group();
    this.group.position.copy(BASE_POS);
    this.group.rotation.copy(BASE_ROT);
    this.group.scale.setScalar(0.62);
    this.group.visible = false;
    camera.add(this.group);

    this.material = new THREE.MeshBasicMaterial({ map: atlas.texture, vertexColors: true });
    this.items = {};
    this.current = null;
    this.swingT = 0;
    this.bobT = 0;

    this.buildTools();
    this.buildBlocks(atlas);
  }

  addMesh(id, builder, offset = [0, 0, 0]) {
    const geo = builder.build();
    if (!geo) return;
    const mesh = new THREE.Mesh(geo, this.material);
    mesh.position.set(...offset);
    mesh.visible = false;
    mesh.frustumCulled = false;
    this.group.add(mesh);
    this.items[id] = mesh;
  }

  buildTools() {
    const pick = new MeshBuilder(this.atlas);
    pick.addBox(0, -0.16, 0, 0.07, 0.92, 0.07, 'bark', { seg: false });
    pick.addBox(0, 0.36, 0, 0.14, 0.14, 0.14, 'brass_trim', { seg: false });
    pick.addBox(0, 0.46, 0, 0.66, 0.11, 0.11, 'iron_plate', { seg: false });
    pick.addBox(-0.29, 0.38, 0, 0.15, 0.22, 0.11, 'dark_iron', { seg: false });
    pick.addBox(0.29, 0.38, 0, 0.15, 0.22, 0.11, 'dark_iron', { seg: false });
    pick.addBox(-0.37, 0.29, 0, 0.1, 0.13, 0.09, 'iron_plate', { seg: false });
    pick.addBox(0.37, 0.29, 0, 0.1, 0.13, 0.09, 'iron_plate', { seg: false });
    this.addMesh('pickaxe', pick);

    const axe = new MeshBuilder(this.atlas);
    axe.addBox(0, -0.16, 0, 0.07, 0.92, 0.07, 'bark', { seg: false });
    axe.addBox(0, 0.34, 0, 0.16, 0.14, 0.14, 'brass_trim', { seg: false });
    axe.addBox(0.18, 0.4, 0, 0.34, 0.36, 0.1, 'iron_plate', { seg: false });
    axe.addBox(0.34, 0.4, 0, 0.08, 0.42, 0.07, 'dark_iron', { seg: false });
    axe.addBox(0.05, 0.32, 0, 0.12, 0.1, 0.09, 'brass_trim', { seg: false });
    this.addMesh('axe', axe);

    const shovel = new MeshBuilder(this.atlas);
    shovel.addBox(0, -0.2, 0, 0.07, 0.86, 0.07, 'bark', { seg: false });
    shovel.addBox(0, 0.26, 0, 0.16, 0.14, 0.14, 'brass_trim', { seg: false });
    shovel.addBox(0, 0.44, 0, 0.32, 0.32, 0.09, 'iron_plate', { seg: false });
    shovel.addBox(0, 0.32, 0, 0.22, 0.1, 0.07, 'dark_iron', { seg: false });
    shovel.addBox(0, 0.6, 0, 0.24, 0.08, 0.07, 'brass_trim', { seg: false });
    this.addMesh('shovel', shovel);
  }

  buildBlocks(atlas) {
    const tiles = {
      stone: 'stone_brick',
      plank: 'oak_plank',
      glass: 'glass',
      lantern: 'lantern',
      grass: { top: 'grass_top', side: 'grass_side', bottom: 'dirt' },
      steel: 'iron_plate',
    };
    const colors = {
      stone: 0xb9bfc7,
      plank: 0xc08b4e,
      glass: 0xd8f7ff,
      lantern: 0xffe7a4,
      grass: 0xffffff,
      steel: 0xa7b2ba,
    };
    for (const [id, tile] of Object.entries(tiles)) {
      // If the atlas tile is missing or the builder returns null, fall back to
      // a plain colored box so every block slot has a visible model.
      const b = new MeshBuilder(atlas);
      b.addBox(0, 0, 0, 0.5, 0.5, 0.5, tile, { seg: false, color: colors[id] });
      const geo = b.build();
      const safeGeo = geo || new THREE.BoxGeometry(0.5, 0.5, 0.5);
      const mesh = new THREE.Mesh(safeGeo, this.material);
      mesh.visible = false;
      mesh.frustumCulled = false;
      this.group.add(mesh);
      this.items[id] = mesh;
    }
  }

  setItem(item) {
    for (const mesh of Object.values(this.items)) mesh.visible = false;
    // Items are keyed by `id` for tools (pickaxe/axe/shovel) and by `type` for
    // blocks (stone/plank/glass/lantern/grass/steel). Fall back to `id` then
    // `type` so slots 4-9 never resolve to null.
    const key = item?.id || item?.type || null;
    this.current = key != null ? this.items[key] || null : null;
    if (this.current) this.current.visible = true;
  }

  swing() {
    this.swingT = 0.24;
  }

  update(dt, time, moving) {
    this.swingT = Math.max(0, this.swingT - dt);
    this.bobT += dt * (moving ? 10 : 2.2);
    const amount = moving ? 1 : 0.3;
    const bobX = Math.sin(this.bobT) * 0.013 * amount;
    const bobY = Math.abs(Math.cos(this.bobT)) * 0.017 * amount;

    const t = this.swingT > 0 ? 1 - this.swingT / 0.24 : 0;
    const swing = this.swingT > 0 ? Math.sin(t * Math.PI) : 0;

    this.group.position.set(
      BASE_POS.x + bobX - swing * 0.11,
      BASE_POS.y + bobY + swing * 0.09,
      BASE_POS.z - swing * 0.05,
    );
    this.group.rotation.set(
      BASE_ROT.x - swing * 0.55,
      BASE_ROT.y + swing * 0.28 + Math.sin(time * 0.7) * 0.01,
      BASE_ROT.z - swing * 0.7,
    );
  }
}
