import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createServer } from 'vite';

test('spacing measures surface neighbours independently of record order and duplicate returns', async () => {
  const vite = await createServer({ configFile: false, server: { middlewareMode: true, ws: false, watch: null }, appType: 'custom' });
  try {
    const { estimatePointSpacing } = await vite.ssrLoadModule('/src/spacing.ts');
    const grid = [];
    for (let x = 0; x < 30; x++) for (let y = 0; y < 30; y++) grid.push([x * 0.25, y * 0.25, 0]);
    const shuffled = Array.from({ length: grid.length }, (_, i) => grid[(i * 37) % grid.length]);
    assert.equal(estimatePointSpacing(new Float32Array(grid.flat())), 0.25);
    assert.equal(estimatePointSpacing(new Float32Array(shuffled.flatMap(p => [...p, ...p]))), 0.25);
    const wall = grid.map(([x, y]) => [x, 0, y]);
    assert.equal(estimatePointSpacing(new Float32Array(wall.flat())), 0.25);
    assert.ok(estimatePointSpacing(new Float32Array([0, 0, 0])) > 0);
    assert.ok(estimatePointSpacing(new Float32Array([0, 0, 0, 0, 0, 0])) > 0);
  } finally { await vite.close(); }
});
