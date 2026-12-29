import assert from 'node:assert/strict';
import {test} from 'node:test';
import {createServer} from 'vite';
const vite=await createServer({configFile:false,server:{middlewareMode:true,ws:false,watch:null},appType:'custom'});
try {
 const {nativeRegion,decodeBounds}=await vite.ssrLoadModule('/src/copc-region.ts');
 const {createProjection}=await vite.ssrLoadModule('/src/crs.ts');
 test('native ROI includes the narrow boundary strip and compensates manual XY shifts',()=>{
  const p=createProjection('EPSG:3794'),ll=p.convert.forward([462008,102370]);
  const region={bounds:[ll[0]-.00004,ll[1]-.00004,ll[0]+.00004,ll[1]+.00004],offset:[0,0,0]};
  const test=nativeRegion('EPSG:3794',region);
  assert.equal(test(462008,102370),true);assert.equal(test(462108,102370),false);
  const shifted=nativeRegion('EPSG:3794',{...region,offset:[20,0,50]});
  assert.equal(shifted(461988,102370),true);assert.equal(shifted(462008,102370),false);
 });
 test('geographic CRS padding stays at metre scale rather than one degree',()=>{
  const inside=nativeRegion('EPSG:4326',{bounds:[14.99,45.99,15.01,46.01],offset:[0,0,0]});
  assert.equal(inside(15,46),true);
  assert.equal(inside(15.1,46),false);
  assert.equal(inside(15,46.1),false);
  assert.equal(inside(15.010005,46),true);
 });
 test('viewport decode crop includes a stable margin, follows zoom, and preserves exact building regions',()=>{
  const view={bounds:[10.101,45.101,10.111,45.111]};const bounds=decodeBounds(view);
  assert.ok(bounds[0]<view.bounds[0]&&bounds[1]<view.bounds[1]&&bounds[2]>view.bounds[2]&&bounds[3]>view.bounds[3]);
  assert.deepEqual(decodeBounds({bounds:view.bounds.map(v=>v+1e-8)}),bounds);
  const close=decodeBounds({bounds:[10.105,45.105,10.106,45.106]});assert.ok(close[2]-close[0]<bounds[2]-bounds[0]);
  assert.deepEqual(decodeBounds({region:view.bounds,bounds:[0,0,1,1]}),view.bounds);
  assert.equal(decodeBounds({bounds:[-180,-85,180,85]}),undefined);
 });
} finally {await vite.close()}
