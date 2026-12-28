import { CopcGrid } from './copc-grid';
import { CopcStream } from '../copc-stream';
import { TileStream } from './tile-stream';
import type { SourceContext, SourceSession } from './types';
import type { TileSet } from './tiles';
export type SourceRequest = { kind: 'copc-grid'; indexUrl: string } | { kind: 'copc'; url: string } | { kind: 'tiles'; data: TileSet };
/** Add transport adapters here; the panel and editor API do not implement providers. */
export function openSource(request: SourceRequest, context: SourceContext): SourceSession {
  if(request.kind==='copc-grid')return new CopcGrid(request.indexUrl,context);
  return request.kind === 'copc'
    ? new CopcStream(request.url,context.crs,context.cloud,context.workerUrl,context.report,context.memory)
    : new TileStream(request.data,context);
}
