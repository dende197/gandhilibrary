/* Real catalog burst regression. Local timing is not a claim about physical iPads. */
const assert=require('node:assert/strict');
const {chromium,webkit}=require(process.env.PLAYWRIGHT_MODULE||'playwright');
(async()=>{
 const engine=process.env.TEST_WEBKIT?webkit:chromium;
 const browser=await engine.launch({headless:true,executablePath:engine===chromium?process.env.CHROME_BIN:undefined});
 try{
  const page=await browser.newPage({viewport:{width:820,height:1180},deviceScaleFactor:2,hasTouch:true,serviceWorkers:'block'}),errors=[],requests=[],sheetRequests=[];
  page.on('request',r=>{if(/turn-.*\.webp$/.test(r.url()))sheetRequests.push(r.url());});
  page.on('pageerror',e=>errors.push(e.message));page.on('request',r=>{if(/\.pdf(?:\?|$)/.test(r.url()))requests.push(r.url());});
  await page.route('https://cdnjs.cloudflare.com/**',r=>r.fulfill({path:process.env.PDFJS_TEST_DIR+'/'+(r.request().url().includes('worker')?'pdf.worker.min.js':'pdf.min.js'),contentType:'application/javascript'}));
  await page.route('**/turn-*.webp',async r=>{await new Promise(resolve=>setTimeout(resolve,180));try{await r.continue();}catch{}});
  await page.goto(process.env.TEST_URL||'http://localhost:8770');await page.waitForFunction(()=>includedBooks.length===13);
  if(engine===chromium)await (await page.context().newCDPSession(page)).send('Emulation.setCPUThrottlingRate',{rate:4});
  for(const id of ['included-itinerario-arte-4','included-amaldi-2','included-matematica-blu-5','included-performer-2','included-forza-pensiero-3a']){
   const before=requests.length,sheetsBefore=sheetRequests.length;
   await page.evaluate(async id=>{await openBook(id);stopSharpen();},id);
   const burst=await page.evaluate(async()=>{
    stopSharpen();let peak=0,queued=0,visible=0,old=SLOTS[0].page;const started=performance.now();
    const timer=setInterval(()=>{const s=PageStore.snapshot();peak=Math.max(peak,s.running);queued=Math.max(queued,s.queued);if(SLOTS[0].page!==old){visible++;old=SLOTS[0].page;}},16);
    // Exercise the actual horizontal gesture handlers, not just the renderer.
    const stage=$('#stage'),event=(type,x,touches=true)=>{const e=new Event(type,{cancelable:true}),t={identifier:3,clientX:x,clientY:300};Object.defineProperty(e,'touches',{value:touches?[t]:[]});Object.defineProperty(e,'changedTouches',{value:[t]});stage.dispatchEvent(e);};
    for(let n=0;n<35;n++){event('touchstart',500);event('touchmove',320);event('touchend',320,false);await new Promise(r=>setTimeout(r,55));}
    const end=performance.now(),dest=targetPage;
    while(SLOTS[0].page!==dest && performance.now()-end<10000)await new Promise(r=>setTimeout(r,16));
    clearInterval(timer);stopSharpen();
    return {visible,peak,queued,totalMs:performance.now()-started,settleMs:performance.now()-end,page:SLOTS[0].page,target:dest,preview:SLOTS[0].view.preview,cache:PageStore.snapshot()};
   });
   assert.equal(burst.page,burst.target);assert.equal(burst.target,36);assert.ok(burst.preview);
   assert.ok(burst.peak<=2);assert.ok(burst.queued<=2);assert.ok(burst.visible>=20,JSON.stringify(burst));
   assert.equal(requests.length,before,'Rapid turns must not start PDF decoding/downloads');
   assert.ok(sheetRequests.length-sheetsBefore<=2,'35 swipes share a sheet and warm the next one, despite network latency');
   assert.ok(await page.evaluate(()=>R.doc.snapshot().turnPixels<=4500000),'Decoded turn sheets stay bounded');
   assert.ok(burst.cache.entries<=6 && burst.cache.pixels<=burst.cache.maxPixels);
   await page.evaluate(()=>scheduleSharpen());
   await page.waitForFunction(()=>SLOTS[0].view?.textState==='ready' && detailCoversViewport(SLOTS[0]),null,{timeout:30000});
   assert.ok(requests.length>before,'Settled reading restores PDF quality and text');
   console.log(JSON.stringify({engine:engine.name(),book:id,...burst}));
  }

  // Cross several sheet boundaries with half-second network latency.
  await page.unroute('**/turn-*.webp');
  await page.route('**/turn-*.webp',async r=>{await new Promise(resolve=>setTimeout(resolve,500));try{await r.continue();}catch{}});
  await page.evaluate(async()=>{await renderSpread(130);stopSharpen();});
  const boundary=await page.evaluate(async()=>{
   let visible=0,old=SLOTS[0].page;const timer=setInterval(()=>{if(SLOTS[0].page!==old){visible++;old=SLOTS[0].page;}},12);
   for(let i=0;i<80;i++){stepPage(1);await new Promise(r=>setTimeout(r,40));}
   const end=performance.now();while(SLOTS[0].page!==210 && performance.now()-end<3000)await new Promise(r=>setTimeout(r,16));
   clearInterval(timer);stopSharpen();return {visible,page:SLOTS[0].page,settleMs:performance.now()-end,sheets:R.doc.snapshot()};
  });
  assert.equal(boundary.page,210);assert.ok(boundary.visible>=75,JSON.stringify(boundary));
  console.log('Cross-sheet burst with 500 ms network latency',boundary);
  // Out-of-order network completion must never replace the final destination.
  await page.unroute('**/turn-*.webp');
  await page.route('**/turn-*.webp',async route=>{await new Promise(r=>setTimeout(r,180));try{await route.continue();}catch{}});
  const latest=await page.evaluate(async()=>{
   const tasks=[];for(const n of [70,130,190,250,310,370]){tasks.push(renderSpread(n));await new Promise(r=>setTimeout(r,20));}
   await Promise.all(tasks);stopSharpen();return {page:SLOTS[0].page,target:targetPage,cache:PageStore.snapshot(),busy:pageTurning};
  });
  assert.equal(latest.page,370);assert.equal(latest.target,370);assert.equal(latest.busy,false);assert.ok(latest.cache.running<=2);
  await page.unroute('**/turn-*.webp');
  // Faster than the display refresh rate: coalesce input without a stale frame queue.
  const extreme=await page.evaluate(async()=>{
   let maxFrame=0,last=performance.now(),frame;
   const tick=now=>{maxFrame=Math.max(maxFrame,now-last);last=now;frame=requestAnimationFrame(tick);};frame=requestAnimationFrame(tick);
   for(let i=0;i<70;i++){stepPage(-1);await new Promise(r=>setTimeout(r,1));}
   const stopped=performance.now();
   while((SLOTS[0].page!==300 || pageTurning || turnFrame) && performance.now()-stopped<5000)await new Promise(r=>setTimeout(r,16));
   cancelAnimationFrame(frame);return {page:SLOTS[0].page,target:targetPage,maxFrame,settleMs:performance.now()-stopped,cache:PageStore.snapshot()};
  });
  assert.ok(await page.evaluate(()=>R.doc.snapshot().turnPixels<=4500000));
  assert.equal(extreme.page,300);assert.equal(extreme.target,300);assert.ok(extreme.cache.running<=2);assert.ok(extreme.settleMs<2000);
  console.log('Input faster than display refresh',extreme);
  // A missing preview retains access to the original PDF.
  await page.route('**/turn-00449.webp',r=>r.fulfill({status:404,body:'missing'}));
  await page.route('**/preview-00450.webp',r=>r.fulfill({status:404,body:'missing'}));
  await page.evaluate(()=>renderSpread(450));assert.equal(await page.evaluate(()=>SLOTS[0].page),450);
  assert.equal(await page.evaluate(()=>SLOTS[0].view.preview),false);
  await page.evaluate(async()=>{const job=renderSpread(600);releaseBook();await job;});
  assert.equal(await page.evaluate(()=>R.doc),null);
  assert.deepEqual(errors,[]);console.log('Latest destination, bounded work, preview failure and closing during load passed');
 }finally{await browser.close();}
})().catch(error=>{console.error(error);process.exitCode=1;});
