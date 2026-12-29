import assert from 'node:assert/strict';
import {test} from 'node:test';
import {readFile} from 'node:fs/promises';
import {createServer} from 'vite';
const vite=await createServer({configFile:false,server:{middlewareMode:true,ws:false,watch:null},appType:'custom'});
try{
 const {parseCopcFiles,selectCopcFiles,fileShares,copcFileExtent}=await vite.ssrLoadModule('/src/sources/copc-files.ts');
 const {CopcGrid}=await vite.ssrLoadModule('/src/sources/copc-grid.ts');
 const {projector}=await vite.ssrLoadModule('/src/copc-plan.ts');
 const example={version:2,name:'Survey',crs:'EPSG:3857',baseUrl:'https://example.test/cloud/',attribution:'Provider, public domain',files:[{id:'survey-a',url:'a.copc.laz',bounds:[-20,-20,0,20,20,20]},{id:'overlap-b',url:'b.copc.laz',bounds:[-10,-10,0,30,15,20]},{id:'far',url:'far.copc.laz',bounds:[10000,10000,0,10100,10100,20]}]};
 const index=parseCopcFiles(example),origin=projector('EPSG:4326').world(0,0,0),s=origin[3],sx=1/(100*s);
 const view={matrix:[sx,0,0,0,0,sx,0,0,0,0,sx,0,-origin[0]*sx,-origin[1]*sx,0,1],width:800,height:800,zoom:19,bounds:[-.0001,-.0001,.0001,.0001],center:[0,0]};
 test('file index validates URLs, ids, CRS, finite ordered bounds and attribution',()=>{
  assert.equal(index.files[0].url,'https://example.test/cloud/a.copc.laz');
  for(const invalid of [{...example,files:[]},{...example,files:[example.files[0],example.files[0]]},{...example,files:[{...example.files[0],bounds:[0,0,0,-1,2,2]}]},{...example,files:[{...example.files[0],bounds:[0,0,0,Infinity,1,1]}]},{...example,files:[{...example.files[0],url:'https://user:password@example.test/a'}]},{...example,files:[{...example.files[0],url:'javascript:alert(1)'}]},{...example,crs:'unknown'},{...example,attribution:''}])assert.throws(()=>parseCopcFiles(invalid));
 });
 test('explicit non-square and overlapping files are selected independently and respect offsets',()=>{
  const files=selectCopcFiles(index,view,[0,0,0]);assert.equal(files.length,2);assert.ok(files.some(f=>f.id==='survey-a'));assert.ok(files.some(f=>f.id==='overlap-b'));
  assert.deepEqual(selectCopcFiles(index,view,[5000,0,0]),[]);
  const shares=fileShares(index,view,[0,0,0],files);assert.ok(Math.abs([...shares.values()].reduce((a,b)=>a+b,0)-1)<1e-10);
  const extent=copcFileExtent(index);assert.ok(extent[0]<0&&extent[2]>.09);
 });
 test('real NOAA and EA indices preserve metadata bounds and declare fallback CRS',async()=>{
  for(const [name,count,crs,needle] of [['noaa-tampa-2021',3180,'EPSG:32617','20210126_341500e_3046000n_epsg32617'],['ea-england-2022',5887,'EPSG:27700','NU0444ne_P_12498_20220119_20220119']]){
   const bytes=await readFile(new URL(`../public/sources/${name}.json`,import.meta.url));assert.ok(bytes.length<4*1048576);
   const data=parseCopcFiles(JSON.parse(bytes));assert.equal(data.files.length,count);assert.equal(data.crs,crs);assert.ok(data.licenseUrl&&data.sourceUrl&&data.acquisition&&data.verticalDatum);
   const file=data.files.find(f=>f.id===needle);assert.ok(file);assert.ok(file.bounds[0]<file.bounds[3]&&file.bounds[1]<file.bounds[4]);
   if(name.startsWith('noaa'))assert.equal(file.bounds[1],3045499.995);
  }
 });
 test('file sessions namespace overlapping nodes, enforce budgets, fit own coverage and release on source disposal',()=>{
  const chunks=new Map(),reports=[],fits=[];
  const cloud={setChunk:(id,data)=>chunks.set(id,data),removeChunk:id=>chunks.delete(id),setChunkVisible(){},clear:()=>chunks.clear(),fit:b=>fits.push(b)};
  const grid=new CopcGrid('https://example.test/index.json',{cloud,workerUrl:new URL('https://example.test/worker.js'),crs:'EPSG:27700',memory:128,report:(...args)=>reports.push(args)});
  grid.index=index;grid.view=view;grid.schedule=()=>{};
  const fetch=globalThis.fetch;globalThis.fetch=async()=>{throw Error('offline test')};
  try{
   grid.refresh();assert.equal(grid.entries.size,2);
   const streams=[...grid.entries.values()].map(e=>e.stream);assert.ok(streams.reduce((sum,s)=>sum+s.capacity(),0)<=grid.capacity());assert.ok(streams.reduce((sum,s)=>sum+s.options.blockLimit(),0)<=128);
   for(const stream of streams){assert.equal(stream.fallback,'EPSG:3857');stream.cloud.setChunk('same-key',{positions:new Float32Array(3)});stream.resident.set('same-key',{node:{pointCount:1,depth:0,corners:new Float64Array()},used:1,spacing:1});}
   assert.equal(chunks.size,2);grid.fit();assert.deepEqual(fits.at(-1),copcFileExtent(index));
   grid.setBudget(64);assert.equal(grid.entries.size,1);assert.equal(chunks.size,1);
   grid.dispose();assert.equal(chunks.size,0);
  }finally{grid.dispose();globalThis.fetch=fetch}
 });
}finally{await vite.close()}
