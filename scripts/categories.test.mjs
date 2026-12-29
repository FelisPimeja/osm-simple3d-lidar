import assert from 'node:assert/strict';
import {test} from 'node:test';
import {createServer} from 'vite';
import {documentStub} from './fake-dom.mjs';
const vite=await createServer({configFile:false,server:{middlewareMode:true,ws:false,watch:null},appType:'custom'});
try {
 const {categorySettings,categories}=await vite.ssrLoadModule('/src/categories.ts');
 test('category settings toggle groups, reset filters and retain offset state',()=>{
  const original=globalThis.document;globalThis.document=documentStub;
  try{
   const updates=[],offset={el:document.createElement('div'),filtered:()=>false};
   const settings=categorySettings(offset,false,hidden=>updates.push(hidden));
   const rows=settings.el.children.slice(1,1+categories.length),inputs=rows.map(row=>row.children[0]);
   assert.ok(inputs.every(input=>input.checked));assert.equal(settings.filtered(),false);
   inputs[4].checked=false;inputs[4].onchange();assert.deepEqual(updates.at(-1),[5]);assert.equal(settings.filtered(),true);
   inputs[7].checked=false;inputs[7].onchange();assert.deepEqual(updates.at(-1),[5,7,18]);
   inputs[4].checked=true;inputs[4].onchange();assert.deepEqual(updates.at(-1),[7,18]);
   settings.el.children.at(-2).onclick();assert.deepEqual(updates.at(-1),[]);assert.ok(inputs.every(input=>input.checked));assert.equal(settings.filtered(),false);
   offset.filtered=()=>true;assert.equal(settings.filtered(),true);
   const restored=categorySettings(offset,false,()=>{},[2,5]);
   assert.equal(restored.el.children[2].children[0].checked,false);assert.equal(restored.el.children[5].children[0].checked,false);assert.equal(restored.filtered(),true);
   const codes=categories.flatMap(c=>c.classes);assert.equal(codes.length,256);assert.equal(new Set(codes).size,256);
  }finally{globalThis.document=original}
 });
}finally{await vite.close()}
