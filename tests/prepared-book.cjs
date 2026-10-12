const assert=require('node:assert/strict'),vm=require('node:vm'),fs=require('node:fs');
const fixtures=Array.from({length:8},(_,i)=>({first:i*2+1,count:2,url:`${i}.pdf`}));
const destroyed=[],loads=[];let destroyedWorkers=0;
const context=vm.createContext({URL,AbortController,DOMException,Map,Set,Promise,setTimeout,clearTimeout,
 location:{href:'https://example.test/app/'},
 fetch:async()=>({ok:true,json:async()=>({version:1,pages:16,sections:fixtures,navigation:{labels:null}})}),
 pdfjsLib:{PDFWorker:class{destroy(){destroyedWorkers++;}},getDocument(options){
  loads.push(options.url);let dead=false;
  return {destroy:async()=>{dead=true;destroyed.push(options.url);},promise:Promise.resolve({numPages:2,getPage:async()=>({
   getViewport:()=>({width:500,height:700}),cleanup:()=>true,
   getTextContent:async()=>{if(dead)throw new Error('Destroyed');return {items:[]};},
   render:()=>({promise:Promise.resolve(),cancel(){}})
  })})};
 }}});
vm.runInContext(fs.readFileSync('prepared-book.js','utf8'),context);
const tick=()=>new Promise(resolve=>setTimeout(resolve,10));
(async()=>{
 const task=context.preparedBookTask('prepared/book/manifest.json'),doc=await task.promise;
 assert.equal(loads.length,0,'Manifest loading must not download PDF sections');
 const pinned=await doc.getPage(1);
 await Promise.all([doc.getPage(2),doc.getPage(2)]);
 assert.equal(loads.length,1,'Pages share the same section download');
 for(const n of [3,5,7,9,11,13,15]){const page=await doc.getPage(n);await page.getTextContent();page.cleanup();await tick();}
 assert.equal(doc.snapshot().sections,3,'Unused section documents are destroyed');
 assert.ok(!destroyed.includes(loads[0]),'A visible page protects its section');
 await pinned.getTextContent();
 const before=loads.length;await doc.getPage(3);assert.equal(loads.length,before+1,'An evicted section can be reopened');
 await task.destroy();assert.equal(destroyedWorkers,1);assert.equal(doc.snapshot().sections,0);
 await assert.rejects(doc.getPage(1),{name:'AbortError'});
 context.fetch=async()=>({ok:true,json:async()=>({version:1,pages:100,sections:fixtures})});
 await assert.rejects(context.preparedBookTask('bad.json').promise,/Pagine mancanti/);
 console.log('Prepared books: lazy downloads, shared sections, pinned pages, eviction, reopening and close passed');
})().catch(error=>{console.error(error);process.exitCode=1;});
