import type { PluginView } from './editor-api';
import { createProjection } from './crs';
export interface CopcRegion { bounds:[number,number,number,number]; offset:[number,number,number] }
/** Conservative native-coordinate search bounds; exact polygon clipping remains in the renderer. */
export function nativeRegion(crs:string,region:CopcRegion) {
  const convert=createProjection(crs).convert,[w,s,e,n]=region.bounds;
  // Expand in geographic metres before projection: native units may be degrees or feet.
  const latPad=180/(Math.PI*6371008.8), lngPad=latPad/Math.cos(Math.max(Math.abs(s),Math.abs(n))*Math.PI/180);
  const west=w-lngPad,east=e+lngPad,south=s-latPad,north=n+latPad;
  const points=[[west,south],[west,north],[east,south],[east,north],[(west+east)/2,south],[(west+east)/2,north],[west,(south+north)/2],[east,(south+north)/2]].map(([lng,lat])=>{
    const scale=1/(2*Math.PI*6371008.8*Math.cos(lat*Math.PI/180));
    const x=(lng+180)/360-region.offset[0]*scale;
    const y=(1-Math.log(Math.tan(Math.PI/4+lat*Math.PI/360))/Math.PI)/2+region.offset[1]*scale;
    return convert.inverse([x*360-180,Math.atan(Math.sinh(Math.PI*(1-2*y)))*180/Math.PI]);
  });
  const loX=Math.min(...points.map(p=>p[0])),hiX=Math.max(...points.map(p=>p[0]));
  const loY=Math.min(...points.map(p=>p[1])),hiY=Math.max(...points.map(p=>p[1]));
  return (x:number,y:number)=>x>=loX&&x<=hiX&&y>=loY&&y<=hiY;
}

/** Padded, quantized viewport crop: small camera changes reuse decoded blocks. */
export function decodeBounds(view?: PluginView): [number,number,number,number] | undefined {
  if(view?.region)return [...view.region];
  if(!view?.bounds)return;
  const [w,s,e,n]=view.bounds;
  if(![w,s,e,n].every(Number.isFinite)||e<=w||n<=s||e-w>30||n-s>30)return;
  const dx=2**Math.floor(Math.log2(Math.max(e-w,1e-8))),dy=2**Math.floor(Math.log2(Math.max(n-s,1e-8)));
  return [Math.max(-180,(Math.floor(w/dx)-1)*dx),Math.max(-85,(Math.floor(s/dy)-1)*dy),Math.min(180,(Math.ceil(e/dx)+1)*dx),Math.min(85,(Math.ceil(n/dy)+1)*dy)];
}
