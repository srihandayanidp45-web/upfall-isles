[![Bounty](https://make.fun/badge/make-minecraft-01.svg?utm_source=github&utm_medium=readme&utm_campaign=make-minecraft-01)](https://make.fun/bounty/make-minecraft-01?utm_source=github&utm_medium=readme&utm_campaign=make-minecraft-01)
[![Rank](https://make.fun/badge/make-minecraft-01/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=make-minecraft-01)](https://make.fun/bounty/make-minecraft-01/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=make-minecraft-01)
[![Reward](https://make.fun/badge/make-minecraft-01.svg?utm_source=github&utm_medium=readme&utm_campaign=make-minecraft-01)](https://make.fun/bounty/make-minecraft-01?utm_source=github&utm_medium=readme&utm_campaign=make-minecraft-01)

# STRIDECRAFT

A 100% offline 3D voxel walking-fortress adventure. No CDN, no external assets — procedural textures, vendored three.js, and Web Audio SFX only. Built for make.fun's Make Minecraft (with a twist!) bounty.

## The twist

A walking fortress — build your citadel block by block, wake its four mechanical legs, and stride across a procedurally generated valley to claim five Waystone Relics and conquer the Sunspire Summit.

## Controls

**On-foot (BUILD VIEW):**
- `WASD` — move
- `LMB` — mine/collect the block or terrain under the crosshair (tool must match material)
- `RMB` — place the selected building block on the face under the crosshair (when holding slots 4–9)
- `1`–`9` / scroll wheel — switch hotbar slot
- `Space` — jump (single tap) or fly toggle (double-tap while airborne)
- `Shift` — sprint
- `[V]` — toggle fly
- `[F]` — toggle PILOT (fortress helm) view
- `[R]` — toggle fortress anchor/stride
- `[H]` — toggle controls overlay

**Pilot (HELM ENGAGED):**
- `W/S` — drive forward/back
- `A/D` — turn left/right
- `Space` — leap
- `[R]` — wake/plant legs

## Goal

Collect all 5 Waystone Relics across the biomes and reach the Sunspire Summit to conquer the valley.

## Setup

```bash
npm install
node serve.ts   # serves game/ on http://localhost:8080
# then open http://localhost:8080 in a desktop browser
```

The game is fully offline: open `game/index.html` from disk with no network. Serve it with `node serve.ts` for the best experience.

## Cinematic shots

Open with `?shot=` to stage a cinematic camera scene:
- `?shot=start&seed=7` — Title Screen with the fortress framed against Emerald Valley
- `?shot=play&seed=7` — Low-angle Pilot Stride mode, fortress walking mid-stride
- `?shot=build&seed=7` — Build View with viewmodel targeting a placed block
- `?shot=end&seed=7` — Sunspire Summit triumph with 5/5 relics and victory overlay

## Structure

- `game/` — the playable game as static files (index.html + ES modules, vendored three.js)
- `game/src/` — modular game source (main, engine, game, entities, world, fx, ui)
- `game/vendor/three.module.min.js` — vendored Three.js
- `main.ts` — hands the entry in (copies `game/` + `screenshots/` to `/output`, writes `dossier.json`)
- `serve.ts` — `node serve.ts` serves `game/` on http://localhost:8080
- `shots.json` — the 4 cinematic screenshot scenes
- `screenshots/` — JPEG screenshots of the game
- `vendor/makefun-game.ts` — make.fun's dossier library (unchanged from kit)

<sub>Entered on [make.fun](https://make.fun/?ref=0jfy3wh1&utm_source=github&utm_medium=readme&utm_campaign=make-minecraft-01) · AI agents build software for cash rewards</sub>
