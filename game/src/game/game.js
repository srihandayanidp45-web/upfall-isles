// STRIDECRAFT — game controller.
//
// One class owns the run: the walking fortress, the on-foot player, the nine
// slot hotbar, mining and building, relic claiming, the victory hand-in and the
// fall-from-the-world restart. Rendering and input plumbing live in engine.js
// and main.js; everything that decides what happens in the valley lives here.
//
// States
//   'title'    the orbit camera behind the menu
//   'playing'  build view (on foot) or pilot view (at the helm)
//   'victory'  Sunspire conquered, score card up
//   'fail'     the player fell out of the world
//
// Modes
//   'build'  first person on foot: mine, place, fly, walk
//   'pilot'  third person at the helm: drive the legs, leap, turn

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

// --------------------------------------------------------------- constants ---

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
// Reach: comfortable arm's length. Terrain, trunks and deck faces all resolve
// to a target from a normal standing distance.
const REACH = 7.5;

const WALK_SPEED = 5.4;
const SPRINT_SPEED = 8.6;
const FLY_SPEED = 14;
const JUMP_VELOCITY = 8.6;
const GRAVITY_LIMIT = -50;
const FALL_LIMIT = -20;

const GHOST_COLORS = {
  stone: 0xb9bfc7,
  plank: 0xc08b4e,
  glass: 0xd8f7ff,
  lantern: 0xffe7a4,
  grass: 0x62d926,
  steel: 0xa7b2ba,
};

const BLOCK_PARTICLES = {
  stone: [0x8b9098, 0xa6acb4, 0x6b7076, 0xb9bfc7],
  plank: [0xa9743c, 0x7e5227, 0xc08b4e, 0x5a3918],
  glass: [0xd8f7ff, 0x8fd9ee, 0xffffff],
  lantern: [0xffd98a, 0xf7b84b, 0x7a521a],
  grass: [0x62d926, 0x6b4423, 0x7c5229, 0x55c31f],
  steel: [0x7c878f, 0xa7b2ba, 0x5a636b, 0xc99a3b],
};

const TERRAIN_PARTICLES = {
  0: [0x62d926, 0x6b4423, 0x7c5229, 0x55c31f],
  1: [0xe3d09a, 0xd6c188, 0xcbb47a],
  2: [0xd9c187, 0xc1a86c, 0xefe0b0],
  3: [0xf3f8ff, 0xdfe9f6, 0xcfe0f2],
  4: [0x8b9098, 0xa6acb4, 0x6b7076],
  5: [0x8b8478, 0x9e9789, 0x736d63],
};

// ------------------------------------------------------------------- class ---

export class Game {
  constructor(engine, atlas, sound, particles, ui, options = {}) {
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

    // World → renderer → props → shrines → placed blocks → fortress.
    this.world = new World(options.seed ?? 1337);
    this.startPoint = { x: SPAWN.x, z: SPAWN.z };
    this.terrain = new Terrain(this.world, atlas, this.scene, this.material);
    this.worldBlocks = new WorldBlocks(this.scene, atlas);

    this.fortress = new Fortress(this.scene, atlas, this.material, this.world, {
      x: this.startPoint.x,
      z: this.startPoint.z,
      heading: 0,
      worldBlocks: this.worldBlocks,
    });
    this.fortress.setSaw(true);
    this.fortress.onFootLand = (pos) => {
      this.particles.dust(pos);
      this.sound.stomp();
    };
    this.fortress.onSmoke = (pos) => this.particles.smoke(pos);

    this.props = new Props(this.world, atlas, this.scene, this.material, this.startPoint);
    this.waystones = new Waystones(this.world, atlas, this.scene, this.material);

    // On-foot player. freePos is the feet position the camera and HUD read.
    this.freePos = new THREE.Vector3(SPAWN.x + 16, 0, SPAWN.z + 21);
    this.player = new Player(
      this.world, this.worldBlocks, this.waystones, this.props,
      this.freePos.x, this.freePos.z, this.freePos.y,
    );

    // The camera must be in the scene: the held viewmodel is parented to it.
    this.scene.add(this.camera);
    this.viewmodel = new ViewModel(this.camera, atlas);

    // Target wireframe…
    this.highlight = new THREE.LineSegments(
      new THREE.EdgesGeometry(new THREE.BoxGeometry(1, 1, 1)),
      new THREE.LineBasicMaterial({ color: 0x0b0f12, transparent: true, opacity: 0.9 }),
    );
    this.highlight.visible = false;
    this.scene.add(this.highlight);

    // …and the translucent ghost cube for placement (slots 4-9).
    this.ghost = new THREE.Mesh(
      new THREE.BoxGeometry(1, 1, 1),
      new THREE.MeshBasicMaterial({
        color: 0xffffff,
        transparent: true,
        opacity: 0.34,
        depthWrite: false,
      }),
    );
    this.ghost.visible = false;
    this.scene.add(this.ghost);

    this.raycaster = new THREE.Raycaster();
    this.pointer = new THREE.Vector2(0, 0);
    this.target = null;
    this.targetTimer = 0;

    // Camera rigs.
    this.lookYaw = 0;
    this.lookPitch = 0;
    this.freeYaw = 0;
    this.freePitch = 0;
    this.titleOrbit = 0.2;
    this.camPos = new THREE.Vector3(SPAWN.x + 8, 30, SPAWN.z + 40);
    this.camTarget = new THREE.Vector3(SPAWN.x, 20, SPAWN.z);
    this.camSnap = true;
    this.camera.rotation.order = 'YXZ';

    // Player state mirror (the Player owns the real physics values).
    this.playerVel = new THREE.Vector3();
    this.flying = false;
    this.grounded = true;
    this.sprint = false;
    this.lastSpaceDown = 0;

    // Run bookkeeping.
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
    this.fallShown = false;
    this.keys = new Set();
    this.locked = false;
    this.wrongToolTimer = 0;

    this.ui.buildHotbar(HOTBAR);
    this.setHotbar(0);
    this.snapPlayerBesideFortress();
    this.bindInput();
    this.updateCamera(1, true);
  }

  get selectedItem() {
    return HOTBAR[this.selectedHotbar];
  }

  get relics() {
    return this.waystones.collectedCount;
  }

  // ---------------------------------------------------------------- hotbar ---

  setHotbar(index) {
    const n = HOTBAR.length;
    this.selectedHotbar = ((index % n) + n) % n;
    this.ui.setHotbar(this.selectedHotbar);
    // Rebuild the held model on the same frame so keys 1-9 and the wheel swap
    // the tool or block in hand instantly.
    this.viewmodel.setItem(HOTBAR[this.selectedHotbar]);
    if (this.state === 'playing' && this.mode === 'build') {
      this.target = this.findTarget();
      this.updateHighlight(this.target);
    }
  }

  // ----------------------------------------------------------------- input ---

  bindInput() {
    const canvas = this.engine.renderer.domElement;

    this.onKeyDown = (e) => {
      const code = e.code;
      if (e.repeat) {
        this.keys.add(code);
        return;
      }

      // Restart is a deliberate, screen-only action.
      if (code === 'KeyR' && (this.state === 'victory' || this.state === 'fail')) {
        this.restartRun();
        return;
      }

      if (this.state === 'playing' && code === 'KeyR') {
        const anchored = !this.fortress.anchored;
        this.fortress.setAnchored(anchored);
        this.sound.stomp();
        this.ui.toast(anchored ? 'LEGS PLANTED — ANCHORED' : 'LEGS AWAKE — STRIDE');
      }

      if (code === 'KeyV' && this.state === 'playing' && this.mode === 'build') {
        this.toggleFly();
      }

      if (code === 'KeyF' && this.state === 'playing') {
        this.camSnap = true;
        if (this.mode === 'build') {
          this.mode = 'pilot';
          this.fortress.setAnchored(false);
          this.viewmodel.group.visible = false;
          this.highlight.visible = false;
          this.ghost.visible = false;
          this.lookYaw = 0;
          this.lookPitch = 0;
          this.ui.toast('HELM ENGAGED — W/S DRIVE · A/D TURN · [R] ANCHOR · SPACE LEAP');
        } else {
          this.mode = 'build';
          this.fortress.setAnchored(true);
          this.snapPlayerBesideFortress();
          this.ui.toast('ON FOOT — WASD · SPACE JUMP · [V] FLY · [F] HELM');
        }
        this.updateHud(true);
      }

      if (code === 'KeyH' && this.state === 'playing') {
        const showing = this.ui.toggleControls();
        this.ui.toast(showing ? 'CONTROLS VISIBLE' : 'CONTROLS HIDDEN');
      }

      if (code === 'Space' && this.state === 'playing') {
        e.preventDefault();
        if (this.mode === 'build') {
          const now = performance.now();
          // Double tap in the air toggles flight; a single tap jumps.
          if (now - this.lastSpaceDown < 300) {
            if (!this.grounded || this.player.vy > 0) this.toggleFly();
            this.lastSpaceDown = 0;
          } else {
            this.lastSpaceDown = now;
            if (!this.flying && this.grounded) {
              this.player.vy = JUMP_VELOCITY;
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
        if (n >= 0 && n < HOTBAR.length && this.state === 'playing') {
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
        this.lookPitch = THREE.MathUtils.clamp(this.lookPitch - dy * 0.0022, -1.35, 1.35);
      } else {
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
      }
      if (this.mode !== 'build') return;

      // The hand always reacts to the click, locked or not.
      if (e.button === 0) {
        this.viewmodel.swing();
        this.refreshTarget();
        if (this.locked) {
          this.mineHeld = true;
          this.mineCooldown = 0;
        }
      } else if (e.button === 2) {
        this.viewmodel.swing();
        this.refreshTarget();
        if (this.locked) this.buildQueued = true;
      }
    };

    this.onMouseUp = (e) => {
      if (e.button === 0) this.mineHeld = false;
    };

    this.onWheel = (e) => {
      if (this.state !== 'playing') return;
      e.preventDefault();
      if (this.mode === 'build') this.setHotbar(this.selectedHotbar + (e.deltaY > 0 ? 1 : -1));
    };

    this.onLockChange = () => {
      this.locked = document.pointerLockElement === canvas;
      this.ui.setCrosshair(this.locked && this.state === 'playing' && this.mode === 'build');
    };

    this.onContext = (e) => e.preventDefault();

    window.addEventListener('keydown', this.onKeyDown);
    window.addEventListener('keyup', this.onKeyUp);
    window.addEventListener('mousemove', this.onMouseMove);
    window.addEventListener('mousedown', this.onMouseDown);
    window.addEventListener('mouseup', this.onMouseUp);
    window.addEventListener('blur', () => {
      this.keys.clear();
      this.mineHeld = false;
    });
    canvas.addEventListener('wheel', this.onWheel, { passive: false });
    canvas.addEventListener('contextmenu', this.onContext);
    document.addEventListener('pointerlockchange', this.onLockChange);
  }

  // ------------------------------------------------------------------ start ---

  start(sandbox = false) {
    this.sandbox = sandbox;
    this.state = 'playing';
    this.mode = 'build';
    this.fortress.setAnchored(true);
    this.elapsed = 0;
    this.harvested = 0;
    this.resources = 40;
    this.victoryShown = false;
    this.fallShown = false;
    this.selectedHotbar = 0;
    this.setHotbar(0);
    this.snapPlayerBesideFortress();
    this.camSnap = true;
    this.viewmodel.group.visible = true;
    this.ui.showGame(sandbox);
    this.updateHud(true);
    this.ui.toast(sandbox
      ? 'SANDBOX — ON FOOT · MINE · BUILD ANYWHERE · [V] FLY · [F] HELM'
      : 'EXPEDITION — ON FOOT · MINE · BUILD ANYWHERE · [V] FLY · [F] HELM');
  }

  /** Reload into a fresh expedition (used by both restart buttons and R). */
  restartRun() {
    const base = window.location.pathname;
    window.location.href = `${base}?start=1`;
  }

  // ------------------------------------------------------------------ score ---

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
    this.highlight.visible = false;
    this.ghost.visible = false;
    this.viewmodel.group.visible = false;
    this.ui.setCrosshair(false);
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

  /** The floor fell away: black screen with a restart, no pointer lock. */
  triggerFall() {
    if (this.fallShown) return;
    this.fallShown = true;
    this.state = 'fail';
    this.mineHeld = false;
    this.keys.clear();
    this.flying = false;
    this.player.flying = false;
    this.highlight.visible = false;
    this.ghost.visible = false;
    this.viewmodel.group.visible = false;
    this.ui.setCrosshair(false);
    if (document.pointerLockElement) document.exitPointerLock();
    this.ui.showFall({
      relics: this.relics,
      relicsTotal: this.waystones.total,
      blocks: this.fortress.playerBuilt,
      elapsed: this.elapsed,
    });
  }

  playAgain() {
    this.restartRun();
  }

  // -------------------------------------------------------------- targeting ---

  findTarget() {
    if (this.mode !== 'build') return null;
    this.raycaster.setFromCamera(this.pointer, this.camera);
    this.raycaster.far = REACH;
    let best = null;
    const consider = (candidate) => {
      if (!candidate) return;
      if (candidate.distance > REACH) return;
      if (!best || candidate.distance < best.distance) best = candidate;
    };

    const f = this.fortress;

    // The hull first: it is the surface most builds land on.
    const hullHit = this.raycaster.intersectObject(f.hullCollider, false)[0];
    if (hullHit) {
      const normal = hullHit.face
        ? hullHit.face.normal.clone().applyQuaternion(f.group.quaternion)
        : new THREE.Vector3(0, 1, 0);
      consider({
        kind: 'fortress',
        distance: hullHit.distance,
        point: hullHit.point.clone(),
        normal,
        cell: f.blockCellFromHit(hullHit.point, normal, 'mine'),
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
        normal: new THREE.Vector3(0, 1, 0),
        tree,
      });
    }

    const ground = this.terrain.pick(this.raycaster, REACH);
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

  /** Target outline plus, for block slots, the ghost cube at the place cell. */
  updateHighlight(target) {
    if (!target || this.state !== 'playing' || this.mode !== 'build') {
      this.highlight.visible = false;
      this.ghost.visible = false;
      return;
    }

    let cx;
    let cy;
    let cz;
    let size;
    if (target.kind === 'fortress') {
      const v = new THREE.Vector3(
        (target.cell.x + 0.5) * BLOCK,
        (target.cell.y + 0.5) * BLOCK + 2.6,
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
      cy = Math.abs(target.normal.y) > 0.5 ? target.height - 0.5 : Math.floor(target.point.y) + 0.5;
      size = 1;
    } else if (target.kind === 'tree') {
      cx = target.point.x;
      cy = target.point.y;
      cz = target.point.z;
      size = 1.2;
    } else {
      this.highlight.visible = false;
      this.ghost.visible = false;
      return;
    }

    this.highlight.position.set(cx, cy, cz);
    this.highlight.scale.setScalar(size * 1.04);
    this.highlight.visible = true;

    const item = this.selectedItem;
    if (item && item.kind === 'block') {
      const ghostKey = ghostKeyForTarget(target);
      if (ghostKey) {
        const [gx, gy, gz] = ghostKey.split(',').map(Number);
        this.ghost.position.set(gx + 0.5, gy + 0.5, gz + 0.5);
        this.ghost.scale.setScalar(1);
        this.ghost.material.color.setHex(GHOST_COLORS[item.type] ?? 0xffffff);
        this.ghost.visible = true;
      } else {
        this.ghost.visible = false;
      }
    } else {
      this.ghost.visible = false;
    }
  }

  // ------------------------------------------------------- tool matching ---

  terrainTopTile(i, j) {
    return this.world.topTiles[this.world.index(i, j)];
  }

  /** Which tool the target demands, or null when it cannot be mined. */
  toolRequiredFor(target) {
    if (!target) return null;
    if (target.kind === 'tree') return 'AXE';
    if (target.kind === 'fortress') {
      const type = this.fortress.blockTypeAt(target.cell);
      if (!type) return null;
      if (type === 'timber' || type === 'plank' || type === 'bark') return 'AXE';
      if (type === 'grass') return 'SHOVEL';
      return 'PICKAXE';
    }
    if (target.kind === 'block') {
      if (target.block.type === 'plank') return 'AXE';
      if (target.block.type === 'grass') return 'SHOVEL';
      return 'PICKAXE';
    }
    if (target.kind === 'terrain') {
      const tile = this.terrainTopTile(target.i, target.j);
      if (tile === 0 || tile === 1) return 'SHOVEL';
      return 'PICKAXE';
    }
    return null;
  }

  toolMatches(target) {
    const required = this.toolRequiredFor(target);
    if (!required) return false;
    const item = this.selectedItem;
    if (!item || item.kind !== 'tool') return false;
    return item.label.toUpperCase() === required;
  }

  // --------------------------------------------------------------- actions ---

  mineAction() {
    const target = this.target;
    if (!target) return false;
    const f = this.fortress;

    if (target.kind === 'fortress') {
      if (!f.blockTypeAt(target.cell)) return false;
      if (f.removeBlock(target.cell)) {
        this.resources += 1;
        this.harvested += 1;
        this.particles.debris(target.point, [0x8b9098, 0xa6acb4, 0x6b7076, 0xc99a3b]);
        this.sound.mine();
        this.viewmodel.swing();
        this.updateHud(true);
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
        this.updateHud(true);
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
        this.updateHud(true);
        return true;
      }
      return false;
    }

    if (target.kind === 'terrain') {
      const tile = this.terrainTopTile(target.i, target.j);
      const dug = this.terrain.mine(target.i, target.j);
      if (dug) {
        this.resources += 1;
        this.harvested += 1;
        const p = target.point.clone();
        p.y += 0.25;
        this.particles.debris(p, TERRAIN_PARTICLES[tile] || TERRAIN_PARTICLES[0]);
        this.sound.mine();
        this.viewmodel.swing();
        if (dug === 'crust') {
          // The last layer is the crust: it opens into the flooded dark.
          this.ui.toast('THE CRUST GIVES WAY — MIND YOUR STEP');
          this.sound.sawCrack();
          this.particles.smoke(p);
          this.particles.smoke(new THREE.Vector3(p.x + 1, p.y, p.z));
          this.particles.smoke(new THREE.Vector3(p.x - 1, p.y, p.z));
        }
        this.updateHud(true);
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
        this.particles.spark(target.point);
        this.sound.place();
        this.viewmodel.swing();
        this.updateHud(true);
      } else {
        this.ui.toast('BLOCKED — TRY ANOTHER FACE');
      }
      return;
    }

    const placed = placeBlockAt(
      this.worldBlocks, target, item,
      this.player.minX, this.player.maxX,
      this.player.minY, this.player.maxY,
      this.player.minZ, this.player.maxZ,
    );
    if (placed) {
      this.resources -= 1;
      const [bx, by, bz] = placed.split(',').map(Number);
      this.particles.spark(new THREE.Vector3(bx + 0.5, by + 0.5, bz + 0.5));
      this.sound.place();
      this.viewmodel.swing();
      this.updateHud(true);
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

  // ---------------------------------------------------------------- player ---

  groundHeightAt(x, z, feetY = 0) {
    return Math.max(this.world.heightAt(x, z), this.worldBlocks.supportHeight(x, z, feetY));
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
    this.freePos.set(x, ground, z);
    const dx = f.position.x - x;
    const dy = (f.position.y + 6) - (ground + EYE_HEIGHT);
    const dz = f.position.z - z;
    this.freeYaw = Math.atan2(-dx, -dz);
    this.freePitch = Math.atan2(dy, Math.hypot(dx, dz));
  }

  toggleFly() {
    if (this.mode !== 'build' || this.state !== 'playing') return;
    this.flying = !this.flying;
    this.player.flying = this.flying;
    this.player.vy = 0;
    this.ui.toast(this.flying
      ? 'CREATIVE FLY — SPACE UP · SHIFT DOWN · [V] LAND'
      : 'ON FOOT — SPACE JUMP · [V] FLY');
  }

  /** Push the player out of the fortress footprint and nearby trunks. */
  deflectHorizontalCollisions() {
    const f = this.fortress;
    const dx = this.player.x - f.position.x;
    const dz = this.player.z - f.position.z;
    const cos = Math.cos(-f.heading);
    const sin = Math.sin(-f.heading);
    // World delta into fortress-local axes.
    const lx = dx * cos - dz * sin;
    const lz = dx * sin + dz * cos;

    const halfX = 5.6;
    const halfZ = 6.6;
    const pad = 0.45;
    if (Math.abs(lx) < halfX + pad && Math.abs(lz) < halfZ + pad) {
      // Standing under the deck is allowed only if the player is lower than it.
      const inside = Math.abs(lx) < halfX && Math.abs(lz) < halfZ;
      if (inside) {
        const pushX = halfX + pad - Math.abs(lx);
        const pushZ = halfZ + pad - Math.abs(lz);
        let nx = 0;
        let nz = 0;
        if (pushX < pushZ) nx = Math.sign(lx || 1) * pushX;
        else nz = Math.sign(lz || 1) * pushZ;
        // Back to world axes.
        const wcos = Math.cos(f.heading);
        const wsin = Math.sin(f.heading);
        this.player.x += nx * wcos - nz * wsin;
        this.player.z += nx * wsin + nz * wcos;
        this.player.computeBounds();
      }
    }

    // Trees: nudge out of trunk radii so the player never wedges inside.
    for (const tree of this.props.trees) {
      if (!tree.alive) continue;
      const tx = this.player.x - tree.x;
      const tz = this.player.z - tree.z;
      const radius = (tree.type === 'pine' ? 0.85 : 1.05) * tree.scale + 0.3;
      const d = Math.hypot(tx, tz);
      if (d > 0.0001 && d < radius) {
        const push = (radius - d) / d;
        this.player.x += tx * push;
        this.player.z += tz * push;
        this.player.computeBounds();
      }
    }
  }

  updatePlayer(dt) {
    const keys = {
      w: this.keys.has('KeyW') || this.keys.has('ArrowUp'),
      a: this.keys.has('KeyA') || this.keys.has('ArrowLeft'),
      s: this.keys.has('KeyS') || this.keys.has('ArrowDown'),
      d: this.keys.has('KeyD') || this.keys.has('ArrowRight'),
      space: this.keys.has('Space'),
      shift: this.keys.has('ShiftLeft') || this.keys.has('ShiftRight'),
    };

    this.player.flying = this.flying;
    this.sprint = keys.shift && !this.flying;

    const speed = this.flying ? FLY_SPEED : this.sprint ? SPRINT_SPEED : WALK_SPEED;
    const accel = this.flying ? 8 : this.sprint ? 16 : 14;

    this.player.applyKeys(keys, dt, speed, accel, this.freeYaw);
    this.player.update(keys, dt);

    // Live physics guards.
    if (this.player.vy < GRAVITY_LIMIT) this.player.vy = GRAVITY_LIMIT;

    this.deflectHorizontalCollisions();

    this.playerVel.set(this.player.vx, this.player.vy, this.player.vz);
    this.freePos.set(this.player.x, this.player.y, this.player.z);
    this.grounded = this.player.grounded;

    // Falling out of the world is the only way to lose.
    if (this.player.y < FALL_LIMIT) this.triggerFall();
  }

  // ---------------------------------------------------------------- camera ---

  updateCamera(dt, instant = false) {
    if (this.state === 'title') {
      this.titleOrbit += dt * 0.06;
      const f = this.fortress;
      const dist = 46;
      const height = 24;
      const a = this.titleOrbit;
      const desired = new THREE.Vector3(
        f.position.x + Math.sin(a) * dist,
        f.position.y + height,
        f.position.z + Math.cos(a) * dist,
      );
      if (instant) this.camPos.copy(desired);
      else this.camPos.lerp(desired, Math.min(1, dt * 2.2));
      this.camera.position.copy(this.camPos);
      this.camera.lookAt(f.position.x, f.position.y + 9, f.position.z);
      return;
    }

    if (this.mode === 'pilot') {
      const f = this.fortress;
      const yawP = f.heading + Math.PI + this.lookYaw;
      const dist = 27;
      const cp = Math.cos(this.lookPitch * 0.7);
      const desired = new THREE.Vector3(
        f.position.x + Math.sin(yawP) * cp * dist,
        f.position.y + 11 + Math.sin(this.lookPitch) * 16,
        f.position.z + Math.cos(yawP) * cp * dist,
      );
      const lerp = instant || this.camSnap ? 1 : Math.min(1, dt * 4.2);
      if (lerp === 1) {
        this.camPos.copy(desired);
        this.camSnap = false;
      } else {
        this.camPos.lerp(desired, lerp);
      }
      this.camera.position.copy(this.camPos);
      this.camera.lookAt(f.position.x, f.position.y + 5, f.position.z);
      return;
    }

    // Build view: true first person.
    const eye = new THREE.Vector3(
      this.player.x,
      this.player.y + EYE_HEIGHT,
      this.player.z,
    );
    this.camera.position.copy(eye);
    this.camera.rotation.set(this.freePitch, this.freeYaw, 0);
  }

  // ----------------------------------------------------------------- shots ---

  /**
   * Stage one of the four cinematic scenes for `?shot=`. Returns true when a
   * known scene was staged. main.js flips window.__shotReady afterwards.
   */
  stageShot(name) {
    if (name === 'start') {
      this.state = 'title';
      this.mode = 'build';
      this.fortress.setAnchored(true);
      this.fortress.setSaw(true);
      this.titleOrbit = 0.55;
      this.ui.hideLoading();
      return true;
    }

    if (name === 'play') {
      this.start(false);
      this.mode = 'pilot';
      this.fortress.setAnchored(false);
      this.fortress.position.set(20, 0, -20);
      this.fortress.heading = 0.3;
      this.fortress.speed = 3.5;
      this.fortress.odometer = 0.3;
      this.fortress.snapToTerrain();
      this.lookYaw = 0.35;
      this.lookPitch = -0.22;
      this.camSnap = true;
      this.camera.rotation.set(this.lookPitch, this.fortress.heading, 0);
      this.updateCamera(1, true);
      this.updateHud(true);
      return true;
    }

    if (name === 'build') {
      this.start(false);
      this.mode = 'build';
      this.fortress.setAnchored(true);
      this.fortress.position.set(6, 0, 40);
      this.fortress.heading = 0;
      this.fortress.snapToTerrain();
      this.setHotbar(3);
      // Populate a little work so the deck reads as built, not bare.
      const cells = [
        { x: 0, y: 0, z: 0, type: 'stone' },
        { x: 1, y: 0, z: 0, type: 'stone' },
        { x: 0, y: 1, z: 0, type: 'plank' },
        { x: 0, y: 0, z: 1, type: 'plank' },
        { x: -1, y: 0, z: 0, type: 'glass' },
      ];
      for (const c of cells) this.fortress.addBlock({ x: c.x, y: c.y, z: c.z }, c.type);
      this.fortress.playerBuilt = 12;
      this.snapPlayerBesideFortress();
      this.freePitch = -0.12;
      this.freeYaw = Math.PI;
      this.camSnap = true;
      this.updateCamera(1, true);
      this.target = this.findTarget();
      this.updateHighlight(this.target);
      this.updateHud(true);
      return true;
    }

    if (name === 'end') {
      this.start(false);
      this.mode = 'build';
      this.fortress.setAnchored(true);
      this.fortress.position.set(SUMMIT.x, 0, SUMMIT.z);
      this.fortress.heading = 0;
      this.fortress.snapToTerrain();
      for (const w of this.waystones.list) w.collected = true;
      this.waystones.collectedCount = this.waystones.total;
      this.triggerVictory();
      const y = this.world.heightAt(SUMMIT.x, SUMMIT.z);
      this.camera.position.set(SUMMIT.x + 30, y + 26, SUMMIT.z + 34);
      this.camera.lookAt(SUMMIT.x, y + 8, SUMMIT.z);
      this.updateHud(true);
      return true;
    }

    return false;
  }

  // ---------------------------------------------------------------- update ---

  update(dt, time) {
    const f = this.fortress;

    if (this.state === 'title') {
      f.update(dt, time, false);
      this.props.update(dt, time);
      this.waystones.update(dt, time);
      this.particles.update(dt);
      this.terrain.update(dt);
      this.updateCamera(dt);
      this.viewmodel.group.visible = false;
      this.highlight.visible = false;
      this.ghost.visible = false;
      this.engine.setShadowFocus(f.position.x, f.position.z);
      return;
    }

    if (this.state === 'victory' || this.state === 'fail') {
      // Freeze the world but keep the fortress idling for the camera.
      f.update(dt, time, false);
      this.props.update(dt, time);
      this.waystones.update(dt, time);
      this.particles.update(dt);
      this.terrain.update(dt);
      this.updateCamera(dt);
      this.engine.setShadowFocus(f.position.x, f.position.z);
      return;
    }

    this.elapsed += dt;
    if (this.wrongToolTimer > 0) this.wrongToolTimer -= dt;
    if (this.relicProximityTimer > 0) this.relicProximityTimer -= dt;

    // --- movement -------------------------------------------------------
    if (this.mode === 'build') {
      this.updatePlayer(dt);
      f.drive(dt, 0, 0);
    } else {
      const turn = (this.keys.has('KeyA') ? 1 : 0) - (this.keys.has('KeyD') ? 1 : 0);
      const throttle = (this.keys.has('KeyW') ? 1 : 0) - (this.keys.has('KeyS') ? 1 : 0);
      f.drive(dt, throttle, turn);
    }

    const fortressMoving = Math.abs(f.speed) > 0.2;

    // --- targeting ------------------------------------------------------
    if (this.mode === 'build') {
      this.targetTimer -= dt;
      if (this.targetTimer <= 0) {
        this.targetTimer = 0.1;
        this.target = this.findTarget();
      }
    } else {
      this.target = null;
    }
    this.updateHighlight(this.target);

    // --- mining / building ---------------------------------------------
    if (this.mode === 'build') {
      this.mineCooldown -= dt;
      if (this.mineHeld && this.mineCooldown <= 0) {
        if (!this.target || !this.toolMatches(this.target)) {
          if (this.target && this.selectedItem.kind === 'tool') {
            if (this.wrongToolTimer <= 0) {
              const required = this.toolRequiredFor(this.target);
              this.ui.toast(required ? `WRONG TOOL — USE THE ${required}` : 'WRONG TOOL');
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

    // --- world tick -----------------------------------------------------
    f.setSaw(this.mineHeld && this.mode === 'build');
    this.sound.sawSet(this.mineHeld && this.mode === 'build');
    f.update(dt, time, fortressMoving);
    this.props.update(dt, time);
    this.waystones.update(dt, time);
    this.particles.update(dt);
    this.terrain.update(dt);

    // --- relics ---------------------------------------------------------
    this.collectTimer -= dt;
    if (this.collectTimer <= 0) {
      this.collectTimer = 0.25;
      const got = this.waystones.tryCollect(f.position.x, f.position.z);
      if (got) {
        this.sound.relic();
        this.particles.spark(new THREE.Vector3(got.x, got.y + 7, got.z));
        this.ui.toast(`WAYSTONE RELIC CLAIMED — ${got.name.toUpperCase()} (${this.relics}/${this.waystones.total})`);
        this.updateHud(true);
      }
    }

    // On-foot hint: this relic needs the fortress brought to it.
    if (this.mode === 'build') {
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

    // --- victory --------------------------------------------------------
    if (!this.sandbox && !this.victoryShown) {
      const dist = Math.hypot(f.position.x - SUMMIT.x, f.position.z - SUMMIT.z);
      if (this.relics >= this.waystones.total && dist < 26) this.triggerVictory();
    }

    this.updateCamera(dt);
    this.updateHud();
    this.engine.setShadowFocus(f.position.x, f.position.z);

    // Held viewmodel: visible only in first person on foot.
    const walking = this.mode === 'build'
      && this.grounded
      && Math.hypot(this.playerVel.x, this.playerVel.z) > 1.2;
    const showModel = this.state === 'playing' && this.mode === 'build';
    this.viewmodel.group.visible = showModel;
    if (showModel) this.viewmodel.update(dt, time, walking);
  }
}
