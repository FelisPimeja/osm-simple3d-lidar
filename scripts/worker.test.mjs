import {las14ClassificationFixture} from './helpers/las-fixture.mjs';
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { readFile } from 'node:fs/promises';

// Run after npm run build: exercise the exact shipped worker and WASM, without a CDN.
test('built LAZ worker decodes and projects the real Lamlash sample', async () => {
  const dir = new URL('../dist/', import.meta.url);
  const name = 'worker.js';
  assert.ok(name, 'Build the editor before running the worker smoke test');
  const workerUrl = new URL(name, dir);
  const previousSelf = globalThis.self, previousFetch = globalThis.fetch, previousImports = globalThis.importScripts, previousXHR = globalThis.XMLHttpRequest;
  // Emscripten web build checks for a Worker and loads file: WASM through XHR.
  globalThis.importScripts = () => {};
  globalThis.XMLHttpRequest = class {
    open(method, url) { this.url = url; }
    send() { void readFile(new URL(this.url)).then(data => { this.status = 200; this.response = data.buffer.slice(data.byteOffset, data.byteOffset + data.byteLength); this.onload(); }, error => this.onerror(error)); }
  };
  const messages = [];
  globalThis.self = { location: { href: workerUrl.href }, postMessage: value => messages.push(value) };
  globalThis.fetch = async url => new Response(await readFile(typeof url === 'string' && url.startsWith('file:') ? new URL(url) : url), { headers: { 'Content-Type': 'application/wasm' } });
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
    assert.equal(result.classifications.length,result.shown);
    assert.ok(result.classifications.some(c=>c===2),'sample retains ground classification');
    assert.ok(result.classifications.some(c=>c===6),'sample retains building classification');
    assert.ok(result.positions.every(Number.isFinite));
    assert.ok(Math.abs(result.origin[0] + 5.1208) < 0.001);
    assert.ok(Math.abs(result.origin[1] - 55.5392) < 0.001);
    const height = result.positions.filter((_, i) => i % 3 === 2);
    assert.ok(height.some(z => z > 20), 'Church spire heights should be retained');
    await self.onmessage({ data: { kind: 'tile', buffer, crs: 'EPSG:27700', maxPoints: 100000 } });
    const tile = messages.at(-1);
    assert.equal(tile.error, undefined);
    assert.equal(tile.count, 663010); assert.equal(tile.shown, Math.ceil(663010 / 7));
    assert.ok(tile.positions.every(Number.isFinite));
    assert.equal(tile.classifications.length,tile.shown);
    for(let i=0;i<tile.shown;i++)assert.equal(tile.classifications[i],result.classifications[i*7],'class remains aligned with sampled record');
    assert.ok(Math.abs(tile.origin[0] - result.origin[0]) < 1e-8);
    assert.ok(Math.abs(tile.origin[1] - result.origin[1]) < 1e-8);
    assert.ok(Math.abs(tile.origin[2] - result.origin[2]) < 1e-5);
    const noaaCodes=[1,2,40,41,42,43,45,65,255];
    const expectedColours=[[210,210,210],[180,145,95],[28,82,140],[0,188,212],[126,87,194],[213,70,153],[237,147,44],[92,115,145],[210,210,210]];
    for(const kind of [undefined,'tile']) {
      await self.onmessage({data:{kind,buffer:las14ClassificationFixture(noaaCodes),crs:'EPSG:4326'}});
      const decoded=messages.at(-1);assert.equal(decoded.error,undefined);
      assert.deepEqual(Array.from(decoded.classifications),noaaCodes,'LAS 1.4 classification codes are not truncated');
      assert.deepEqual(Array.from(decoded.colors),expectedColours.flat(),'local-file and tile workers use the same NOAA palette');
    }
    await self.onmessage({ data: { buffer: new ArrayBuffer(16), crs: 'EPSG:27700' } });
    assert.match(messages.at(-1).error, /LAS\/LAZ/);
  } finally { globalThis.self = previousSelf; globalThis.fetch = previousFetch; globalThis.importScripts = previousImports; globalThis.XMLHttpRequest = previousXHR; }
});
