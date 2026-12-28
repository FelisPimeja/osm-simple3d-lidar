/** Strict bounded Range reads. Never fall back to downloading an entire remote cloud. */
export const MAX_RANGE_BYTES = 8 * 1024 * 1024;
export async function readRange(url: string, begin: number, end: number, signal?: AbortSignal): Promise<Uint8Array> {
  const parsed = new URL(url);
  if (!['https:', 'http:'].includes(parsed.protocol) || parsed.username || parsed.password) throw new Error('Use an HTTP(S) COPC URL without embedded credentials');
  if (!Number.isSafeInteger(begin) || !Number.isSafeInteger(end) || begin < 0 || end <= begin || end - begin > MAX_RANGE_BYTES) throw new Error('COPC range exceeds the 8 MiB request limit');
  const controller = new AbortController(), abort = () => controller.abort();
  signal?.addEventListener('abort', abort, { once: true }); if (signal?.aborted) controller.abort();
  const timer = setTimeout(abort, 30_000);
  try {
    const response = await fetch(url, { headers: { Range: `bytes=${begin}-${end - 1}` }, signal: controller.signal, credentials: 'omit' });
    if (response.status !== 206) { controller.abort(); throw new Error(`COPC requires HTTP Range and CORS (expected 206, received ${response.status}); whole-file download refused`); }
    const contentRange = response.headers.get('content-range');
    if (contentRange && !contentRange.startsWith(`bytes ${begin}-`)) throw new Error('Server returned an incorrect COPC byte range');
    const reader = response.body?.getReader(); if (!reader) throw new Error('Empty COPC response');
    const parts: Uint8Array[] = []; let length = 0;
    for (;;) {
      const { done, value } = await reader.read(); if (done) break;
      length += value.length;
      if (length > end - begin) { controller.abort(); throw new Error('Server returned more bytes than requested'); }
      parts.push(value);
    }
    if (!length || (length !== end - begin && begin !== 0)) throw new Error('Truncated COPC byte range');
    const result = new Uint8Array(length); let at = 0;
    for (const part of parts) { result.set(part, at); at += part.length; }
    return result;
  } finally { controller.abort(); clearTimeout(timer); signal?.removeEventListener('abort', abort); }
}
