import { Las } from 'copc';
import { createLazPerf } from 'laz-perf';
import lazPerfWasm from 'laz-perf/lib/web/laz-perf.wasm?url';
import { estimatePointSpacing } from './spacing';
import { LAZRsLoader } from '@loaders.gl/las';
import { inspectLas, projectPoints } from './decode';
import { MAX_BYTES } from './limits';

let laz: ReturnType<typeof createLazPerf> | undefined;
self.onmessage = async (event: MessageEvent<{ kind?: string; id?: number; buffer: ArrayBuffer; crs: string; zScale?: number; header?: import('copc').Las.Header; node?: import('copc').Hierarchy.Node }>) => {
  try {
    const { buffer, crs } = event.data;
    if (event.data.kind === 'copc-node') {
      const { header, node, id } = event.data;
      if (!header || !node || node.pointCount < 1 || node.pointCount > 2_000_000 || header.pointDataRecordLength > 4096 || node.pointCount * header.pointDataRecordLength > 32 * 1048576) throw new Error('COPC node exceeds decoder limits');
      laz ??= createLazPerf({ locateFile: () => lazPerfWasm });
      const decoded = await Las.PointData.decompressChunk(new Uint8Array(buffer), { ...header, pointCount: node.pointCount }, await laz);
      const view = Las.View.create(decoded, header, [], ['X', 'Y', 'Z', 'Classification']);
      const source = new Float64Array(view.pointCount * 3), colors = new Uint8Array(view.pointCount * 3);
      const x = view.getter('X'), y = view.getter('Y'), z = view.getter('Z'), classification = view.getter('Classification');
      const palette: Record<number, number[]> = { 2: [180, 145, 95], 3: [140, 200, 80], 4: [70, 180, 65], 5: [35, 145, 50], 6: [245, 100, 75], 9: [70, 150, 245] };
      for (let i = 0; i < view.pointCount; i++) { source.set([x(i), y(i), z(i)], i * 3); colors.set(palette[classification(i)] ?? [210, 210, 210], i * 3); }
      const data = projectPoints(source, crs, event.data.zScale ?? 1);
      self.postMessage({ id, ...data, colors, spacing: estimatePointSpacing(data.positions) }, { transfer: [data.positions.buffer, colors.buffer] });
      return;
    }
    if (buffer.byteLength > MAX_BYTES) throw new Error('Prototype file limit: 64 MiB');
    const { count, skip, format } = inspectLas(buffer);
    // Our own worker allows termination during synchronous LAZ decoding and reprojection.
    const mesh = await LAZRsLoader.parse(buffer, { las: { fp64: true, skip, colorDepth: 'auto' },
      onProgress: (batch: { progress: number }) => self.postMessage({ progress: batch.progress * 0.8 }) });
    const source = mesh.attributes.POSITION.value;
    const data = projectPoints(source, crs);
    const colors = new Uint8Array(data.positions.length);
    const classes = mesh.attributes.classification?.value;
    const palette: Record<number, number[]> = { 2: [180, 145, 95], 3: [140, 200, 80], 4: [70, 180, 65], 5: [35, 145, 50], 6: [245, 100, 75], 9: [70, 150, 245] };
    for (let i = 0; i < colors.length / 3; i++) colors.set(palette[format < 6 ? Number(classes?.[i]) & 31 : Number(classes?.[i])] ?? [210, 210, 210], i * 3);
    self.postMessage({ ...data, colors, spacing: estimatePointSpacing(data.positions), count, shown: data.positions.length / 3 }, { transfer: [data.positions.buffer, colors.buffer] });
  } catch (error) { self.postMessage({ id: event.data.id, error: error instanceof Error ? error.message : String(error) }); }
};
