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
  const {stream,kept,shown}=setup(),old=node('1-0-0-0',20),next=node('1-1-0-0',20);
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
   stream.view={...view,zoom:18};await stream.pump();assert.equal(shown.get(next.key),false);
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
} finally {await vite.close()}
