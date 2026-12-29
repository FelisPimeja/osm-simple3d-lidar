import assert from 'node:assert/strict';
import {test} from 'node:test';
import {createServer} from 'vite';
const vite=await createServer({configFile:false,server:{middlewareMode:true,ws:false,watch:null},appType:'custom'});
try {
 const {nativeRegion}=await vite.ssrLoadModule('/src/copc-region.ts');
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
} finally {await vite.close()}
