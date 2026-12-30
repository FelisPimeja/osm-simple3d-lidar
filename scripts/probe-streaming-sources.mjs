// Opt-in network diagnostic. Uses the exact built Worker and WASM; does not add UI presets.
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {Copc} from 'copc';
import {createServer} from 'vite';

const samples={
 noaa:{url:'https://open-lidar-data.s3.eu-central-1.amazonaws.com/data/US/NOAA/NGS_Topobathy_Lidar_2021_South_Tampa_Bay/copc/20210126_341500e_3046000n_epsg32617.copc.laz',fallback:'+proj=utm +zone=17 +datum=WGS84 +units=m +no_defs',bounds:[-83,27,-82,28]},
 england:{url:'https://open-lidar-data.s3.eu-central-1.amazonaws.com/data/UK/DEFRA/LIDAR_2022/copc/NU0444ne_P_12498_20220119_20220119.copc.laz',fallback:'EPSG:27700',bounds:[-3,54,0,57]},
};
const requested=process.argv.slice(2),names=requested.includes('all')?Object.keys(samples):requested;
if(!names.length){console.log('Usage: npm run sources:probe -- noaa|england|all (network; run npm run build first)');process.exit(0)}
for(const name of names)if(!samples[name])throw Error(`Unknown source: ${name}`);
const original={self:globalThis.self,fetch:globalThis.fetch,importScripts:globalThis.importScripts,XMLHttpRequest:globalThis.XMLHttpRequest};
const workerUrl=new URL('../dist/worker.js',import.meta.url),messages=[];
const vite=await createServer({configFile:false,server:{middlewareMode:true,ws:false,watch:null},appType:'custom'});
try{
 const {createProjection}=await vite.ssrLoadModule('/src/crs.ts');
 const {classificationColor}=await vite.ssrLoadModule('/src/classification.ts');
 globalThis.importScripts=()=>{};
 globalThis.XMLHttpRequest=class{
  open(method,url){this.url=url}
  send(){void readFile(new URL(this.url)).then(data=>{this.status=200;this.response=data.buffer.slice(data.byteOffset,data.byteOffset+data.byteLength);this.onload()},error=>this.onerror(error))}
 };
 globalThis.self={location:{href:workerUrl.href},postMessage:value=>messages.push(value)};
 globalThis.fetch=async(url,options)=>String(url).startsWith('file:')?new Response(await readFile(new URL(url)),{headers:{'Content-Type':'application/wasm'}}):original.fetch(url,options);
 await import(workerUrl.href);
 for(const name of names){
  const sample=samples[name];let bytes=0,requests=0;
  const get=async(begin,end)=>{
   assert.ok(Number.isSafeInteger(begin)&&Number.isSafeInteger(end)&&begin>=0&&end>begin&&end-begin<=8*1048576,'bounded range');
   assert.ok(requests<32&&bytes+end-begin<=8*1048576,'per-source network budget');
   const controller=new AbortController(),timer=setTimeout(()=>controller.abort(),30000);
   try{
    const response=await original.fetch(sample.url,{headers:{Range:`bytes=${begin}-${end-1}`,Origin:'http://127.0.0.1:5173'},signal:controller.signal,credentials:'omit'});requests++;
    if(response.status!==206){await response.body?.cancel();throw Error(`${name}: expected 206; got ${response.status}`)}
    assert.equal(response.headers.get('access-control-allow-origin'),'*','public browser CORS');
    const reader=response.body.getReader(),parts=[];let size=0;
    for(;;){const part=await reader.read();if(part.done)break;size+=part.value.length;if(size>end-begin){await reader.cancel();throw Error('Whole-file/oversized response refused')}parts.push(part.value)}
    assert.equal(size,end-begin,'exact byte range');const data=new Uint8Array(size);let offset=0;for(const part of parts){data.set(part,offset);offset+=part.length}
    bytes+=size;return data;
   }finally{controller.abort();clearTimeout(timer)}
  };
  const copc=await Copc.create(get),crs=copc.wkt||sample.fallback,{zScale}=createProjection(crs);
  const hierarchy=await Copc.loadHierarchyPage(get,copc.info.rootHierarchyPage);
  const entry=Object.entries(hierarchy.nodes).filter(([,n])=>n&&n.pointCount>0&&n.pointCount<=2_000_000&&n.pointCount*copc.header.pointDataRecordLength<=32*1048576).sort((a,b)=>a[1].pointCount-b[1].pointCount)[0];
  assert.ok(entry,'bounded node available in root hierarchy');const [key,node]=entry;
  const buffer=await get(node.pointDataOffset,node.pointDataOffset+node.pointDataLength);
  const decode=async(region)=>{
   messages.length=0;
   await self.onmessage({data:{kind:'copc-node',buffer:buffer.buffer,node,header:copc.header,crs,zScale,maxPoints:10000,region}});
   const result=messages.at(-1);assert.ok(result,'Worker response');assert.equal(result.error,undefined);
   assert.equal(result.positions.length%3,0);assert.equal(result.colors.length,result.positions.length);assert.equal(result.classifications.length,result.positions.length/3);
   assert.ok(result.positions.every(Number.isFinite));
   for(let i=0;i<result.classifications.length;i++)assert.deepEqual(Array.from(result.colors.subarray(i*3,i*3+3)),classificationColor(result.classifications[i]),'real COPC colours match classification');
   return result;
  };
  const data=await decode(),[w,s,e,n]=sample.bounds;
  assert.ok(data.positions.length>0&&data.positions.length<=30000);assert.ok(data.origin[0]>=w&&data.origin[0]<=e&&data.origin[1]>=s&&data.origin[1]<=n,'projected origin matches source region');
  // Exercise the new crop-before-sampling path against the same real compressed block.
  const crop=[data.origin[0]-.00002,data.origin[1]-.00002,data.origin[0]+.00002,data.origin[1]+.00002];
  const cropped=await decode({bounds:crop,offset:[0,0,0]});assert.ok(cropped.positions.length>0,'crop retains the sampled origin');
  console.log(JSON.stringify({source:name,url:sample.url,rangeRequests:requests,downloadedBytes:bytes,sourcePointCount:copc.header.pointCount,node:key,nodePointCount:node.pointCount,decodedPoints:data.positions.length/3,croppedPoints:cropped.positions.length/3,origin:data.origin,classes:[...new Set(data.classifications)].sort((a,b)=>a-b),spacing:data.spacing,zScale,wktPresent:!!copc.wkt,headerBounds:[...copc.header.min,...copc.header.max],rootCube:copc.info.cube},null,2));
 }
}finally{
 Object.assign(globalThis,original);await vite.close();
}
