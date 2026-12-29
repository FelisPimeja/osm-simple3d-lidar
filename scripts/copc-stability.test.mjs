import assert from 'node:assert/strict';
import {test} from 'node:test';
import {createServer} from 'vite';
const vite=await createServer({configFile:false,server:{middlewareMode:true,ws:false,watch:null},appType:'custom'});
try {
 const {CopcStream}=await vite.ssrLoadModule('/src/copc-stream.ts');
 const {selectNodes}=await vite.ssrLoadModule('/src/copc-plan.ts');
 const view={matrix:[1,0,0,0,0,1,0,0,0,0,1,0,0,0,0,1],width:1000,height:1000,zoom:19};
 const corners=(x=0,size=.4)=>new Float64Array([x-size,-size,0,1e-6,x+size,size,0,1e-6]);
 const node=(key,count=10,c=corners())=>({key,depth:+key[0],pointCount:count,pointDataOffset:100,pointDataLength:4,corners:c});
 const setup=()=>{
  const kept=new Map(),shown=new Map();let scheduled=0;
  const cloud={setChunk(k){kept.set(k,true)},removeChunk(k){kept.delete(k)},setChunkVisible(k,on){shown.set(k,on)},fit(){},clear(){}};
  const stream=new CopcStream('https://example.test/a','EPSG:4326',cloud,new URL('https://example.test/worker.js'),()=>{},64,{pointLimit:()=>30});
  stream.schedule=()=>{scheduled++};stream.ready=true;stream.view=view;stream.project={};stream.copc={header:{pointDataRecordLength:30},info:{spacing:.1,cube:[0,0,0,1,1,1]}};
  stream.decode=async()=>({spacing:.1});
  return {stream,kept,shown,scheduled:()=>scheduled};
 };
 test('retained detail wins small camera priority changes and has a lower exit threshold',()=>{
  const root=node('0-0-0-0'),a=node('1-0-0-0',10,corners(.4)),b=node('1-1-0-0',10);
  assert.deepEqual(selectNodes([root,a,b],view,[0,0,0],.1,20,new Set([a.key])).selected.map(n=>n.key),[root.key,a.key]);
  const tiny=node('1-0-0-0',10,corners(0,.008));
  assert.equal(selectNodes([root,tiny],view,[0,0,0],.1,20).selected.length,1);
  assert.equal(selectNodes([root,tiny],view,[0,0,0],.1,20,new Set([tiny.key])).selected.length,2);
 });
 test('cached detail stays visible during rotation and is replaced only after new data decode, within budget',async()=>{
  const original=globalThis.fetch;globalThis.fetch=async()=>new Response(new Uint8Array(4),{status:206});
  const {stream,kept,shown}=setup(),old=node('1-0-0-0',30),next=node('1-1-0-0',20);
  let release,entered;const waiting=new Promise(r=>entered=r);
  stream.resident.set(old.key,{node:old,used:1,spacing:.1,zoom:19});kept.set(old.key,true);
  stream.nodes.set(next.key,next);
  stream.decode=async()=>{entered();await new Promise(r=>release=r);return {spacing:.1}};
  try{
   const pumping=stream.pump();await waiting;
   assert.equal(shown.get(old.key),true);assert.equal(kept.has(old.key),true);
   release();await pumping;
   assert.deepEqual([...kept.keys()],[next.key]);
   assert.ok([...stream.resident.values()].reduce((s,v)=>s+v.node.pointCount,0)<=stream.capacity());
   stream.view={...view,zoom:18};await stream.pump();assert.equal(shown.get(next.key),true,'cached detail remains visible after zooming out, not just marked as already loaded');
  }finally{stream.dispose();globalThis.fetch=original}
 });
 test('view changes received while busy trigger another pump even when the current request fails',async()=>{
  const original=globalThis.fetch;let reject,entered;const waiting=new Promise(r=>entered=r);
  globalThis.fetch=()=>{entered();return new Promise((_,r)=>reject=r)};
  const {stream,scheduled}=setup();stream.nodes.set('0-0-0-0',node('0-0-0-0'));
  try{
   const pumping=stream.pump();await waiting;await stream.pump();assert.equal(stream.rerun,true);
   reject(Error('temporary'));await pumping;assert.equal(stream.rerun,false);assert.ok(scheduled()>=1);
  }finally{stream.dispose();globalThis.fetch=original}
 });
 test('temporary request failures retry without camera movement',async t=>{
  t.mock.timers.enable({apis:['setTimeout']});
  const original=globalThis.fetch;let attempts=0;
  globalThis.fetch=async()=>{if(++attempts===1)throw Error('temporary');return new Response(new Uint8Array(4),{status:206})};
  const {stream,kept,scheduled}=setup();stream.nodes.set('0-0-0-0',node('0-0-0-0'));
  try{
   await stream.pump();assert.equal(kept.size,0);
   t.mock.timers.tick(1000);assert.ok(scheduled()>0);await stream.pump();assert.equal(kept.size,1);assert.equal(attempts,2);
  }finally{stream.dispose();globalThis.fetch=original;t.mock.timers.reset()}
 });
 test('dense nodes are sampled within budget instead of starving a foreground branch',async()=>{
  const original=globalThis.fetch;globalThis.fetch=async()=>new Response(new Uint8Array(4),{status:206});
  const {stream,kept}=setup();
  const root=node('0-0-0-0',100000),front=node('1-0-0-0',100000),back=node('1-1-0-0',100000);
  stream.nodes=new Map([root,front,back].map(n=>[n.key,n]));
  const decoded=[];stream.decode=async n=>{decoded.push(n);return {positions:new Float32Array(n.pointCount*3),spacing:.1}};
  try{
   await stream.pump();await stream.pump();await stream.pump();
   assert.equal(kept.size,3);assert.ok(decoded.every(n=>n.sourcePointCount===100000&&n.pointCount<=7));
   assert.ok([...stream.resident.values()].reduce((s,v)=>s+v.node.pointCount,0)<=30);
  }finally{stream.dispose();globalThis.fetch=original}
 });
 test('a reduced tile share resamples cached coverage without fetching it again',()=>{
  const {stream,kept}=setup();
  for(const key of ['0-0-0-0','1-0-0-0']){
   const n=node(key,20),data={origin:[0,0,0],positions:new Float32Array(60),colors:new Uint8Array(60),spacing:.1};
   stream.resident.set(key,{node:n,used:1,spacing:.1,zoom:19,data});
  }
  stream.resizeCache(20);
  assert.equal(stream.resident.size,2);assert.equal(kept.size,2);
  assert.equal([...stream.resident.values()].reduce((s,v)=>s+v.node.pointCount,0),20);
  for(const item of stream.resident.values())assert.equal(item.data.positions.length,30);
  stream.dispose();
 });
 test('changing or removing the decode ROI reloads cropped nodes; zoom alone keeps them',async()=>{
  const original=globalThis.fetch;globalThis.fetch=async()=>new Response(new Uint8Array(4),{status:206});
  const {stream}=setup(),seen=[];stream.nodes.set('0-0-0-0',node('0-0-0-0',10,new Float64Array([.49,.49,0,1e-6,.51,.51,0,1e-6])));
  stream.decode=CopcStream.prototype.decode.bind(stream);
  stream.options.decode=async(n,b,c,crs,z,maxPoints,region)=>{seen.push(region);return {origin:[0,0,0],positions:new Float32Array(3),colors:new Uint8Array(3),spacing:1}};
  try{
   await stream.pump();assert.equal(seen.length,1);assert.equal(seen[0],undefined);
   stream.setView({...view,region:[-.1,-.1,.1,.1]},[0,0,0]);await stream.pump();assert.equal(seen.length,2);assert.deepEqual(seen[1].bounds,[-.1,-.1,.1,.1]);
   stream.setView({...view,zoom:17,region:[-.1,-.1,.1,.1]},[0,0,0]);await stream.pump();assert.equal(seen.length,2);assert.equal(stream.stats().points,1);
   stream.setView({...view,region:[-.1,-.1,.1,.1]},[2,0,50]);await stream.pump();assert.equal(seen.length,3);assert.deepEqual(seen[2].offset,[2,0,50]);
   stream.setView({...view,region:[-.1,-.1,.1,.1]},[2,0,100]);await stream.pump();assert.equal(seen.length,3,'Z offset does not change the horizontal crop');
   stream.setView(view,[0,0,0]);await stream.pump();assert.equal(seen.length,4);assert.equal(seen[3],undefined);
  }finally{stream.dispose();globalThis.fetch=original}
 });
 test('empty ROI blocks are completed without uploading empty point geometry',async()=>{
  const original=globalThis.fetch;globalThis.fetch=async()=>new Response(new Uint8Array(4),{status:206});
  const {stream,kept}=setup();stream.nodes.set('0-0-0-0',node('0-0-0-0'));
  stream.decode=async()=>({origin:[0,0,0],positions:new Float32Array(),colors:new Uint8Array(),spacing:Infinity});
  try{await stream.pump();assert.equal(kept.size,0);assert.equal(stream.resident.size,1);assert.equal(stream.stats().points,0);await stream.pump();assert.equal(kept.size,0);}
  finally{stream.dispose();globalThis.fetch=original}
 });
 test('local cache sampling marks formerly complete ROI data as budget limited',()=>{
  const {stream}=setup(),n=node('0-0-0-0',20);
  stream.nodes.set(n.key,n);
  stream.resident.set(n.key,{node:n,used:1,spacing:1,region:'',data:{origin:[0,0,0],positions:new Float32Array(60),colors:new Uint8Array(60),spacing:1,sampled:false}});
  try{stream.resizeCache(10);assert.equal(stream.resident.get(n.key).data.sampled,true);assert.equal(stream.stats().limited,true);}
  finally{stream.dispose()}
 });
 test('shrinking the budget during decoding bounds the uploaded result',async()=>{
  const original=globalThis.fetch;globalThis.fetch=async()=>new Response(new Uint8Array(4),{status:206});
  const {stream}=setup();stream.nodes.set('0-0-0-0',node('0-0-0-0',100));
  let release,entered;const waiting=new Promise(r=>entered=r);
  stream.decode=async n=>{entered();await new Promise(r=>release=r);return {origin:[0,0,0],positions:new Float32Array(n.pointCount*3),colors:new Uint8Array(n.pointCount*3),spacing:1}};
  try{
   const pumping=stream.pump();await waiting;
   stream.options.pointLimit=()=>2;stream.setBudget(64);release();await pumping;
   assert.equal(stream.stats().resident,2);assert.equal(stream.resident.get('0-0-0-0').data.sampled,true);
  }finally{stream.dispose();globalThis.fetch=original}
 });
 test('a region change while decoding discards stale cropped geometry and retries',async()=>{
  const original=globalThis.fetch;globalThis.fetch=async()=>new Response(new Uint8Array(4),{status:206});
  const {stream,kept}=setup();stream.nodes.set('0-0-0-0',node('0-0-0-0',10,new Float64Array([.49,.49,0,1e-6,.51,.51,0,1e-6])));
  stream.decode=CopcStream.prototype.decode.bind(stream);
  let release,entered;const waiting=new Promise(r=>entered=r);
  stream.options.decode=async()=>{entered();await new Promise(r=>release=r);return {origin:[0,0,0],positions:new Float32Array(3),colors:new Uint8Array(3),spacing:1}};
  try{
   const pumping=stream.pump();await waiting;
   stream.setView({...view,region:[-.1,-.1,.1,.1]},[0,0,0]);release();await pumping;
   assert.equal(kept.size,0);assert.equal(stream.resident.size,0);
   stream.options.decode=async()=>({origin:[0,0,0],positions:new Float32Array(3),colors:new Uint8Array(3),spacing:1});
   await stream.pump();assert.equal(kept.size,1);
  }finally{stream.dispose();globalThis.fetch=original}
 });
 test('cache resampling preserves classification alignment',()=>{
  const {stream}=setup();
  try{
   const data={origin:[0,0,0],positions:new Float32Array([0,0,0,1,1,1,2,2,2,3,3,3]),colors:new Uint8Array(12),classifications:new Uint8Array([2,3,6,9]),spacing:1};
   const sampled=stream.sample(data,2);
   assert.deepEqual([...sampled.positions],[0,0,0,2,2,2]);assert.deepEqual([...sampled.classifications],[2,6]);
   assert.deepEqual([...data.classifications],[2,3,6,9]);
  }finally{stream.dispose()}
 });
 test('near detailed branch takes budget before a distant coarse sibling, retaining additive parents',()=>{
  const root=node('0-0-0-0',10,corners(0,.9)),near=node('1-0-0-0',10,corners(0,.6)),detail=node('2-0-0-0',10,corners(0,.5)),far=node('1-1-0-0',10,corners(.6,.1));
  const plan=selectNodes([root,near,far,detail],view,[0,0,0],.1,30,new Set([far.key]));
  assert.deepEqual(plan.selected.map(n=>n.key),[root.key,near.key,detail.key]);assert.equal(plan.limited,true);
 });
 test('a previously sampled node refines after its budget grows without repeatedly decoding the same quota',async()=>{
  const original=globalThis.fetch;globalThis.fetch=async()=>new Response(new Uint8Array(4),{status:206});
  const {stream}=setup();stream.nodes.set('0-0-0-0',node('0-0-0-0',100));let calls=0;
  stream.decode=async n=>{calls++;return {origin:[0,0,0],positions:new Float32Array(n.pointCount*3),colors:new Uint8Array(n.pointCount*3),spacing:1,sampled:true}};
  try{
   await stream.pump();assert.equal(stream.stats().points,7);assert.equal(calls,1);
   stream.options.pointLimit=()=>120;stream.setBudget(64);await stream.pump();assert.equal(stream.stats().points,30);assert.equal(calls,2);
   await stream.pump();assert.equal(calls,2);
  }finally{stream.dispose();globalThis.fetch=original}
 });
} finally {await vite.close()}
