import assert from 'node:assert/strict';
import {test} from 'node:test';
import {createServer} from 'vite';
const vite=await createServer({configFile:false,server:{middlewareMode:true,ws:false,watch:null},appType:'custom'});
try {
 const {activate}=await vite.ssrLoadModule('/src/plugin.ts');
 test('cloud clipping follows initial surroundings, toggles, building edits and leaving focus',()=>{
  const polygons=[{outer:[[15,46],[15.001,46],[15,46.001]],inners:[]}];
  const clips=[];let changed;
  const dispose=activate({lang:'en',addPointCloudOverlay:()=>({setClip:v=>clips.push(v),setPointSize(){},setChunk(){}}),
   onBuildingChange:cb=>{changed=cb;cb({key:'w1',polygons,surroundingsShown:true})},
   onViewChange(){},onTerrainChange(){},createStatusIndicator:()=>({clear(){}}),
   createOffsetSettings:()=>({}),addOverlayToggle:()=>({set(){}})});
  try {
   assert.equal(clips.at(-1),undefined);
   changed({key:'w1',polygons,surroundingsShown:false});assert.deepEqual(clips.at(-1),{polygons,buffer:2});
   changed({key:'w1',polygons,surroundingsShown:true});assert.equal(clips.at(-1),undefined);
   const edited=[{...polygons[0],outer:[[15,46],[15.002,46],[15,46.002]]}];
   changed({key:'w1',polygons:edited,surroundingsShown:false});assert.deepEqual(clips.at(-1),{polygons:edited,buffer:2});
   changed(undefined);assert.equal(clips.at(-1),undefined);
   changed({key:'w1',polygons});assert.deepEqual(clips.at(-1),{polygons,buffer:2});
   changed({key:'w1',polygons:[],surroundingsShown:false});assert.equal(clips.at(-1),undefined);
  }finally{dispose()}
 });
}finally{await vite.close()}
