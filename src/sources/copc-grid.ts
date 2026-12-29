import {parseCopcFiles,selectCopcFiles,fileShares,copcFileExtent,type CopcFileIndex,type CopcFile} from './copc-files';
import { projector, screenBox, intersectsRegion } from '../copc-plan';
import { CopcStream } from '../copc-stream';
import { createProjection, resolveCrs } from '../crs';
import type { PluginView } from '../editor-api';
import type { SourceActivity, SourceContext, SourceSession } from './types';
import { CopcPool } from './copc-pool';
import { fetchBounded, httpUrl, MAX_INDEX_BYTES } from './fetch';
export interface CopcGridIndex { version: 1; crs: string; cellSize: number; baseUrl: string; urlTemplate: string; tiles: [number,number][]; attribution?: string }
export function parseCopcGrid(value: unknown): CopcGridIndex {
  const data=value as CopcGridIndex;
  if(!data||data.version!==1||!Array.isArray(data.tiles)||!data.tiles.length||data.tiles.length>50000||!Number.isFinite(data.cellSize)||data.cellSize<1||data.cellSize>100000)throw Error('Invalid COPC grid index');
  resolveCrs(data.crs);httpUrl(data.baseUrl);
  if(typeof data.urlTemplate!=='string'||!data.urlTemplate.includes('{x}')||!data.urlTemplate.includes('{y}')||/[?:#]/.test(data.urlTemplate))throw Error('Invalid COPC tile URL template');
  const seen=new Set<string>();
  for(const row of data.tiles){if(!Array.isArray(row)||row.length!==2||!row.every(Number.isSafeInteger)||row.some(n=>Math.abs(n)>1000000)||seen.has(row.join('/')))throw Error('Invalid or duplicate COPC grid cell');seen.add(row.join('/'));}
  return data;
}
/** Geographic bounds select files; each file's octree then selects actual visible blocks. */
export function selectGridTiles(index: CopcGridIndex,view: PluginView,offset: [number,number,number],limit=4,retained: ReadonlySet<string> = new Set()) {
  if(!view.bounds||!view.center)return [];
  const convert=createProjection(index.crs).convert,scale=1/(2*Math.PI*6371008.8*Math.cos(view.center[1]*Math.PI/180));
  const native=(lng:number,lat:number)=>{
    const x=(lng+180)/360-offset[0]*scale,y=(1-Math.log(Math.tan(Math.PI/4+lat*Math.PI/360))/Math.PI)/2+offset[1]*scale;
    return convert.inverse([x*360-180,Math.atan(Math.sinh(Math.PI*(1-2*y)))*180/Math.PI]);
  };
  const [w,s,e,n]=view.region ?? view.bounds,points=[[w,s],[w,n],[e,s],[e,n],[(w+e)/2,s],[(w+e)/2,n],[w,(s+n)/2],[e,(s+n)/2]].map(([x,y])=>native(x,y));
  const lo=[0,1].map(a=>Math.min(...points.map(p=>p[a]))),hi=[0,1].map(a=>Math.max(...points.map(p=>p[a]))),size=index.cellSize;
  const project=projector(index.crs);
  // The geographic envelope discovers candidates; the 3D frustum selects actual visible files.
  // A conservative national elevation range includes foreground tiles on sloping terrain.
  return index.tiles.filter(([x,y])=>(x*size<=hi[0]+size&&(x+1)*size>=lo[0]-size&&y*size<=hi[1]+size&&(y+1)*size>=lo[1]-size))
    .flatMap(cell=>{
      const [x,y]=cell,corners=new Float64Array(32);let i=0;
      for(const a of [0,1])for(const b of [0,1])for(const z of [-100,3200]){corners.set(project.world((x+a)*size,(y+b)*size,z),i);i+=4;}
      if(!intersectsRegion(corners,view,offset))return [];
      const screen=screenBox(corners,view,offset);if(!screen)return [];
      // Tall discovery boxes can all cross the near plane at close zoom and
      // outrank the file under the viewport. Prefer actual horizontal coverage.
      const area=Math.max(0,Math.min((x+1)*size,hi[0])-Math.max(x*size,lo[0]))*Math.max(0,Math.min((y+1)*size,hi[1])-Math.max(y*size,lo[1]));
      const coverage=area/Math.max(1,Math.min(size*size,(hi[0]-lo[0])*(hi[1]-lo[1])));
      return [{cell,screen,coverage,retained:retained.has(cell.join('/'))}];
    }).sort((a,b)=>b.coverage-a.coverage || a.screen.distance-b.screen.distance || a.screen.depth-b.screen.depth || Number(b.retained)-Number(a.retained) || b.screen.area-a.screen.area)
    .slice(0,limit).map(v=>v.cell);
}
/** Give most of the bounded budget to files overlapping the viewport, retaining a small margin. */
export function tileShares(index:CopcGridIndex,view:PluginView,offset:[number,number,number],cells:[number,number][]) {
  const bounds=view.region??view.bounds,weights=new Map<string,number>();
  if(!bounds||!cells.length)return weights;
  const convert=createProjection(index.crs).convert,[w,s,e,n]=bounds;
  const scale=1/(2*Math.PI*6371008.8*Math.cos((s+n)/2*Math.PI/180));
  const native=(lng:number,lat:number)=>convert.inverse([lng-offset[0]*scale*360,Math.atan(Math.sinh(Math.PI*(1-2*((1-Math.log(Math.tan(Math.PI/4+lat*Math.PI/360))/Math.PI)/2+offset[1]*scale))))*180/Math.PI]);
  const points=[[w,s],[w,n],[e,s],[e,n]].map(([lng,lat])=>native(lng,lat));
  const lo=[0,1].map(a=>Math.min(...points.map(p=>p[a]))),hi=[0,1].map(a=>Math.max(...points.map(p=>p[a]))),size=index.cellSize;
  const areas=cells.map(([x,y])=>Math.max(0,Math.min((x+1)*size,hi[0])-Math.max(x*size,lo[0]))*Math.max(0,Math.min((y+1)*size,hi[1])-Math.max(y*size,lo[1])));
  const total=areas.reduce((a,b)=>a+b,0);
  cells.forEach((cell,i)=>weights.set(cell.join('/'),total ? .1/cells.length+.9*areas[i]/total : 1/cells.length));
  return weights;
}
type Entry={stream: CopcStream; ids: Set<string>; activity?: SourceActivity; error?: string};
export class CopcGrid implements SourceSession {
  private index?: CopcGridIndex|CopcFileIndex;
  private starting=false;
  private view?: PluginView;
  private offset: [number,number,number]=[0,0,0];
  private entries=new Map<string,Entry>();
  private abort=new AbortController();
  private timer?: ReturnType<typeof setTimeout>;
  private active=true;
  private disposed=false;
  private memory:number;
  private planned=1;
  private shares=new Map<string,number>();
  private pool:CopcPool;
  constructor(private indexUrl:string,private context:SourceContext){this.memory=context.memory;this.pool=new CopcPool(context.workerUrl);}
  async start(){
    if(this.starting||this.index||this.disposed||!this.active)return;this.starting=true;const signal=this.abort.signal;
    this.context.report('COPC: reading file index…',undefined,{phase:'reading'});
    try{const data=await fetchBounded(this.indexUrl,MAX_INDEX_BYTES,signal);if(this.disposed||signal.aborted)return;const json=JSON.parse(new TextDecoder().decode(data));this.index=json.version===2?parseCopcFiles(json):parseCopcGrid(json);this.context.cloud.clear();this.schedule();}
    catch(e){if(!signal.aborted)this.context.report(String(e));}finally{this.starting=false;if(signal.aborted&&this.active&&!this.disposed&&!this.index)void this.start();}
  }
  setView(view:PluginView,offset:[number,number,number]){this.view=view;this.offset=[...offset];this.schedule();}
  setBudget(value:number){this.memory=Math.max(64,Math.min(512,value));this.refresh();}
  pause(){this.active=false;clearTimeout(this.timer);this.timer=undefined;this.abort.abort();for(const e of this.entries.values())e.stream.pause();this.pool.cancel();}
  resume(){if(this.disposed)return;this.active=true;this.abort=new AbortController();for(const e of this.entries.values())e.stream.resume();if(!this.index)void this.start();else this.schedule();}
  fit(){if(this.index)this.context.cloud.fit(this.index.version===2?copcFileExtent(this.index):[13.3,45.4,16.7,46.9]);}
  private label(){return this.index?.version===2?this.index.name:'LSS/ARSO';}
  dispose(){this.disposed=true;this.pause();for(const e of this.entries.values())e.stream.dispose();this.entries.clear();}
  private capacity(){return Math.max(0,Math.min(2000000,Math.floor((this.memory-48)*1048576/96)));}
  private schedule(){if(this.active&&!this.disposed&&!this.timer)this.timer=setTimeout(()=>{this.timer=undefined;this.refresh();},300);}
  private refresh(){
    if(!this.active||this.disposed||!this.index||!this.view)return;
    if(!this.view.bounds||!this.view.center){this.context.report('Automatic tiles require an updated editor. Reload the editor.');return;}
    // A focused building bounds the source area even when a pitched camera reports
    // a low map zoom. In overview, keep loaded sessions through small zoom changes.
    const loadArea=!!this.view.region || this.view.zoom>=(this.entries.size ? 15 : 16);
    const limit=Math.min(4,Math.max(1,Math.floor((this.memory-48)/16))),retained=new Set(this.entries.keys());
    const cells=this.index.version===1&&loadArea?selectGridTiles(this.index,this.view,this.offset,limit,retained):[];
    const files:CopcFile[]=!loadArea?[]:this.index.version===2?selectCopcFiles(this.index,this.view,this.offset,limit,retained):cells.map(([x,y])=>({id:`${x}/${y}`,url:httpUrl((this.index as CopcGridIndex).urlTemplate.replace('{x}',String(x)).replace('{y}',String(y)),this.index!.baseUrl),bounds:[0,0,0,0,0,0]}));
    const wanted=new Set(files.map(f=>f.id));
    for(const [key,e]of this.entries)if(!wanted.has(key)){e.stream.dispose();this.entries.delete(key);}
    if(!loadArea){this.pool.cancel();this.context.report(`${this.label()}: zoom in to level 16 to load visible files.`);return;}
    this.planned=Math.max(1,files.length);
    this.shares=this.index.version===2?fileShares(this.index,this.view,this.offset,files):tileShares(this.index,this.view,this.offset,cells);
    // Shrink existing allocations before adding new sessions, preserving the aggregate budget.
    for(const e of this.entries.values()){e.stream.setBudget(this.memory);e.stream.setView(this.view,this.offset);}
    for(const file of files){
      const key=file.id;if(this.entries.has(key))continue;
      const ids=new Set<string>(),prefix=`grid:${key}:`,cloud=this.context.cloud;
      const owned={...cloud,setData:()=>{throw Error('Grid clouds use incremental blocks');},setChunk:(id:string,data:Parameters<typeof cloud.setChunk>[1])=>{cloud.setChunk(prefix+id,data);ids.add(id);},removeChunk:(id:string)=>{cloud.removeChunk(prefix+id);ids.delete(id);},setChunkVisible:(id:string,on:boolean)=>cloud.setChunkVisible(prefix+id,on),clear:()=>{for(const id of ids)cloud.removeChunk(prefix+id);ids.clear();},fit:()=>{}};
      const url=file.url;
      const entry:Entry={ids,stream:undefined!};
      entry.stream=new CopcStream(url,this.index.crs,owned,this.context.workerUrl,(text,spacing,activity)=>{if(this.disposed||this.entries.get(key)!==entry)return;entry.activity=activity;if(/Error:|Failed|HTTP|exceeds|Unsupported/.test(text))entry.error=text;this.report();},this.memory,{pointLimit:()=>Math.floor(this.capacity()*(this.shares.get(key)??1/this.planned)),blockLimit:()=>Math.max(1,Math.floor(128*(this.shares.get(key)??1/this.planned))),metadataBytes:2*1048576,run:this.pool.run,decode:this.pool.decode});
      this.entries.set(key,entry);entry.stream.setView(this.view,this.offset);void entry.stream.start();
    }
    this.report();
  }
  private report(){
    if(!this.active||this.disposed)return;
    const stats=[...this.entries.values()].map(e=>e.stream.stats()),points=stats.reduce((s,v)=>s+v.points,0),resident=stats.reduce((s,v)=>s+v.resident,0),blocks=stats.reduce((s,v)=>s+v.blocks,0),activity=[...this.entries.values()].find(e=>e.activity)?.activity,error=[...this.entries.values()].find(e=>e.error)?.error,spacing=Math.min(...stats.map(v=>v.spacing));
    this.context.report(`${this.label()}: ${points.toLocaleString()} points · ${stats.filter(s=>s.points>0).length}/${this.entries.size} tiles · L${Math.max(0,...stats.map(s=>s.depth))} · ${blocks} blocks · ~${Math.ceil(48+resident*96/1048576)} / ${this.memory} MiB${!this.entries.size?' · no coverage in view':''}${stats.some(s=>s.limited)?' · detail limited by budget':''}${activity?' · loading…':''}${error?' · '+error:''}`,Number.isFinite(spacing)?spacing:undefined,activity);
  }
}
