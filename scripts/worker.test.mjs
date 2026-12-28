import assert from 'node:assert/strict';
import { test } from 'node:test';
import { readFile } from 'node:fs/promises';

// Run after npm run build: exercise the exact shipped worker and WASM, without a CDN.
test('built LAZ worker decodes and projects the real Lamlash sample', async () => {
  const dir = new URL('../dist/', import.meta.url);
  const name = 'worker.js';
  assert.ok(name, 'Build the editor before running the worker smoke test');
  const workerUrl = new URL(name, dir);
  const previousSelf = globalThis.self, previousFetch = globalThis.fetch;
  const messages = [];
  globalThis.self = { location: { href: workerUrl.href }, postMessage: value => messages.push(value) };
  globalThis.fetch = async url => new Response(await readFile(url), { headers: { 'Content-Type': 'application/wasm' } });
  try {
    await import(workerUrl.href);
    const source = await readFile(new URL('../public/samples/lamlash-st-georges.laz', import.meta.url));
    const buffer = source.buffer.slice(source.byteOffset, source.byteOffset + source.byteLength);
    await self.onmessage({ data: { buffer, crs: 'EPSG:27700' } });
    const result = messages.at(-1);
    assert.equal(result.error, undefined);
    assert.ok(result.spacing > 0.03 && result.spacing < 0.6, `Spacing: ${result.spacing}`);
    console.log(`Lamlash spacing: ${result.spacing.toFixed(3)} m`);
    assert.equal(result.count, 663010); assert.equal(result.shown, 663010);
    assert.equal(result.positions.length, result.shown * 3);
    assert.equal(result.colors.length, result.positions.length);
    assert.ok(result.positions.every(Number.isFinite));
    assert.ok(Math.abs(result.origin[0] + 5.1208) < 0.001);
    assert.ok(Math.abs(result.origin[1] - 55.5392) < 0.001);
    const height = result.positions.filter((_, i) => i % 3 === 2);
    assert.ok(height.some(z => z > 20), 'Church spire heights should be retained');
    await self.onmessage({ data: { buffer: new ArrayBuffer(16), crs: 'EPSG:27700' } });
    assert.match(messages.at(-1).error, /LAS\/LAZ/);
  } finally { globalThis.self = previousSelf; globalThis.fetch = previousFetch; }
});
