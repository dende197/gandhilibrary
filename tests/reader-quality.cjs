const assert=require('node:assert/strict');
const {chromium,webkit}=require(process.env.PLAYWRIGHT_MODULE||'playwright');
(async()=>{
 const engine=process.env.TEST_WEBKIT?webkit:chromium;
 const browser=await engine.launch({headless:true,executablePath:engine===chromium?process.env.CHROME_BIN:undefined});
 try{
  const page=await browser.newPage({viewport:{width:820,height:1180},deviceScaleFactor:2,hasTouch:true,serviceWorkers:'block'}),errors=[];
  page.on('pageerror',e=>errors.push(e.message));
  await page.route('https://cdnjs.cloudflare.com/**',r=>r.fulfill({path:process.env.PDFJS_TEST_DIR+'/'+(r.request().url().includes('worker')?'pdf.worker.min.js':'pdf.min.js'),contentType:'application/javascript'}));
  let unblock;const held=new Promise(resolve=>unblock=resolve);
  await page.route('**/preview-*.webp',async r=>{if(!r.request().url().endsWith('preview-00036.webp'))await held;try{await r.continue();}catch{}});
  await page.goto(process.env.TEST_URL||'http://localhost:8770');await page.waitForFunction(()=>includedBooks.length===10);
  await page.evaluate(async()=>{await DB.put('bookMeta',{id:'included-matematica-blu-5',included:true,page:36});await openBook('included-matematica-blu-5');});
  const start=Date.now();await page.waitForFunction(()=>SLOTS[0].detail?.width>0 && detailCoversViewport(SLOTS[0]),null,{timeout:15000});
  const settled=await page.evaluate(()=>({page:SLOTS[0].page,previewWidth:SLOTS[0].canvas.width,detailWidth:SLOTS[0].detail.width,displayWidth:SLOTS[0].detail.getBoundingClientRect().width,region:{x:SLOTS[0].detailRegion.x,y:SLOTS[0].detailRegion.y},jobs:PageStore.snapshot()}));
  assert.equal(settled.page,36);assert.ok(settled.detailWidth>=settled.displayWidth*1.99);assert.ok(settled.detailWidth>settled.previewWidth*2);
  console.log(engine.name(),'Stationary quality without neighbours',{ms:Date.now()-start,...settled});
  await page.screenshot({path:'/tmp/scaffale-quality-fit-'+engine.name()+'.png'});
  unblock();await page.unroute('**/preview-*.webp');
  await page.evaluate(()=>{zoomAt(3,440,460);scheduleSharpen();});
  await page.waitForFunction(()=>SLOTS[0].detailRegion?.zoom===3 && detailCoversViewport(SLOTS[0]));
  const zoom=await page.evaluate(()=>({pixels:SLOTS[0].detail.width*SLOTS[0].detail.height,density:SLOTS[0].detailRegion.density,zoom:R.zoom,displayWidth:SLOTS[0].detail.getBoundingClientRect().width,width:SLOTS[0].detail.width}));
  assert.ok(zoom.density>=5.99);assert.ok(zoom.width>=zoom.displayWidth*1.99);assert.ok(zoom.pixels<=6050000);
  await page.screenshot({path:'/tmp/scaffale-quality-zoom-'+engine.name()+'.png'});
  // A page finishes loading after the next touch has already started.
  await page.route('**/preview-00500.webp',async r=>{await new Promise(resolve=>setTimeout(resolve,140));try{await r.continue();}catch{}});
  const heldGesture=await page.evaluate(async()=>{
   resetView();stopSharpen();window.pendingTurn=renderSpread(500);await new Promise(r=>setTimeout(r,30));
   window.testTouch=(type,x,touches=true)=>{const e=new Event(type,{cancelable:true}),t={identifier:9,clientX:x,clientY:300};Object.defineProperty(e,'touches',{value:touches?[t]:[]});Object.defineProperty(e,'changedTouches',{value:[t]});$('#stage').dispatchEvent(e);};
   testTouch('touchstart',500);testTouch('touchmove',430);await new Promise(r=>setTimeout(r,350));
   const result={page:SLOTS[0].page,pan:!!pan,offset:swipeOffset};
   testTouch('touchmove',300);testTouch('touchend',300,false);await pendingTurn;return result;
  });
  assert.equal(heldGesture.page,36);assert.ok(heldGesture.pan && heldGesture.offset<0);
  await page.waitForFunction(()=>SLOTS[0].page===501 && !pageTurning);
  await page.waitForFunction(()=>detailCoversViewport(SLOTS[0]));
  assert.deepEqual(errors,[]);console.log(engine.name(),'Zoom stays at native display resolution; pending completion does not interrupt the next gesture',{zoom,heldGesture});
 }finally{await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
