import { pointCapacity, projector, screenBox, type Bounds3 } from '../copc-plan';
import type { PluginView } from '../editor-api';
import type { SourceContext, SourceSession } from './types';
import type { PointTile, TileSet } from './tiles';
type Decoded = { origin: [number,number,number]; positions: Float32Array; colors: Uint8Array; spacing: number; count: number };
const RESERVE = 32 * 1048576, MAX_VISIBLE = 32;
/** Ordinary files are indivisible downloads. Sampling and eviction keep retained point buffers bounded. */
export class TileStream implements SourceSession {
  private view?: PluginView;
  private offset: [number,number,number] = [0,0,0];
  private timer?: ReturnType<typeof setTimeout>;
  private active = true;
  private disposed = false;
  private ready = false;
  private busy = false;
  private abort = new AbortController();
  private worker?: Worker;
  private pending?: { reject(error: Error): void };
  private failed = new Set<string>();
  private memory: number;
  private clock = 0;
  private cached = new Map<string,{count: number; quota: number; used: number; spacing: number}>();
  private corners = new Map<string,Float64Array>();
  private project: ReturnType<typeof projector>;
  constructor(private data: TileSet, private context: SourceContext) { this.data = { ...data, tiles: [...data.tiles] }; this.memory = context.memory; this.project = projector(data.crs); }
  async start() {
    try {
      if (this.disposed) return;
      for (const tile of this.data.tiles) this.corners.set(tile.id, this.box(tile.bounds));
      this.context.cloud.clear(); this.ready = true; this.fit(); this.schedule();
    } catch (e) { this.context.report(String(e)); }
  }
  private box(b: Bounds3) {
    const result = new Float64Array(32); let index = 0;
    for (const x of [b[0],b[3]]) for (const y of [b[1],b[4]]) for (const z of [b[2],b[5]]) { result.set(this.project.world(x,y,z),index); index+=4; }
    return result;
  }
  setView(view: PluginView, offset: [number,number,number]) { this.view=view; this.offset=[...offset]; this.schedule(); }
  setBudget(mib: number) { if (!Number.isFinite(mib)) return; this.memory=Math.max(64,Math.min(512,mib)); this.reconcile(); this.schedule(); }
  pause() { this.active=false; clearTimeout(this.timer); this.abort.abort(); this.cancelDecoder(); }
  resume() { if (this.disposed || this.active) return; this.active=true; this.abort=new AbortController(); this.failed.clear(); this.schedule(); }
  dispose() { this.disposed=true; this.pause(); for (const key of this.cached.keys()) this.context.cloud.removeChunk(key); this.cached.clear(); this.corners.clear(); this.data.tiles=[]; }
  fit() {
    if (!this.corners.size) return;
    let west=Infinity,south=Infinity,east=-Infinity,north=-Infinity;
    for (const corners of this.corners.values()) for (let i=0;i<corners.length;i+=4) {
      const x=corners[i]+this.offset[0]*corners[i+3],y=corners[i+1]-this.offset[1]*corners[i+3];
      const lng=x*360-180,lat=Math.atan(Math.sinh(Math.PI*(1-2*y)))*180/Math.PI;
      west=Math.min(west,lng);east=Math.max(east,lng);south=Math.min(south,lat);north=Math.max(north,lat);
    }
    this.context.cloud.fit([west,south,east,north]);
  }
  private schedule() { clearTimeout(this.timer); if (this.active&&!this.disposed) this.timer=setTimeout(()=>void this.pump(),150); }
  private plan() {
    const visible=this.view ? this.data.tiles.flatMap(tile=>{const screen=screenBox(this.corners.get(tile.id)!,this.view!,this.offset);return screen?[{tile,screen}]:[];}).sort((a,b)=>a.screen.distance-b.screen.distance) : [];
    // Reserve both the compressed file and its WASM copy, plus metadata/decoder overhead.
    const eligible=visible.filter(({tile})=>RESERVE+tile.bytes*2+96*1000<=this.memory*1048576);
    const selected=eligible.slice(0,MAX_VISIBLE).map(v=>v.tile);
    const reserve=RESERVE+2*Math.max(0,...selected.map(t=>t.bytes));
    const capacity=Math.max(0,Math.min(pointCapacity(this.memory),Math.floor((this.memory*1048576-reserve)/96)));
    const quota=selected.length?Math.min(1000000,Math.floor(capacity/selected.length)):0;
    return { selected,capacity,quota,reserve,limited:visible.length>selected.length,tooLarge:visible.length>eligible.length };
  }
  private reconcile() {
    const plan=this.plan(),wanted=new Set(plan.selected.map(t=>t.id));
    for (const key of this.cached.keys()) this.context.cloud.setChunkVisible(key,wanted.has(key));
    this.evict(plan.capacity,wanted);
    return {...plan,wanted};
  }
  private evict(capacity: number,wanted: Set<string>,incoming=0,replace?: string) {
    let count=[...this.cached.entries()].reduce((s,[key,v])=>s+(key===replace?0:v.count),0);
    // Coarser allocations may also need resampling when more files become visible.
    for (const [key,item] of [...this.cached].sort((a,b)=>Number(wanted.has(a[0]))-Number(wanted.has(b[0]))||a[1].used-b[1].used)) {
      if (count+incoming<=capacity && this.cached.size+(incoming&&!this.cached.has(replace??'')?1:0)<=128) break;
      if (key===replace) continue;
      this.context.cloud.removeChunk(key);this.cached.delete(key);count-=item.count;
    }
    return count;
  }
  private cancelDecoder() { this.worker?.terminate();this.worker=undefined;this.pending?.reject(new DOMException('Aborted','AbortError'));this.pending=undefined; }
  private decode(buffer: ArrayBuffer,quota: number): Promise<Decoded> {
    const blob=URL.createObjectURL(new Blob([`import ${JSON.stringify(this.context.workerUrl.href)};`],{type:'text/javascript'}));
    try { this.worker=new Worker(blob,{type:'module'}); } finally { URL.revokeObjectURL(blob); }
    return new Promise<Decoded>((resolve,reject)=>{
      this.pending={reject};
      this.worker!.onerror=e=>reject(new Error(e.message));
      this.worker!.onmessage=e=>{if(e.data.error)reject(new Error(e.data.error));else if(e.data.progress===undefined)resolve(e.data);};
      this.worker!.postMessage({kind:'tile',buffer,crs:this.data.crs,zScale:this.project.zScale,maxPoints:quota},[buffer]);
    }).finally(()=>{this.pending=undefined;this.worker?.terminate();this.worker=undefined;});
  }
  private async pump() {
    if(this.busy||!this.active||this.disposed||!this.ready||!this.view)return;
    this.busy=true;const signal=this.abort.signal;
    try {
      const plan=this.reconcile();
      for(const key of plan.wanted){const cached=this.cached.get(key);if(cached)cached.used=++this.clock;}
      // Modest hysteresis avoids repeatedly decoding files for tiny viewport changes.
      const next=plan.selected.find(t=>!this.failed.has(t.id)&&(!this.cached.has(t.id)||this.cached.get(t.id)!.quota<plan.quota*.6));
      const visible=[...this.cached].filter(([key])=>plan.wanted.has(key));
      const points=visible.reduce((sum,[,v])=>sum+v.count,0),resident=[...this.cached.values()].reduce((sum,v)=>sum+v.count,0);
      this.context.report(`${this.data.name}: ${points.toLocaleString()} points · ${visible.length}/${plan.selected.length} tiles · ~${Math.ceil((plan.reserve+resident*96)/1048576)} / ${this.memory} MiB${plan.tooLarge?' · some tiles need a larger memory budget':''}${plan.limited?' · tile limit reached':''}${next?' · loading…':''}`,
        visible.length?Math.min(...visible.map(([,v])=>v.spacing)):undefined,next?{phase:'loading',target:next.id}:undefined);
      if(!next||plan.quota<1)return;
      try {
        this.evict(plan.capacity,plan.wanted,plan.quota,next.id);
        const buffer=await next.read(signal);
        if(signal.aborted||this.disposed)return;
        if(buffer.byteLength!==next.bytes)throw new Error('Tile length differs from its declared size');
        this.context.report(`${this.data.name}: decoding ${next.id}…`,undefined,{phase:'decoding',target:next.id});
        const decoded=await this.decode(buffer,plan.quota);
        if(signal.aborted||this.disposed||!this.active)return;
        const current=this.plan();
        if(!current.selected.some(t=>t.id===next.id)||decoded.positions.length/3>current.quota*1.5){this.schedule();return;}
        this.evict(current.capacity,new Set(current.selected.map(t=>t.id)),decoded.positions.length/3,next.id);
        this.context.cloud.setChunk(next.id,decoded);this.cached.set(next.id,{count:decoded.positions.length/3,quota:plan.quota,spacing:decoded.spacing,used:++this.clock});
      } catch(e) { if(!signal.aborted&&!this.disposed){this.failed.add(next.id);this.context.report(`${next.id}: ${String(e)}`);return;} }
      this.schedule();
    } catch(e) { if(!signal.aborted&&!this.disposed)this.context.report(String(e)); }
    finally { this.busy=false;if(signal.aborted&&this.active&&!this.disposed)this.schedule(); }
  }
}
