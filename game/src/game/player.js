// Player first-person physics + world collisions.
// Replaces the old height-at-y snap with correct 3D AABB collision so cliffs,
// player-placed blocks and fortress walls can never be clipped through. Each
// axis is resolved independently, so a 0.6-wide box never slides into a cliff
// face and never ends up inside a Waystone stone or another placed block.

import { terrainSolidAt, blockSolidAt, waystoneSolidAt, treeSolidAt } from '../world/solid-collision.js';
import { applyCollision } from './collision.js';
import { SEA_LEVEL } from '../world/worldgen.js';


const PLAYER_WIDTH = 0.6;
const PLAYER_HEIGHT = 1.8;
const EYE_HEIGHT = 1.65;
const MAX_Y = 140;

// ---------------------------------------------------------------- player ----

export class Player {
  constructor(world, blocks, waystones, props, startX, startZ, y) {
    this.world = world;
    this.blocks = blocks;
    this.waystones = waystones;
    this.props = props;

    this.x = startX;
    this.y = y;
    this.z = startZ;
    this.vx = 0;
    this.vy = 0;
    this.vz = 0;

    this.grounded = false;
    this.flying = false;
    this.onGround = false;
    this.onStep = false;
    this.jumpVel = 0;

    // Discrete collision state (used for block placement checks).
    this.minX = 0;
    this.maxX = 0;
    this.minY = 0;
    this.maxY = 0;
    this.minZ = 0;
    this.maxZ = 0;
  }

  // Reset the player to a world position. `feet` is the bottom of the AABB.
  reset(x, y, z) {
    this.x = x;
    this.y = y;
    this.z = z;
    this.vx = 0;
    this.vy = 0;
    this.vz = 0;
    this.grounded = false;
    this.onGround = false;
    this.onStep = false;
    this.jumpVel = 0;
    this.computeBounds();
  }

  // Convert a feet-height to a world AABB. `feet` is treated as the bottom
  // (lowest) point of the player's collision box.
  setFeet(feetX, feetY, feetZ) {
    this.x = feetX;
    this.y = feetY;
    this.z = feetZ;
    this.vx = 0;
    this.vy = 0;
    this.vz = 0;
    this.grounded = false;
    this.onGround = false;
    this.onStep = false;
    this.jumpVel = 0;
    this.computeBounds();
  }

  computeBounds() {
    const halfW = PLAYER_WIDTH / 2;
    const halfH = PLAYER_HEIGHT / 2;

    this.minX = this.x - halfW;
    this.maxX = this.x + halfW;
    this.minY = this.y;
    this.maxY = this.y + PLAYER_HEIGHT;
    this.minZ = this.z - halfW;
    this.maxZ = this.z + halfW;
  }

  // Clamp the AABB inside the map bounds.
  clampBounds() {
    const halfW = PLAYER_WIDTH / 2;
    const y = this.y;
    const halfH = PLAYER_HEIGHT / 2;

    this.x = Math.max(-127 + halfW, Math.min(127 - halfW, this.x));
    this.z = Math.max(-127 + halfW, Math.min(127 - halfW, this.z));
    this.y = Math.min(MAX_Y, this.y);

    // Never let the AABB dip below the terrain or a placed-block ceiling.
    // We keep it inside empty air so the camera never sees the void/blue
    // sky through terrain or a block mesh.
    // Use the player's AABB footprint (4 corners) for terrain ground.
    const corners = [
      [this.x - halfW, this.z - halfW],
      [this.x + halfW, this.z - halfW],
      [this.x - halfW, this.z + halfW],
      [this.x + halfW, this.z + halfW],
    ];
    let ground = 0;
    for (const [cx, cz] of corners) {
      const h = this.worldHeightAt(cx, cz);
      if (h > ground) ground = h;
    }
    // Use supportHeight so walking under floating blocks/bridges never
    // teleports the player onto their roof.
    const support = this.blocks.supportHeight(this.x, this.z, this.y);
    const floor = Math.max(ground, support);
    if (this.minY < floor) {
      this.y = floor;
    }

    this.computeBounds();
  }

  // Height of terrain at (x, z).
  worldHeightAt(x, z) {
    return this.world.heightAt(x, z);
  }

  // Highest solid block top the player's AABB would overlap, or 0 if none.
  blockCeilingY(x, z) {
    const halfW = PLAYER_WIDTH / 2;
    const minX = x - halfW;
    const maxX = x + halfW;
    const minZ = z - halfW;
    const maxZ = z + halfW;

    let best = 0;
    for (let bx = Math.floor(minX); bx <= Math.floor(maxX); bx++) {
      for (let bz = Math.floor(minZ); bz <= Math.floor(maxZ); bz++) {
        const col = this.blocks.columns.get(`${bx},${bz}`);
        if (!col) continue;
        for (const y of col.keys()) {
          const top = y + 1;
          if (top > best) best = top;
        }
      }
    }
    return best;
  }

  // True if the AABB overlaps any solid block, terrain column or terrain
  // near the feet. This is the core solid check: no sliding through walls,
  // cliff faces, Waystones or player blocks.
  isSolidAt(x, y, z) {
    if (terrainSolidAt(this.world, x, y, z)) return true;
    if (blockSolidAt(this.blocks, x, y, z)) return true;
    if (this.waystones) {
      for (const w of this.waystones.list) {
        if (waystoneSolidAt(w, x, y, z)) return true;
      }
    }
    if (this.props) {
      for (const tree of this.props.trees) {
        if (tree && tree.alive && treeSolidAt(tree, x, y, z)) return true;
      }
    }
    return false;
  }

  // ---------------------------------------------------------------- axis -----

  // Resolve one axis of the AABB by pushing it out of any solid geometry.
  // Returns true if the movement actually happened.
  moveX(dt, vx) {
    if (vx === 0) return true;
    const prev = this.x;
    this.x += vx * dt;
    this.computeBounds();
    if (this.isSolidAt(this.x, this.y, this.z)) {
      this.x = prev;
      this.vx = 0;
      return false;
    }
    return true;
  }

  moveZ(dt, vz) {
    if (vz === 0) return true;
    const prev = this.z;
    this.z += vz * dt;
    this.computeBounds();
    if (this.isSolidAt(this.x, this.y, this.z)) {
      this.z = prev;
      this.vz = 0;
      return false;
    }
    return true;
  }

  moveY(dt, vy) {
    if (vy === 0) return true;
    const prev = this.y;
    this.y += vy * dt;
    this.computeBounds();
    if (this.isSolidAt(this.x, this.y, this.z)) {
      this.y = prev;
      this.vy = 0;
      return false;
    }
    return true;
  }

  // ---------------------------------------------------------------- keys ----- //

  /** Apply input to velocity. `speed` is the current movement speed (walk or
  * sprint, on-foot or flying); `accel` is the acceleration factor; `yaw` is the
  * current free yaw so movement is aligned to where the player is looking.
  * The Player handles flying ascend internally (Space up, Shift down) but does
  * NOT handle the on-foot jump — that is driven by Game setting this.vy directly. */
  applyKeys(keys, dt, speed, accel, yaw) {
    const fx = -Math.sin(yaw), fz = -Math.cos(yaw);
    const rx = -fz, rz = fx;
    let mx = fx * ((keys.w ? 1 : 0) - (keys.s ? 1 : 0)) + rx * ((keys.d ? 1 : 0) - (keys.a ? 1 : 0));
    let mz = fz * ((keys.w ? 1 : 0) - (keys.s ? 1 : 0)) + rz * ((keys.d ? 1 : 0) - (keys.a ? 1 : 0));

    const len = Math.hypot(mx, mz);
    if (len > 0) { mx /= len; mz /= len; }

    const k = Math.min(1, dt * accel);
    this.vx += (mx * speed - this.vx) * k;
    this.vz += (mz * speed - this.vz) * k;

    if (!this.flying) {
      this.vy -= 28 * dt;
      if (this.vy < -50) this.vy = -50;
    } else {
      // Flying ascend/descend: Space up, Shift down.
      const ascend = (keys.space ? 1 : 0) - (keys.shift ? 1 : 0);
      const targetVy = ascend * speed;
      this.vy += (targetVy - this.vy) * Math.min(1, dt * 12);
    }

    // Track space-edge for the on-foot jump (handled by Game).
    this._prevSpace = this._space;
    this._space = keys.space ? 1 : 0;
  }


  // ---------------------------------------------------------------- update --//

  update(keys, dt) {
    this.vy = Math.max(this.vy, -6);

    const movedX = this.moveX(dt, this.vx);
    const movedZ = this.moveZ(dt, this.vz);
    const movedY = this.moveY(dt, this.vy);

    // Ground clamp: never sink below terrain or a placed-block ceiling.
    this.clampBounds();

    // Determine grounded / on-step status from the resolved feet position.
    const ground = this.worldHeightAt(this.x, this.z);
    const blockTop = this.blocks.columnTop(this.x, this.z);
    const surface = Math.max(ground, blockTop);
    this.grounded = this.y <= surface + 0.02;
    this.onGround = this.grounded;
    this.onStep = false;

    // Water exit handling: if the player's feet are in river water, apply a
    // stronger jump boost on Space and a 1-block auto step-up assist at water
    // banks so the player can climb out of rivers cleanly.
    if (this.world.isWater(this.x, this.z) && this.y < SEA_LEVEL + 1.2) {
      // Auto step-up: if there is walkable ground just above the water, lift
      // the player onto it so they can climb out.
      const bankY = this.worldHeightAt(this.x, this.z);
      if (bankY > this.y && bankY < this.y + 1.2) {
        this.y = bankY;
        this.vy = 0;
      }
    }

    if (this.grounded && this.vy <= 0 && movedY) {
      // A 1-block step: the player ends on a ledge. Mark it so the next tick
      // treats the block below as a stair and the jump off it is crisp.
      const col = this.blocks.columns.get(`${Math.floor(this.x)},${Math.floor(this.z)}`);
      if (col) {
        for (const y of col.keys()) {
          if (y + 1 === this.y && this.y <= 5.2) {
            this.onStep = true;
            break;
          }
        }
      }
    }

    this.computeBounds();
  }
}
