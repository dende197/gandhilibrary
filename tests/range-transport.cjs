const assert=require('node:assert/strict');
const vm=require('node:vm'),fs=require('node:fs');
const context=vm.createContext({AbortController,DOMException,Uint8Array,Map,Promise,console,
 pdfjsLib:{PDFDataRangeTransport:class{constructor(){}onDataRange(){}}}});
vm.runInContext(fs.readFileSync('book-storage.js','utf8')+'\nglobalThis.Transport=BookRangeTransport;globalThis.database=DB;globalThis.source=bookSource;',context);
const {Transport,database}=context;
const book={id:'synthetic',bytes:96,chunkSize:8};
const tick=()=>new Promise(r=>setImmediate(r));
(async()=>{
 const gates=new Map(),reads=[],errors=[],delivered=[];
 database.get=async(store,[id,index])=>{
  reads.push(index);await new Promise(resolve=>gates.set(index,resolve));
  return {data:Uint8Array.from({length:8},(_,i)=>index*8+i).buffer};
 };
 const t=new Transport(book,e=>errors.push(e));t.onDataRange=(start,data)=>delivered.push({start,bytes:[...data]});
 const slow=t.requestDataRange(0,8),duplicate=t.requestDataRange(2,6),fast=t.requestDataRange(8,16);
 const third=t.requestDataRange(16,24),fourth=t.requestDataRange(24,32),fifth=t.requestDataRange(32,40);
 assert.deepEqual(reads,[0,1,2,3]);assert.equal(t.active,4);
 gates.get(1)();await fast;await tick();
 assert.equal(delivered[0].start,8,'An independent range must finish before the stalled first range');
 assert.deepEqual(reads,[0,1,2,3,4],'Concurrency is bounded while duplicate reads are shared');
 for(const resolve of gates.values())resolve();await Promise.all([slow,duplicate,third,fourth,fifth]);await tick();
 assert.equal(reads.filter(i=>i===0).length,1);assert.ok(delivered.some(r=>r.start===2&&r.bytes.join(',')==='2,3,4,5'));
 database.get=async(store,[id,index])=>{reads.push(index);return {data:new Uint8Array(8).fill(index).buffer};};
 for(let i=5;i<12;i++)await t.requestDataRange(i*8,(i+1)*8);
 assert.equal(t.cache.size,8);assert.ok(!t.cache.has(0));
 assert.equal(t.pending.size,0);assert.deepEqual(errors,[]);
 // Abort both active and queued reads; late completions must never reinsert data.
 const delayed=[];database.get=async()=>{await new Promise(r=>delayed.push(r));return {data:new Uint8Array(8).buffer};};
 const aborted=new Transport(book,e=>errors.push(e));let callbacks=0;aborted.onDataRange=()=>callbacks++;
 const tasks=Array.from({length:7},(_,i)=>aborted.requestDataRange(i*8,(i+1)*8));
 assert.equal(delayed.length,4);aborted.abort();delayed.forEach(r=>r());await Promise.all(tasks);await tick();
 assert.equal(callbacks,0);assert.equal(aborted.cache.size,0);assert.equal(aborted.pending.size,0);assert.equal(aborted.waiting.length,0);
 // Shared failure is reported exactly once and cancels all queued work.
 database.get=async()=>{throw new Error('synthetic read failure');};
 const failure=new Transport(book,e=>errors.push(e.message));
 await Promise.all([failure.requestDataRange(0,8),failure.requestDataRange(2,6),failure.requestDataRange(8,16)]);
 assert.deepEqual(errors,['synthetic read failure']);assert.ok(failure.stopped);
 assert.equal(context.source({url:'synthetic.pdf'},()=>{}).disableRange,undefined);
 assert.equal(context.source({url:'synthetic.pdf'},()=>{}).disableStream,true);
 console.log('Range transport: independent completion, deduplication, bounded concurrency/LRU, abort and failure passed');
})().catch(e=>{console.error(e);process.exitCode=1;});
