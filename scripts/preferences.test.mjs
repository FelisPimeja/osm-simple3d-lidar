import assert from 'node:assert/strict';
import {test} from 'node:test';
import {createServer} from 'vite';
import {documentStub} from './fake-dom.mjs';
const vite=await createServer({configFile:false,server:{middlewareMode:true,ws:false,watch:null},appType:'custom'});
try{
 const {loadPreferences,savePreferences}=await vite.ssrLoadModule('/src/preferences.ts');
 const {activate}=await vite.ssrLoadModule('/src/plugin.ts');
 test('preferences round-trip and reject invalid stored fields; storage failures remain harmless',()=>{
  const original=globalThis.localStorage;let stored=null;
  globalThis.localStorage={getItem:()=>stored,setItem:(key,value)=>stored=value};
  try{
   const defaults=loadPreferences();assert.deepEqual(defaults,{enabled:false,offsets:[0,0,0],hiddenClasses:[],sourceId:'local'});
   const expected={enabled:true,offsets:[1,-2,3],hiddenClasses:[2,5,6],sourceId:'slovenia-lss'};
   savePreferences(expected);assert.deepEqual(loadPreferences(),expected);
   stored='{broken';assert.deepEqual(loadPreferences(),defaults);
   stored=JSON.stringify({enabled:'true',offsets:[1,'2',3],hiddenClasses:[2,2,-1,256,'6',6],sourceId:7});
   assert.deepEqual(loadPreferences(),{...defaults,hiddenClasses:[2,6]});
   globalThis.localStorage={getItem(){throw Error('disabled')},setItem(){throw Error('full')}};
   assert.deepEqual(loadPreferences(),defaults);assert.doesNotThrow(()=>savePreferences(expected));
  }finally{globalThis.localStorage=original}
 });
 test('activation restores categories, offsets, source and layer visibility across reloads without disposal clearing them',()=>{
  const originalStorage=globalThis.localStorage,originalDocument=globalThis.document;let stored=null;
  globalThis.localStorage={getItem:()=>stored,setItem:(key,value)=>stored=value};globalThis.document=documentStub;
  const mount=()=>{
   let settings,offsets,change,closeHandler,panelOpen=false;
   const calls={offsets:[],hidden:[],visible:[]};
   const panel={body:document.createElement('div'),onClose:cb=>closeHandler=cb,close(){if(panelOpen){panelOpen=false;closeHandler?.()}}};
   const cloud={setHiddenClasses:v=>calls.hidden.push(v),setOffset:v=>calls.offsets.push(v),setVisible:v=>calls.visible.push(v),setClip(){},setPointSize(){},setChunk(){},clear(){}};
   const dispose=activate({lang:'en',addPointCloudOverlay:()=>cloud,onBuildingChange:cb=>cb(undefined),onViewChange(){},onTerrainChange(){},isTerrainEnabled:()=>true,
    createStatusIndicator:()=>({clear(){},set(){}}),createOffsetSettings:options=>{offsets=options;return {el:document.createElement('div'),filtered:()=>false}},
    addOverlayToggle:(id,label,title,cb,s)=>{change=cb;settings=s;return {set:cb}},openPanel:()=>{panelOpen=true;return panel}});
   return {calls,settings,offsets,dispose,toggle:on=>change(on),panel};
  };
  try{
   let m=mount();m.offsets.onChange({east:3,north:-4,up:5});
   const vegetation=m.settings.el.children[5].children[0];vegetation.checked=false;vegetation.onchange();
   m.toggle(true);const source=m.panel.body.children.find(e=>e.children?.[1]?.attributes?.['aria-label']==='LiDAR source').children[1];
   source.value='copc';source.onchange();m.dispose();
   assert.equal(loadPreferences().enabled,true);
   m=mount();assert.deepEqual(m.calls.offsets.at(-1),[3,-4,5]);assert.deepEqual(m.calls.hidden.at(-1),[5]);assert.equal(m.calls.visible.at(-1),true);
   assert.equal(m.settings.el.children[5].children[0].checked,false);
   assert.equal(m.panel.body.children.find(e=>e.children?.[1]?.attributes?.['aria-label']==='LiDAR source').children[1].value,'copc');
   m.toggle(false);m.dispose();assert.equal(loadPreferences().enabled,false);
   m=mount();assert.equal(m.calls.visible.length,0);m.dispose();
  }finally{globalThis.localStorage=originalStorage;globalThis.document=originalDocument}
 });
}finally{await vite.close()}
