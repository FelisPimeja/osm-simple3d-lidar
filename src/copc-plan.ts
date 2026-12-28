import proj4 from 'proj4';
import type { PluginView } from './editor-api';
export const POINT_BYTES = 96, RESERVE_BYTES = 32 * 1024 * 1024, MAX_BLOCKS = 128;
export const pointCapacity = (mib: number) => Math.min(2_000_000, Math.floor((mib * 1024 * 1024 - RESERVE_BYTES) / POINT_BYTES));
export type Bounds3 = [number, number, number, number, number, number];
export interface StreamNode { key: string; depth: number; pointCount: number; pointDataOffset: number; pointDataLength: number; corners: Float64Array }
export interface PageNode { key: string; pageOffset: number; pageLength: number; corners: Float64Array }
const circumference = 2 * Math.PI * 6371008.8;
export function projector(crs: string) {
  const convert = proj4(crs, 'EPSG:4326'), definition = new proj4.Proj(crs);
  const vertical = /(?:VERT_CS|VERTCRS|VERTICALCRS)\s*\[[\s\S]*?(?:LENGTHUNIT|UNIT)\s*\[\s*"[^"]+"\s*,\s*([\d.e+-]+)/i.exec(crs);
  const zScale = vertical ? Number(vertical[1]) : (definition as unknown as { to_meter?: number }).to_meter ?? 1;
  if (!Number.isFinite(zScale) || zScale <= 0) throw new Error('Unsupported COPC height units');
  const ll = (x: number, y: number) => convert.forward([x, y]);
  const world = (x: number, y: number, z: number) => {
    const [lng, lat] = ll(x, y);
    if (!Number.isFinite(lng) || !Number.isFinite(lat) || Math.abs(lat) > 85 || Math.abs(lng) > 180) throw new Error('COPC coordinates outside map range; check CRS');
    const s = 1 / (circumference * Math.cos(lat * Math.PI / 180));
    return [(lng + 180) / 360, (1 - Math.log(Math.tan(Math.PI / 4 + lat * Math.PI / 360)) / Math.PI) / 2, z * zScale * s, s];
  };
  return { ll, world, zScale };
}
export function nodeCorners(key: string, cube: Bounds3, bounds: Bounds3, project: ReturnType<typeof projector>): Float64Array {
  const [depth, x, y, z] = key.split('-').map(Number);
  if (![depth, x, y, z].every(Number.isSafeInteger) || depth < 0 || depth > 30 || [x, y, z].some(v => v < 0 || v >= 2 ** depth)) throw new Error('Invalid COPC hierarchy key');
  const size = (cube[3] - cube[0]) / 2 ** depth, lo = [x, y, z].map((v, i) => Math.max(bounds[i], cube[i] + v * size)), hi = [x, y, z].map((v, i) => Math.min(bounds[i + 3], cube[i] + (v + 1) * size));
  if (lo.some((v, i) => v > hi[i])) return new Float64Array();
  const out = new Float64Array(32); let index = 0;
  for (const a of [0, 1]) for (const b of [0, 1]) for (const c of [0, 1]) { out.set(project.world(a ? hi[0] : lo[0], b ? hi[1] : lo[1], c ? hi[2] : lo[2]), index); index += 4; }
  return out;
}
/** Homogeneous frustum rejection includes height and camera pitch, unlike a ground-only bbox. */
export function screenBox(corners: Float64Array, view: PluginView, offset: [number, number, number]) {
  if (!corners.length) return;
  const m = view.matrix, clip: number[][] = [];
  for (let i = 0; i < corners.length; i += 4) {
    const s = corners[i + 3], x = corners[i] + offset[0] * s, y = corners[i + 1] - offset[1] * s, z = corners[i + 2] + offset[2] * s;
    clip.push([0, 1, 2, 3].map(r => m[r] * x + m[r + 4] * y + m[r + 8] * z + m[r + 12]));
  }
  if ([0, 1, 2].some(axis => clip.every(p => p[axis] < -p[3]) || clip.every(p => p[axis] > p[3])) || clip.every(p => p[3] <= 0)) return;
  const points = clip.filter(p => p[3] > 0).map(p => [p[0] / p[3], p[1] / p[3]]);
  const xs = points.map(p => p[0]), ys = points.map(p => p[1]);
  const width = (Math.max(...xs) - Math.min(...xs)) * view.width / 2, height = (Math.max(...ys) - Math.min(...ys)) * view.height / 2;
  return { pixels: Math.max(width, height), distance: Math.hypot((Math.max(...xs) + Math.min(...xs)) / 2, (Math.max(...ys) + Math.min(...ys)) / 2) };
}
export function selectNodes(nodes: StreamNode[], view: PluginView, offset: [number, number, number], rootRatio: number, capacity: number) {
  const visible = nodes.flatMap(node => {
    const screen = screenBox(node.corners, view, offset);
    if (!screen || (node.depth > 0 && screen.pixels * rootRatio * 2 < 2)) return [];
    return [{ node, screen }];
  }).sort((a, b) => a.node.depth - b.node.depth || a.screen.distance - b.screen.distance || b.screen.pixels - a.screen.pixels || a.node.key.localeCompare(b.node.key));
  const selected: StreamNode[] = []; const chosen = new Set<string>(), known = new Map(nodes.map(n => [n.key, n])); let count = 0, limited = false;
  for (const { node } of visible) {
    if (!node.pointCount) continue;
    const [d, x, y, z] = node.key.split('-').map(Number);
    let missing = false;
    for (let depth = d - 1; depth >= 0; depth--) {
      const shift = 2 ** (d - depth), key = [depth, Math.floor(x / shift), Math.floor(y / shift), Math.floor(z / shift)].join('-');
      if (known.get(key)?.pointCount && !chosen.has(key)) { missing = true; break; }
    }
    if (missing) { limited = true; continue; }
    if (count + node.pointCount > capacity || selected.length >= MAX_BLOCKS) { limited = true; continue; }
    selected.push(node); chosen.add(node.key); count += node.pointCount;
  }
  return { selected, limited };
}
