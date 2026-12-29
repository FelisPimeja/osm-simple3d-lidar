import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createServer } from 'vite';
const vite = await createServer({ configFile: false, server: { middlewareMode: true, ws: false, watch: null }, appType: 'custom' });
try {
 const { readRange } = await vite.ssrLoadModule('/src/range.ts');
 const { selectNodes, pointCapacity, screenBox, projector, nodeCorners } = await vite.ssrLoadModule('/src/copc-plan.ts');
 const { CopcStream } = await vite.ssrLoadModule('/src/copc-stream.ts');
 const view = { matrix: [1,0,0,0,0,1,0,0,0,0,1,0,0,0,0,1], width:1000, height:1000, zoom:10 };
 const corners = (a=-.5,b=.5) => new Float64Array([a,a,0,1e-6,b,b,0,1e-6]);
 const node=(key,count=10,c=corners())=>({key,depth:Number(key.split('-')[0]),pointCount:count,pointDataOffset:100,pointDataLength:4,corners:c});
 test('Range reader refuses whole files, oversized, truncated and incorrect ranges', async()=>{
  const original=globalThis.fetch;
  try {
   globalThis.fetch=async(_,o)=>{assert.equal(o.headers.Range,'bytes=10-13');assert.equal(o.credentials,'omit');return new Response(new Uint8Array([1,2,3,4]),{status:206,headers:{'content-range':'bytes 10-13/100'}})};
   assert.deepEqual([...await readRange('https://example.test/a',10,14)],[1,2,3,4]);
   globalThis.fetch=async()=>new Response('whole',{status:200});
   await assert.rejects(readRange('https://example.test/a',10,14),/whole-file download refused/);
   globalThis.fetch=async()=>new Response('xxxxx',{status:206});
   await assert.rejects(readRange('https://example.test/a',10,14),/more bytes/);
   globalThis.fetch=async()=>new Response('x',{status:206});
   await assert.rejects(readRange('https://example.test/a',10,14),/Truncated/);
   globalThis.fetch=async()=>new Response('xxxx',{status:206,headers:{'content-range':'bytes 11-14/100'}});
   await assert.rejects(readRange('https://example.test/a',10,14),/incorrect/);
   await assert.rejects(readRange('https://example.test/a',0,9*1048576),/limit/);
  }finally{globalThis.fetch=original}
 });
 test('LOD retains additive ancestors, excludes offscreen nodes and obeys budget',()=>{
  const nodes=[node('0-0-0-0',10),node('1-0-0-0',10),node('2-0-0-0',10),node('1-1-0-0',10,corners(2,3))];
  assert.deepEqual(selectNodes(nodes,view,[0,0,0],.001,100).selected.map(n=>n.depth),[0]);
  assert.deepEqual(selectNodes(nodes,view,[0,0,0],.1,100).selected.map(n=>n.depth),[0,1,2]);
  assert.equal(selectNodes(nodes,view,[0,0,0],.1,15).selected.length,1);
  assert.equal(selectNodes(nodes,view,[0,0,0],.1,5).selected.length,0);
  assert.equal(selectNodes(nodes,view,[3e6,0,0],.1,100).selected.length,0);
  assert.equal(screenBox(corners(),{...view,matrix:[1,0,0,0,0,1,0,0,0,0,1,0,0,0,3,1]},[0,0,0]),undefined);
  assert.ok(pointCapacity(64)<pointCapacity(128));assert.equal(pointCapacity(512),2e6);
 });
 test('WKT height units and empty cells are handled',()=>{
  const p=projector('EPSG:4326');assert.equal(p.zScale,1);
  const empty=nodeCorners('1-1-1-1',[0,0,0,2,2,2],[0,0,0,.5,.5,.5],p);
  assert.equal(screenBox(empty,view,[0,0,0]),undefined);
 });
 test('hierarchy pages load lazily and rebuild nodes while evicting old metadata',async()=>{
  const original=globalThis.fetch, requests=[];
  const page=(records)=>{const bytes=new Uint8Array(records.length*32),v=new DataView(bytes.buffer);records.forEach(([key,offset,length,count],i)=>{key.split('-').map(Number).forEach((n,j)=>v.setInt32(i*32+j*4,n,true));v.setBigUint64(i*32+16,BigInt(offset),true);v.setInt32(i*32+24,length,true);v.setInt32(i*32+28,count,true)});return bytes};
  const root=page([['0-0-0-0',1000,4,10],['1-0-0-0',200,32,-1],['1-1-0-0',300,32,-1]]);
  globalThis.fetch=async(_,options)=>{const a=Number(options.headers.Range.match(/bytes=(\d+)/)[1]);requests.push(a);return new Response(a===100?root:page([[a===200?'1-0-0-0':'1-1-0-0',1000,4,10]]),{status:206})};
  const stream=new CopcStream('https://example.test/a','EPSG:4326',{},new URL('https://example.test/worker.js'),()=>{},64);
  stream.project=projector('EPSG:4326');stream.copc={header:{min:[0,0,0],max:[1,1,1]},info:{cube:[0,0,0,1,1,1],rootHierarchyPage:{pageOffset:100,pageLength:96}}};
  try{
   await stream.page({pageOffset:100,pageLength:96});assert.equal(stream.nodes.size,1);assert.equal(stream.pages.size,2);assert.deepEqual(requests,[100]);
   await stream.page({pageOffset:200,pageLength:32});assert.equal(stream.nodes.size,2);assert.equal(stream.pages.size,1);
   stream.metadata.get(200).bytes=8*1048576;
   await stream.page({pageOffset:300,pageLength:32});assert.equal(stream.metadata.has(200),false);assert.equal(stream.nodes.has('1-0-0-0'),false);assert.equal(stream.pages.has('1-0-0-0'),true);
   assert.ok([...stream.metadata.values()].reduce((s,p)=>s+p.bytes,0)<=8*1048576);
  }finally{globalThis.fetch=original;stream.dispose()}
 });
 test('stream evicts LRU buffers and rejects stale decoded nodes after camera move',async()=>{
  const original=globalThis.fetch; globalThis.fetch=async()=>new Response(new Uint8Array(4),{status:206});
  const kept=new Map(),removed=[],visible=new Map();let total=0,max=0;
  const cloud={setChunk(k,d){kept.set(k,d.count);total+=d.count;max=Math.max(max,total)},removeChunk(k){removed.push(k);total-=kept.get(k)??0;kept.delete(k)},setChunkVisible(k,on){visible.set(k,on)},fit(){},clear(){}};
  const stream=new CopcStream('https://example.test/a','EPSG:4326',cloud,new URL('https://example.test/worker.js'),()=>{},64);
  stream.schedule=()=>{};stream.ready=true;stream.view=view;stream.project={};stream.copc={header:{pointDataRecordLength:30},info:{spacing:.1,cube:[0,0,0,1,1,1]}};
  const a=node('0-0-0-0',200000),b=node('1-0-0-0',200000,corners(2,3));stream.nodes=new Map([[a.key,a],[b.key,b]]);
  stream.decode=async n=>({count:n.pointCount,spacing:.1});
  try{
   await stream.pump();assert.equal(kept.size,1);
   // Fill the cache to its limit so the next decoded block must evict the obsolete region.
   stream.resident.get(a.key).node.pointCount=pointCapacity(64);kept.set(a.key,pointCapacity(64));total=pointCapacity(64);
   // Replace metadata with another visible region, causing eviction before allocation.
   stream.nodes=new Map([[b.key,{...b,corners:corners()}]]);
   await stream.pump();assert.deepEqual(removed,[a.key]);assert.ok(max<=pointCapacity(64));
   stream.nodes=new Map([[a.key,a]]);
   stream.decode=async n=>{stream.view={...view,matrix:[1,0,0,0,0,1,0,0,0,0,1,0,10,0,0,1]};return {count:n.pointCount,spacing:.1}};
   await stream.pump();assert.equal(kept.has(a.key),false);
   stream.dispose();assert.equal(kept.size,0);
  }finally{globalThis.fetch=original;stream.dispose()}
 });
 test('foreground boxes crossing the near plane retain their visible screen coverage',()=>{
  const box=(x0,y0,z0,x1,y1,z1)=>new Float64Array([0,1].flatMap(a=>[0,1].flatMap(b=>[0,1].flatMap(c=>[a?x1:x0,b?y1:y0,c?z1:z0,1e-6]))));
  const perspective={...view,matrix:[1,0,0,0,0,1,0,0,0,0,-1.02,-1,0,0,-.202,0]};
  const front=screenBox(box(-.8,-.8,-.3,.8,.8,-.05),perspective,[0,0,0]);
  const back=screenBox(box(.3,.3,-5,.8,.8,-4),perspective,[0,0,0]);
  assert.ok(front&&back);assert.equal(front.distance,0);assert.ok(front.area>back.area);assert.ok(front.depth<back.depth);
 });
} finally { await vite.close(); }
