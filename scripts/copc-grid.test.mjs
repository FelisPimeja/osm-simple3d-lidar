import assert from 'node:assert/strict';
import {test} from 'node:test';
import {createServer} from 'vite';
import {readFile} from 'node:fs/promises';
const vite=await createServer({configFile:false,server:{middlewareMode:true,ws:false,watch:null},appType:'custom'});
try{
 const {parseCopcGrid,selectGridTiles,CopcGrid,tileShares}=await vite.ssrLoadModule('/src/sources/copc-grid.ts');
 const {CopcPool}=await vite.ssrLoadModule('/src/sources/copc-pool.ts');
 const index=parseCopcGrid(JSON.parse(await readFile(new URL('../public/sources/slovenia-lss.json',import.meta.url))));
 const {projector}=await vite.ssrLoadModule('/src/copc-plan.ts');
 const origin=projector('EPSG:4326').world(14.505,46.06,0),m=origin[3],sx=1/(1500*m),sy=1/(1000*m),sz=1/(5000*m);
 const matrix=[sx,0,0,0,0,sy,0,0,0,0,sz,0,-origin[0]*sx,-origin[1]*sy,0,1];
 const view={matrix,width:1000,height:800,zoom:18,bounds:[14.49,46.05,14.52,46.07],center:[14.505,46.06]};
 test('published compact index matches actual Slovenia cells and selects viewport neighbours',()=>{
  assert.equal(index.tiles.length,21261);assert.ok(index.tiles.some(([x,y])=>x===462&&y===101));
  const selected=selectGridTiles(index,view,[0,0,0]);assert.equal(selected.length,4);assert.ok(selected.every(([x,y])=>x>=460&&x<=464&&y>=100&&y<=104));
  const outside={...view,bounds:[-5.13,55.53,-5.11,55.55],center:[-5.12,55.54]};assert.deepEqual(selectGridTiles(index,outside,[0,0,0]),[]);
  assert.notDeepEqual(selectGridTiles(index,view,[2000,0,0]),selected);
  assert.throws(()=>parseCopcGrid({...index,tiles:[[1,2],[1,2]]}),/duplicate/);
 });
 test('shared pool serialises jobs even after errors',async()=>{
  const pool=new CopcPool(new URL('https://example.test/worker.js')),seen=[];let active=0,peak=0;
  const job=n=>pool.run(async()=>{active++;peak=Math.max(peak,active);await Promise.resolve();seen.push(n);active--;if(n===1)throw Error('test')});
  const result=await Promise.allSettled([job(1),job(2),job(3)]);assert.equal(result[0].status,'rejected');assert.deepEqual(seen,[1,2,3]);assert.equal(peak,1);pool.cancel();
 });
 test('grid partitions point/block budgets, namespaces chunks and frees retired tiles',()=>{
  const chunks=new Map(),reports=[],cloud={setChunk:(id,data)=>chunks.set(id,data),removeChunk:id=>chunks.delete(id),setChunkVisible(){},clear:()=>chunks.clear(),fit(){},setData(){},setPointSize(){},setOffset(){},setVisible(){}};
  const grid=new CopcGrid('https://example.test/index.json',{cloud,workerUrl:new URL('https://example.test/worker.js'),crs:'EPSG:3794',memory:128,report:(...args)=>reports.push(args)});
  grid.index=index;grid.view=view;grid.schedule=()=>{};
  const originalFetch=globalThis.fetch;globalThis.fetch=async()=>{throw new Error('test: no network')};
  // Avoid network; exercise the real session allocation and disposal paths.
  grid.refresh();
  assert.equal(grid.entries.size,4);
  const sessions=[...grid.entries.values()].map(e=>e.stream);
  assert.ok(sessions.reduce((sum,s)=>sum+s.capacity(),0)<=grid.capacity());
  assert.ok(sessions.reduce((sum,s)=>sum+s.options.blockLimit(),0)<=128);
  for(const s of sessions){s.cloud.setChunk('same-key',{positions:new Float32Array(3)});s.resident.set('same-key',{node:{key:'same-key',depth:0,pointCount:1,corners:new Float64Array([0,0,0,1e-6])},used:0,spacing:1});}
  assert.equal(chunks.size,4);
  grid.setBudget(64);assert.equal(grid.entries.size,1);assert.equal(chunks.size,1);
  const retained=[...grid.entries.values()][0].stream;
  grid.setView({...view,zoom:15.53},[0,0,0]);grid.refresh();assert.equal(grid.entries.size,1);assert.equal([...grid.entries.values()][0].stream,retained);assert.equal(chunks.size,1);
  grid.setView({...view,zoom:14},[0,0,0]);grid.refresh();assert.equal(grid.entries.size,0);assert.equal(chunks.size,0);assert.match(reports.at(-1)[0],/zoom in/);
  grid.dispose();globalThis.fetch=originalFetch;
 });
 test('building region keeps the same boundary tiles while zoom changes the viewport',()=>{
  const focused={...view,region:[14.5049,46.0599,14.5051,46.0601]};
  const a=selectGridTiles(index,focused,[0,0,0]);
  const b=selectGridTiles(index,{...focused,zoom:21,bounds:[14.50,46.055,14.51,46.065]},[0,0,0]);
  assert.ok(a.length>=1&&a.length<=4);assert.deepEqual(a,b);
 });
 test('focused building loads below zoom 16 and retains its sessions through the horizon zoom case',()=>{
  const chunks=new Map(),reports=[],cloud={setChunk:(id,data)=>chunks.set(id,data),removeChunk:id=>chunks.delete(id),setChunkVisible(){},clear:()=>chunks.clear(),fit(){},setData(){},setPointSize(){},setOffset(){},setVisible(){}};
  const grid=new CopcGrid('https://example.test/index.json',{cloud,workerUrl:new URL('https://example.test/worker.js'),crs:'EPSG:3794',memory:128,report:(...args)=>reports.push(args)});
  const originalFetch=globalThis.fetch;globalThis.fetch=async()=>{throw new Error('test: no network')};
  grid.index=index;grid.schedule=()=>{};
  const focused={...view,zoom:15.53,region:[14.5049,46.0599,14.5051,46.0601]};
  try{
   grid.setView(focused,[0,0,0]);grid.refresh();assert.ok(grid.entries.size>0);
   const sessions=new Map([...grid.entries].map(([key,e])=>[key,e.stream]));
   for(const zoom of [16.38,15.53,14,18]){
    grid.setView({...focused,zoom},[0,0,0]);grid.refresh();
    assert.equal(grid.entries.size,sessions.size);
    for(const [key,e]of grid.entries)assert.equal(e.stream,sessions.get(key),'same building retains its loaded session');
   }
   grid.setView({...view,zoom:14},[0,0,0]);grid.refresh();assert.equal(grid.entries.size,0);
  }finally{grid.dispose();globalThis.fetch=originalFetch}
 });
 test('close pitched camera keeps the file under the viewport ahead of neighbouring tall boxes',async()=>{
  const close=JSON.parse(await readFile(new URL('./highzoom-view.json',import.meta.url)));
  for(const limit of [1,4]){
   const selected=selectGridTiles(index,close,[0,0,0],limit,new Set(['460/101','461/102','462/100','462/101']));
   assert.deepEqual(selected[0],[461,101]);
  }
 });
 test('visible file receives most of the point budget while margins remain bounded',async()=>{
  const close=JSON.parse(await readFile(new URL('./highzoom-view.json',import.meta.url)));
  const cells=selectGridTiles(index,close,[0,0,0]),shares=tileShares(index,close,[0,0,0],cells);
  assert.ok(shares.get('461/101')>.8);assert.ok([...shares.values()].every(s=>s>0));assert.ok(Math.abs([...shares.values()].reduce((a,b)=>a+b,0)-1)<1e-10);
 });
}finally{await vite.close()}
