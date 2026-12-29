import { createProjection } from './crs';
import type { PluginView } from './editor-api';
export const POINT_BYTES = 96, RESERVE_BYTES = 32 * 1024 * 1024, MAX_BLOCKS = 128;
export const pointCapacity = (mib: number) => Math.min(2_000_000, Math.floor((mib * 1024 * 1024 - RESERVE_BYTES) / POINT_BYTES));
export type Bounds3 = [number, number, number, number, number, number];
export interface StreamNode { key: string; depth: number; pointCount: number; sourcePointCount?: number; pointDataOffset: number; pointDataLength: number; corners: Float64Array }
export interface PageNode { key: string; pageOffset: number; pageLength: number; corners: Float64Array }
const circumference = 2 * Math.PI * 6371008.8;
export function projector(crs: string) {
  const { convert, zScale } = createProjection(crs);
  const ll = (x: number, y: number) => convert.forward([x, y]);
  const world = (x: number, y: number, z: number) => {
    const [lng, lat] = ll(x, y);
    if (!Number.isFinite(lng) || !Number.isFinite(lat) || Math.abs(lat) > 85 || Math.abs(lng) > 180) throw new Error('COPC coordinates outside map range; check CRS');
    const s = 1 / (circumference * Math.cos(lat * Math.PI / 180));
    return [(lng + 180) / 360, (1 - Math.log(Math.tan(Math.PI / 4 + lat * Math.PI / 360)) / Math.PI) / 2, z * zScale * s, s];
  };
  return { ll, world, zScale };
}
export function nodeCorners(key: string, cube: Bounds3, bounds: Bounds3, project: ReturnType<typeof projector>): Float64Array {
  const [depth, x, y, z] = key.split('-').map(Number);
  if (![depth, x, y, z].every(Number.isSafeInteger) || depth < 0 || depth > 30 || [x, y, z].some(v => v < 0 || v >= 2 ** depth)) throw new Error('Invalid COPC hierarchy key');
  const size = (cube[3] - cube[0]) / 2 ** depth, lo = [x, y, z].map((v, i) => Math.max(bounds[i], cube[i] + v * size)), hi = [x, y, z].map((v, i) => Math.min(bounds[i + 3], cube[i] + (v + 1) * size));
  if (lo.some((v, i) => v > hi[i])) return new Float64Array();
  const out = new Float64Array(32); let index = 0;
  for (const a of [0, 1]) for (const b of [0, 1]) for (const c of [0, 1]) { out.set(project.world(a ? hi[0] : lo[0], b ? hi[1] : lo[1], c ? hi[2] : lo[2]), index); index += 4; }
  return out;
}
/** Homogeneous frustum rejection includes height and camera pitch, unlike a ground-only bbox. */
export function screenBox(corners: Float64Array, view: PluginView, offset: [number, number, number]) {
  if (!corners.length) return;
  const m = view.matrix, clip: number[][] = [];
  for (let i = 0; i < corners.length; i += 4) {
    const s = corners[i + 3], x = corners[i] + offset[0] * s, y = corners[i + 1] - offset[1] * s, z = corners[i + 2] + offset[2] * s;
    clip.push([0, 1, 2, 3].map(r => m[r] * x + m[r + 4] * y + m[r + 8] * z + m[r + 12]));
  }
  if ([0, 1, 2].some(axis => clip.every(p => p[axis] < -p[3]) || clip.every(p => p[axis] > p[3])) || clip.every(p => p[3] <= 0)) return;
  const points = clip.filter(p => p[3] > 0).map(p => [p[0] / p[3], p[1] / p[3]]);
  const xs = points.map(p => p[0]), ys = points.map(p => p[1]);
  const width = (Math.max(...xs) - Math.min(...xs)) * view.width / 2, height = (Math.max(...ys) - Math.min(...ys)) * view.height / 2;
  // Rank the intersection with the viewport, not a projected centre far beyond the near plane.
  let intersection=clip.filter(p=>p[3]>0).map(p=>[p[0]/p[3],p[1]/p[3],p[2]/p[3]]);
  if(clip.length===8){
    const faces=[[0,1,3,2],[4,6,7,5],[0,4,5,1],[2,3,7,6],[0,2,6,4],[1,5,7,3]];
    intersection=[];
    for(const face of faces){
      let polygon=face.map(i=>clip[i]);
      for(const axis of [0,1,2])for(const sign of [-1,1]){
        const out:number[][]=[];
        for(let i=0;i<polygon.length;i++){
          const a=polygon[i],b=polygon[(i+1)%polygon.length],da=a[3]+sign*a[axis],db=b[3]+sign*b[axis];
          if(da>=0)out.push(a);
          if((da>=0)!==(db>=0)){const t=da/(da-db);out.push(a.map((v,j)=>v+(b[j]-v)*t));}
        }
        polygon=out;
      }
      intersection.push(...polygon.filter(p=>p[3]>1e-14).map(p=>[p[0]/p[3],p[1]/p[3],p[2]/p[3]]));
    }
    // The box can contain the frustum without any box face crossing its interior.
    if(!intersection.length)intersection=[[-1,-1,-1],[1,1,1]];
  }
  const ix=intersection.map(p=>p[0]),iy=intersection.map(p=>p[1]);
  const left=Math.max(-1,Math.min(...ix)),right=Math.min(1,Math.max(...ix)),bottom=Math.max(-1,Math.min(...iy)),top=Math.min(1,Math.max(...iy));
  const distance=Math.hypot(left>0?left:right<0?-right:0,bottom>0?bottom:top<0?-top:0);
  return { pixels: Math.max(width, height), distance, area:Math.max(0,right-left)*Math.max(0,top-bottom), depth:Math.max(-1,Math.min(...intersection.map(p=>p[2]))) };
}
export function intersectsRegion(corners:Float64Array, view:PluginView, offset:[number,number,number]) {
  if(!view.region)return true;
  const [w,s,e,n]=view.region, loX=(w+180)/360,hiX=(e+180)/360;
  const mercY=(lat:number)=>(1-Math.log(Math.tan(Math.PI/4+lat*Math.PI/360))/Math.PI)/2;
  const loY=mercY(n),hiY=mercY(s),xs=[],ys=[];
  for(let i=0;i<corners.length;i+=4){xs.push(corners[i]+offset[0]*corners[i+3]);ys.push(corners[i+1]-offset[1]*corners[i+3]);}
  return xs.length>0&&Math.min(...xs)<=hiX&&Math.max(...xs)>=loX&&Math.min(...ys)<=hiY&&Math.max(...ys)>=loY;
}
export function selectNodes(nodes: StreamNode[], view: PluginView, offset: [number, number, number], rootRatio: number, capacity: number, retained: ReadonlySet<string> = new Set()) {
  const visible = nodes.flatMap(node => {
    if(!intersectsRegion(node.corners,view,offset))return [];
    const screen = screenBox(node.corners, view, offset);
    if (!screen || (node.depth > 0 && screen.pixels * rootRatio * 2 < (retained.has(node.key) ? 1.4 : 2))) return [];
    return [{ node, screen }];
  }).sort((a,b)=>b.screen.pixels*(retained.has(b.node.key)?1.1:1)/(1+b.screen.distance)-a.screen.pixels*(retained.has(a.node.key)?1.1:1)/(1+a.screen.distance) || a.screen.depth-b.screen.depth || a.node.depth-b.node.depth || a.node.key.localeCompare(b.node.key));
  const selected: StreamNode[] = [], chosen = new Set<string>(), known = new Map(nodes.map(n => [n.key, n]));
  let count=0,limited=false;
  for(const {node} of visible){
    if(!node.pointCount || chosen.has(node.key))continue;
    // COPC is additive: include the branch's ancestors before buying its detail.
    const [d,x,y,z]=node.key.split('-').map(Number),branch: StreamNode[]=[];
    for(let depth=0;depth<d;depth++){
      const shift=2**(d-depth),key=[depth,Math.floor(x/shift),Math.floor(y/shift),Math.floor(z/shift)].join('-'),parent=known.get(key);
      if(parent?.pointCount&&!chosen.has(key))branch.push(parent);
    }
    branch.push(node);
    const cost=branch.reduce((sum,n)=>sum+n.pointCount,0);
    if(count+cost>capacity||selected.length+branch.length>MAX_BLOCKS){limited=true;continue;}
    for(const n of branch){selected.push(n);chosen.add(n.key);}count+=cost;
  }
  return {selected,limited};
}
