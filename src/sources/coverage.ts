import {createProjection} from '../crs';
import {parseCopcFiles} from './copc-files';
import {parseCopcGrid} from './copc-grid';
import {fetchBounded, MAX_INDEX_BYTES} from './fetch';
/** Same centre-of-map rule as imagery; exact native footprints preserve gaps. */
export function coverageFromIndex(value: unknown): (center: [number,number]) => boolean {
  const index = (value as {version?: number})?.version === 2 ? parseCopcFiles(value) : parseCopcGrid(value);
  const projection = createProjection(index.crs).convert;
  const cells = index.version === 1 ? new Set(index.tiles.map(cell=>cell.join('/'))) : undefined;
  return center => {
    try {
      const [x,y] = projection.inverse(center);
      if (!Number.isFinite(x) || !Number.isFinite(y)) return false;
      return index.version === 1 ? cells!.has(`${Math.floor(x/index.cellSize)}/${Math.floor(y/index.cellSize)}`)
        : index.files.some(({bounds:b})=>x>=b[0]&&x<=b[3]&&y>=b[1]&&y<=b[4]);
    } catch { return false; }
  };
}
export async function sourceCoverage(url: string, signal: AbortSignal) {
  const bytes = await fetchBounded(url, MAX_INDEX_BYTES, signal);
  return coverageFromIndex(JSON.parse(new TextDecoder().decode(bytes)));
}
