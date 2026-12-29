import { nativeRegion, type CopcRegion } from './copc-region';
import { Las } from 'copc';
import { createLazPerf } from 'laz-perf';
import lazPerfWasm from 'laz-perf/lib/web/laz-perf.wasm?url';
import { estimatePointSpacing } from './spacing';
import { LAZRsLoader } from '@loaders.gl/las';
import { inspectLas, projectPoints } from './decode';
import { MAX_TILE_BYTES } from './sources/fetch';
import { MAX_BYTES } from './limits';

let laz: ReturnType<typeof createLazPerf> | undefined;
self.onmessage = async (event: MessageEvent<{ kind?: string; id?: number; buffer: ArrayBuffer; crs: string; zScale?: number; maxPoints?: number; region?: CopcRegion; header?: import('copc').Las.Header; node?: import('copc').Hierarchy.Node }>) => {
  try {
    const { buffer, crs } = event.data;
    if (event.data.kind === 'copc-node') {
      const { header, node, id } = event.data;
      if (!header || !node || node.pointCount < 1 || node.pointCount > 2_000_000 || header.pointDataRecordLength > 4096 || node.pointCount * header.pointDataRecordLength > 32 * 1048576) throw new Error('COPC node exceeds decoder limits');
      laz ??= createLazPerf({ locateFile: () => lazPerfWasm });
      const decoded = await Las.PointData.decompressChunk(new Uint8Array(buffer), { ...header, pointCount: node.pointCount }, await laz);
      const view = Las.View.create(decoded, header, [], ['X', 'Y', 'Z', 'Classification']);
      const x = view.getter('X'), y = view.getter('Y'), z = view.getter('Z'), classification = view.getter('Classification');
      const inside=event.data.region ? nativeRegion(crs,event.data.region) : undefined;
      let matched=view.pointCount;
      if(inside){matched=0;for(let i=0;i<view.pointCount;i++)if(inside(x(i),y(i)))matched++;}
      if(!matched){self.postMessage({id,origin:[0,0,0],positions:new Float32Array(),colors:new Uint8Array(),classifications:new Uint8Array(),spacing:Infinity,sampled:false});return;}
      const quota=Math.max(1,Math.min(matched,Math.floor(event.data.maxPoints ?? matched))), step=Math.max(1,Math.ceil(matched/quota)), shown=Math.ceil(matched/step);
      const source = new Float64Array(shown * 3), colors = new Uint8Array(shown * 3), classifications = new Uint8Array(shown);
      const palette: Record<number, number[]> = { 2: [180, 145, 95], 3: [140, 200, 80], 4: [70, 180, 65], 5: [35, 145, 50], 6: [245, 100, 75], 9: [70, 150, 245] };
      for (let i = 0, ordinal=0, out=0; i < view.pointCount; i++) {
        const a=x(i),b=y(i);if(inside&&!inside(a,b))continue;
        if(ordinal++%step)continue;
        source.set([a,b,z(i)],out*3);classifications[out]=classification(i);colors.set(palette[classifications[out]] ?? [210,210,210],out*3);out++;
      }
      const data = projectPoints(source, crs, event.data.zScale ?? 1);
      self.postMessage({ id, ...data, colors, classifications, sampled:shown<matched, spacing: estimatePointSpacing(data.positions) }, { transfer: [data.positions.buffer, colors.buffer, classifications.buffer] });
      return;
    }
    if (event.data.kind === 'tile') {
      if (buffer.byteLength > MAX_TILE_BYTES) throw new Error('Tile exceeds 192 MiB');
      const quota = Math.max(1, Math.min(1_000_000, Math.floor(event.data.maxPoints ?? 250000)));
      const { count, skip, format } = inspectLas(buffer, buffer.byteLength, quota);
      const header = Las.Header.parse(new Uint8Array(buffer));
      const shown = Math.ceil(count / skip), source = new Float64Array(shown * 3), colors = new Uint8Array(shown * 3), classifications = new Uint8Array(shown);
      const palette: Record<number, number[]> = { 2:[180,145,95],3:[140,200,80],4:[70,180,65],5:[35,145,50],6:[245,100,75],9:[70,150,245],17:[230,160,80] };
      const compressed = (new Uint8Array(buffer)[104] & 128) !== 0;
      let filePointer = 0, pointPointer = 0, reader: InstanceType<Awaited<NonNullable<typeof laz>>['LASZip']> | undefined;
      const perf = compressed ? await (laz ??= createLazPerf({ locateFile: () => lazPerfWasm })) : undefined;
      try {
        if (perf) {
          filePointer = perf._malloc(buffer.byteLength); pointPointer = perf._malloc(header.pointDataRecordLength);
          perf.HEAPU8.set(new Uint8Array(buffer),filePointer); reader = new perf.LASZip(); reader.open(filePointer,buffer.byteLength);
          if (reader.getCount() !== count || reader.getPointLength() !== header.pointDataRecordLength) throw new Error('Inconsistent LAZ tile header');
        } else if (header.pointDataOffset + count * header.pointDataRecordLength > buffer.byteLength) throw new Error('Truncated LAS tile');
        let output = 0;
        for (let i=0;i<count;i++) {
          if (reader) reader.getPoint(pointPointer);
          if (i % skip) continue;
          const point = perf ? new DataView(perf.HEAPU8.buffer,pointPointer,header.pointDataRecordLength) : new DataView(buffer,header.pointDataOffset+i*header.pointDataRecordLength,header.pointDataRecordLength);
          for (let axis=0;axis<3;axis++) source[output*3+axis] = point.getInt32(axis*4,true)*header.scale[axis]+header.offset[axis];
          const classification = point.getUint8(format<6?15:16) & (format<6?31:255);
          classifications[output]=classification;
          colors.set(palette[classification] ?? [210,210,210],output*3);output++;
        }
      } finally { reader?.delete(); if(perf){perf._free(pointPointer);perf._free(filePointer);} }
      const data = projectPoints(source,crs,event.data.zScale ?? 1);
      self.postMessage({...data,colors,classifications,count,shown,spacing:estimatePointSpacing(data.positions)},{transfer:[data.positions.buffer,colors.buffer,classifications.buffer]});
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
    const classifications = new Uint8Array(data.positions.length / 3);
    const classes = mesh.attributes.classification?.value;
    const palette: Record<number, number[]> = { 2: [180, 145, 95], 3: [140, 200, 80], 4: [70, 180, 65], 5: [35, 145, 50], 6: [245, 100, 75], 9: [70, 150, 245] };
    for (let i = 0; i < classifications.length; i++) {
      classifications[i] = format < 6 ? Number(classes?.[i]) & 31 : Number(classes?.[i]);
      colors.set(palette[classifications[i]] ?? [210, 210, 210], i * 3);
    }
    self.postMessage({ ...data, colors, classifications, spacing: estimatePointSpacing(data.positions), count, shown: data.positions.length / 3 }, { transfer: [data.positions.buffer, colors.buffer, classifications.buffer] });
  } catch (error) { self.postMessage({ id: event.data.id, error: error instanceof Error ? error.message : String(error) }); }
};
