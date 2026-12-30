/** Synthetic test points in D96/TM near Ljubljana; these are not survey data. */
export function lasFixture(east=462000,north=102000,count=10000) {
 const b=new ArrayBuffer(227+count*34),v=new DataView(b);new Uint8Array(b).set(new TextEncoder().encode('LASF'));
 v.setUint8(24,1);v.setUint8(25,2);v.setUint16(94,227,true);v.setUint32(96,227,true);v.setUint8(104,3);v.setUint16(105,34,true);v.setUint32(107,count,true);
 for(let axis=0;axis<3;axis++)v.setFloat64(131+axis*8,.01,true);
 const span=Math.ceil(Math.sqrt(count));
 v.setFloat64(179,east+(span-1)*5,true);v.setFloat64(187,east,true);v.setFloat64(195,north+(span-1)*5,true);v.setFloat64(203,north,true);v.setFloat64(211,0,true);v.setFloat64(219,0,true);
 for(let i=0;i<count;i++){const p=227+i*34;v.setInt32(p,Math.round((east+i%span*5)*100),true);v.setInt32(p+4,Math.round((north+Math.floor(i/span)*5)*100),true);v.setUint8(p+15,2);}
 return b;
}

/** Synthetic LAS 1.4 / point format 6 fixture: preserves the full classification byte. */
export function las14ClassificationFixture(classes) {
 const count=classes.length,buffer=new ArrayBuffer(375+30*count),view=new DataView(buffer);
 new Uint8Array(buffer).set(new TextEncoder().encode('LASF'));
 view.setUint8(24,1);view.setUint8(25,4);view.setUint16(94,375,true);view.setUint32(96,375,true);
 view.setUint8(104,6);view.setUint16(105,30,true);view.setBigUint64(247,BigInt(count),true);
 view.setFloat64(131,1e-5,true);view.setFloat64(139,1e-5,true);view.setFloat64(147,.01,true);
 view.setFloat64(179,(-8260000+count-1)*1e-5,true);view.setFloat64(187,-82.6,true);
 view.setFloat64(195,27.5,true);view.setFloat64(203,27.5,true);
 view.setFloat64(211,count-1,true);view.setFloat64(219,0,true);
 classes.forEach((code,i)=>{const offset=375+i*30;view.setInt32(offset,-8260000+i,true);view.setInt32(offset+4,2750000,true);view.setInt32(offset+8,i*100,true);view.setUint8(offset+14,17);view.setUint8(offset+16,code)});
 return buffer;
}
