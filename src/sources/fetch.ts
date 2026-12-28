export const MAX_INDEX_BYTES = 4 * 1048576;
export const MAX_TILE_BYTES = 192 * 1048576;
export function httpUrl(value: string, base?: string): string {
  const url = new URL(value, base);
  if (!['http:', 'https:'].includes(url.protocol) || url.username || url.password) throw new Error('Use an HTTP(S) URL without embedded credentials');
  return url.href;
}
/** Ordinary LAZ is a whole tile, not a byte-range/LOD source. Bound even chunked responses. */
export async function fetchBounded(url: string, maxBytes: number, signal: AbortSignal): Promise<ArrayBuffer> {
  const controller = new AbortController(), abort = () => controller.abort();
  signal.addEventListener('abort', abort, { once: true }); if (signal.aborted) abort();
  const timer = setTimeout(abort, 60_000);
  try {
    const response = await fetch(httpUrl(url), { signal: controller.signal, credentials: 'omit' });
    if (!response.ok) throw new Error(`HTTP ${response.status}: ${url}`);
    if (Number(response.headers.get('content-length')) > maxBytes) throw new Error('Tile/index exceeds its download budget');
    const reader = response.body?.getReader(); if (!reader) throw new Error('Empty response');
    const parts: Uint8Array[] = []; let size = 0;
    for (;;) { const r = await reader.read(); if (r.done) break; size += r.value.length; if (size > maxBytes) throw new Error('Tile/index exceeds its download budget'); parts.push(r.value); }
    const bytes = new Uint8Array(size); let offset = 0;
    for (const part of parts) { bytes.set(part, offset); offset += part.length; }
    return bytes.buffer;
  } finally { controller.abort(); clearTimeout(timer); signal.removeEventListener('abort', abort); }
}
