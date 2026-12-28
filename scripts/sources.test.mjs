import assert from 'node:assert/strict';
import {test} from 'node:test';
import {createServer} from 'vite';
import {lasFixture} from './helpers/las-fixture.mjs';
const vite=await createServer({configFile:false,server:{middlewareMode:true,ws:false,watch:null},appType:'custom'});
try{
 const {resolveCrs,coordinateSystems}=await vite.ssrLoadModule('/src/crs.ts');
 const {projectPoints}=await vite.ssrLoadModule('/src/decode.ts');
 const {sources}=await vite.ssrLoadModule('/src/sources/catalog.ts');
 const {parseTileIndex,localTiles}=await vite.ssrLoadModule('/src/sources/tiles.ts');
 const {TileStream}=await vite.ssrLoadModule('/src/sources/tile-stream.ts');
 const {fetchBounded}=await vite.ssrLoadModule('/src/sources/fetch.ts');
 test('shared CRS registry includes D96/TM and explicit custom definitions',()=>{
  assert.equal(new Set(coordinateSystems.map(c=>c.id)).size,coordinateSystems.length);
  assert.equal(sources.find(s=>s.id==='clss').crs,'EPSG:3794');
  // Independent reference: pyproj Transformer 3794 → 4326, always_xy.
  const p=projectPoints(new Float64Array([462000,102000,123]),'EPSG:3794');
  assert.ok(Math.abs(p.origin[0]-14.508893583845406)<1e-8);assert.ok(Math.abs(p.origin[1]-46.056742633758454)<1e-8);assert.equal(p.origin[2],123);
  assert.equal(resolveCrs('epsg:4326'),'EPSG:4326');
  assert.throws(()=>resolveCrs('EPSG:999999'),/Unknown/);
  const custom='+proj=utm +zone=33 +datum=WGS84 +units=m +no_defs';assert.equal(resolveCrs(custom),custom);
  const feet=projectPoints(new Float64Array([1640419.9475,0,10]),'+proj=utm +zone=33 +datum=WGS84 +units=ft +no_defs');assert.ok(Math.abs(feet.origin[2]-3.048)<1e-10);
 });
 test('tile index validates bounds, URLs, sizes and unique IDs',()=>{
  const valid={version:1,crs:'EPSG:3794',tiles:[{id:'one',url:'one.laz',bytes:1000,bounds:[462000,102000,0,463000,103000,300]}]};
  const set=parseTileIndex(valid,'https://data.example/tiles/index.json','EPSG:4326');assert.equal(set.tiles.length,1);assert.match(set.crs,/tmerc/);
  for(const data of [{...valid,version:2},{...valid,tiles:[...valid.tiles,...valid.tiles]},{...valid,tiles:[{...valid.tiles[0],bytes:1e10}]},{...valid,tiles:[{...valid.tiles[0],url:'file:///secret'}]},{...valid,tiles:[{...valid.tiles[0],bounds:[1,2,3,0,0,0]}]}])assert.throws(()=>parseTileIndex(data,'https://example.test/','EPSG:3794'));
 });
 test('local tile metadata reads headers before full file loading',async()=>{
  const file=new File([lasFixture()],'synthetic.las');let fullReads=0;const real=file.arrayBuffer.bind(file);file.arrayBuffer=()=>{fullReads++;return real()};
  const set=await localTiles([file],'EPSG:3794',new AbortController().signal);
  assert.equal(fullReads,0);assert.deepEqual(set.tiles[0].bounds,[462000,102000,0,462495,102495,0]);
  await set.tiles[0].read(new AbortController().signal);assert.equal(fullReads,1);
 });
 test('bounded ordinary download rejects oversized chunked responses',async()=>{
  const original=globalThis.fetch;try{globalThis.fetch=async()=>new Response(new Uint8Array(100));await assert.rejects(fetchBounded('https://example.test/a',10,new AbortController().signal),/budget/);}finally{globalThis.fetch=original;}
 });
 test('tile scheduling selects visible files, excludes indivisible files above budget and evicts buffers',async()=>{
  const original=globalThis.fetch,removed=[],loaded=new Map(),reports=[];
  const cloud={setChunk(id,d){loaded.set(id,d.positions.length/3)},removeChunk(id){removed.push(id);loaded.delete(id)},setChunkVisible(){},fit(){},clear(){}};
  const tile=(id,x,bytes=1000)=>({id,bounds:[x,0,0,x+.1,.1,1],bytes,read:async()=>new ArrayBuffer(bytes)});
  const stream=new TileStream({name:'test',crs:'EPSG:4326',tiles:[tile('a',0),tile('b',100),tile('huge',0,192*1048576)]},{cloud,workerUrl:new URL('https://example.test/worker.js'),crs:'EPSG:4326',memory:64,report:(t,s,a)=>reports.push({t,a})});
  stream.schedule=()=>{};await stream.start();
  stream.setView({matrix:[1000,0,0,0,0,1000,0,0,0,0,1,0,-500,-500,0,1],width:1000,height:1000,zoom:15},[0,0,0]);
  assert.deepEqual(stream.plan().selected.map(t=>t.id),['a']);assert.equal(stream.plan().tooLarge,true);
  stream.decode=async(b,q)=>({origin:[0,0,0],positions:new Float32Array(Math.min(q,100)*3),spacing:.1});
  try{await stream.pump();assert.equal(loaded.has('a'),true);assert.ok(reports.some(r=>r.a?.phase==='loading'));assert.ok(reports.some(r=>r.a?.phase==='decoding'));await stream.pump();assert.equal(reports.at(-1).a,undefined);stream.pause();stream.resume();stream.dispose();assert.equal(loaded.size,0);assert.deepEqual(removed,['a']);}finally{globalThis.fetch=original;stream.dispose();}
 });
}finally{await vite.close()}
