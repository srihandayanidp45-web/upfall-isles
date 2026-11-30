import * as THREE from '../../vendor/three.module.min.js';
import { World, SUMMIT, BIOMES, SPAWN } from '../world/worldgen.js';
import { Terrain } from '../world/terrain.js';
import { Props } from '../world/props.js';
import { Waystones } from '../world/waystones.js';
import { WorldBlocks } from '../world/blocks.js';
import { Fortress, BLOCK } from '../entities/fortress.js';
import { ViewModel } from '../entities/viewmodel.js';
import { makeAtlasMaterial } from '../world/mesh-builder.js';
import { Player } from './player.js';
import { placeBlockAt, ghostKeyForTarget } from '../world/solid-collision.js';

const HOTBAR = [
  { id: 'pickaxe', kind: 'tool', label: 'Pickaxe' },
  { id: 'axe', kind: 'tool', label: 'Axe' },
  { id: 'shovel', kind: 'tool', label: 'Shovel' },
  { id: 'stone', kind: 'block', type: 'stone', label: 'Stone Brick' },
  { id: 'plank', kind: 'block', type: 'plank', label: 'Timber Planks' },
  { id: 'glass', kind: 'block', type: 'glass', label: 'Glass' },
  { id: 'lantern', kind: 'block', type: 'lantern', label: 'Warm Lantern' },
  { id: 'grass', kind: 'block', type: 'grass', label: 'Grass Turf' },
  { id: 'steel', kind: 'block', type: 'steel', label: 'Fortress Armor' },
];

const EYE_HEIGHT = 1.7;
const REACH = 6.5;

const BLOCK_PARTICLES = {
  stone: [0x8b9098, 0xa6acb4, 0x6b7076, 0xb9bfc7],
  plank: [0xa9743c, 0x7e5227, 0xc08b4e, 0x5a3918],
  glass: [0xd8f7ff, 0x8fd9ee, 0xffffff],
  lantern: [0xffd98a, 0xf7b84b, 0x7a521a],
  grass: [0x62d926, 0x6b4423, 0x7c5229, 0x55c31f],
  steel: [0x7c878f, 0xa7b2ba, 0x5a636b, 0xc99a3b],
};

export class Game {
  constructor(engine, atlas, sound, particles, ui) {
    this.engine = engine;
    this.scene = engine.scene;
    this.camera = engine.camera;
    this.atlas = atlas;
    this.sound = sound;
    this.particles = particles;
    this.ui = ui;
    this.material = makeAtlasMaterial(atlas);

    this.state = 'title';
    this.mode = 'build';
    this.sandbox = false;

    this.world = new World(1337);
    this.terrain = new Terrain(this.world, atlas, this.scene, this.material);

    const start = { x: SPAWN.x, z: SPAWN.z };
    this.startPoint = start;
    // heading = 0 points the prow north (-Z), up the valley toward Sunspire.
    this.fortress = new Fortress(this.scene, atlas, this.material, this.world, {
      x: start.x,
      z: start.z,
      heading: 0,
    });
    this.fortress.setSaw(true);
    this.fortress.onFootLand = (pos) => {
      this.particles.dust(pos);
      this.sound.stomp();
    };
    this.fortress.onSmoke = (pos) => this.particles.smoke(pos);

    this.props = new Props(this.world, atlas, this.scene, this.material, start);
    this.waystones = new Waystones(this.world, atlas, this.scene, this.material);
    this.worldBlocks = new WorldBlocks(this.scene, atlas);

    // On-foot player state: freePos is the feet position. Define it BEFORE
    // the Player constructor so the starting coordinates are available.
    this.freePos = new THREE.Vector3(start.x + 16, 0, start.z + 21);

    // True 3D AABB player physics: terrain, world-blocks, trees and waystones
    // are all solid, and each axis is resolved independently so the player can
    // never clip through a cliff face, a Waystone stone or a tree trunk.
    this.player = new Player(this.world, this.worldBlocks, this.waystones, this.props,
      this.freePos.x, this.freePos.z, this.freePos.y);

    // The camera carries the held-item viewmodel, so it must be in the scene.
    this.scene.add(this.camera);
    this.viewmodel = new ViewModel(this.camera, atlas);

    // Thin dark selection wireframe.
    this.highlight = new THREE.LineSegments(
      new THREE.EdgesGeometry(new THREE.BoxGeometry(1, 1, 1)),
      new THREE.LineBasicMaterial({ color: 0x0b0f12, transparent: true, opacity: 0.9 }),
    );
    this.highlight.visible = false;
    this.scene.add(this.highlight);

    this.raycaster = new THREE.Raycaster();
    this.pointer = new THREE.Vector2(0, 0);
    this.target = null;
    this.targetTimer = 0;

    this.lookYaw = 0;
    this.lookPitch = 0;
    this.titleOrbit = 0.2;
    this.camTarget = new THREE.Vector3(start.x, 20, start.z);
    this.camPos = new THREE.Vector3(start.x + 8, 30, start.z + 40);
    this.camSnap = true;
    this.camera.rotation.order = 'YXZ';

    this.playerVel = new THREE.Vector3();
    this.freeYaw = 0;
    this.freePitch = 0;
    this.flying = false;
    this.grounded = true;
    this.lastSpaceDown = 0;
    this.snapPlayerBesideFortress();

    this.elapsed = 0;
    this.harvested = 0;
    this.resources = 40;
    this.selectedHotbar = 0;
    this.mineHeld = false;
    this.mineCooldown = 0;
    this.buildQueued = false;
    this.collectTimer = 0;
    this.hudTimer = 0;
    this.relicProximityTimer = 0;
    this.victoryShown = false;
    this.keys = new Set();
    this.locked = false;
    this.wrongToolTimer = 0;

    this.ui.buildHotbar(HOTBAR);
    this.setHotbar(0);
    this.bindInput();
    this.updateCamera(1, true);
  }

  get selectedItem() {
    return HOTBAR[this.selectedHotbar];
  }

  setHotbar(index) {
    const n = HOTBAR.length;
    this.selectedHotbar = ((index % n) + n) % n;
    this.ui.setHotbar(this.selectedHotbar);
    this.viewmodel.setItem(HOTBAR[this.selectedHotbar]);
  }

  // ---------------------------------------------------------------- input ---
  bindInput() {
    const canvas = this.engine.renderer.domElement;

    this.onKeyDown = (e) => {
      if (e.repeat) return;
      const code = e.code;

      if (code === 'KeyR' && this.state === 'playing') {
        const anchored = !this.fortress.anchored;
        this.fortress.setAnchored(anchored);
        this.sound.stomp();
        this.ui.toast(anchored ? 'LEGS PLANTED — ANCHORED' : 'LEGS AWAKE — STRIDE');
      }

      if (code === 'KeyV' && this.state === 'playing' && this.mode === 'build') {
        this.toggleFly();
      }

      if (code === 'KeyF' && (this.state === 'playing' || this.state === 'victory')) {
        if (this.state === 'victory') return;
        this.camSnap = true;
        if (this.mode === 'build') {
          this.mode = 'pilot';
          this.fortress.setAnchored(false);
          this.viewmodel.group.visible = false;
          this.highlight.visible = false;
          this.lookYaw = 0;
          this.lookPitch = 0;
          this.ui.toast('HELM ENGAGED — W/S DRIVE · A/D TURN · [R] ANCHOR · SPACE LEAP');
        } else {
          this.mode = 'build';
          this.fortress.setAnchored(true);
          this.snapPlayerBesideFortress();
          this.ui.toast('ON FOOT — WASD · SPACE JUMP · [V] FLY · [F] HELM');
        }
      }

      if (code === 'KeyH' && this.state === 'playing') {
        const showing = this.ui.toggleControls();
        this.ui.toast(showing ? 'CONTROLS VISIBLE' : 'CONTROLS HIDDEN');
      }

      if (code === 'Space' && this.state === 'playing') {
        e.preventDefault();
        if (this.mode === 'build') {
          const now = performance.now();
          if (now - this.lastSpaceDown < 300) {
            // Only toggle fly on double-tap when already airborne, so rapid
            // jumping on steps/ledges does not accidentally activate fly mode.
            if (!this.grounded || this.player.vy > 0) {
              this.toggleFly();
            }
            this.lastSpaceDown = 0;
          } else {
            this.lastSpaceDown = now;
            if (!this.flying && this.grounded) {
              this.player.vy = 8.6;
              this.grounded = false;
            }
          }
        } else if (this.fortress.anchored) {
          this.ui.toast('PRESS [R] TO WAKE THE LEGS');
        } else if (this.fortress.leap()) {
          this.sound.thruster();
          const p = this.fortress.position.clone();
          p.y += 2;
          this.particles.spark(p);
        }
      }

      if (code.startsWith('Digit')) {
        const n = Number(code.slice(5)) - 1;
        if (n >= 0 && n < HOTBAR.length && this.state !== 'title') {
          this.setHotbar(n);
          this.ui.toast(`SELECTED: ${HOTBAR[n].label.toUpperCase()}`);
        }
      }

      this.keys.add(code);
    };
    this.onKeyUp = (e) => this.keys.delete(e.code);

    this.onMouseMove = (e) => {
      if (!this.locked) return;
      const dx = e.movementX || 0;
      const dy = e.movementY || 0;
              if (this.mode === 'pilot') {
        this.lookYaw = THREE.MathUtils.clamp(this.lookYaw - dx * 0.0022, -2.6, 2.6);
        // Mouse up looks up toward peaks and sky-beams; mouse down looks down.
        this.lookPitch = THREE.MathUtils.clamp(this.lookPitch - dy * 0.0022, -1.35, 1.35);
      } else {
        // First-person look: rotate in place, never orbit a pivot.
        this.freeYaw -= dx * 0.0024;
        this.freePitch = THREE.MathUtils.clamp(this.freePitch - dy * 0.0022, -1.45, 1.45);
      }
    };

    this.onMouseDown = (e) => {
      if (this.state !== 'playing') return;
      if (e.target !== canvas) return;
      this.sound.init();
      if (!this.locked) {
        const lockRequest = canvas.requestPointerLock?.();
        if (lockRequest && typeof lockRequest.catch === 'function') lockRequest.catch(() => {});
        return;
      }
      if (e.button === 0) {
        this.mineHeld = true;
        this.mineCooldown = 0;
        this.refreshTarget();
        this.viewmodel.swing();
      } else if (e.button === 2) {
        this.refreshTarget();
        this.viewmodel.swing();
        this.buildQueued = true;
      }
    };
    this.onMouseUp = (e) => {
      if (e.button === 0) this.mineHeld = false;
    };
    this.onWheel = (e) => {
      if (this.state !== 'playing') return;
      e.preventDefault();
      this.setHotbar(this.selectedHotbar + (e.deltaY > 0 ? 1 : -1));
    };
    this.onLockChange = () => {
      this.locked = document.pointerLockElement === canvas;
      this.ui.setCrosshair(this.locked && this.state === 'playing');
    };
    this.onContext = (e) => e.preventDefault();

    window.addEventListener('keydown', this.onKeyDown);
    window.addEventListener('keyup', this.onKeyUp);
    window.addEventListener('mousemove', this.onMouseMove);
    window.addEventListener('mousedown', this.onMouseDown);
    window.addEventListener('mouseup', this.onMouseUp);
    canvas.addEventListener('wheel', this.onWheel, { passive: false });
    canvas.addEventListener('contextmenu', this.onContext);
    document.addEventListener('pointerlockchange', this.onLockChange);
    window.addEventListener('blur', () => { this.keys.clear(); this.mineHeld = false; });
  }

  /** Called by the UI when the player launches from the title screen. */
  start(sandbox = false) {
    this.sandbox = sandbox;
    this.state = 'playing';
    this.mode = 'build';
    this.fortress.setAnchored(true);
    this.elapsed = 0;
    this.harvested = 0;
    this.resources = 40;
    this.selectedHotbar = 0;
    this.victoryShown = false;
    this.setHotbar(0);
    this.snapPlayerBesideFortress();
    this.camSnap = true;
    this.viewmodel.group.visible = true;
    this.ui.showGame(sandbox);
    // Defer crosshair visibility to onLockChange so it only appears once
    // pointer lock is actually acquired.
    this.updateHud(true);
    this.ui.toast(sandbox
      ? 'SANDBOX — ON FOOT · MINE · BUILD ANYWHERE · [V] FLY · [F] HELM'
      : 'EXPEDITION — ON FOOT · MINE · BUILD ANYWHERE · [V] FLY · [F] HELM');
  }

  // ---------------------------------------------------------------- score ---
  get relics() {
    return this.waystones.collectedCount;
  }

  computeScores() {
    const relicsScore = this.relics * 1000;
    const architecture = this.fortress.playerBuilt * 45;
    const resources = this.harvested * 12;
    const timeBonus = Math.max(0, Math.min(4800, Math.round((1200 - this.elapsed) * 4)));
    const total = relicsScore + architecture + resources + timeBonus;
    const rank = total >= 11000 ? 'S' : total >= 8500 ? 'A' : total >= 6000 ? 'B' : 'C';
    return { relicsScore, architecture, resources, timeBonus, total, rank, relics: this.relics };
  }

  triggerVictory() {
    if (this.victoryShown) return;
    this.victoryShown = true;
    this.state = 'victory';
    this.mineHeld = false;
    this.fortress.setAnchored(true);
    if (document.pointerLockElement) document.exitPointerLock();
    const scores = this.computeScores();
    this.sound.victory();
    this.ui.showVictory(scores);
  }

  keepBuilding() {
    this.state = 'playing';
    this.victoryShown = true;
    this.ui.hideVictory();
    this.ui.toast('THE CITADEL WALKS ON');
  }

  playAgain() {
    const base = window.location.pathname;
    window.location.href = `${base}?start=1`;
  }

  // ------------------------------------------------------------- targeting ---
  findTarget() {
    this.raycaster.setFromCamera(this.pointer, this.camera);
    const reach = REACH;
    let best = null;
    const consider = (candidate) => {
      if (!candidate) return;
      if (candidate.distance > reach) return;
      if (!best || candidate.distance < best.distance) best = candidate;
    };

    const f = this.fortress;
    const hullHit = this.raycaster.intersectObjects(
      [f.hullMesh, f.glowMesh].filter(Boolean),
      false,
    )[0];
    if (hullHit) {
      consider({
        kind: 'fortress',
        distance: hullHit.distance,
        point: hullHit.point.clone(),
        normal: hullHit.face.normal.clone(),
        cell: f.blockCellFromHit(hullHit.point, hullHit.face.normal, 'mine'),
      });
    }

    const block = this.worldBlocks.pick(this.raycaster);
    if (block) {
      consider({
        kind: 'block',
        distance: block.distance,
        point: block.point.clone(),
        normal: block.normal.clone(),
        block,
      });
    }

    const tree = this.props.pickTree(this.raycaster);
    if (tree) {
      consider({
        kind: 'tree',
        distance: tree.distance,
        point: tree.point.clone(),
        tree,
      });
    }

    const ground = this.terrain.pick(this.raycaster);
    if (ground) {
      consider({
        kind: 'terrain',
        distance: ground.distance,
        point: ground.point.clone(),
        normal: ground.normal.clone(),
        i: ground.i,
        j: ground.j,
        height: ground.height,
      });
    }
    return best;
  }

  refreshTarget() {
    this.target = this.findTarget();
    this.updateHighlight(this.target);
    return this.target;
  }

  updateHighlight(target) {
    if (!target || this.state !== 'playing') {
      this.highlight.visible = false;
      return;
    }
    // Show a translucent ghost preview cube at the exact placement cell when
    // a block slot (4-9) is selected.
    if (this.selectedItem && this.selectedItem.kind === 'block') {
      const ghostKey = ghostKeyForTarget(target);
      if (ghostKey) {
        const [gx, gy, gz] = ghostKey.split(',').map(Number);
        this.highlight.position.set(gx + 0.5, gy + 0.5, gz + 0.5);
        this.highlight.scale.setScalar(1.04);
        this.highlight.visible = true;
        return;
      }
    }
    let cx;
    let cy;
    let cz;
    let size;
    if (target.kind === 'fortress') {
      const v = new THREE.Vector3(
        (target.cell.x + 0.5) * BLOCK,
        (target.cell.y + 0.5) * BLOCK,
        (target.cell.z + 0.5) * BLOCK,
      );
      this.fortress.group.localToWorld(v);
      cx = v.x; cy = v.y; cz = v.z; size = BLOCK;
    } else if (target.kind === 'block') {
      cx = target.block.x + 0.5;
      cy = target.block.y + 0.5;
      cz = target.block.z + 0.5;
      size = 1;
    } else if (target.kind === 'terrain') {
      cx = Math.floor(target.point.x) + 0.5;
      cz = Math.floor(target.point.z) + 0.5;
      cy = Math.abs(target.normal.y) > 0.5
        ? target.height - 0.5
        : Math.floor(target.point.y) + 0.5;
      size = 1;
    } else {
      this.highlight.visible = false;
      return;
    }
    this.highlight.position.set(cx, cy, cz);
    this.highlight.scale.setScalar(size * 1.04);
    this.highlight.visible = true;
  }

  // -------------------------------------------------------------- actions ---
  terrainTopTile(i, j) {
    const k = this.world.index(i, j);
    return this.world.topTiles[k];
  }

  toolMatches(target) {
    if (!target) return false;
    const item = this.selectedItem;
    if (!item || item.kind !== 'tool') return false;
    if (target.kind === 'tree') return item.id === 'axe';
    if (target.kind === 'fortress') {
      const cell = target.cell;
      const type = this.fortress.blocks.get(`${cell.x},${cell.y},${cell.z}`);
      if (item.id === 'axe') return type === 'timber' || type === 'plank' || type === 'bark';
      if (item.id === 'shovel') return type === 'grass';
      return item.id === 'pickaxe';
    }
    if (target.kind === 'block') {
      if (item.id === 'pickaxe') return target.block.type === 'stone' || target.block.type === 'steel' || target.block.type === 'glass';
      if (item.id === 'axe') return target.block.type === 'plank';
      if (item.id === 'shovel') return target.block.type === 'grass';
      return false;
    }
    if (target.kind === 'terrain') {
      const tile = this.terrainTopTile(target.i, target.j);
      if (item.id === 'shovel') return tile === 0 || tile === 1;
      if (item.id === 'pickaxe') return tile === 2 || tile === 3 || tile === 4 || tile === 5;
      return false;
    }
    return false;
  }

  /** Return the tool label required to mine the given target, or null if the
  * target kind is not mineable. */
  toolRequiredFor(target) {
    if (!target) return null;
    if (target.kind === 'tree') return 'AXE';
    if (target.kind === 'fortress') {
      const cell = target.cell;
      const type = this.fortress.blocks.get(`${cell.x},${cell.y},${cell.z}`);
      if (type === 'timber' || type === 'plank' || type === 'bark') return 'AXE';
      if (type === 'grass') return 'SHOVEL';
      return 'PICKAXE';
    }
    if (target.kind === 'block') {
      if (target.block.type === 'stone' || target.block.type === 'steel' || target.block.type === 'glass') return 'PICKAXE';
      if (target.block.type === 'plank') return 'AXE';
      if (target.block.type === 'grass') return 'SHOVEL';
      return null;
    }
    if (target.kind === 'terrain') {
      const tile = this.terrainTopTile(target.i, target.j);
      if (tile === 0 || tile === 1) return 'SHOVEL';
      if (tile === 2 || tile === 3 || tile === 4 || tile === 5) return 'PICKAXE';
      return null;
    }
    return null;
  }

  mineAction() {
    const f = this.fortress;
    const target = this.target;
    if (!target) return false;

    if (target.kind === 'fortress') {
      if (f.removeBlock(target.cell)) {
        this.resources += 1;
        this.harvested += 1;
        this.particles.debris(target.point, [0x8b9098, 0xa6acb4, 0x6b7076, 0xc99a3b]);
        this.sound.mine();
        this.viewmodel.swing();
        return true;
      }
      return false;
    }

    if (target.kind === 'block') {
      const removed = this.worldBlocks.removeByKey(target.block.key);
      if (removed) {
        this.resources += 1;
        this.harvested += 1;
        this.particles.debris(target.point, BLOCK_PARTICLES[removed.type] || BLOCK_PARTICLES.stone);
        this.sound.mine();
        this.viewmodel.swing();
        return true;
      }
      return false;
    }

    if (target.kind === 'tree') {
      const info = this.props.removeTree(target.tree.tree.index);
      if (info) {
        this.resources += 5;
        this.harvested += 5;
        this.particles.debris(target.point, [0x1f5e2b, 0x2d7a3a, 0x4a3220, 0x3e8f46]);
        this.sound.sawCrack();
        this.viewmodel.swing();
        return true;
      }
      return false;
    }

    if (target.kind === 'terrain') {
      if (this.terrain.mine(target.i, target.j)) {
        this.resources += 1;
        this.harvested += 1;
        const p = target.point.clone();
        p.y += 0.3;
        this.particles.debris(p, [0x62d926, 0x6b4423, 0x7c5229, 0x55c31f]);
        this.sound.mine();
        this.viewmodel.swing();
        return true;
      }
    }
    return false;
  }

  buildAction() {
    const item = this.selectedItem;
    if (!item || item.kind !== 'block') {
      this.ui.toast('SELECT A BLOCK — SLOTS 4 TO 9');
      return;
    }
    if (this.resources < 1) {
      this.ui.toast('NOT ENOUGH MATERIALS — MINE FIRST');
      return;
    }
    const target = this.refreshTarget();
    if (!target) {
      this.ui.toast('AIM AT THE GROUND, A BLOCK OR THE FORTRESS');
      return;
    }
    if (target.kind === 'tree') {
      this.ui.toast('NOTHING TO BUILD ON THERE');
      return;
    }

    if (target.kind === 'fortress') {
      const cell = this.fortress.blockCellFromHit(target.point, target.normal, 'build');
      if (this.fortress.addBlock(cell, item.type)) {
        this.resources -= 1;
        this.updateHud(true);
        this.particles.spark(target.point);
        this.sound.place();
        this.viewmodel.swing();
      } else {
        this.ui.toast('BLOCKED — TRY ANOTHER FACE');
      }
      return;
    }

    // World placement via placeBlockAt: bounds check, player-AABB check,
    // occupancy check and worldBlocks.add in one call.
    const placed = placeBlockAt(
      this.worldBlocks, target, item,
      this.player.minX, this.player.maxX,
      this.player.minY, this.player.maxY,
      this.player.minZ, this.player.maxZ,
    );
    if (placed) {
      this.resources -= 1;
      this.updateHud(true);
      const [bx, by, bz] = placed.split(',').map(Number);
      this.particles.spark(new THREE.Vector3(bx + 0.5, by + 0.5, bz + 0.5));
      this.sound.place();
      this.viewmodel.swing();
    } else {
      this.ui.toast('NO ROOM FOR A BLOCK THERE');
    }
  }

  updateHud(force = false) {
    this.hudTimer -= force ? 999 : 0.15;
    if (this.hudTimer > 0) return;
    this.hudTimer = 0.15;
    const px = this.mode === 'build' ? this.freePos.x : this.fortress.position.x;
    const pz = this.mode === 'build' ? this.freePos.z : this.fortress.position.z;
    this.ui.setHud({
      relics: this.relics,
      relicsTotal: this.waystones.total,
      resources: this.resources,
      blocks: this.fortress.playerBuilt,
      biome: BIOMES[this.world.biomeAt(px, pz)],
      mode: this.mode,
      anchored: this.fortress.anchored,
      selected: this.selectedItem.label,
      sandbox: this.sandbox,
    });
  }

  // --------------------------------------------------------------- player ---
  groundHeightAt(x, z, feetY = 0) {
    const terrain = this.world.heightAt(x, z);
    const built = this.worldBlocks.supportHeight(x, z, feetY);
    return Math.max(terrain, built);
  }

  snapPlayerBesideFortress() {
    const f = this.fortress;
    const x = f.position.x + 16;
    const z = f.position.z + 21;
    const ground = this.groundHeightAt(x, z, this.world.heightAt(x, z) + 1);
    this.player.setFeet(x, ground, z);
    this.player.flying = false;
    this.playerVel.set(0, 0, 0);
    this.grounded = true;
    this.flying = false;
    const dx = f.position.x - x;
    const dy = (f.position.y + 6) - (ground + EYE_HEIGHT);
    const dz = f.position.z - z;
    this.freeYaw = Math.atan2(-dx, -dz);
    this.freePitch = Math.atan2(dy, Math.hypot(dx, dz));
  }

  toggleFly() {
    if (this.mode !== 'build' || this.state !== 'playing') return;
    this.flying = !this.flying;
    this.playerVel.y = 0;
    this.ui.toast(this.flying
      ? 'CREATIVE FLY — SPACE UP · SHIFT DOWN · [V] LAND'
      : 'ON FOOT — SPACE JUMP · [V] FLY');
  }

  // Cheap 2D horizontal collision: push the player out of the fortress hull
  // footprint (rotated by heading) and out of nearby tree trunks.
  deflectHorizontalCollisions() {
    if (this.flying) return;
    const px = this.freePos.x;
    const pz = this.freePos.z;

    // Fortress hull footprint: a rotated box centred on the fortress with
    // half-extents ~8.75 (X) x 11.25 (Z) in local space, plus leg reach.
    const fh = this.fortress;
    const fPos = fh.position;
    const cos = Math.cos(fh.heading);
    const sin = Math.sin(fh.heading);
    const hx = 8.75;
    const hz = 11.25;
    const dx = px - fPos.x;
    const dz = pz - fPos.z;
    const lx = dx * cos + dz * sin;
    const lz = -dx * sin + dz * cos;
    const overlapX = hx + 0.6 - Math.abs(lx);
    const overlapZ = hz + 0.6 - Math.abs(lz);
    if (overlapX > 0 && overlapZ > 0) {
      // Push the player outward along the minimum-penetration axis.
      let pushLocal;
      if (overlapX < overlapZ) {
        pushLocal = { x: Math.sign(lx) * overlapX, z: 0 };
      } else {
        pushLocal = { x: 0, z: Math.sign(lz) * overlapZ };
      }
      // Rotate the local push back to world space.
      const wx = pushLocal.x * cos - pushLocal.z * sin;
      const wz = pushLocal.x * sin + pushLocal.z * cos;
      this.freePos.x += wx;
      this.freePos.z += wz;
      // Zero out the inward component of player velocity so the player cannot
      // walk into or get stuck inside the fortress hull.
      const inwardX = -Math.sign(wx) * this.player.vx;
      const inwardZ = -Math.sign(wz) * this.player.vz;
      if (wx !== 0 && this.player.vx * wx < 0) this.player.vx = 0;
      if (wz !== 0 && this.player.vz * wz < 0) this.player.vz = 0;
    }

    // Tree trunks: circle-vs-point for trees within ~1.2u.
    if (this.props && this.props.trees) {
      for (const tree of this.props.trees) {
        if (!tree || !tree.alive) continue;
        const dx = px - tree.x;
        const dz = pz - tree.z;
        const dist = Math.hypot(dx, dz);
        const radius = (tree.type === 'pine' ? 0.525 : 0.75) * tree.scale + 0.6;
        if (dist < radius) {
          const push = radius - dist;
          const ang = Math.atan2(dz, dx);
          this.freePos.x += Math.cos(ang) * push;
          this.freePos.z += Math.sin(ang) * push;
        }
      }
    }
  }

  updatePlayer(dt) {
    // Build a normalized keys object for the Player. The Player resolves X/Z/Y
    // independently against terrain, world-blocks, trees and waystones.
    const k = {
      w: this.keys.has('KeyW'),
      s: this.keys.has('KeyS'),
      a: this.keys.has('KeyA'),
      d: this.keys.has('KeyD'),
      space: this.keys.has('Space'),
      shift: this.keys.has('ShiftLeft') || this.keys.has('ShiftRight'),
    };

    // Ground sprint uses Shift (ShiftLeft/ShiftRight) instead of Ctrl to avoid
    // the risk of Ctrl+W closing the browser tab. While flying, Shift descends.
    const sprint = this.flying
      ? false
      : this.keys.has('ShiftLeft') || this.keys.has('ShiftRight');
    const walkSpeed = this.flying ? (sprint ? 26 : 12) : (sprint ? 8.6 : 5.2);
    const accel = this.flying ? 9 : (this.grounded ? 16 : 6);

    // Feed input + physics to the Player. The Player handles flying ascend
    // internally; the on-foot jump is driven by Game setting this.player.vy.
    this.player.flying = this.flying;
    this.player.applyKeys(k, dt, walkSpeed, accel, this.freeYaw);
    this.player.update(k, dt);

    // Sync the public state the rest of the game uses.
    this.freePos.set(this.player.x, this.player.y, this.player.z);
    this.playerVel.set(this.player.vx, this.player.vy, this.player.vz);
    this.grounded = this.player.grounded;
    this.flying = this.player.flying;

    // Apply cheap horizontal deflection (fortress hull + trees) on top of the
    // voxel resolution.
    this.deflectHorizontalCollisions();

    this.freePos.x = THREE.MathUtils.clamp(this.freePos.x, -127, 127);
    this.freePos.z = THREE.MathUtils.clamp(this.freePos.z, -127, 127);
    this.freePos.y = Math.min(this.freePos.y, 140);

    // Sync the Player back so the next tick sees the clamped position.
    this.player.x = this.freePos.x;
    this.player.y = this.freePos.y;
    this.player.z = this.freePos.z;
    this.player.computeBounds();
  }

  // --------------------------------------------------------------- camera ---
  updateCamera(dt, snap = false) {
    // Build view is a true first-person on-foot camera at eye height.
    if (this.state !== 'title' && this.mode === 'build') {
      this.camera.rotation.order = 'YXZ';
      this.camera.position.set(this.freePos.x, this.freePos.y + EYE_HEIGHT, this.freePos.z);
      this.camera.rotation.set(this.freePitch, this.freeYaw, 0);
      this.camPos.copy(this.camera.position);
      this.camSnap = false;
      return;
    }

    const f = this.fortress;
    const doSnap = snap || this.camSnap;
    const lerp = 1 - Math.exp(-dt * 5.5);

    // Title fly-by orbit.
    if (this.state === 'title') {
      this.titleOrbit += dt * 0.085;
      const yaw = 0.26 + Math.sin(this.titleOrbit) * 0.16;
      const pitch = 0.27 + Math.sin(this.titleOrbit * 0.7) * 0.03;
      const dist = 40;
      const target = new THREE.Vector3(f.position.x, f.position.y + 6.6, f.position.z);
      const cp = Math.cos(pitch);
      const desired = new THREE.Vector3(
        target.x + Math.sin(yaw) * cp * dist,
        target.y + Math.sin(pitch) * dist,
        target.z + Math.cos(yaw) * cp * dist,
      );
      const groundY = this.world.heightAt(desired.x, desired.z) + 3.2;
      if (desired.y < groundY) desired.y = groundY;
      const titleLerp = doSnap ? 1 : 1 - Math.exp(-dt * 2.2);
      this.camPos.lerp(desired, titleLerp);
      this.camTarget.lerp(target, titleLerp);
      this.camera.position.copy(this.camPos);
      this.camera.lookAt(this.camTarget);
      this.camSnap = false;
      return;
    }

    // PILOT: chase position behind the helm, with an independent free-look
    // pitch so the player can tilt up at the summit and the sky-beams.
    const yawP = f.heading + this.lookYaw;
    const pitchP = this.lookPitch - 0.12;
    const posPitch = 0.22;
    const camDist = 32;
    const cp = Math.cos(posPitch);
    const desired = new THREE.Vector3(
      f.position.x + Math.sin(yawP) * cp * camDist,
      f.position.y + 8.6 + Math.sin(posPitch) * camDist,
      f.position.z + Math.cos(yawP) * cp * camDist,
    );
    const groundY = this.world.heightAt(desired.x, desired.z) + 1.5;
    if (desired.y < groundY) desired.y = groundY;

    if (doSnap) {
      this.camPos.copy(desired);
      this.camSnap = false;
    } else {
      this.camPos.lerp(desired, lerp);
    }
    this.camera.rotation.order = 'YXZ';
    this.camera.position.copy(this.camPos);
    this.camera.rotation.set(pitchP, yawP, 0);
  }

  // --------------------------------------------------------------- update ---
  update(dt, time) {
    const f = this.fortress;
    this.terrain.update(dt);

    if (this.state === 'title') {
      f.setSaw(true);
      f.update(dt, time, false);
      this.props.update(dt, time);
      this.waystones.update(dt, time);
      this.particles.update(dt);
      this.updateCamera(dt);
      this.viewmodel.group.visible = false;
      this.highlight.visible = false;
      this.engine.setShadowFocus(f.position.x, f.position.z);
      return;
    }

    this.elapsed += dt;

    // Decay throttle timers.
    if (this.wrongToolTimer > 0) this.wrongToolTimer -= dt;
    if (this.relicProximityTimer > 0) this.relicProximityTimer -= dt;

    if (this.mode === 'build' && this.state === 'playing') {
      this.updatePlayer(dt);
      f.drive(dt, 0, 0);
    } else if (this.mode === 'pilot' && this.state === 'playing') {
      const turn = (this.keys.has('KeyA') ? 1 : 0) - (this.keys.has('KeyD') ? 1 : 0);
      const throttle = (this.keys.has('KeyW') ? 1 : 0) - (this.keys.has('KeyS') ? 1 : 0);
      f.drive(dt, throttle, turn);
    } else {
      f.drive(dt, 0, 0);
    }

    const fortressMoving = Math.abs(f.speed) > 0.2;

    // Target + wireframe highlight, refreshed at a cheap fixed rate.
    if (this.state === 'playing') {
      this.targetTimer -= dt;
      if (this.targetTimer <= 0) {
        this.targetTimer = 0.1;
        this.target = this.findTarget();
        this.updateHighlight(this.target);
      }
    }

    // Holding the trigger mines; bursts place blocks.
    if (this.state === 'playing') {
      this.mineCooldown -= dt;
      if (this.mineHeld && this.mineCooldown <= 0) {
        if (!this.target || !this.toolMatches(this.target)) {
          if (this.target && this.selectedItem.kind === 'tool') {
            // Throttle the WRONG TOOL toast to at most once per second while
            // holding LMB so it does not spam every frame.
            if (this.wrongToolTimer <= 0) {
              const required = this.toolRequiredFor(this.target);
              const msg = required ? `WRONG TOOL — USE THE ${required}` : 'WRONG TOOL';
              this.ui.toast(msg);
              this.wrongToolTimer = 1;
            }
          } else if (this.selectedItem.kind === 'block') {
            this.ui.toast('RIGHT-CLICK TO PLACE — PRESS 1-3 TO MINE');
          }
          this.mineCooldown = 0.2;
        } else {
          this.mineCooldown = 0.11;
          this.mineAction();
        }
      }
      if (this.buildQueued) {
        this.buildQueued = false;
        this.buildAction();
      }
    }

    f.setSaw(true);
    this.sound.sawSet(this.mineHeld && this.state === 'playing');
    f.update(dt, time, fortressMoving);
    this.props.update(dt, time);
    this.waystones.update(dt, time);
    this.particles.update(dt);

    // Relic pickups.
    this.collectTimer -= dt;
    if (this.collectTimer <= 0 && this.state === 'playing') {
      this.collectTimer = 0.25;
      const got = this.waystones.tryCollect(f.position.x, f.position.z);
      if (got) {
        this.sound.relic();
        this.particles.spark(new THREE.Vector3(got.x, got.y + 7, got.z));
        this.ui.toast(`WAYSTONE RELIC CLAIMED — ${got.name.toUpperCase()} (${this.relics}/5)`);
        this.updateHud(true);
      }
    }

    // On-foot relic proximity hint: when standing within ~13u of an uncollected
    // waystone in build mode, remind the player to bring the fortress.
    // Throttle to once per entry (reset when leaving the radius) or at most
    // once every 5 seconds.
    if (this.mode === 'build' && this.state === 'playing') {
      let near = false;
      for (const w of this.waystones.list) {
        if (w.collected) continue;
        if (Math.hypot(this.freePos.x - w.x, this.freePos.z - w.z) < 13) {
          near = true;
          break;
        }
      }
      if (near) {
        if (this.relicProximityTimer <= 0) {
          this.ui.toast('BRING THE FORTRESS HERE TO CLAIM THE RELIC');
          this.relicProximityTimer = 5;
        }
      } else {
        this.relicProximityTimer = 0;
      }
    }

    // Victory: five relics and the summit reached.
    if (this.state === 'playing' && !this.sandbox && !this.victoryShown) {
      const dist = Math.hypot(f.position.x - SUMMIT.x, f.position.z - SUMMIT.z);
      if (this.relics >= 5 && dist < 26) this.triggerVictory();
    }

    this.updateCamera(dt);
    this.updateHud();
    this.engine.setShadowFocus(f.position.x, f.position.z);

    const walking = this.mode === 'build'
      && this.grounded
      && Math.hypot(this.playerVel.x, this.playerVel.z) > 1.2;
    const showModel = this.state === 'playing' && this.mode === 'build';
    this.viewmodel.group.visible = showModel;
    if (showModel) this.viewmodel.update(dt, time, walking);
  }
}
