import {writeFile} from 'node:fs/promises';
const endpoint='https://open-lidar-data.s3.eu-central-1.amazonaws.com/',prefix='data/SI/GURS/LSS_2011-2015/copc/';
const tiles=[],seen=new Set();let token;
const xmlText=s=>s.replace(/&amp;/g,'&').replace(/&lt;/g,'<').replace(/&gt;/g,'>');
do{
 const url=new URL(endpoint);url.search=new URLSearchParams({'list-type':'2',prefix,'max-keys':'1000',...(token?{'continuation-token':token}:{})});
 const r=await fetch(url,{signal:AbortSignal.timeout(30000)});if(!r.ok)throw Error(`S3 HTTP ${r.status}`);const text=await r.text();
 for(const match of text.matchAll(/<Key>([^<]+)<\/Key>/g)){
  const key=xmlText(match[1]),m=/\/TM_(\d+)_(\d+)\.copc\.laz$/.exec(key);if(!m)continue;
  const x=Number(m[1]),y=Number(m[2]),id=`${x}/${y}`;if(seen.has(id))throw Error(`Duplicate ${id}`);seen.add(id);tiles.push([x,y]);
 }
 token=/<IsTruncated>true<\/IsTruncated>/.test(text)?xmlText(/<NextContinuationToken>([^<]+)<\/NextContinuationToken>/.exec(text)?.[1]??''):undefined;
 if(token==='')throw Error('Missing continuation token');
 console.log(`${tiles.length} tiles`);
}while(token);
if(tiles.length<10000||tiles.length>50000)throw Error('Unexpected Slovenia coverage');
tiles.sort((a,b)=>a[0]-b[0]||a[1]-b[1]);
const index={version:1,crs:'EPSG:3794',cellSize:1000,baseUrl:endpoint+prefix,urlTemplate:'TM_{x}_{y}.copc.laz',attribution:'Slovenia LSS 2011–2015 — ARSO / GURS, CC BY 4.0; COPC distribution: Flai Open LiDAR Data',licenseUrl:endpoint+'data/SI/GURS/LSS_2011-2015/license/Lidar_pogoji_uporabe.pdf',source:'https://registry.opendata.aws/open-lidar-data/',tiles};
await writeFile(new URL('../public/sources/slovenia-lss.json',import.meta.url),JSON.stringify(index)+'\n');
