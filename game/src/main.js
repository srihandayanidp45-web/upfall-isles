// STRIDECRAFT boot script.
//
// Wires the engine, the procedural atlas and the game together, then runs the
// frame loop. It also owns the URL contract used by the screenshot harness:
//
//   ?shot=start|play|build|end   stage one cinematic scene and hold it
//   ?seed=7                      choose the valley seed
//   ?start=1                     skip the title screen and drop straight in
//
// Every staged shot sets window.__shotReady = true once the scene has rendered
// two frames, so an external capture step never races the first paint.

import { createEngine } from './core/engine.js';
import { createAtlas } from './world/textures.js';
import { Sound } from './fx/audio.js';
import { Particles } from './fx/particles.js';
import { UI } from './ui/ui.js';
import { Game } from './game/game.js';

const params = new URLSearchParams(window.location.search);
const shotName = params.get('shot');
const seedParam = Number(params.get('seed'));
const autoStart = params.get('start') === '1';

const stage = document.getElementById('stage');
const loading = document.getElementById('loading');

let game = null;
let sound = null;
let frameCount = 0;
let shotStaged = false;
let lastTime = performance.now();

function fatal(message, error) {
  console.error('[strided]', message, error);
  const ui = new UI({});
  ui.loadingError(message);
  if (loading) loading.classList.remove('gone');
}

function boot() {
  if (!stage) {
    fatal('The stage element is missing.');
    return;
  }

  // Procedural textures: no network, no image files, no CDN.
  const atlas = createAtlas();
  const engine = createEngine(stage, atlas);

  sound = new Sound();
  const particles = new Particles(engine.scene);

  const ui = new UI({
    onStart: () => {
      sound.init();
      game.start(false);
    },
    onSandbox: () => {
      sound.init();
      game.start(true);
    },
    onKeep: () => game.keepBuilding(),
    onAgain: () => game.playAgain(),
    onRestart: () => game.restartRun(),
  });

  game = new Game(engine, atlas, sound, particles, ui, {
    seed: Number.isFinite(seedParam) && seedParam > 0 ? seedParam : 1337,
  });

  // Handy for debugging from the console; harmless in production.
  window.__game = game;

  // The audio context can only start after a gesture.
  const warmAudio = () => {
    sound.init();
    window.removeEventListener('pointerdown', warmAudio);
    window.removeEventListener('keydown', warmAudio);
  };
  window.addEventListener('pointerdown', warmAudio);
  window.addEventListener('keydown', warmAudio);

  window.addEventListener('resize', () => engine.resize());
  engine.resize();

  if (autoStart) {
    game.start(false);
    ui.hideLoading();
  }

  let last = performance.now();
  const loop = (now) => {
    requestAnimationFrame(loop);
    // Clamp the step so a tab regaining focus never launches the player.
    const dt = Math.min(0.05, Math.max(0.0001, (now - last) / 1000));
    last = now;

    game.update(dt, now / 1000);
    engine.update(dt);
    engine.renderer.render(engine.scene, engine.camera);

    frameCount++;
    if (frameCount === 2) ui.hideLoading();

    if (shotName && !shotStaged && frameCount >= 3) {
      shotStaged = true;
      try {
        const staged = game.stageShot(shotName);
        if (!staged) console.warn('[strided] unknown shot:', shotName);
      } catch (error) {
        console.error('[strided] shot staging failed', error);
      }
      // Two frames after staging: textures uploaded, matrices settled.
      requestAnimationFrame(() => {
        requestAnimationFrame(() => {
          window.__shotReady = true;
        });
      });
    }
  };

  requestAnimationFrame(loop);

  // Recover from a lost GL context instead of leaving a frozen canvas.
  engine.renderer.domElement.addEventListener('webglcontextlost', (e) => {
    e.preventDefault();
    fatal('The graphics context was lost. Reload to continue.');
  });
}

try {
  boot();
} catch (error) {
  fatal('STRIDECRAFT failed to start. Reload the page.', error);
}

window.addEventListener('error', (event) => {
  if (event?.message) fatal(`Runtime error: ${event.message}`, event.error);
});

// Expose the timestamp so a harness can tell whether the loop is alive.
setInterval(() => {
  window.__frames = frameCount;
  window.__lastFrameAt = lastTime;
}, 1000);

// Keep lastTime honest even if the tab is throttled.
document.addEventListener('visibilitychange', () => {
  if (!document.hidden) lastTime = performance.now();
});
