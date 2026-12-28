import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createServer } from 'vite';
const vite = await createServer({ configFile: false, server: { middlewareMode: true, ws: false, watch: null }, appType: 'custom' });
try {
  const { inspectLas, projectPoints } = await vite.ssrLoadModule('/src/decode.ts');
  test('LAS header validation bounds allocation, including extended LAS 1.4 counts', () => {
    assert.throws(() => inspectLas(new ArrayBuffer(16)), /Expected/);
    const b = new ArrayBuffer(400), v = new DataView(b);
    new Uint8Array(b).set(new TextEncoder().encode('LASF'));
    v.setUint8(24, 1); v.setUint8(25, 4); v.setUint16(94, 375, true); v.setUint32(96, 375, true);
    v.setBigUint64(247, 2_500_000n, true);
    assert.deepEqual(inspectLas(b), { count: 2_500_000, format: 0, skip: 3 });
    v.setBigUint64(247, 0n, true); assert.throws(() => inspectLas(b), /point count/);
  });
  test('projection preserves centimetres at national-grid coordinate magnitudes', () => {
    const source = new Float64Array([203000, 631000, 20, 203000.01, 631000.01, 20.01]);
    const result = projectPoints(source, 'EPSG:27700');
    assert.ok(Math.abs(result.origin[0] + 5.12) < 0.02);
    assert.ok(result.positions[3] > 0.009 && result.positions[3] < 0.011);
    assert.ok(result.positions[4] > 0.009 && result.positions[4] < 0.011);
    assert.ok(Math.abs(result.positions[5] - 0.01) < 1e-8);
    assert.throws(() => projectPoints(source, 'EPSG:4326'), /outside map/);
  });
  test('projected local coordinates reconstruct normalised Mercator coordinates', () => {
    const result = projectPoints(new Float64Array([-5.12, 55.54, 6, -5.119, 55.541, 12]), 'EPSG:4326');
    const x = lng => (lng + 180) / 360;
    const y = lat => (1 - Math.log(Math.tan(Math.PI / 4 + lat * Math.PI / 360)) / Math.PI) / 2;
    const scale = 1 / (2 * Math.PI * 6371008.8 * Math.cos(55.54 * Math.PI / 180));
    assert.ok(Math.abs(x(-5.12) + result.positions[3] * scale - x(-5.119)) < 1e-12);
    assert.ok(Math.abs(y(55.54) - result.positions[4] * scale - y(55.541)) < 1e-12);
  });
} finally { await vite.close(); }
