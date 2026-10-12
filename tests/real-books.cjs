/* Read-only benchmark of the catalog. Run only against your own books. */
const assert=require('node:assert/strict');
const {chromium}=require(process.env.PLAYWRIGHT_MODULE||'playwright');
(async()=>{
 const browser=await chromium.launch({headless:true,executablePath:process.env.CHROME_BIN});
 try{
  const results=[];
  for(const id of ['included-performer-2','included-amaldi-3','included-forza-pensiero-3a']){
   const page=await browser.newPage({viewport:{width:1024,height:768},deviceScaleFactor:2,hasTouch:true,serviceWorkers:'block'});
   const errors=[];page.on('pageerror',e=>errors.push(e.message));
   if(process.env.PDFJS_TEST_DIR)await page.route('https://cdnjs.cloudflare.com/**',r=>r.fulfill({path:process.env.PDFJS_TEST_DIR+'/'+(r.request().url().includes('worker')?'pdf.worker.min.js':'pdf.min.js'),contentType:'application/javascript'}));
   if(process.env.BEFORE_APP)await page.route('**/app.js',r=>r.fulfill({path:process.env.BEFORE_APP,contentType:'application/javascript'}));
   await page.goto(process.env.TEST_URL||'http://localhost:8766');
   await page.waitForFunction(()=>includedBooks.length>0);
   const metrics=await page.evaluate(async id=>{
    const start=performance.now();await openBook(id);stopSharpen();
    if(!R.doc)throw new Error('Book failed to open');
    const openMs=performance.now()-start;
    const openingBytes=performance.getEntriesByType('resource').filter(r=>/\.(pdf|bin)(\?|$)/.test(r.name)).reduce((sum,r)=>sum+r.encodedBodySize,0);
    const turns=[];
    for(const n of [2,3,40,100,2]){const t=performance.now();await renderSpread(n);stopSharpen();turns.push({page:n,ms:performance.now()-t});}
    await new Promise(r=>setTimeout(r,50));
    const text=await R.doc.getPage(2).then(p=>p.getTextContent());
    return {openMs,openingBytes,turns,pages:R.doc.numPages,textCharacters:text.items.reduce((n,i)=>n+(i.str?.length||0),0),cache:PageStore.snapshot(),sections:R.doc.snapshot?.()};
   },id);
   assert.ok(metrics.cache.entries<=metrics.cache.maxEntries);
   assert.deepEqual(errors,[]);
   results.push({id,...metrics});console.log(JSON.stringify(results.at(-1)));
   if(id==='included-forza-pensiero-3a')await page.screenshot({path:process.env.SCREENSHOT||'/tmp/scaffale-reader.png'});
   await page.close();
  }
 }finally{await browser.close();}
})().catch(error=>{console.error(error);process.exitCode=1;});
