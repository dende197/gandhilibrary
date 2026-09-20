/* Synthetic bytes only: never fetch or parse the supplied textbooks. */
const assert=require('node:assert/strict');
const {chromium,webkit}=require(process.env.PLAYWRIGHT_MODULE||'playwright');
const engine=process.env.TEST_WEBKIT?webkit:chromium;
(async()=>{
 const browser=await engine.launch({headless:true,executablePath:engine===chromium?process.env.CHROME_BIN:undefined});
 try{
  const context=await browser.newContext({viewport:{width:1024,height:768},serviceWorkers:'block'});
  const page=await context.newPage(),errors=[],textbookRequests=[];
  page.on('pageerror',e=>errors.push(e.message));
  if(process.env.TEST_DEBUG)page.on('console',m=>console.log('browser:',m.text()));
  await page.route('**/library/**/*',route=>{
   if(route.request().url().endsWith('/catalog.json'))return route.continue();
   textbookRequests.push(route.request().url());return route.abort();
  });
  if(process.env.PDFJS_TEST_DIR)await page.route('https://cdnjs.cloudflare.com/**',r=>r.fulfill({path:process.env.PDFJS_TEST_DIR+'/'+(r.request().url().includes('worker')?'pdf.worker.min.js':'pdf.min.js'),contentType:'application/javascript'}));
  const base=process.env.TEST_URL||'http://localhost:8765';
  // Create a v2 database before loading the new app.
  await page.route('**/storage-test-blank',r=>r.fulfill({contentType:'text/html',body:'<!doctype html><title>Storage test</title>'}));
  await page.goto(base+'/storage-test-blank');
  console.log('Seeding synthetic v2 library');
  await page.evaluate(async()=>{
   window.syntheticPDF=(totalSize)=>{
    const objects=['<< /Type /Catalog /Pages 2 0 R >>','<< /Type /Pages /Kids [3 0 R 5 0 R] /Count 2 >>','<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Resources << /Font << /F1 4 0 R >> >> /Contents 6 0 R >>','<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>','<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Resources << /Font << /F1 4 0 R >> >> /Contents 6 0 R >>'];
    const content='BT /F1 20 Tf 50 700 Td (Synthetic storage test) Tj ET\n';
    objects.push(`<< /Length ${content.length} >>\nstream\n${content}endstream`);
    let head='%PDF-1.4\n',offsets=[];
    objects.forEach((obj,i)=>{offsets.push(head.length);head+=`${i+1} 0 obj\n${obj}\nendobj\n`;});
    // A valid unused stream adds weight without making the lexer scan megabytes of whitespace.
    offsets.push(head.length);
    const endStream='\nendstream\nendobj\n';
    let unused='7 0 obj\n<< /Length 000000000000 >>\nstream\n';
    const padding=totalSize-512-head.length-unused.length-endStream.length;
    unused=unused.replace('000000000000',String(padding).padStart(12,'0'));
    head+=unused;
    const xrefOffset=totalSize-512;
    let tail=`xref\n0 8\n0000000000 65535 f \n${offsets.map(n=>`${String(n).padStart(10,'0')} 00000 n \n`).join('')}trailer\n<< /Size 8 /Root 1 0 R >>\nstartxref\n${xrefOffset}\n%%EOF\n`;
    tail=tail.padEnd(512,' ');
    let left=padding;const block=new Uint8Array(Math.min(left,4*1024*1024)).fill(32),parts=[head];
    while(left){const n=Math.min(left,block.length);parts.push(n===block.length?block:block.subarray(0,n));left-=n;}
    parts.push(endStream,tail);return new File(parts,'Synthetic.pdf',{type:'application/pdf'});
   };
   const req=indexedDB.open('scaffale',2);
   const db=await new Promise((resolve,reject)=>{
    req.onupgradeneeded=()=>{
     req.result.createObjectStore('books',{keyPath:'id'});
     for(const name of ['marks','ink'])req.result.createObjectStore(name,{keyPath:'id'}).createIndex('book','book');
    };req.onsuccess=()=>resolve(req.result);req.onerror=()=>reject(req.error);
   });
   for(let i=0;i<3;i++){
    const file=await syntheticPDF(16*1024*1024).arrayBuffer();
    await new Promise((resolve,reject)=>{
     const t=db.transaction(['books','marks'],'readwrite');
     t.objectStore('books').put({id:'legacy-'+i,title:'Legacy '+i,file,page:2,pages:2,added:i,opened:i});
     if(!i)t.objectStore('marks').put({id:'preserved-mark',book:'legacy-0',page:2,color:'giallo',rects:[[.1,.1,.2,.02]],text:'Preserved note',note:'Keep me',created:1});
     t.oncomplete=resolve;t.onabort=()=>reject(t.error);
    });
   }
   db.close();
   sessionStorage.setItem('fixtureFunction',syntheticPDF.toString());
  });
  console.log('Seed complete');
  await page.goto(base);
  await page.waitForFunction(()=>books.length===3 && includedBooks.length===10);
  console.log('Legacy metadata upgraded');
  if(process.env.TEST_DEBUG)await page.evaluate(()=>{const range=BookRangeTransport.prototype.requestDataRange;BookRangeTransport.prototype.requestDataRange=function(a,b){console.log('range',a,b);return range.call(this,a,b);};const get=DB.get;DB.get=async(...args)=>{console.log('get',args[0],args[1]);const value=await get(...args);console.log('got',args[0]);return value;};});
  const migration=await page.evaluate(async()=>{
   const meta=await DB.all('bookMeta');
   if(meta.some(b=>'file' in b))throw new Error('PDF buffer in metadata');
   const t=performance.now();await openBook('legacy-0');stopSharpen();
   const book=await DB.get('bookMeta','legacy-0');
   return {ms:performance.now()-t,storage:book.storage,page:R.page,marks:R.marks.length,oldRemoved:!(await DB.get('books','legacy-0')),lightweight:!('file' in R.book)};
  });
  assert.equal(migration.storage,'chunks');assert.equal(migration.page,2);assert.equal(migration.marks,1);assert.ok(migration.oldRemoved&&migration.lightweight);
  await page.locator('#btn-back').click();
  // Total imported library: approximately 1 GiB (configurable for constrained runners).
  console.log('Legacy file migrated',migration);
  const mb=+(process.env.STORAGE_TEST_MB||100),count=10;
  const imported=await page.evaluate(async({mb,count})=>{
   const fixture=eval('('+sessionStorage.getItem('fixtureFunction')+')');
   const t=performance.now();
   for(let i=0;i<count;i++)await DB.importFile(fixture(mb*1024*1024),{id:'large-'+i,title:'Large synthetic '+i,page:1,pages:0,added:i,opened:0});
   await loadLibrary();return {bytes:mb*count*1024*1024,ms:performance.now()-t,count:books.length};
  },{mb,count});
  console.log('Synthetic library imported',imported);
  const io=await page.evaluate(async()=>{
   window.storageIO={chunkBytes:0,legacyReads:0,writtenBytes:0,chunkWrites:0};
   const get=DB.get.bind(DB),put=DB.put.bind(DB);
   DB.get=async(store,id)=>{const value=await get(store,id);if(store==='bookChunks')storageIO.chunkBytes+=value?.data.byteLength||0;if(store==='books')storageIO.legacyReads++;return value;};
   DB.put=async(store,value)=>{if(store==='bookChunks')storageIO.chunkWrites++;storageIO.writtenBytes+=JSON.stringify(value).length;return put(store,value);};
   const start=performance.now();await loadLibrary();const shelfMs=performance.now()-start;
   const shelfReads={...storageIO},openAt=performance.now();await openBook('large-0');stopSharpen();
   const openMs=performance.now()-openAt,openReads={...storageIO};
   const t=performance.now();for(let i=0;i<8;i++){await renderSpread(i%2?1:2);stopSharpen();}
   const pagingMs=performance.now()-t;
   // Flush the last metadata transaction before checking stored progress.
   await DB.get('bookMeta','large-0');
   const after={...storageIO};$('#btn-back').click();
   return {shelfMs,shelfReads,openMs,openReads,pagingMs,after,docReleased:R.doc===null,canvasesReleased:SLOTS.every(s=>!s.canvas.width),lightweight:books.every(b=>!('file' in b))};
  });
  assert.equal(io.shelfReads.chunkBytes,0);assert.equal(io.shelfReads.legacyReads,0);
  assert.ok(io.openReads.chunkBytes<12*1024*1024,'Opening reads bounded chunks, not the full file');
  assert.equal(io.after.chunkWrites,0);assert.ok(io.after.writtenBytes<16000,'Paging saves small metadata only');
  assert.ok(io.docReleased&&io.canvasesReleased&&io.lightweight);
  // Reopen after reload; progress and highlights must survive the v2 migration.
  await page.reload();await page.waitForFunction(()=>books.length===13);
  await page.evaluate(()=>openBook('legacy-0'));
  const preserved=await page.evaluate(()=>({page:R.page,note:R.marks[0]?.note}));
  assert.deepEqual(preserved,{page:2,note:'Keep me'});
  await page.locator('#btn-back').click();
  await page.evaluate(async()=>{await DB.delBook('large-0');await loadLibrary();});
  assert.equal(await page.evaluate(()=>DB.get('bookChunks',['large-0',0])),undefined);
  assert.equal(await page.locator('#catalog-grid .card').count(),10);
  assert.equal(await page.locator('#grid .card').count(),12);
  // Included-book integration uses a synthetic network response; no textbook requests.
  const networkBytes=Buffer.from(await page.evaluate(async()=>[...new Uint8Array(await eval('('+sessionStorage.getItem('fixtureFunction')+')')(4096).arrayBuffer())]));
  await page.route('**/synthetic-included.pdf',r=>r.fulfill({contentType:'application/pdf',body:networkBytes}));
  const includedId=await page.evaluate(()=>{includedBooks[0].url='synthetic-included.pdf';return includedBooks[0].id;});
  await page.evaluate(id=>openBook(id),includedId);
  const included=await page.evaluate(async()=>{await renderSpread(2);stopSharpen();openBookSheet(R.book);return {page:R.page,included:R.book.included,editable:$('#book-sheet').classList.contains('is-on'),personalPayload:await DB.get('books',R.book.id)};});
  assert.ok(included.included&&!included.editable);assert.equal(included.personalPayload,undefined);
  await page.locator('#btn-back').click();
  await page.waitForFunction(id=>includedBooks.find(b=>b.id===id)?.page===2,includedId);
  await page.route('**/synthetic-failed.pdf',r=>r.fulfill({status:503,body:'Unavailable'}));
  await page.evaluate(async id=>{includedBooks.find(b=>b.id===id).url='synthetic-failed.pdf';await openBook(id);},includedId);
  assert.ok(await page.evaluate(()=>R.doc===null && $('#library').classList.contains('is-active')));
  await page.route('**/synthetic-slow.pdf',async r=>{await new Promise(resolve=>setTimeout(resolve,150));await r.fulfill({contentType:'application/pdf',body:networkBytes}).catch(()=>{});});
  await page.evaluate(async id=>{includedBooks.find(b=>b.id===id).url='synthetic-slow.pdf';const opening=openBook(id);await new Promise(r=>setTimeout(r,30));$('#btn-back').click();await opening;},includedId);
  assert.ok(await page.evaluate(()=>R.doc===null && $('#library').classList.contains('is-active')));
  // Exercise network chunk boundaries using bytes generated here, not textbook files.
  const range=await page.evaluate(async()=>{
   const book={id:'network-fixture',bytes:23,chunkSize:8,parts:['a','b','c']},fetchOriginal=window.fetch;
   const reads=[];window.fetch=async url=>{const i=book.parts.indexOf(url);reads.push(i);return new Response(Uint8Array.from({length:Math.min(8,23-i*8)},(_,j)=>i*8+j));};
   try{
    const transport=new BookRangeTransport(book,e=>{throw e;});const delivered=[];
    transport.addRangeListener((begin,data)=>delivered.push({begin,data:[...data]}));transport.transportReady();
    transport.requestDataRange(6,19);await transport.queue;
    const cached=transport.cache.size;transport.abort();transport.requestDataRange(0,8);await transport.queue;
    return {reads,delivered,cached,afterAbort:transport.cache.size};
   }finally{window.fetch=fetchOriginal;}
  });
  assert.deepEqual(range.delivered,[{begin:6,data:Array.from({length:13},(_,i)=>i+6)}]);assert.equal(range.cached,2);assert.equal(range.afterAbort,0);assert.equal(range.reads.length,3);
  await page.setViewportSize({width:390,height:844});
  assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
  if(process.env.TEST_SCREENSHOT)await page.screenshot({path:process.env.TEST_SCREENSHOT});
  assert.deepEqual(textbookRequests,[]);assert.deepEqual(errors,[]);
  console.log(JSON.stringify({engine:engine.name(),migration,imported,io,preserved,range,textbookRequests}));
 }finally{await browser.close();}
})().catch(error=>{console.error(error);process.exit(1);});
