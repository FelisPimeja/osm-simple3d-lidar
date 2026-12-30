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
 test('independent layer settings persist without opening a panel; disposal preserves enabled state',()=>{
  const originalStorage=globalThis.localStorage,originalDocument=globalThis.document;const stored=new Map();
  globalThis.localStorage={getItem:key=>stored.get(key)??null,setItem:(key,value)=>stored.set(key,value)};globalThis.document=documentStub;
  const mount=()=>{
   const layers=new Map(),clouds=[],offsets=[],actions=new Map();
   const dispose=activate({lang:'en',addPointCloudOverlay:()=>{const calls={offsets:[],hidden:[],visible:[]};clouds.push(calls);return {setHiddenClasses:v=>calls.hidden.push(v),setOffset:v=>calls.offsets.push(v),setVisible:v=>calls.visible.push(v),setClip(){},setPointSize(){},setChunk(){},clear(){}}},
    onBuildingChange:cb=>cb(undefined),onViewChange(){},onTerrainChange(){},isTerrainEnabled:()=>true,
    createStatusIndicator:()=>({clear(){},set(){}}),createOffsetSettings:options=>{offsets.push(options);return {el:document.createElement('div'),filtered:()=>false}},
    addOverlayAction:(id,label,click)=>actions.set(id,{label,click}),
    addOverlayToggle:(id,label,title,cb,settings)=>{layers.set(id,{label,settings,toggle:cb});return {set:cb,setAvailable(){}}},openPanel(){throw Error('Separate panel must not open')}});
   return {layers,clouds,offsets,actions,dispose};
  };
  const descendants=el=>[el,...(el.children??[]).filter(e=>typeof e==='object').flatMap(descendants)];
  try{
   let m=mount();const local=m.layers.get('lidar');assert.equal(local.label,'Lidar data from file');
   assert.ok(local.settings.el.children[1].hidden&&local.settings.el.children[2].hidden);
   assert.equal(descendants(local.settings.el).some(e=>e.attributes?.['aria-label']==='LiDAR source'),false);
   assert.equal(m.actions.size,0);assert.ok(local.settings.el.children[0].children.some(el=>el.textContent==='Open Lamlash Sample'));assert.equal(m.layers.size,4);
   m.offsets[0].onChange({east:3,north:-4,up:5});
   const ground=descendants(local.settings.el).find(e=>e.children?.includes('Ground')).children[0];ground.checked=false;ground.onchange();
   local.toggle(true);m.dispose();
   m=mount();assert.deepEqual(m.clouds[0].offsets.at(-1),[3,-4,5]);assert.deepEqual(m.clouds[0].hidden.at(-1),[2]);assert.equal(m.clouds[0].visible.at(-1),true);
   assert.equal(m.clouds[1].visible.at(-1),false);assert.deepEqual(m.clouds[1].hidden.at(-1),[]);

   m.layers.get('lidar').toggle(false);m.dispose();m=mount();assert.equal(m.clouds[0].visible.at(-1),false);m.dispose();
  }finally{globalThis.localStorage=originalStorage;globalThis.document=originalDocument}
 });

}finally{await vite.close()}
