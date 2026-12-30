import assert from 'node:assert/strict';
import {test} from 'node:test';
import {createServer} from 'vite';
import {documentStub} from './fake-dom.mjs';

const vite=await createServer({configFile:false,server:{middlewareMode:true,ws:false,watch:null},appType:'custom'});
try {
 const {activate}=await vite.ssrLoadModule('/src/plugin.ts');
 const {resolveCrs}=await vite.ssrLoadModule('/src/crs.ts');
 test('sample retries failed decoding, reuses loaded data, reloads after clearing and restores independently',async()=>{
  const saved={document:globalThis.document,localStorage:globalThis.localStorage,fetch:globalThis.fetch,Worker:globalThis.Worker};
  const stored=new Map(),workers=[],layers=new Map(),actions=new Map(),clouds=[];
  let requests=0;
  globalThis.document=documentStub;
  globalThis.localStorage={getItem:key=>stored.get(key)??null,setItem:(key,value)=>stored.set(key,value)};
  globalThis.fetch=async url=>{
   if(String(url).includes('/sources/'))return {ok:false,status:404};
   requests++;return {ok:true,blob:async()=>new Blob(['sample'])};
  };
  globalThis.Worker=class {constructor(){workers.push(this)}postMessage(){}terminate(){this.terminated=true}};
  const descendants=el=>[el,...(el.children??[]).filter(e=>typeof e==='object').flatMap(descendants)];
  const settle=()=>new Promise(resolve=>setImmediate(resolve));
  const openSample=()=>descendants(layers.get('lidar').settings.el).find(el=>el.textContent==='Open Lamlash Sample').onclick();
  const mount=()=>activate({lang:'en',
   addPointCloudOverlay:()=>{const cloud={fits:0,data:0,clear(){},fit(){this.fits++},setData(){this.data++},setHiddenClasses(){},setOffset(){},setVisible(){},setClip(){},setPointSize(){},setChunk(){}};clouds.push(cloud);return cloud},
   onBuildingChange:cb=>cb(undefined),onViewChange(){},onTerrainChange(){},isTerrainEnabled:()=>true,
   createStatusIndicator:()=>({clear(){},set(){}}),createOffsetSettings:()=>({el:document.createElement('div'),filtered:()=>false}),
   addOverlayAction:(id,label,click)=>actions.set(id,click),
   addOverlayToggle:(id,label,title,cb,settings)=>{layers.set(id,{settings,toggle:cb});return {set:cb,setAvailable(){}}}
  });
  let dispose;
  try {
   dispose=mount();assert.equal(actions.size,0);openSample();openSample();await settle();
   assert.equal(requests,1);assert.equal(workers.length,1);assert.equal(clouds.length,5);
   workers.at(-1).onmessage({data:{error:'Invalid sample'}});
   openSample();await settle();assert.equal(requests,2);assert.equal(workers.length,2);
   workers.at(-1).onmessage({data:{spacing:0.1,shown:1,count:1}});
   const sample=clouds.at(-1);assert.equal(sample.data,1);assert.equal(sample.fits,1);
   openSample();assert.equal(requests,2);assert.equal(sample.fits,2);
   descendants(layers.get('lamlash').settings.el).find(el=>el.textContent==='Clear').onclick();
   openSample();await settle();assert.equal(requests,3);
   dispose();assert.ok(workers.at(-1).terminated);
   dispose=mount();await settle();assert.equal(requests,4);assert.equal(clouds.length,10);
   assert.equal(JSON.parse(stored.get('osm3d.lidar.layer.local.v1')).enabled,false);
   assert.equal(JSON.parse(stored.get('osm3d.lidar.layer.lamlash.v1')).enabled,true);
  } finally {dispose?.();Object.assign(globalThis,saved)}
 });
 test('local file controls support CRS correction after an error and clear retained files',async()=>{
  const saved={document:globalThis.document,localStorage:globalThis.localStorage,fetch:globalThis.fetch,Worker:globalThis.Worker};
  const workers=[];let local;
  globalThis.document=documentStub;
  globalThis.localStorage={getItem:()=>null,setItem(){}};
  globalThis.fetch=async()=>({ok:false,status:404});
  globalThis.Worker=class {constructor(){workers.push(this)}postMessage(data){this.crs=data.crs}terminate(){this.terminated=true}};
  const descendants=el=>[el,...(el.children??[]).filter(e=>typeof e==='object').flatMap(descendants)];
  const settle=()=>new Promise(resolve=>setImmediate(resolve));
  let dispose;
  try {
   dispose=activate({lang:'en',
    addPointCloudOverlay:()=>({clear(){},fit(){},setData(){},setHiddenClasses(){},setOffset(){},setVisible(){},setClip(){},setPointSize(){},setChunk(){}}),
    onBuildingChange:cb=>cb(undefined),onViewChange(){},onTerrainChange(){},isTerrainEnabled:()=>true,
    createStatusIndicator:()=>({clear(){},set(){}}),createOffsetSettings:()=>({el:document.createElement('div'),filtered:()=>false}),addOverlayAction(){},
    addOverlayToggle:(id,label,title,cb,settings)=>{if(id==='lidar')local=settings.el;return {set:cb,setAvailable(){}}}
   });
   const elements=descendants(local),file=elements.find(el=>el.attributes?.['aria-label']==='LAS/LAZ file');
   file.files=[new File(['test'],'test.las')];file.onchange();await settle();
   assert.equal(local.children[1].hidden,false);assert.equal(workers.length,1);
   workers[0].onmessage({data:{error:'Invalid test file'}});
   const crs=elements.find(el=>el.attributes?.['aria-label']==='File coordinate system');
   crs.value='EPSG:3794';crs.onchange();await settle();assert.equal(workers.at(-1).crs,resolveCrs('EPSG:3794'));
   crs.value='custom';crs.onchange();
   const custom=elements.find(el=>el.attributes?.['aria-label']==='Custom coordinate system');
   custom.value='+proj=utm +zone=33 +datum=WGS84 +units=m +no_defs';custom.onchange();await settle();
   assert.equal(workers.at(-1).crs,custom.value);assert.equal(workers[1].terminated,true);
   workers.at(-1).onmessage({data:{spacing:0.1,shown:1,count:1}});
   elements.find(el=>el.textContent==='Clear').onclick();assert.equal(local.children[1].hidden,true);
   const count=workers.length;crs.value='EPSG:27700';crs.onchange();await settle();assert.equal(workers.length,count);
  } finally {dispose?.();Object.assign(globalThis,saved)}
 });

} finally {await vite.close()}
