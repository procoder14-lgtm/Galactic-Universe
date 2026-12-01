import { Block } from '@galactic/shared';

/**
 * Small, budgeted A* over walkable voxel columns, for creatures that get stuck behind walls, trees
 * or terrain. A node is a standing position (x, y, z) with solid ground below and enough headroom.
 * Moves: 8 directions, step up 1, drop up to 3; no water or lava. The search stays inside a window
 * around the start and gives up after `maxNodes`, so it can never stall a frame or the server.
 */
export interface PathNode { x: number; y: number; z: number }

export interface PathWorld {
  getBlock(x: number, y: number, z: number): number;
  solidAt(x: number, y: number, z: number): boolean;
}

const DIRS: [number, number][] = [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [1, -1], [-1, 1], [-1, -1]];

function standable(w: PathWorld, x: number, y: number, z: number, height: number): boolean {
  const below = w.getBlock(x, y - 1, z);
  if (below <= 0 || below === Block.Water || below === Block.Lava || !w.solidAt(x, y - 1, z)) return false;
  for (let h = 0; h < height; h++) {
    if (w.solidAt(x, y + h, z)) return false;
    const b = w.getBlock(x, y + h, z);
    if (b === Block.Water || b === Block.Lava || b === -1) return false;
  }
  return true;
}

/** The standing height reachable from `y` in column (x, z): same level, one up, or up to three down. */
function stepTo(w: PathWorld, x: number, y: number, z: number, height: number): number | null {
  if (standable(w, x, y, z, height)) return y;
  if (standable(w, x, y + 1, z, height) && !w.solidAt(x, y + height, z)) return y + 1;
  for (let d = 1; d <= 3; d++) if (standable(w, x, y - d, z, height)) return y - d;
  return null;
}

export function findPath(
  w: PathWorld, from: PathNode, to: { x: number; z: number }, height = 2, maxNodes = 400, window = 24,
): PathNode[] | null {
  const sx = Math.floor(from.x), sz = Math.floor(from.z), sy = Math.floor(from.y);
  const tx = Math.floor(to.x), tz = Math.floor(to.z);
  const key = (x: number, y: number, z: number) => `${x},${y},${z}`;
  const h = (x: number, z: number) => Math.max(Math.abs(x - tx), Math.abs(z - tz)) + 0.41 * Math.min(Math.abs(x - tx), Math.abs(z - tz));
  const open: { x: number; y: number; z: number; g: number; f: number }[] = [{ x: sx, y: sy, z: sz, g: 0, f: h(sx, sz) }];
  const came = new Map<string, string>();
  const gScore = new Map<string, number>([[key(sx, sy, sz), 0]]);
  const nodes = new Map<string, PathNode>([[key(sx, sy, sz), { x: sx, y: sy, z: sz }]]);
  let expanded = 0;
  let best = open[0], bestH = h(sx, sz);
  while (open.length && expanded < maxNodes) {
    // Small open sets: a linear scan for the lowest f is fine and allocation-free.
    let bi = 0;
    for (let i = 1; i < open.length; i++) if (open[i].f < open[bi].f) bi = i;
    const cur = open.splice(bi, 1)[0];
    expanded++;
    const hc = h(cur.x, cur.z);
    if (hc < bestH) { bestH = hc; best = cur; }
    if (cur.x === tx && cur.z === tz) { best = cur; break; }
    for (const [dx, dz] of DIRS) {
      const nx = cur.x + dx, nz = cur.z + dz;
      if (Math.abs(nx - sx) > window || Math.abs(nz - sz) > window) continue;
      // No corner-cutting through walls on diagonals.
      if (dx && dz && (stepTo(w, cur.x + dx, cur.y, cur.z, height) === null || stepTo(w, cur.x, cur.y, cur.z + dz, height) === null)) continue;
      const ny = stepTo(w, nx, cur.y, nz, height);
      if (ny === null) continue;
      const k = key(nx, ny, nz);
      const g = cur.g + (dx && dz ? 1.41 : 1) + (ny > cur.y ? 0.5 : 0);
      if (g >= (gScore.get(k) ?? Infinity)) continue;
      gScore.set(k, g);
      came.set(k, key(cur.x, cur.y, cur.z));
      nodes.set(k, { x: nx, y: ny, z: nz });
      open.push({ x: nx, y: ny, z: nz, g, f: g + h(nx, nz) });
    }
  }
  // Walk back from the goal (or the closest point we reached).
  const path: PathNode[] = [];
  let k: string | undefined = key(best.x, best.y, best.z);
  while (k) { const n = nodes.get(k)!; path.push({ x: n.x + 0.5, y: n.y, z: n.z + 0.5 }); k = came.get(k); }
  path.reverse();
  path.shift(); // drop the start cell
  return path.length ? path : null;
}
