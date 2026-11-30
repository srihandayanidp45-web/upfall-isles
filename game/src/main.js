import * as THREE from '../vendor/three.module.min.js';
import { createAtlas } from './world/textures.js';
import { createEngine } from './core/engine.js';
import { SUMMIT } from './world/worldgen.js';
import { Sound } from './fx/audio.js';
import { Particles } from './fx/particles.js';
import { Game } from './game/game.js';
import { UI } from './ui/ui.js';

const stage = document.getElementById('stage');

console.log('BOOT main-start');

try {
  const atlas = createAtlas();
  console.log('BOOT atlas-done');
  const engine = createEngine(stage, atlas);
  console.log('BOOT engine-done');
  const sound = new Sound();
  const particles = new Particles(engine.scene);

  let game = null;

  const ui = new UI({
    onStart: () => {
      sound.init();
      game.start(false);
    },
    onSandbox: () => {
      sound.init();
      game.start(true);
    },
    onKeepBuilding: () => game.keepBuilding(),
    onPlayAgain: () => game.playAgain(),
  });

  game = new Game(engine, atlas, sound, particles, ui);
  console.log('BOOT game-done');

  // Keep the sun's shadow volume around the walker and resize with the window.
  window.addEventListener('resize', () => engine.resize());

  const clock = new THREE.Clock();
  let elapsed = 0;
  let firstFrame = true;
  let shotStaged = false;

  function frame() {
    const dt = Math.min(clock.getDelta(), 0.05);
    elapsed += dt;

    engine.update(dt);
    game.update(dt, elapsed);
    engine.renderer.render(engine.scene, engine.camera);

    if (firstFrame) {
      firstFrame = false;
      ui.hideLoading();
      const params = new URLSearchParams(window.location.search);
      const shot = params.get('shot');
      const seed = params.get('seed');

      // Handle ?shot= scenes for cinematic coverage.
      if (shot && !shotStaged) {
        sound.init();
        stageShot(shot, seed, params);
        shotStaged = true;
      }

      if (params.get('start') === '1' || params.get('play') === '1') {
        game.start(params.get('play') === '1');
      }
    }

    requestAnimationFrame(frame);
  }

  requestAnimationFrame(frame);

  // Expose a tiny debug handle for the console.
  window.STRIDECRAFT = { game, engine, atlas, sound };
} catch (err) {
  console.error('BOOT FAILED:', err);
  const loading = document.getElementById('loading');
  if (loading) {
    loading.innerHTML = '<div class="loading-logo">STRIDECRAFT</div><div class="loading-text">' + escapeHtml(err.message || String(err)) + '</div>';
  }
}

// Stage a cinematic shot for ?shot=start|play|build|end&seed=N.
// Each shot positions the camera and game state, then sets window.__shotReady.
function stageShot(shot, seed, params) {
  const seedNum = seed ? parseInt(seed, 10) : 7;

  if (shot === 'start') {
    // Title screen: fortress framed against Emerald Valley, river, trees,
    // and glowing golden Waystone beam. State is already 'title' by default.
    game.state = 'title';
    game.mode = 'build';
    game.fortress.setSaw(true);
    // Position the title orbit to frame the fortress nicely.
    game.titleOrbit = 0.2;
    window.__shotReady = true;
    return;
  }

  if (shot === 'play') {
    // Dramatic low-angle 3/4 shot in Pilot Stride mode.
    game.state = 'playing';
    game.mode = 'pilot';
    game.fortress.setAnchored(false);
    // Position fortress walking across valley/canyon border.
    game.fortress.position.set(20, 0, -20);
    game.fortress.heading = 0.3;
    game.fortress.snapToTerrain();
    // Drive the fortress forward for mid-stride legs.
    game.fortress.speed = 3.5;
    game.fortress.odometer = 0.3;
    // Low-angle camera behind and below.
    game.lookYaw = 0.4;
    game.lookPitch = -0.35;
    // Position camera for low 3/4 shot.
    const f = game.fortress;
    const yawP = f.heading + game.lookYaw;
    const camDist = 28;
    const cp = Math.cos(-0.35);
    game.camPos.set(
      f.position.x + Math.sin(yawP) * cp * camDist,
      f.position.y + 4.5 + Math.sin(-0.35) * camDist,
      f.position.z + Math.cos(yawP) * cp * camDist,
    );
    game.camera.position.copy(game.camPos);
    game.camera.rotation.set(game.lookPitch, yawP, 0);
    game.camSnap = false;
    window.__shotReady = true;
    return;
  }

  if (shot === 'build') {
    // Action shot in Build View (on foot) showing the player's 3D block/tool
    // viewmodel in hand, targeting a newly placed block on the fortress deck
    // or cliffside with the wireframe highlight visible.
    game.state = 'playing';
    game.mode = 'build';
    game.fortress.setAnchored(true);
    game.selectedHotbar = 3; // Stone block (slot 4)
    game.setHotbar(3);
    game.fortress.playerBuilt = 12;
    // Place a block on the fortress deck for the highlight to target.
    const cell = { x: 2, y: 5, z: 0 };
    game.fortress.addBlock(cell, 'stone');
    // Position player beside the fortress.
    game.snapPlayerBesideFortress();
    // Aim the camera at the placed block.
    const blockPos = new THREE.Vector3(
      (cell.x + 0.5) * 1.25,
      (cell.y + 0.5) * 1.25,
      (cell.z + 0.5) * 1.25,
    );
    game.fortress.group.localToWorld(blockPos);
    const dir = blockPos.clone().sub(game.freePos.clone().add(new THREE.Vector3(0, 1.7, 0)));
    game.freeYaw = Math.atan2(-dir.x, -dir.z);
    game.freePitch = Math.atan2(dir.y, Math.hypot(dir.x, dir.z));
    game.camera.position.set(game.freePos.x, game.freePos.y + 1.7, game.freePos.z);
    game.camera.rotation.set(game.freePitch, game.freeYaw, 0);
    // Highlight the block.
    game.target = {
      kind: 'fortress',
      cell,
      point: blockPos.clone(),
      normal: new THREE.Vector3(0, 1, 0),
    };
    game.updateHighlight(game.target);
    window.__shotReady = true;
    return;
  }

  if (shot === 'end') {
    // Triumph shot at Sunspire Summit with 5/5 Waystones claimed,
    // glowing summit crystal, and the victory summary overlay.
    game.state = 'playing';
    game.mode = 'build';
    game.fortress.setAnchored(true);
    game.fortress.position.set(SUMMIT.x, 0, SUMMIT.z);
    game.fortress.snapToTerrain();
    // Claim all 5 relics.
    game.waystones.list.forEach((w) => { w.collected = true; });
    game.waystones.collectedCount = 5;
    // Trigger victory.
    game.triggerVictory();
    // Position camera to show summit crystal and victory card.
    game.camera.position.set(SUMMIT.x + 12, SUMMIT.y + 30, SUMMIT.z + 20);
    game.camera.lookAt(SUMMIT.x, SUMMIT.y + 15, SUMMIT.z);
    window.__shotReady = true;
    return;
  }
}

function escapeHtml(s) {
  return s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}
