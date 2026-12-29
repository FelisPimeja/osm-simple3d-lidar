import type { CopcRegion } from '../copc-region';
import type { Copc } from 'copc';
import type { Decoded } from '../copc-stream';
import type { StreamNode } from '../copc-plan';
/** One compressed request/decode at a time, and one WASM heap for the whole grid. */
export class CopcPool {
  private worker?: Worker;
  private reject?: (error: Error) => void;
  private tail: Promise<void> = Promise.resolve();
  constructor(private url: URL) {}
  run = (task: () => Promise<void>) => { const result=this.tail.then(task);this.tail=result.catch(()=>{});return result; };
  decode = (node: StreamNode, buffer: Uint8Array, copc: Copc, crs: string, zScale: number, maxPoints?: number, region?: CopcRegion): Promise<Decoded> => {
    if(!this.worker){const blob=URL.createObjectURL(new Blob([`import ${JSON.stringify(this.url.href)};`],{type:'text/javascript'}));try{this.worker=new Worker(blob,{type:'module'});}finally{URL.revokeObjectURL(blob);}}
    return new Promise<Decoded>((resolve,reject)=>{
      this.reject=reject;
      this.worker!.onerror=e=>reject(new Error(e.message));
      this.worker!.onmessage=e=>e.data.error?reject(new Error(e.data.error)):resolve(e.data);
      this.worker!.postMessage({kind:'copc-node',buffer:buffer.buffer,node,header:copc.header,crs,zScale,maxPoints,region},[buffer.buffer]);
    }).finally(()=>{this.reject=undefined;});
  };
  cancel(){this.worker?.terminate();this.worker=undefined;this.reject?.(new DOMException('Aborted','AbortError'));this.reject=undefined;}
}
