import { estimatePointSpacing } from './spacing';
import { LAZRsLoader } from '@loaders.gl/las';
import { inspectLas, projectPoints } from './decode';
import { MAX_BYTES } from './limits';

self.onmessage = async (event: MessageEvent<{ buffer: ArrayBuffer; crs: string }>) => {
  try {
    const { buffer, crs } = event.data;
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
  } catch (error) { self.postMessage({ error: error instanceof Error ? error.message : String(error) }); }
};
