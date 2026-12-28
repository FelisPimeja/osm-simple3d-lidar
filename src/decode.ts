import { createProjection } from './crs';
import { MAX_POINTS } from './limits';

/** Inspect before allocating decompressed buffers. */
export function inspectLas(buffer: ArrayBuffer, fileBytes = buffer.byteLength, maxPoints = MAX_POINTS) {
  const view = new DataView(buffer);
  if (buffer.byteLength < 227 || new TextDecoder().decode(buffer.slice(0, 4)) !== 'LASF') throw new Error('Expected a LAS/LAZ file');
  const minor = view.getUint8(25), format = view.getUint8(104) & 63;
  if (view.getUint8(24) !== 1 || minor > 4 || format > 10) throw new Error('Supported: LAS 1.0–1.4, point formats 0–10');
  const headerSize = view.getUint16(94, true), pointOffset = view.getUint32(96, true);
  if (headerSize < 227 || pointOffset < headerSize || pointOffset > fileBytes) throw new Error('Invalid LAS header');
  let count = view.getUint32(107, true);
  if (minor >= 4) {
    if (headerSize < 375 || buffer.byteLength < 375) throw new Error('Truncated LAS 1.4 header');
    const extended = Number(view.getBigUint64(247, true));
    if (extended) count = extended;
  }
  if (!Number.isSafeInteger(count) || count < 1 || count > 100_000_000) throw new Error('Invalid or excessively large point count');
  return { count, format, skip: Math.max(1, Math.ceil(count / Math.max(1, maxPoints))) };
}

/** Project in float64, then subtract a local origin before converting to float32. */
export function projectPoints(source: ArrayLike<number>, crs: string, zScale?: number) {
  const { convert: projection, zScale: units } = createProjection(crs);
  const heightScale = zScale ?? units;
  const first = projection.forward([source[0], source[1]]);
  const mercator = (lng: number, lat: number) => {
    if (!Number.isFinite(lng) || !Number.isFinite(lat) || Math.abs(lng) > 180 || Math.abs(lat) > 85) throw new Error('Coordinates outside map range; check the selected CRS');
    return [(lng + 180) / 360, (1 - Math.log(Math.tan(Math.PI / 4 + lat * Math.PI / 360)) / Math.PI) / 2];
  };
  const [ox, oy] = mercator(first[0], first[1]);
  // Match MapLibre's mean Earth radius (not EPSG:3857's semi-major axis).
  const scale = 1 / (2 * Math.PI * 6371008.8 * Math.cos(first[1] * Math.PI / 180));
  const positions = new Float32Array(source.length);
  const z = source[2] * heightScale;
  for (let i = 0; i < source.length; i += 3) {
    const ll = projection.forward([source[i], source[i + 1]]), [x, y] = mercator(ll[0], ll[1]);
    positions[i] = (x - ox) / scale; positions[i + 1] = (oy - y) / scale; positions[i + 2] = source[i + 2] * heightScale - z;
    if (!Number.isFinite(positions[i + 2])) throw new Error('Invalid height');
  }
  return { origin: [first[0], first[1], z] as [number, number, number], positions };
}
