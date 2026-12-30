import assert from 'node:assert/strict';
import {test} from 'node:test';
import {createServer} from 'vite';
import {documentStub} from './fake-dom.mjs';
const vite=await createServer({configFile:false,server:{middlewareMode:true,ws:false,watch:null},appType:'custom'});
try {
 const {appearanceSettings}=await vite.ssrLoadModule('/src/appearance.ts');
 const {loadPreferences,savePreferences}=await vite.ssrLoadModule('/src/preferences.ts');
 const walk=el=>[el,...(el.children??[]).filter(item=>typeof item==='object').flatMap(walk)];
 const base=()=>({enabled:false,offsets:[0,0,0],hiddenClasses:[],sourceId:'local'});
 test('height colouring locks the current range, validates manual bounds and toggles EDL independently',()=>{
  const original=globalThis.document;globalThis.document=documentStub;
  try{
   const preferences=base(),calls=[];let range=[10,20],saves=0;
   const settings=appearanceSettings({setAppearance:value=>calls.push(value),getHeightRange:()=>range},preferences,false,()=>saves++);
   const elements=walk(settings.el),get=label=>elements.find(el=>el.attributes?.['aria-label']===label);
   const mode=get('LiDAR colouring'),fixed=get('Fix elevation range'),min=get('Minimum Z (m)'),max=get('Maximum Z (m)'),edl=get('Eye-Dome Lighting (EDL)');
   assert.equal(settings.filtered(),false);assert.equal(min.disabled,true);
   mode.value='height';mode.onchange();assert.equal(min.value,'10.00');assert.equal(calls.at(-1).colorMode,'height');assert.equal(settings.filtered(),true);
   fixed.checked=true;fixed.onchange();assert.deepEqual(preferences.heightRange,[10,20]);assert.equal(min.disabled,false);
   range=[50,80];settings.sync();assert.equal(min.value,'10');assert.equal(max.value,'20');
   min.value='12';max.value='30';max.onchange();assert.deepEqual(calls.at(-1).heightRange,[12,30]);
   const before=saves;max.value='11';max.onchange();assert.equal(saves,before);assert.deepEqual(preferences.heightRange,[12,30]);
   edl.checked=true;edl.onchange();assert.equal(calls.at(-1).edl,true);
   mode.value='classification';mode.onchange();assert.equal(calls.at(-1).edl,true);assert.equal(calls.at(-1).colorMode,'classification');
   fixed.checked=false;fixed.onchange();assert.equal(preferences.heightRange,undefined);mode.value='height';mode.onchange();assert.equal(min.value,'50.00');
  }finally{globalThis.document=original}
 });
 test('appearance persists per layer, rejects invalid stored limits and works without new editor APIs',()=>{
  const saved={document:globalThis.document,localStorage:globalThis.localStorage},stored=new Map();
  globalThis.document=documentStub;globalThis.localStorage={getItem:key=>stored.get(key)??null,setItem:(key,value)=>stored.set(key,value)};
  try{
   const preferences={...base(),colorMode:'height',heightRange:[-5,30],edl:true};savePreferences(preferences,'one');savePreferences(base(),'two');
   assert.deepEqual(loadPreferences('one'),preferences);assert.equal(loadPreferences('two').colorMode,undefined);
   stored.set('bad',JSON.stringify({...base(),colorMode:'rgb',heightRange:[30,-5],edl:'true'}));assert.deepEqual(loadPreferences('bad'),base());
   const settings=appearanceSettings({},base(),false,()=>{});const elements=walk(settings.el);
   assert.equal(elements.find(el=>el.attributes?.['aria-label']==='LiDAR colouring').disabled,true);
   assert.equal(elements.find(el=>el.attributes?.['aria-label']==='Eye-Dome Lighting (EDL)').disabled,true);
  }finally{Object.assign(globalThis,saved)}
 });
}finally{await vite.close()}
