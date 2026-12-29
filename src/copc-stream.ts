import {decodeBounds, type CopcRegion} from './copc-region';
import type { SourceActivity } from './sources/types';
import { Copc } from 'copc';
import type { PluginApi, PluginView } from './editor-api';
import { readRange } from './range';
import { intersectsRegion, nodeCorners, pointCapacity, projector, screenBox, selectNodes, type Bounds3, type StreamNode, type PageNode } from './copc-plan';
export type Decoded = { origin: [number, number, number]; positions: Float32Array; colors: Uint8Array; classifications?: Uint8Array; spacing: number; region?: string; sampled?: boolean };
export interface CopcOptions {
  pointLimit?: () => number;
  blockLimit?: () => number;
  metadataBytes?: number;
  run?: (task: () => Promise<void>) => Promise<void>;
  decode?: (node: StreamNode, buffer: Uint8Array, copc: Awaited<ReturnType<typeof Copc.create>>, crs: string, zScale: number, maxPoints?: number, region?: CopcRegion) => Promise<Decoded>;
}
type Cloud = ReturnType<PluginApi['addPointCloudOverlay']>;
/** Single-flight decoder, bounded metadata and LRU of independently disposable GPU blocks. */
export class CopcStream {
  private abort = new AbortController();
  private worker?: Worker;
  private view?: PluginView;
  private offset: [number, number, number] = [0, 0, 0];
  private timer?: ReturnType<typeof setTimeout>;
  private active = true;
  private disposed = false;
  private busy = false;
  private rerun = false;
  private retries = new Map<string, number>();
  private retryTimers = new Set<ReturnType<typeof setTimeout>>();
  private copc?: Awaited<ReturnType<typeof Copc.create>>;
  private project?: ReturnType<typeof projector>;
  private nodes = new Map<string, StreamNode>();
  private pages = new Map<string, PageNode>();
  private metadata = new Map<number, { data: Awaited<ReturnType<typeof Copc.loadHierarchyPage>>; bytes: number; used: number }>();
  private ready = false;
  private starting = false;
  private resident = new Map<string, { node: StreamNode; used: number; spacing: number; zoom?: number; data?: Decoded; region?: string; quota?: number }>();
  private failed = new Set<string>();
  private pageAttempts = new Set<number>();
  private bounds?: [number, number, number, number];
  private clock = 0;
  private budget = 128;
  constructor(private url: string, private fallback: string, private cloud: Cloud, private workerUrl: URL,
    private report: (message: string, spacing?: number, activity?: SourceActivity) => void, memory: number, private options: CopcOptions = {}) { this.budget = memory; }
  async start() {
    if (this.starting || this.ready || this.disposed || !this.active) return;
    this.starting = true;
    const signal = this.abort.signal;
    try {
      this.report('COPC: reading header…',undefined,{phase:'reading'});
      const copc = this.copc = await Copc.create((a, b) => readRange(this.url, a, b, signal));
      if (this.disposed || signal.aborted) return;
      if ((copc.wkt?.length ?? 0) > 65536 || !Number.isFinite(copc.info.spacing) || copc.info.spacing <= 0) throw new Error('Unsupported COPC metadata');
      this.project = projector(copc.wkt || this.fallback);
      const corners = nodeCorners('0-0-0-0', copc.info.cube as Bounds3, [...copc.header.min, ...copc.header.max] as Bounds3, this.project);
      const lngs: number[] = [], lats: number[] = [];
      for (let i = 0; i < corners.length; i += 4) { lngs.push(corners[i] * 360 - 180); lats.push(Math.atan(Math.sinh(Math.PI * (1 - 2 * corners[i + 1]))) * 180 / Math.PI); }
      this.bounds = [Math.min(...lngs), Math.min(...lats), Math.max(...lngs), Math.max(...lats)];
      await this.page(copc.info.rootHierarchyPage, signal);
      if (this.disposed || signal.aborted) return;
      this.ready = true; this.cloud.clear(); this.fit(); this.schedule();
    } catch (e) { if (!this.disposed && !signal.aborted) this.report(String(e)); } finally { this.starting = false; if (signal.aborted && this.active && !this.disposed) void this.start(); }
  }
  setView(view: PluginView, offset: [number, number, number]) { this.view = view; this.offset = [...offset]; this.pageAttempts.clear(); this.schedule(); }
  setBudget(value: number) {
    if (!Number.isFinite(value)) return;
    this.budget = Math.max(64, Math.min(512, value));
    this.resizeCache(this.capacity());
    if (this.view && this.copc) {
      const ratio = this.copc.info.spacing / (this.copc.info.cube[3] - this.copc.info.cube[0]);
      const wanted = new Set(this.select(this.capacity(), ratio).selected.map(n => n.key));
      for (const key of this.resident.keys()) this.cloud.setChunkVisible(key, true);
      this.evict(this.capacity(), wanted);
    }
    this.schedule();
  }
  pause() { this.active = false; clearTimeout(this.timer); this.timer = undefined; this.abort.abort(); }
  resume() { if (this.disposed) return; this.active = true; if (this.abort.signal.aborted) this.abort = new AbortController(); this.failed.clear(); this.retries.clear(); if (!this.ready) void this.start(); else this.schedule(); }
  fit() { if (this.bounds) this.cloud.fit(this.bounds); }
  dispose() { this.disposed = true; this.pause(); this.worker?.terminate(); for (const timer of this.retryTimers) clearTimeout(timer); this.retryTimers.clear(); for (const key of this.resident.keys()) this.cloud.removeChunk(key); this.resident.clear(); this.nodes.clear(); this.pages.clear(); this.metadata.clear(); this.pageAttempts.clear(); }
  stats() {
    const ratio = this.copc ? this.copc.info.spacing / (this.copc.info.cube[3] - this.copc.info.cube[0]) : 0;
    const plan = this.view && this.copc ? this.select(this.capacity(),ratio) : { selected: [], limited: false };
    const shown = [...this.resident.values()];
    return { limited: plan.limited, points: shown.reduce((s,v)=>s+v.node.pointCount,0), resident: [...this.resident.values()].reduce((s,v)=>s+v.node.pointCount,0), blocks: this.resident.size, depth: Math.max(0,...shown.map(v=>v.node.depth)), spacing: Math.min(...shown.filter(v=>!this.view || screenBox(v.node.corners,this.view,this.offset)).map(v=>v.spacing)) };
  }
  private resizeCache(capacity:number) {
    const total=[...this.resident.values()].reduce((s,v)=>s+v.node.pointCount,0);
    if(total<=capacity || capacity<1)return;
    for(const [key,item] of this.resident){
      if(!item.data)continue;
      const target=Math.max(1,Math.floor(item.node.pointCount*capacity/total));
      if(target>=item.node.pointCount)continue;
      const next=this.sample(item.data,target);
      this.cloud.setChunk(key,next);item.data=next;item.spacing=next.spacing;item.node={...item.node,pointCount:target};item.quota=target;
    }
  }
  private sample(data: Decoded, target: number): Decoded {
    const count=data.positions.length/3;
    if(count<=target)return data;
    const positions=new Float32Array(target*3),colors=new Uint8Array(target*3),classifications=data.classifications ? new Uint8Array(target) : undefined;
    for(let i=0;i<target;i++){
      const j=Math.floor(i*count/target)*3;
      positions.set(data.positions.subarray(j,j+3),i*3);
      colors.set(data.colors.subarray(j,j+3),i*3);
      if(classifications)classifications[i]=data.classifications![j/3];
    }
    return {...data,positions,colors,classifications,sampled:true,spacing:target ? data.spacing*Math.sqrt(count/target) : Infinity};
  }
  private regionKey() { const bounds=decodeBounds(this.view);return bounds ? JSON.stringify([bounds,this.offset.slice(0,2)]) : ''; }
  private capacity() { return Math.max(0,Math.min(pointCapacity(this.budget),this.options.pointLimit?.() ?? Infinity)); }
  private select(capacity: number,ratio: number) {
    const perNode=Math.max(1,Math.floor(capacity/4));
    const signature=this.regionKey();
    const candidates=[...this.nodes.values()].map(n=>{
      const cached=this.resident.get(n.key),quota=Math.min(n.pointCount,perNode);
      const reusable=cached&&(cached.region??'')===signature;
      const refine=reusable&&cached.data?.sampled&&quota>(cached.quota??Infinity)*1.5;
      return {...n,sourcePointCount:n.pointCount,pointCount:reusable&&!refine ? cached.node.pointCount : quota};
    });
    const plan = selectNodes(candidates,this.view!,this.offset,ratio,capacity,new Set(this.resident.keys())), limit = this.options.blockLimit?.() ?? 128;
    if(plan.selected.some(n=>{const cached=this.resident.get(n.key);return cached?.region===this.regionKey() && cached.data?.sampled!==undefined ? cached.data.sampled : (n.sourcePointCount ?? n.pointCount)>n.pointCount;}))plan.limited=true;
    if(plan.selected.length>limit){plan.selected=plan.selected.slice(0,limit);plan.limited=true;}
    return plan;
  }

  private schedule() {
    if (!this.active || this.disposed || this.timer) return;
    this.timer = setTimeout(() => { this.timer = undefined; void this.pump(); }, 150);
  }
  private retry(key: string) {
    this.failed.add(key);
    const attempt = (this.retries.get(key) ?? 0) + 1; this.retries.set(key, attempt);
    if (attempt > 3) return;
    const timer = setTimeout(() => { this.retryTimers.delete(timer); this.failed.delete(key); this.pageAttempts.clear(); this.schedule(); }, 1000 * 2 ** (attempt - 1));
    this.retryTimers.add(timer);
  }
  private async page(page: { pageOffset: number; pageLength: number }, signal = this.abort.signal) {
    if (this.metadata.has(page.pageOffset)) return;
    if (page.pageLength > 1024 * 1024) throw new Error('COPC hierarchy page exceeds metadata budget');
    this.report('COPC: reading hierarchy…',undefined,{phase:'loading'});
    const data = await Copc.loadHierarchyPage((a, b) => readRange(this.url, a, b, signal), page);
    if (this.disposed || signal.aborted) return;
    const cost = page.pageLength + (Object.keys(data.nodes).length + Object.keys(data.pages).length) * 640;
    if (cost > Math.min(6 * 1048576,this.options.metadataBytes ?? Infinity)) throw new Error('COPC hierarchy page exceeds metadata budget');
    this.metadata.set(page.pageOffset, { data, bytes: cost, used: ++this.clock });
    // Keep the new page's ancestry; evict other hierarchy branches before their metadata grows.
    const protectedPages = new Set<number>([page.pageOffset]);
    const seen = new Set<number>();
    const protect = (offset: number): boolean => {
      if (seen.has(offset)) return false; seen.add(offset);
      if (offset === page.pageOffset) return true;
      const record = this.metadata.get(offset);
      if (record && Object.values(record.data.pages).some(p => p && protect(p.pageOffset))) { protectedPages.add(offset); return true; }
      return false;
    };
    const root = this.copc!.info.rootHierarchyPage.pageOffset;
    protect(root); protectedPages.add(root);
    let total = [...this.metadata.values()].reduce((sum, p) => sum + p.bytes, 0);
    for (const [offset, record] of [...this.metadata].sort((a, b) => a[1].used - b[1].used)) {
      if (total <= (this.options.metadataBytes ?? 8 * 1048576)) break;
      if (protectedPages.has(offset)) continue;
      this.metadata.delete(offset); total -= record.bytes;
    }
    if (total > (this.options.metadataBytes ?? 8 * 1048576)) { this.metadata.delete(page.pageOffset); throw new Error('COPC hierarchy ancestry exceeds metadata budget'); }
    this.nodes.clear(); this.pages.clear();
    const c = this.copc!, bounds = [...c.header.min, ...c.header.max] as Bounds3, visited = new Set<number>();
    const visit = (offset: number) => {
      if (visited.has(offset)) throw new Error('Cyclic COPC hierarchy');
      visited.add(offset);
      const record = this.metadata.get(offset); if (!record) return;
      for (const [key, node] of Object.entries(record.data.nodes)) if (node) {
        if (!Number.isSafeInteger(node.pointCount) || node.pointCount < 0) throw new Error('Invalid COPC point count');
        this.nodes.set(key, { ...node, key, depth: Number(key.split('-')[0]), corners: nodeCorners(key, c.info.cube as Bounds3, bounds, this.project!) });
      }
      for (const [key, child] of Object.entries(record.data.pages)) if (child) {
        if (this.metadata.has(child.pageOffset)) visit(child.pageOffset);
        else this.pages.set(key, { ...child, key, corners: nodeCorners(key, c.info.cube as Bounds3, bounds, this.project!) });
      }
    };
    visit(root);
    for (const offset of this.metadata.keys()) if (!visited.has(offset)) this.metadata.delete(offset);
  }

  private decode(node: StreamNode, buffer: Uint8Array): Promise<Decoded> {
    const maxPoints=node.pointCount, raw={...node,pointCount:node.sourcePointCount ?? node.pointCount};
    const bounds=decodeBounds(this.view),region=bounds ? {bounds,offset:[...this.offset] as CopcRegion['offset']} : undefined, signature=this.regionKey();
    if (this.options.decode) return this.options.decode(raw,buffer,this.copc!,this.copc!.wkt || this.fallback,this.project!.zScale,maxPoints,region).then(data=>({...data,region:signature}));
    if (!this.worker) {
      const blob = URL.createObjectURL(new Blob([`import ${JSON.stringify(this.workerUrl.href)};`], { type: 'text/javascript' }));
      try { this.worker = new Worker(blob, { type: 'module' }); } finally { URL.revokeObjectURL(blob); }
    }
    return new Promise((resolve, reject) => {
      this.worker!.onerror = e => reject(new Error(e.message));
      this.worker!.onmessage = e => e.data.error ? reject(new Error(e.data.error)) : resolve({...e.data,region:signature});
      this.worker!.postMessage({ kind: 'copc-node', buffer: buffer.buffer, node:raw, maxPoints, region, header: this.copc!.header, crs: this.copc!.wkt || this.fallback, zScale: this.project!.zScale }, [buffer.buffer]);
    });
  }
  private evict(capacity: number, wanted: Set<string>, incoming = 0) {
    let count = [...this.resident.values()].reduce((s, v) => s + v.node.pointCount, 0);
    for (const [key, item] of [...this.resident].sort((a, b) => a[1].used - b[1].used)) {
      if (count + incoming <= capacity && this.resident.size + (incoming ? 1 : 0) <= (this.options.blockLimit?.() ?? 128)) break;
      if (wanted.has(key)) continue;
      this.cloud.removeChunk(key); this.resident.delete(key); count -= item.node.pointCount;
    }
    return count;
  }
  private async pump() {
    if (this.busy) { this.rerun = true; return; }
    if (!this.active || this.disposed || !this.view || !this.ready || !this.copc || !this.project) return;
    this.busy = true;
    const signal = this.abort.signal;
    try {
      const capacity = this.capacity(), ratio = this.copc.info.spacing / (this.copc.info.cube[3] - this.copc.info.cube[0]);
      const plan = this.select(capacity, ratio);
      const wanted = new Set(plan.selected.map(n => n.key));
      for (const [key, item] of this.resident) { this.cloud.setChunkVisible(key, true); if (wanted.has(key)) item.used = ++this.clock; }
      const next = plan.selected.find(n => (!this.resident.has(n.key) || (this.resident.get(n.key)!.region ?? '') !== this.regionKey() || !!this.resident.get(n.key)!.data?.sampled && n.pointCount>(this.resident.get(n.key)!.quota ?? Infinity)*1.5) && !this.failed.has(n.key));
      const count = this.evict(capacity, wanted);
      const shown = [...this.resident.values()];
      const spacing = Math.min(...shown.filter(v=>screenBox(v.node.corners,this.view!,this.offset)).map(v => v.spacing));
      this.report(`COPC: ${shown.reduce((s, v) => s + v.node.pointCount, 0).toLocaleString()} points · ${shown.length} blocks · L${Math.max(0, ...shown.map(v => v.node.depth))} · ~${Math.ceil(32 + count * 96 / 1048576)} / ${this.budget} MiB${plan.limited ? ' · detail limited by budget' : ''}${next ? ' · loading…' : ''}`, Number.isFinite(spacing) ? spacing : undefined,next?{phase:'loading',target:next.key}:undefined);
      if (next) {
        try {
          const task = async () => {
          if (this.disposed || signal.aborted || !this.active || !this.view) return;
          const reserved = this.select(this.capacity(),ratio);
          if (!reserved.selected.some(n=>n.key===next.key)) return;
          if ((next.sourcePointCount ?? next.pointCount) * this.copc!.header.pointDataRecordLength > 32 * 1048576) throw new Error('COPC node exceeds decoder memory reserve');
          const bytes = await readRange(this.url, next.pointDataOffset, next.pointDataOffset + next.pointDataLength, signal);
          this.report(`COPC: decoding ${next.key}…`,undefined,{phase:'decoding',target:next.key});
          let data = await this.decode(next, bytes);
          if (this.disposed) return;
          const currentWanted = new Set(this.view ? this.select(this.capacity(), ratio).selected.map(n => n.key) : []);
          const stillWanted = !signal.aborted && this.active && currentWanted.has(next.key) && (data.region === undefined || data.region === this.regionKey());
          if (!stillWanted) { this.schedule(); return; }
          // Budgets can shrink while a fetch/decode job is in flight.
          const reservedPoints=[...this.resident].filter(([key])=>key!==next.key && currentWanted.has(key)).reduce((sum,[,item])=>sum+item.node.pointCount,0);
          const available=Math.max(0,this.capacity()-reservedPoints);
          if(data.positions && data.positions.length/3>available)data=this.sample(data,available);
          const count=data.positions ? data.positions.length/3 : next.pointCount;
          this.evict(this.capacity(), currentWanted, Math.max(0,count-(this.resident.get(next.key)?.node.pointCount ?? 0)));
          if(count)this.cloud.setChunk(next.key, data);else this.cloud.removeChunk(next.key);
          this.resident.set(next.key, { node: {...next,pointCount:count}, used: ++this.clock, spacing: data.spacing, zoom: this.view!.zoom, data, region:this.regionKey(), quota:Math.min(next.pointCount,available) });
          this.retries.delete(next.key);
          };
          await (this.options.run ? this.options.run(task) : task());
        } catch (e) { if (!signal.aborted) { if (this.failed.size >= 256) this.failed.clear(); this.retry(next.key); this.report(`${next.key}: ${String(e)}`); this.schedule(); return; } }
        this.schedule(); return;
      }
      const page = [...this.pages.values()].flatMap(p => {
        if(this.failed.has(p.key)||this.pageAttempts.has(p.pageOffset)||this.pageAttempts.size>=512||!intersectsRegion(p.corners,this.view!,this.offset))return [];
        const screen=screenBox(p.corners,this.view!,this.offset);
        return screen&&screen.pixels*ratio*2>=2 ? [{page:p,priority:screen.pixels/(1+screen.distance),depth:screen.depth}] : [];
      }).sort((a,b)=>b.priority-a.priority||a.depth-b.depth)[0]?.page;
      if (page) { this.pageAttempts.add(page.pageOffset); try { await this.page(page, signal); } catch (e) { if (!signal.aborted) { if (this.failed.size >= 256) this.failed.clear(); this.retry(page.key); this.report(String(e)); this.schedule(); return; } } this.schedule(); }
    } finally { this.busy = false; if (this.rerun || signal.aborted) { this.rerun = false; this.schedule(); } }
  }
}
