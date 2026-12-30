import assert from 'node:assert/strict';
import {test} from 'node:test';
import {createServer} from 'vite';
import {documentStub} from './fake-dom.mjs';
const vite=await createServer({configFile:false,server:{middlewareMode:true,ws:false,watch:null},appType:'custom'});
try {
 const {activate}=await vite.ssrLoadModule('/src/plugin.ts');
 test('LiDAR registers stable dataset names, counts only enabled populated layers and cleans up registrations',()=>{
  const saved={document:globalThis.document,localStorage:globalThis.localStorage,fetch:globalThis.fetch};
  const sources=[],clouds=[],layers=new Map(),actions=new Map();let stopped=0;
  globalThis.document=documentStub;globalThis.localStorage={getItem:()=>null,setItem(){}};globalThis.fetch=async()=>({ok:false,status:404});
  let dispose;
  try {
   dispose=activate({lang:'ru',registerSource:source=>{sources.push(source);return ()=>stopped++},
    addPointCloudOverlay:()=>{const cloud={populated:false,hasVisibleData(){return this.populated},setHiddenClasses(){},setOffset(){},setVisible(){},setClip(){},setPointSize(){},setChunk(){},clear(){this.populated=false}};clouds.push(cloud);return cloud},
    onBuildingChange:cb=>cb(undefined),onViewChange(){},onTerrainChange(){},isTerrainEnabled:()=>true,
    createStatusIndicator:()=>({clear(){},set(){}}),createOffsetSettings:()=>({el:document.createElement('div'),filtered:()=>false}),
    addOverlayAction:(id,label,click)=>actions.set(id,click),
    addOverlayToggle:(id,label,title,cb)=>{layers.set(id,cb);return {set:cb,setAvailable(){}}}
   });
   assert.deepEqual(sources.map(source=>source.name),['Local LAS/LAZ','ARSO / GURS Slovenia LiDAR 2011–2015','NOAA NGS Southern Tampa Bay LiDAR 2021','Environment Agency England LiDAR 2022']);
   assert.ok(sources.every(source=>source.kind==='lidar'&&!source.isActive()));
   layers.get('lidar')(true);assert.equal(sources[0].isActive(),false);
   clouds[0].populated=true;assert.equal(sources[0].isActive(),true);
   layers.get('lidar')(false);assert.equal(sources[0].isActive(),false);
   clouds[0].populated=false;layers.get('lidar')(true);assert.equal(sources[0].isActive(),false);
   dispose();dispose=undefined;assert.equal(stopped,4);assert.ok(sources.every(source=>!source.isActive()));
  }finally{dispose?.();Object.assign(globalThis,saved)}
 });
} finally {await vite.close()}
