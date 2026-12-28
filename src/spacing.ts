/** Estimate spacing on scanned surfaces from nearest neighbours of 512 distributed points.
 * Only buckets around those queries are indexed; memory does not grow with all point buckets.
 * Coincident returns are ignored. Use displayed (possibly sampled) points, in local metres.
 */
export function estimatePointSpacing(points: Float32Array): number {
  const count = points.length / 3;
  if (count < 2) return 0.2;
  const min = [Infinity, Infinity, Infinity], max = [-Infinity, -Infinity, -Infinity];
  for (let i = 0; i < points.length; i++) { const k = i % 3; min[k] = Math.min(min[k], points[i]); max[k] = Math.max(max[k], points[i]); }
  const spans = min.map((v, k) => max[k] - v).sort((a, b) => b - a);
  const seed = Math.max(0.01, spans[1] > 0 ? Math.sqrt(spans[0] * spans[1] / count) : spans[0] / (count - 1));
  const cell = seed * 2, queries = Math.min(512, count), nearest = new Float64Array(queries).fill(Infinity);
  const indices = Array.from({ length: queries }, (_, q) => Math.floor(q * (count - 1) / (queries - 1)));
  const buckets = new Map<string, number[]>();
  const key = (x: number, y: number, z: number) => `${x},${y},${z}`;
  for (let q = 0; q < queries; q++) {
    const index = indices[q] * 3, x = Math.floor((points[index] - min[0]) / cell), y = Math.floor((points[index + 1] - min[1]) / cell), z = Math.floor((points[index + 2] - min[2]) / cell);
    for (let dx = -1; dx <= 1; dx++) for (let dy = -1; dy <= 1; dy++) for (let dz = -1; dz <= 1; dz++) {
      const k = key(x + dx, y + dy, z + dz), list = buckets.get(k);
      if (list) list.push(q); else buckets.set(k, [q]);
    }
  }
  for (let i = 0; i < count; i++) {
    const index = i * 3;
    const list = buckets.get(key(Math.floor((points[index] - min[0]) / cell), Math.floor((points[index + 1] - min[1]) / cell), Math.floor((points[index + 2] - min[2]) / cell)));
    if (!list) continue;
    for (const q of list) {
      const j = indices[q] * 3;
      const d = (points[index] - points[j]) ** 2 + (points[index + 1] - points[j + 1]) ** 2 + (points[index + 2] - points[j + 2]) ** 2;
      if (d > 1e-10 && d < nearest[q]) nearest[q] = d;
    }
  }
  const distances = Array.from(nearest).filter(Number.isFinite).sort((a, b) => a - b);
  return distances.length ? Math.sqrt(distances[Math.floor(distances.length / 2)]) : seed;
}
