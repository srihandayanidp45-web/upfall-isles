// DOM overlay controller: title screen, HUD, toasts and the victory card.

const fmt = (n) => Number(n).toLocaleString('en-US');

const BLOCK_PALETTE = {
  stone: { top: '#B4BAC2', left: '#8E949C', right: '#6D737B', edge: '#51565D' },
  plank: { top: '#C08B4E', left: '#A9743C', right: '#7E5227', edge: '#5A3918' },
  glass: { top: '#E4FAFF', left: '#A9E7F7', right: '#79C8DE', edge: '#4E9DB4' },
  lantern: { top: '#FFE7A4', left: '#F7B84B', right: '#B8862A', edge: '#5C3E12' },
  grass: { top: '#7BEA4A', left: '#6B4423', right: '#4E3119', edge: '#3A2412' },
  steel: { top: '#A7B2BA', left: '#7C878F', right: '#5A636B', edge: '#3E464D' },
};

/** Crisp 32x32 pixel-style hotbar icons, drawn procedurally at runtime. */
function makeIcon(id) {
  const canvas = document.createElement('canvas');
  canvas.width = 32;
  canvas.height = 32;
  const g = canvas.getContext('2d');
  g.imageSmoothingEnabled = false;

  const palette = BLOCK_PALETTE[id];
  if (palette) {
    // Isometric voxel cube.
    g.fillStyle = palette.top;
    g.beginPath(); g.moveTo(16, 3); g.lineTo(29, 10); g.lineTo(16, 17); g.lineTo(3, 10); g.closePath(); g.fill();
    g.fillStyle = palette.left;
    g.beginPath(); g.moveTo(3, 10); g.lineTo(16, 17); g.lineTo(16, 30); g.lineTo(3, 23); g.closePath(); g.fill();
    g.fillStyle = palette.right;
    g.beginPath(); g.moveTo(29, 10); g.lineTo(16, 17); g.lineTo(16, 30); g.lineTo(29, 23); g.closePath(); g.fill();
    g.strokeStyle = palette.edge;
    g.lineWidth = 1;
    g.beginPath(); g.moveTo(16, 3); g.lineTo(29, 10); g.lineTo(29, 23); g.lineTo(16, 30); g.lineTo(3, 23); g.lineTo(3, 10); g.closePath(); g.stroke();
    g.beginPath(); g.moveTo(3, 10); g.lineTo(16, 17); g.lineTo(29, 10); g.moveTo(16, 17); g.lineTo(16, 30); g.stroke();
    // Small pixel accents.
    g.fillStyle = 'rgba(255,255,255,0.28)';
    g.fillRect(12, 8, 4, 2);
    g.fillRect(6, 14, 3, 6);
    if (id === 'glass') {
      g.fillStyle = '#FFFFFF';
      g.fillRect(19, 13, 5, 1);
      g.fillRect(12, 20, 2, 5);
    }
    if (id === 'lantern') {
      g.fillStyle = '#FFF6D2';
      g.fillRect(14, 12, 4, 2);
    }
    return canvas.toDataURL();
  }

  // Hand tools: stepped wooden handle, metal head.
  const handle = (x0, y0) => {
    for (let i = 0; i < 8; i++) {
      const x = x0 + i * 2;
      const y = y0 - i * 2;
      g.fillStyle = '#5A3918'; g.fillRect(x - 1, y - 1, 5, 5);
      g.fillStyle = '#8A5A2A'; g.fillRect(x, y, 3, 3);
    }
  };

  if (id === 'pickaxe') {
    handle(9, 28);
    g.fillStyle = '#5A636B'; g.fillRect(4, 7, 24, 5);
    g.fillStyle = '#A7B2BA'; g.fillRect(5, 8, 22, 3);
    g.fillStyle = '#5A636B'; g.fillRect(3, 11, 4, 5); g.fillRect(25, 11, 4, 5);
    g.fillStyle = '#DDE5EB'; g.fillRect(6, 8, 18, 1);
  } else if (id === 'axe') {
    handle(9, 28);
    g.fillStyle = '#5A636B';
    g.beginPath(); g.moveTo(17, 6); g.lineTo(28, 9); g.lineTo(26, 19); g.lineTo(16, 16); g.closePath(); g.fill();
    g.fillStyle = '#A7B2BA';
    g.beginPath(); g.moveTo(18, 7); g.lineTo(27, 10); g.lineTo(25, 17); g.lineTo(17, 15); g.closePath(); g.fill();
    g.fillStyle = '#E8EEF3'; g.fillRect(24, 9, 2, 7);
  } else {
    handle(9, 28);
    g.fillStyle = '#5A636B';
    g.beginPath(); g.moveTo(14, 5); g.lineTo(26, 8); g.lineTo(23, 16); g.lineTo(13, 13); g.closePath(); g.fill();
    g.fillStyle = '#A7B2BA';
    g.beginPath(); g.moveTo(15, 6); g.lineTo(25, 9); g.lineTo(22, 15); g.lineTo(14, 12); g.closePath(); g.fill();
    g.fillStyle = '#6F7A82'; g.fillRect(17, 9, 5, 3);
  }
  return canvas.toDataURL();
}


export class UI {
  constructor({ onStart, onSandbox, onKeepBuilding, onPlayAgain }) {
    this.title = document.getElementById('title');
    this.hud = document.getElementById('hud');
    this.victory = document.getElementById('victory');
    this.toastEl = document.getElementById('toast');
    this.crosshair = document.getElementById('crosshair');
    this.loading = document.getElementById('loading');
    this.hotbar = document.getElementById('hotbar');
    this.hotbarSlots = document.getElementById('hotbar-slots');
    this.slotEls = [];

    this.el = {
      relics: document.getElementById('hud-relics'),
      resources: document.getElementById('hud-resources'),
      blocks: document.getElementById('hud-blocks'),
      blocktype: document.getElementById('hud-blocktype'),
      biome: document.getElementById('hud-biome'),
      modeName: document.getElementById('hud-mode-name'),
      hint: document.getElementById('hud-hint'),
      lock: document.getElementById('hud-lock'),
      vRelicCount: document.getElementById('v-relic-count'),
      vRelics: document.getElementById('v-relics'),
      vArch: document.getElementById('v-arch'),
      vRes: document.getElementById('v-res'),
      vTime: document.getElementById('v-time'),
      vTotal: document.getElementById('v-total'),
      vRank: document.getElementById('v-rank'),
    };

    this.toastTimer = null;

    document.getElementById('btn-start').addEventListener('click', () => onStart());
    document.getElementById('btn-sandbox').addEventListener('click', () => onSandbox());
    document.getElementById('btn-keep').addEventListener('click', () => onKeepBuilding());
    document.getElementById('btn-again').addEventListener('click', () => onPlayAgain());
  }

  buildHotbar(items) {
    if (!this.hotbarSlots) return;
    this.hotbarSlots.innerHTML = '';
    this.slotEls = items.map((item, i) => {
      const slot = document.createElement('div');
      slot.className = 'hotbar-slot';
      slot.title = item.label;
      const num = document.createElement('span');
      num.className = 'hotbar-num';
      num.textContent = String(i + 1);
      const img = document.createElement('img');
      img.src = makeIcon(item.id);
      img.alt = item.label;
      img.draggable = false;
      slot.append(num, img);
      this.hotbarSlots.appendChild(slot);
      return slot;
    });
  }

  setHotbar(index) {
    this.slotEls.forEach((el, i) => el.classList.toggle('active', i === index));
  }

  hideLoading() {
    if (!this.loading) return;
    this.loading.classList.add('gone');
    setTimeout(() => this.loading.classList.add('hidden'), 700);
  }

  showGame(sandbox) {
    this.title.classList.add('hidden');
    this.hud.classList.remove('hidden');
    this.hotbar.classList.remove('hidden');
    // Hide the crosshair until pointer lock is actually acquired via
    // pointerlockchange. The Game's onLockChange handler will show it when
    // the lock is granted.
    if (this.crosshair) this.crosshair.classList.add('hidden');
    this.setCrosshair(false);
    this.controlsStrip = document.getElementById('controls-strip');
    this.hudControls = document.getElementById('hud-controls');
    if (this.controlsStrip) this.controlsStrip.classList.add('hidden');
    if (this.hudControls) this.hudControls.classList.add('hidden');
    this.showControls = false;
    this.toast(sandbox ? 'SANDBOX MODE' : 'EXPEDITION START');
  }

  hideGame() {
    this.title.classList.remove('hidden');
    this.hud.classList.add('hidden');
    this.hotbar.classList.add('hidden');
    this.crosshair.classList.add('hidden');
    this.setCrosshair(false);
    if (this.controlsStrip) this.controlsStrip.classList.remove('hidden');
    if (this.hudControls) this.hudControls.classList.add('hidden');
    this.showControls = false;
  }

  toggleControls() {
    this.showControls = !this.showControls;
    if (this.hudControls) {
      this.hudControls.classList.toggle('hidden', !this.showControls);
    }
    return this.showControls;
  }

  setCrosshair(visible) {
    if (!this.crosshair) return;
    this.crosshair.classList.toggle('hidden', !visible);
  }

  setHud(data) {
    const modeName = data.sandbox ? 'SANDBOX' : data.mode === 'pilot' ? 'PILOT' : 'ON FOOT';
    this.el.relics.textContent = `${data.relics} / ${data.relicsTotal}`;
    this.el.resources.textContent = fmt(data.resources);
    this.el.blocks.textContent = fmt(data.blocks);
    this.el.blocktype.textContent = `${String(data.selected).toUpperCase()} [1-9]`;
    this.el.biome.textContent = data.biome;
    this.el.modeName.textContent = modeName;
    const state = data.anchored ? 'ANCHORED' : 'STRIDING';
    this.el.hint.textContent = '[H] CONTROLS';
    if (this.el.lock) {
      const locked = document.pointerLockElement === document.querySelector('#stage canvas');
      this.el.lock.textContent = locked ? 'MOUSE CAPTURED · ESC TO RELEASE' : 'CLICK THE WORLD TO CAPTURE THE MOUSE';
    }
  }

  showVictory(scores) {
    this.el.vRelicCount.textContent = `(${scores.relics}/5)`;
    this.el.vRelics.textContent = `+${fmt(scores.relicsScore)}`;
    this.el.vArch.textContent = `+${fmt(scores.architecture)}`;
    this.el.vRes.textContent = `+${fmt(scores.resources)}`;
    this.el.vTime.textContent = `+${fmt(scores.timeBonus)}`;
    this.el.vTotal.textContent = fmt(scores.total);
    this.el.vRank.textContent = scores.rank;
    this.victory.classList.remove('hidden');
    this.setCrosshair(false);
  }

  hideVictory() {
    this.victory.classList.add('hidden');
    this.setCrosshair(true);
  }

  toast(message) {
    if (!this.toastEl) return;
    this.toastEl.textContent = message;
    this.toastEl.classList.remove('hidden');
    clearTimeout(this.toastTimer);
    this.toastTimer = setTimeout(() => this.toastEl.classList.add('hidden'), 2400);
  }
}
