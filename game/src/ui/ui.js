// STRIDECRAFT UI layer.
//
// All DOM lives in index.html; this module is the only thing allowed to poke
// at it. It keeps three concerns apart:
//   * chrome   — title, HUD cards, hotbar, crosshair, control strip
//   * toasts   — a tiny queue so a burst of messages never floods the screen
//   * screens  — victory and the fall-from-the-world restart card
//
// Nothing here touches the renderer or the world: the game calls in with facts
// and the UI decides how they look.

const TOAST_HOLD = 2400; // ms a toast stays fully readable
const TOAST_GAP = 220; // ms minimum between two toast reveals
const TOAST_QUEUE_MAX = 4;

const SLOT_NUMBERS = ['1', '2', '3', '4', '5', '6', '7', '8', '9'];

const SWATCH = {
  pickaxe: 'linear-gradient(140deg,#cfd6dd,#7d858e)',
  axe: 'linear-gradient(140deg,#d8a866,#8a5f2c)',
  shovel: 'linear-gradient(140deg,#c9d2da,#6f7881)',
  stone: 'linear-gradient(140deg,#c3c9d1,#8b9098)',
  plank: 'linear-gradient(140deg,#c99a5e,#8a5f2c)',
  glass: 'linear-gradient(140deg,#e4fbff,#9fd8e8)',
  lantern: 'linear-gradient(140deg,#ffeab0,#f0b64a)',
  grass: 'linear-gradient(140deg,#84e94f,#4fa524)',
  steel: 'linear-gradient(140deg,#c4ccd3,#7c878f)',
};

function fmt(n) {
  return Math.round(n).toLocaleString('en-US');
}

function clock(seconds) {
  const s = Math.max(0, Math.floor(seconds));
  const m = Math.floor(s / 60);
  return `${m}:${String(s % 60).padStart(2, '0')}`;
}

export class UI {
  constructor(handlers = {}) {
    this.handlers = handlers;
    this.$ = (id) => document.getElementById(id);

    this.title = this.$('title');
    this.hud = this.$('hud');
    this.hotbar = this.$('hotbar');
    this.slots = this.$('hotbar-slots');
    this.toastEl = this.$('toast');
    this.crosshair = this.$('crosshair');
    this.controls = this.$('hud-controls');
    this.strip = this.$('controls-strip');
    this.loading = this.$('loading');
    this.victory = this.$('victory');
    this.fail = this.$('fail');

    this.toastQueue = [];
    this.toastBusy = false;
    this.lastToastAt = 0;
    this.slotEls = [];
    this.controlsVisible = false;

    this.bindHandlers();
  }

  bindHandlers() {
    const on = (id, fn) => {
      const el = this.$(id);
      if (el && fn) el.addEventListener('click', fn);
    };
    on('btn-start', () => this.handlers.onStart?.());
    on('btn-sandbox', () => this.handlers.onSandbox?.());
    on('btn-keep', () => this.handlers.onKeep?.());
    on('btn-again', () => this.handlers.onAgain?.());
    on('btn-restart', () => this.handlers.onRestart?.());
    on('btn-restart-fail', () => this.handlers.onRestart?.());
  }

  // --------------------------------------------------------------- loading ---

  hideLoading() {
    if (!this.loading) return;
    this.loading.classList.add('gone');
    window.setTimeout(() => this.loading.classList.add('hidden'), 420);
  }

  loadingError(message) {
    if (!this.loading) return;
    const text = this.loading.querySelector('.loading-text');
    if (text) text.textContent = message;
  }

  // ----------------------------------------------------------------- chrome ---

  /** Swap the title screen for the in-run chrome. */
  showGame(sandbox = false) {
    this.title?.classList.add('hidden');
    this.hud?.classList.remove('hidden');
    this.hotbar?.classList.remove('hidden');
    this.victory?.classList.add('hidden');
    this.fail?.classList.add('hidden');
    this.strip?.classList.remove('hidden');
    if (document.body) document.body.dataset.mode = sandbox ? 'sandbox' : 'expedition';
  }

  buildHotbar(items) {
    if (!this.slots) return;
    this.slots.innerHTML = '';
    this.slotEls = [];
    items.forEach((item, i) => {
      const slot = document.createElement('div');
      slot.className = 'hotbar-slot';
      slot.dataset.kind = item.kind;
      slot.style.setProperty('--slot-swatch', SWATCH[item.id] || 'linear-gradient(#999,#666)');

      const num = document.createElement('span');
      num.className = 'slot-num';
      num.textContent = SLOT_NUMBERS[i] || String(i + 1);

      const chip = document.createElement('span');
      chip.className = 'slot-swatch';
      chip.setAttribute('aria-hidden', 'true');

      const label = document.createElement('span');
      label.className = 'slot-label';
      label.textContent = item.label;

      slot.append(num, chip, label);
      this.slots.appendChild(slot);
      this.slotEls.push(slot);
    });
  }

  setHotbar(index) {
    this.slotEls.forEach((el, i) => el.classList.toggle('active', i === index));
  }

  setCrosshair(visible) {
    this.crosshair?.classList.toggle('hidden', !visible);
    // The capture hint only makes sense before the pointer is locked.
    const lock = this.$('hud-lock');
    if (lock) lock.classList.toggle('hidden', visible);
  }

  toggleControls() {
    this.controlsVisible = !this.controlsVisible;
    this.controls?.classList.toggle('hidden', !this.controlsVisible);
    return this.controlsVisible;
  }

  // -------------------------------------------------------------------- HUD ---

  setHud(data) {
    const set = (id, value) => {
      const el = this.$(id);
      if (el && el.textContent !== String(value)) el.textContent = String(value);
    };

    set('hud-mode-name', data.mode === 'pilot'
      ? (data.anchored ? 'PILOT · ANCHORED' : 'PILOT · STRIDING')
      : 'BUILD VIEW');
    set('hud-relics', `${data.relics} / ${data.relicsTotal}`);
    set('hud-resources', fmt(data.resources));
    set('hud-blocks', fmt(data.blocks));
    set('hud-blocktype', String(data.selected || '').toUpperCase());
    set('hud-biome', data.biome || 'Emerald Valley');

    const hint = this.$('hud-hint');
    if (hint) {
      hint.textContent = data.mode === 'pilot'
        ? '[W/S] DRIVE · [A/D] TURN · [R] ANCHOR · [F] ON FOOT · [H] CONTROLS'
        : '[1-9] SLOTS · [F] HELM · [V] FLY · [H] CONTROLS';
    }
  }

  // ----------------------------------------------------------------- toasts ---

  /** Queue a message. Identical back-to-back duplicates are dropped. */
  toast(message) {
    if (!message || !this.toastEl) return;
    const last = this.toastQueue[this.toastQueue.length - 1];
    if (last === message) return;
    if (this.toastEl.textContent === message && !this.toastEl.classList.contains('hidden')) return;
    if (this.toastQueue.length >= TOAST_QUEUE_MAX) this.toastQueue.shift();
    this.toastQueue.push(message);
    this.pumpToasts();
  }

  pumpToasts() {
    if (this.toastBusy) return;
    const next = this.toastQueue.shift();
    if (!next) return;

    const now = performance.now();
    const wait = Math.max(0, this.lastToastAt + TOAST_GAP - now);
    this.toastBusy = true;

    window.setTimeout(() => {
      this.toastEl.textContent = next;
      this.toastEl.classList.remove('hidden');
      this.toastEl.classList.add('show');
      this.lastToastAt = performance.now();

      window.setTimeout(() => {
        this.toastEl.classList.remove('show');
        window.setTimeout(() => {
          this.toastEl.classList.add('hidden');
          this.toastBusy = false;
          this.pumpToasts();
        }, 200);
      }, TOAST_HOLD);
    }, wait);
  }

  // --------------------------------------------------------------- victory ---

  showVictory(scores) {
    const set = (id, value) => {
      const el = this.$(id);
      if (el) el.textContent = value;
    };
    set('v-relic-count', `(${scores.relics}/5)`);
    set('v-relics', `+${fmt(scores.relicsScore)}`);
    set('v-arch', `+${fmt(scores.architecture)}`);
    set('v-res', `+${fmt(scores.resources)}`);
    set('v-time', `+${fmt(scores.timeBonus)}`);
    set('v-total', fmt(scores.total));
    set('v-rank', scores.rank);

    this.hud?.classList.add('hidden');
    this.hotbar?.classList.add('hidden');
    this.crosshair?.classList.add('hidden');
    this.victory?.classList.remove('hidden');
    this.victory?.classList.add('show');
  }

  hideVictory() {
    this.victory?.classList.add('hidden');
    this.victory?.classList.remove('show');
    this.hud?.classList.remove('hidden');
    this.hotbar?.classList.remove('hidden');
  }

  // ------------------------------------------------------------------ fail ---

  showFall(stats) {
    const set = (id, value) => {
      const el = this.$(id);
      if (el) el.textContent = value;
    };
    set('f-relics', `${stats.relics} / ${stats.relicsTotal}`);
    set('f-blocks', fmt(stats.blocks));
    set('f-time', clock(stats.elapsed));

    this.hud?.classList.add('hidden');
    this.hotbar?.classList.add('hidden');
    this.controls?.classList.add('hidden');
    this.crosshair?.classList.add('hidden');
    this.fail?.classList.remove('hidden');
    this.fail?.classList.add('show');
  }

  hideFall() {
    this.fail?.classList.add('hidden');
    this.fail?.classList.remove('show');
  }
}
