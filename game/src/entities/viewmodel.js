import * as THREE from '../../vendor/three.module.min.js';
import { MeshBuilder } from '../world/mesh-builder.js';

// First-person held-item viewmodel. A small unlit voxel model parented to the
// camera, rebuilt whenever the hotbar slot changes, with walk bob plus a crisp
// swing on every mine / place action.

const BASE_POS = new THREE.Vector3(0.34, -0.30, -0.70);
const BASE_ROT = new THREE.Euler(0.06, -0.34, 0.1);
const BASE_SCALE = 0.78;

const SWING_TIME = 0.18;
const SWAP_TIME = 0.14;

// Each definition emits the boxes for one held item. Keeping them as plain
// functions lets setItem() rebuild the active mesh from scratch on demand.
const TOOL_DEFS = {
  pickaxe(b) {
    b.addBox(0, -0.16, 0, 0.07, 0.92, 0.07, 'bark', { seg: false });
    b.addBox(0, 0.36, 0, 0.14, 0.14, 0.14, 'brass_trim', { seg: false });
    b.addBox(0, 0.46, 0, 0.66, 0.11, 0.11, 'iron_plate', { seg: false });
    b.addBox(-0.29, 0.38, 0, 0.15, 0.22, 0.11, 'dark_iron', { seg: false });
    b.addBox(0.29, 0.38, 0, 0.15, 0.22, 0.11, 'dark_iron', { seg: false });
    b.addBox(-0.37, 0.29, 0, 0.1, 0.13, 0.09, 'iron_plate', { seg: false });
    b.addBox(0.37, 0.29, 0, 0.1, 0.13, 0.09, 'iron_plate', { seg: false });
  },
  axe(b) {
    b.addBox(0, -0.16, 0, 0.07, 0.92, 0.07, 'bark', { seg: false });
    b.addBox(0, 0.34, 0, 0.16, 0.14, 0.14, 'brass_trim', { seg: false });
    b.addBox(0.18, 0.4, 0, 0.34, 0.36, 0.1, 'iron_plate', { seg: false });
    b.addBox(0.34, 0.4, 0, 0.08, 0.42, 0.07, 'dark_iron', { seg: false });
    b.addBox(0.05, 0.32, 0, 0.12, 0.1, 0.09, 'brass_trim', { seg: false });
  },
  shovel(b) {
    b.addBox(0, -0.2, 0, 0.07, 0.86, 0.07, 'bark', { seg: false });
    b.addBox(0, 0.26, 0, 0.16, 0.14, 0.14, 'brass_trim', { seg: false });
    b.addBox(0, 0.44, 0, 0.32, 0.32, 0.09, 'iron_plate', { seg: false });
    b.addBox(0, 0.32, 0, 0.22, 0.1, 0.07, 'dark_iron', { seg: false });
    b.addBox(0, 0.6, 0, 0.24, 0.08, 0.07, 'brass_trim', { seg: false });
  },
};

const BLOCK_DEFS = {
  stone: { tile: 'stone_brick', color: 0xb9bfc7 },
  plank: { tile: 'oak_plank', color: 0xc08b4e },
  glass: { tile: 'glass', color: 0xd8f7ff },
  lantern: { tile: 'lantern', color: 0xffe7a4 },
  grass: { tile: { top: 'grass_top', side: 'grass_side', bottom: 'dirt' }, color: 0xffffff },
  steel: { tile: 'iron_plate', color: 0xa7b2ba },
};

export class ViewModel {
  constructor(camera, atlas) {
    this.camera = camera;
    this.atlas = atlas;
    this.group = new THREE.Group();
    this.group.position.copy(BASE_POS);
    this.group.rotation.copy(BASE_ROT);
    this.group.scale.setScalar(BASE_SCALE);
    this.group.visible = false;
    camera.add(this.group);

    this.material = new THREE.MeshBasicMaterial({ map: atlas.texture, vertexColors: true });
    this.mesh = null;
    this.itemId = null;
    this.swingT = 0;
    this.swapT = 0;
    this.bobT = 0;
    this.bobBob = { x: 0, y: 0 };
  }

  /** Drop the current hand mesh so the next one starts clean. */
  clearMesh() {
    if (!this.mesh) return;
    this.group.remove(this.mesh);
    this.mesh.geometry.dispose();
    this.mesh = null;
  }

  /** Build the mesh for a hotbar item and attach it to the camera group. */
  buildItem(item) {
    const id = item?.id;
    if (!id) return;
    const builder = new MeshBuilder(this.atlas);
    const block = BLOCK_DEFS[id];
    if (block) {
      builder.addBox(0, 0, 0, 0.56, 0.56, 0.56, block.tile, { seg: false, color: block.color });
    } else if (TOOL_DEFS[id]) {
      TOOL_DEFS[id](builder);
    } else {
      return;
    }
    const geo = builder.build();
    if (!geo) return;
    const mesh = new THREE.Mesh(geo, this.material);
    mesh.frustumCulled = false;
    mesh.renderOrder = 2;
    this.group.add(mesh);
    this.mesh = mesh;
  }

  /** Swap the held model. Always rebuilds, so a slot change is instant. */
  setItem(item) {
    const id = item?.id || null;
    this.clearMesh();
    this.itemId = id;
    if (id) this.buildItem(item);
    // Small dip so the swap reads instantly even before the next frame.
    this.swapT = SWAP_TIME;
    this.applyPose(0, 0);
  }

  swing() {
    this.swingT = SWING_TIME;
  }

  applyPose(swing, swap) {
    const bob = this.bobBob;
    this.group.position.set(
      BASE_POS.x + bob.x + swap * 0.04 - swing * 0.13,
      BASE_POS.y + bob.y - swap * 0.16 + swing * 0.11,
      BASE_POS.z - swing * 0.07,
    );
    this.group.rotation.set(
      BASE_ROT.x - swing * 0.82,
      BASE_ROT.y + swing * 0.34,
      BASE_ROT.z - swing * 0.95,
    );
  }

  update(dt, time, moving) {
    this.swingT = Math.max(0, this.swingT - dt);
    this.swapT = Math.max(0, this.swapT - dt);
    this.bobT += dt * (moving ? 10 : 2.2);

    const amount = moving ? 1 : 0.3;
    const bobX = Math.sin(this.bobT) * 0.013 * amount;
    const bobY = Math.abs(Math.cos(this.bobT)) * 0.017 * amount;
    this.bobBob = { x: bobX, y: bobY };

    // Crisp swing: snap out fast, ease back. Peaks in the first half.
    const t = this.swingT > 0 ? 1 - this.swingT / SWING_TIME : 0;
    const swing = this.swingT > 0 ? Math.sin(Math.min(1, t * 1.35) * Math.PI) : 0;
    // Slot change dip.
    const swap = this.swapT > 0 ? Math.sin((1 - this.swapT / SWAP_TIME) * Math.PI) : 0;

    this.applyPose(swing, swap);
    this.group.rotation.y = BASE_ROT.y + swing * 0.34 + Math.sin(time * 0.7) * 0.01;
  }
}
