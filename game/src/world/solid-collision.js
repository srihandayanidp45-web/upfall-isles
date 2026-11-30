// Solid 3D voxel collision for STRIDECRAFT's first-person on-foot mode.
// Terrain voxels, player-placed world blocks, tree trunks, and Waystone
// pedestals are all treated as solid so the player's AABB can never clip
// through a cliff face, a Waystone stone, or a tree trunk.

const HALF_W = 0.3;

// ---------- terrain -----------------------------------------------------

export function terrainSolidAt(world, x, y, z) {
  const minX = x - HALF_W;
  const maxX = x + HALF_W;
  const minZ = z - HALF_W;
  const maxZ = z + HALF_W;
  const minY = y;
  const maxY = y + 1.8;

  const gx = Math.floor(minX);
  const ex = Math.floor(maxX);
  const gz = Math.floor(minZ);
  const ez = Math.floor(maxZ);

  for (let bx = gx; bx <= ex; bx++) {
    for (let bz = gz; bz <= ez; bz++) {
      const h = world.heightAt(bx, bz);
      if (h <= 0) continue;
      if (minY < h && maxY > 0) {
        if (minX < bx + 1 && maxX > bx && minZ < bz + 1 && maxZ > bz) {
          return true;
        }
      }
    }
  }
  return false;
}

// ---------- player-placed blocks ---------------------------------------

export function blockSolidAt(worldBlocks, x, y, z) {
  const minX = x - HALF_W;
  const maxX = x + HALF_W;
  const minZ = z - HALF_W;
  const maxZ = z + HALF_W;
  const minY = y;
  const maxY = y + 1.8;

  const cols = worldBlocks.columns;
  for (let bx = Math.floor(minX); bx <= Math.floor(maxX); bx++) {
    for (let bz = Math.floor(minZ); bz <= Math.floor(maxZ); bz++) {
      const col = cols.get(`${bx},${bz}`);
      if (!col) continue;
      for (const by of col.keys()) {
        if (minY < by + 1 && maxY > by) {
          if (minX < bx + 1 && maxX > bx && minZ < bz + 1 && maxZ > bz) {
            return true;
          }
        }
      }
    }
  }
  return false;
}

// ---------- tree trunks -----------------------------------------------

export function treeSolidAt(tree, x, y, z) {
  const minX = x - HALF_W;
  const maxX = x + HALF_W;
  const minZ = z - HALF_W;
  const maxZ = z + HALF_W;
  const minY = y;
  const maxY = y + 1.8;

  const halfW = tree.type === 'pine' ? 0.525 * tree.scale : 0.75 * tree.scale;
  const trunkBottom = tree.y;
  const trunkTop = tree.y + (tree.type === 'pine' ? 11.2 : 5.6) * tree.scale;

  if (maxY <= trunkBottom || minY >= trunkTop) return false;
  if (minX >= tree.x + halfW || maxX <= tree.x - halfW) return false;
  if (minZ >= tree.z + halfW || maxZ <= tree.z - halfW) return false;
  return true;
}

// ---------- waystone pedestals ----------------------------------------

export function waystoneSolidAt(waystone, x, y, z) {
  const minX = x - HALF_W;
  const maxX = x + HALF_W;
  const minZ = z - HALF_W;
  const maxZ = z + HALF_W;
  const minY = y;
  const maxY = y + 1.8;

  const halfW = 5.2;
  const baseY = waystone.y;
  const topY = waystone.y + 13;

  if (maxY <= baseY || minY >= topY) return false;
  if (minX >= waystone.x + halfW || maxX <= waystone.x - halfW) return false;
  if (minZ >= waystone.z + halfW || maxZ <= waystone.z - halfW) return false;
  return true;
}

// ---------- placement -------------------------------------------------

export function placeBlockAt(worldBlocks, target, item, playerMinX, playerMaxX, playerMinY, playerMaxY, playerMinZ, playerMaxZ) {
  if (!target || !item || item.kind !== 'block') return null;

  const p = target.point;
  const n = target.normal;
  const bx = Math.floor(p.x + n.x * 0.5);
  const by = Math.floor(p.y + n.y * 0.5);
  const bz = Math.floor(p.z + n.z * 0.5);

  if (by < 0 || by > 96) return null;
  if (Math.abs(bx) > 127 || Math.abs(bz) > 127) return null;

  // Never place inside the player's own bounding box.
  if (bx + 1 > playerMinX && bx < playerMaxX && by + 1 > playerMinY && by < playerMaxY && bz + 1 > playerMinZ && bz < playerMaxZ) return null;

  if (worldBlocks.has(bx, by, bz)) return null;

  return worldBlocks.add(bx, by, bz, item.type) ? `${bx},${by},${bz}` : null;
}

export function ghostKeyForTarget(target) {
  if (!target) return null;
  const p = target.point;
  const n = target.normal;
  return `${Math.floor(p.x + n.x * 0.5)},${Math.floor(p.y + n.y * 0.5)},${Math.floor(p.z + n.z * 0.5)}`;
}
