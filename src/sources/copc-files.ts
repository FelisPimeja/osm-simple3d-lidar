import {createProjection, resolveCrs} from '../crs';
import {projector, screenBox, intersectsRegion, type Bounds3} from '../copc-plan';
import type {PluginView} from '../editor-api';
import {httpUrl} from './fetch';
export interface CopcFile {id:string;url:string;bounds:Bounds3;pointCount?:number}
export interface CopcFileIndex {version:2;name:string;crs:string;baseUrl:string;files:CopcFile[];attribution:string;licenseUrl?:string;sourceUrl?:string;acquisition?:string;verticalDatum?:string}
export function parseCopcFiles(value:unknown):CopcFileIndex {
  const data=value as CopcFileIndex;
  if(!data||data.version!==2||typeof data.name!=='string'||!data.name.trim()||data.name.length>200||typeof data.crs!=='string'||!Array.isArray(data.files)||!data.files.length||data.files.length>50000)throw Error('Invalid COPC file index');
  resolveCrs(data.crs);const baseUrl=httpUrl(data.baseUrl),ids=new Set<string>(),project=projector(data.crs);
  if(typeof data.attribution!=='string'||!data.attribution.trim()||data.attribution.length>2000)throw Error('COPC index requires attribution');
  for(const key of ['licenseUrl','sourceUrl'] as const)if(data[key]!==undefined)httpUrl(data[key]!);
  for(const key of ['acquisition','verticalDatum'] as const)if(data[key]!==undefined&&(typeof data[key]!=='string'||data[key]!.length>1000))throw Error('Invalid COPC source metadata');
  const files=data.files.map(file=>{
    if(!file||typeof file.id!=='string'||!file.id||file.id.length>140||!/^[a-zA-Z0-9._/-]+$/.test(file.id)||ids.has(file.id)||typeof file.url!=='string'||!file.url)throw Error('Invalid or duplicate COPC file id');
    const b=file.bounds;
    if(!Array.isArray(b)||b.length!==6||!b.every(v=>typeof v==='number'&&Number.isFinite(v))||[0,1,2].some(i=>b[i]>b[i+3]))throw Error('Invalid COPC file bounds');
    if(file.pointCount!==undefined&&(!Number.isSafeInteger(file.pointCount)||file.pointCount<1))throw Error('Invalid COPC file point count');
    for(const x of [b[0],b[3]])for(const y of [b[1],b[4]])project.world(x,y,0);
    ids.add(file.id);return {...file,url:httpUrl(file.url,baseUrl),bounds:[...b] as Bounds3};
  });
  return {...data,baseUrl,files};
}
function nativeView(index:CopcFileIndex,view:PluginView,offset:[number,number,number]) {
  const bounds=view.region??view.bounds;if(!bounds)return;
  const [w,s,e,n]=bounds,convert=createProjection(index.crs).convert;
  const points=[[w,s],[w,n],[e,s],[e,n],[(w+e)/2,s],[(w+e)/2,n],[w,(s+n)/2],[e,(s+n)/2]].map(([lng,lat])=>{
    const scale=1/(2*Math.PI*6371008.8*Math.cos(lat*Math.PI/180));
    const y=(1-Math.log(Math.tan(Math.PI/4+lat*Math.PI/360))/Math.PI)/2+offset[1]*scale;
    return convert.inverse([lng-offset[0]*scale*360,Math.atan(Math.sinh(Math.PI*(1-2*y)))*180/Math.PI]);
  });
  return [Math.min(...points.map(p=>p[0])),Math.min(...points.map(p=>p[1])),Math.max(...points.map(p=>p[0])),Math.max(...points.map(p=>p[1]))];
}
function overlap(bounds:Bounds3,area:number[]) {
  return Math.max(0,Math.min(bounds[3],area[2])-Math.max(bounds[0],area[0]))*Math.max(0,Math.min(bounds[4],area[3])-Math.max(bounds[1],area[1]));
}
export function selectCopcFiles(index:CopcFileIndex,view:PluginView,offset:[number,number,number],limit=4,retained:ReadonlySet<string>=new Set()) {
  const area=nativeView(index,view,offset);if(!area)return [];
  const project=projector(index.crs),margin=Math.max(area[2]-area[0],area[3]-area[1])*.25;
  return index.files.flatMap(file=>{
    const b=file.bounds;
    if(b[3]<area[0]-margin||b[0]>area[2]+margin||b[4]<area[1]-margin||b[1]>area[3]+margin)return [];
    const corners=new Float64Array(32);let i=0;
    for(const x of [b[0],b[3]])for(const y of [b[1],b[4]])for(const z of [b[2],b[5]]){corners.set(project.world(x,y,z),i);i+=4;}
    if(!intersectsRegion(corners,view,offset))return [];
    const screen=screenBox(corners,view,offset);if(!screen)return [];
    const coverage=overlap(b,area)/Math.max(1,Math.min((b[3]-b[0])*(b[4]-b[1]),(area[2]-area[0])*(area[3]-area[1])));
    return [{file,screen,coverage,retained:retained.has(file.id)}];
  }).sort((a,b)=>b.coverage-a.coverage||a.screen.distance-b.screen.distance||a.screen.depth-b.screen.depth||Number(b.retained)-Number(a.retained)||a.file.id.localeCompare(b.file.id)).slice(0,limit).map(v=>v.file);
}
export function fileShares(index:CopcFileIndex,view:PluginView,offset:[number,number,number],files:CopcFile[]) {
  const area=nativeView(index,view,offset),shares=new Map<string,number>();if(!area||!files.length)return shares;
  const areas=files.map(f=>overlap(f.bounds,area)),total=areas.reduce((a,b)=>a+b,0);
  files.forEach((f,i)=>shares.set(f.id,total ? .1/files.length+.9*areas[i]/total : 1/files.length));return shares;
}
export function copcFileExtent(index:CopcFileIndex):[number,number,number,number] {
  const lo=[0,1].map(a=>Math.min(...index.files.map(f=>f.bounds[a]))),hi=[0,1].map(a=>Math.max(...index.files.map(f=>f.bounds[a+3]))),project=projector(index.crs);
  const corners=[[lo[0],lo[1]],[lo[0],hi[1]],[hi[0],lo[1]],[hi[0],hi[1]],[(lo[0]+hi[0])/2,lo[1]],[(lo[0]+hi[0])/2,hi[1]]].map(([x,y])=>project.ll(x,y));
  return [Math.min(...corners.map(p=>p[0])),Math.min(...corners.map(p=>p[1])),Math.max(...corners.map(p=>p[0])),Math.max(...corners.map(p=>p[1]))];
}
