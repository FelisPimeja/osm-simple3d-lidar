import assert from 'node:assert/strict';
import {test} from 'node:test';
import {readFile} from 'node:fs/promises';
import {createServer} from 'vite';
const vite=await createServer({configFile:false,server:{middlewareMode:true,ws:false,watch:null},appType:'custom'});
try {
 const {coverageFromIndex}=await vite.ssrLoadModule('/src/sources/coverage.ts');
 test('coverage keeps irregular footprints, inclusive edges, overlaps and internal gaps',()=>{
  const covers=coverageFromIndex({version:2,name:'Test',crs:'EPSG:4326',baseUrl:'https://example.test/',attribution:'Provider',files:[{id:'one',url:'a.copc.laz',bounds:[10,40,0,11,40.5,100]},{id:'overlap',url:'b.copc.laz',bounds:[10.5,40.2,0,12,41,20]},{id:'island',url:'c.copc.laz',bounds:[14,40,0,15,41,10]}]});
  for(const p of [[10,40],[11,40.5],[11.5,40.8],[14.5,40.5]])assert.equal(covers(p),true);
  for(const p of [[10.1,40.8],[13,40.5],[0,0],[NaN,40]])assert.equal(covers(p),false);
 });
 test('compact grids preserve missing cells and native coordinate boundaries',()=>{
  const covers=coverageFromIndex({version:1,crs:'EPSG:3857',cellSize:1000,baseUrl:'https://example.test/',urlTemplate:'{x}_{y}.copc.laz',tiles:[[0,0],[2,0]]});
  assert.equal(covers([.004,.004]),true);assert.equal(covers([.013,.004]),false);assert.equal(covers([.022,.004]),true);assert.equal(covers([-.004,.004]),false);
 });
 test('real NOAA, EA and Slovenia indices cover checked editor positions without national-envelope false positives',async()=>{
  for(const [name,inside,outside] of [['noaa-tampa-2021',[-82.604352,27.527925],[-100,40]],['ea-england-2022',[-1.92346,55.69705],[-.1276,51.5072]],['slovenia-lss',[14.50612,46.05175],[-1.92346,55.69705]]]){
   const covers=coverageFromIndex(JSON.parse(await readFile(new URL(`../public/sources/${name}.json`,import.meta.url))));assert.equal(covers(inside),true,name);assert.equal(covers(outside),false,name);
  }
 });
} finally {await vite.close()}
