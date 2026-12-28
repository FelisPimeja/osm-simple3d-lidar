import { inspectLas } from '../decode';
import { resolveCrs } from '../crs';
import type { Bounds3 } from '../copc-plan';
import { fetchBounded, httpUrl, MAX_INDEX_BYTES, MAX_TILE_BYTES } from './fetch';
export interface PointTile {
  id: string;
  bounds: Bounds3;
  bytes: number;
  read(signal: AbortSignal): Promise<ArrayBuffer>;
}
export interface TileSet { name: string; crs: string; tiles: PointTile[]; attribution?: string }
const MAX_TILES = 10000;
function bounds(value: unknown): Bounds3 {
  if (!Array.isArray(value) || value.length !== 6 || !value.every(v => typeof v === 'number' && Number.isFinite(v)) || [0,1,2].some(i => value[i] > value[i+3])) throw new Error('Tile bounds must be [minX,minY,minZ,maxX,maxY,maxZ] in the index CRS');
  return value as Bounds3;
}
function byteLength(value: unknown): number {
  if (!Number.isSafeInteger(value) || (value as number) < 1 || (value as number) > MAX_TILE_BYTES) throw new Error('Tile size must be known and at most 192 MiB');
  return value as number;
}
/** An explicit index avoids guessing a provider's undocumented paths or filename conventions. */
export function parseTileIndex(value: unknown, base: string, fallbackCrs: string): TileSet {
  const data = value as { version?: number; name?: string; crs?: string; attribution?: string; tiles?: { id: string; url: string; bounds: unknown; bytes: number }[] };
  if (!data || data.version !== 1 || !Array.isArray(data.tiles) || !data.tiles.length || data.tiles.length > MAX_TILES) throw new Error('Expected tile index version 1 with 1–10000 LAS/LAZ tiles');
  if (data.crs !== undefined && typeof data.crs !== 'string') throw new Error('Index CRS must be an identifier or a PROJ/WKT string');
  const crs = resolveCrs(typeof data.crs === 'string' ? data.crs : fallbackCrs), ids = new Set<string>();
  const tiles = data.tiles.map(tile => {
    if (!tile || typeof tile.id !== 'string' || !tile.id || tile.id.length > 160 || ids.has(tile.id) || typeof tile.url !== 'string') throw new Error('Tile IDs must be unique strings (up to 160 characters)');
    ids.add(tile.id);
    const url = httpUrl(tile.url, base), box = bounds(tile.bounds), bytes = byteLength(tile.bytes);
    return { id: tile.id, bounds: box, bytes, read: (signal: AbortSignal) => fetchBounded(url, bytes, signal) };
  });
  return { name: typeof data.name === 'string' ? data.name.slice(0,200) : 'LAS/LAZ tiles', crs, tiles, attribution: typeof data.attribution === 'string' ? data.attribution.slice(0,2000) : undefined };
}
export async function loadTileIndex(url: string, crs: string, signal: AbortSignal): Promise<TileSet> {
  url = httpUrl(url);
  return parseTileIndex(JSON.parse(new TextDecoder().decode(await fetchBounded(url, MAX_INDEX_BYTES, signal))), url, crs);
}
/** Read just headers initially: full file bytes are loaded only for selected visible tiles. */
export async function localTiles(files: File[], crs: string, signal: AbortSignal): Promise<TileSet> {
  if (!files.length || files.length > 256) throw new Error('Select 1–256 LAS/LAZ tiles');
  const tiles: PointTile[] = [];
  for (const [i, file] of files.entries()) {
    if (signal.aborted) throw new DOMException('Aborted', 'AbortError');
    const bytes = byteLength(file.size), header = await file.slice(0,375).arrayBuffer();
    inspectLas(header, bytes);
    const v = new DataView(header);
    const box = bounds([v.getFloat64(187,true),v.getFloat64(203,true),v.getFloat64(219,true),v.getFloat64(179,true),v.getFloat64(195,true),v.getFloat64(211,true)]);
    tiles.push({ id: `${i}:${file.name}`.slice(0,160), bounds: box, bytes, read: async signal => {
      if (signal.aborted) throw new DOMException('Aborted', 'AbortError');
      const buffer = await file.arrayBuffer();
      if (signal.aborted) throw new DOMException('Aborted', 'AbortError');
      return buffer;
    } });
  }
  return { name: `${files.length} LAS/LAZ tiles`, crs: resolveCrs(crs), tiles };
}
