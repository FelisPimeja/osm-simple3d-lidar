import assert from 'node:assert/strict';
import {test} from 'node:test';
import {createServer} from 'vite';
import {documentStub} from './fake-dom.mjs';
const vite=await createServer({configFile:false,server:{middlewareMode:true,ws:false,watch:null},appType:'custom'});
try {
 const {categorySettings,categories}=await vite.ssrLoadModule('/src/categories.ts');
 const {classificationColor}=await vite.ssrLoadModule('/src/classification.ts');
 test('category settings use collapsed categories and offsets without a reset action',()=>{
  const original=globalThis.document;globalThis.document=documentStub;
  try{
   const updates=[],offset={el:document.createElement('div'),filtered:()=>false};
   const settings=categorySettings(offset,false,hidden=>updates.push(hidden));
   assert.equal(settings.el.children.length,2);
   assert.ok(!settings.el.children[0].open&&!settings.el.children[1].open);
   const rows=settings.el.children[0].children.slice(1),inputs=rows.map(row=>row.children[0]);
   assert.ok(inputs.every(input=>input.checked));assert.equal(settings.filtered(),false);
   inputs[4].checked=false;inputs[4].onchange();assert.deepEqual(updates.at(-1),[5]);assert.equal(settings.filtered(),true);
   inputs[7].checked=false;inputs[7].onchange();assert.deepEqual(updates.at(-1),[5,7,18]);
   inputs[4].checked=true;inputs[4].onchange();assert.deepEqual(updates.at(-1),[7,18]);
   offset.filtered=()=>true;assert.equal(settings.filtered(),true);
   const restored=categorySettings(offset,false,()=>{},[2,5]);
   assert.equal(restored.el.children[0].children[2].children[0].checked,false);assert.equal(restored.el.children[0].children[5].children[0].checked,false);assert.equal(restored.filtered(),true);
   const codes=categories.flatMap(c=>c.classes);assert.equal(codes.length,256);assert.equal(new Set(codes).size,256);
  }finally{globalThis.document=original}
 });
 test('NOAA categories are independent and preserve previously saved class-code filters',()=>{
  const original=globalThis.document;globalThis.document=documentStub;
  try{
   const codes=[40,41,42,43,45,65],hidden=[40,42,65],updates=[];
   const settings=categorySettings({el:document.createElement('div'),filtered:()=>false},true,value=>updates.push(value),hidden);
   const rows=settings.el.children[0].children.slice(1);
   for(const code of codes){
    const index=categories.findIndex(category=>category.classes.includes(code));
    assert.deepEqual(categories[index].classes,[code]);
    assert.equal(rows[index].children[0].checked,!hidden.includes(code));
    assert.equal(rows[index].children[1].attributes['aria-hidden'],'true');
   }
   assert.ok(codes.every(code=>!categories.at(-1).classes.includes(code)));
   assert.ok(categories.at(-1).classes.includes(44));
   const bottom=rows[categories.findIndex(category=>category.classes.includes(40))].children[0];
   bottom.checked=true;bottom.onchange();assert.deepEqual(updates.at(-1),[42,65]);
   assert.equal(settings.filtered(),true);
  }finally{globalThis.document=original}
 });
 test('classification colours distinguish NOAA classes and retain standard categories',()=>{
  const codes=[40,41,42,43,45,65],colours=codes.map(code=>classificationColor(code));
  assert.equal(new Set(colours.map(rgb=>rgb.join(','))).size,codes.length);
  assert.ok(colours.every(rgb=>rgb.length===3&&rgb.every(value=>Number.isInteger(value)&&value>=0&&value<=255)));
  assert.ok(colours.every(rgb=>rgb.join(',')!=='210,210,210'));
  assert.deepEqual(classificationColor(6),[245,100,75]);assert.deepEqual(classificationColor(2),[180,145,95]);
  assert.deepEqual(classificationColor(255),[210,210,210]);
 });

}finally{await vite.close()}
