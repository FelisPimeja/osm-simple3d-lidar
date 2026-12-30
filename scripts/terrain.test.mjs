import assert from 'node:assert/strict';
import {test} from 'node:test';
import {createServer} from 'vite';
import {documentStub} from './fake-dom.mjs';
const vite=await createServer({configFile:false,server:{middlewareMode:true,ws:false,watch:null},appType:'custom'});
try {
 const {activate}=await vite.ssrLoadModule('/src/plugin.ts');
 test('enabling local, regional, sample and restored layers turns terrain on without turning it off later',async()=>{
  const saved={document:globalThis.document,localStorage:globalThis.localStorage,fetch:globalThis.fetch};
  const stored=new Map(),layers=new Map(),terrainChanges=[];let terrain=false;
  globalThis.document=documentStub;globalThis.localStorage={getItem:key=>stored.get(key)??null,setItem:(key,value)=>stored.set(key,value)};
  globalThis.fetch=async()=>({ok:false,status:404});
  const walk=el=>[el,...(el.children??[]).filter(e=>typeof e==='object').flatMap(walk)];
  const mount=()=>activate({lang:'en',
   addPointCloudOverlay:()=>({setHiddenClasses(){},setOffset(){},setVisible(){},setClip(){},setPointSize(){},setChunk(){},clear(){}}),
   onBuildingChange:cb=>cb(undefined),onViewChange(){},onTerrainChange(){},isTerrainEnabled:()=>terrain,
   setTerrainEnabled:on=>{terrainChanges.push(on);terrain=on},
   createStatusIndicator:()=>({clear(){},set(){}}),createOffsetSettings:()=>({el:document.createElement('div'),filtered:()=>false}),
   addOverlayToggle:(id,label,title,cb,settings)=>{layers.set(id,{toggle:cb,settings});return {set:cb,setAvailable(){}}}
  });
  let dispose;
  try {
   dispose=mount();assert.deepEqual(terrainChanges,[]);
   for(const id of ['lidar','slovenia-lss','noaa-tampa-2021','ea-england-2022']){
    terrain=false;const before=terrainChanges.length;layers.get(id).toggle(true);
    assert.equal(terrain,true,id);assert.equal(terrainChanges.length,before+1);
    layers.get(id).toggle(true);assert.equal(terrainChanges.length,before+1,'already-enabled terrain is unchanged');
    layers.get(id).toggle(false);assert.equal(terrain,true,'hiding LiDAR keeps terrain enabled');
   }
   terrain=false;
   walk(layers.get('lidar').settings.el).find(el=>el.textContent==='Open Lamlash Sample').onclick();
   assert.equal(terrain,true,'sample action enables terrain');await new Promise(resolve=>setImmediate(resolve));
   layers.get('lamlash').toggle(false);layers.get('lidar').toggle(true);
   dispose();dispose=undefined;terrain=false;
   dispose=mount();assert.equal(terrain,true,'restored enabled local layer enables terrain');
   assert.ok(terrainChanges.every(Boolean));
  }finally{dispose?.();Object.assign(globalThis,saved)}
 });
}finally{await vite.close()}
