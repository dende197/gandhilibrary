const assert=require('node:assert/strict');
const {chromium,webkit}=require(process.env.PLAYWRIGHT_MODULE||'playwright');
(async()=>{
 const engine=process.env.TEST_WEBKIT?webkit:chromium;
 const browser=await engine.launch({headless:true,executablePath:engine===chromium?process.env.CHROME_BIN:undefined});
 const engineName=process.env.TEST_WEBKIT?'webkit':'chromium';
 try{
  const page=await browser.newPage({viewport:{width:390,height:844},hasTouch:true,serviceWorkers:'block'});
  page.setDefaultTimeout(30000);
  const errors=[],requests=[];page.on('pageerror',e=>errors.push(e.message));page.on('request',r=>requests.push(r.url()));
  await page.route('https://cdnjs.cloudflare.com/**',r=>r.fulfill({path:process.env.PDFJS_TEST_DIR+'/'+(r.request().url().includes('worker')?'pdf.worker.min.js':'pdf.min.js'),contentType:'application/javascript'}));
  await page.goto(process.env.TEST_URL||'http://localhost:8768');
  await page.waitForFunction(()=>includedBooks.length===10);
  const cards=page.locator('#catalog-grid .card');assert.equal(await cards.count(),10);
  for(const card of await cards.all()){
   await card.scrollIntoViewIfNeeded();
   await card.locator('img').evaluate(img=>img.decode());
  }
  assert.ok(!requests.some(url=>/\.(pdf|bin)(\?|$)/.test(url)),'Shelf downloads only thumbnails, no PDFs');
  await page.evaluate(()=>window.scrollTo(0,0));
  await page.screenshot({path:`/tmp/scaffale-covers-${engineName}.png`,fullPage:true});
  await page.evaluate(async()=>{
   await DB.put('marks',{id:'math-note',book:'included-matematica-blu-5',page:97,color:'giallo',rects:[],text:'Nota esistente sui limiti',created:1});
   await openBook('included-matematica-blu-5');
  });
  await page.waitForFunction(()=>navigation.source?.verified&&navigation.labels?.length===935);
  assert.equal(await page.evaluate(()=>navigation.chapters.filter(c=>c.number).length),13);
  await page.locator('#btn-chapters').click();
  await page.locator('.chapter-row > .item').filter({hasText:'22 · Limiti'}).click();
  await page.waitForFunction(()=>SLOTS[0].page===97);
  assert.equal(await page.locator('#page-badge').textContent(),'Pagina 1413');
  await page.locator('#btn-chapters').click();
  await page.screenshot({path:`/tmp/scaffale-math-index-${engineName}.png`,animations:'disabled'});
  await page.locator('.chapter-sections[open] .item').filter({hasText:'Esercizi'}).click();
  await page.waitForFunction(()=>SLOTS[0].page===127);
  assert.equal(await page.locator('#page-badge').textContent(),'Pagina 1443');
  for(const [label,n] of [['1337',21],['sigma 1',821],['σ54',874],['2137',875],['C 210',901],['C233',924],['PDF 900',900]]){
   await page.locator('#page-badge').click();await page.locator('#pp-number').fill(label);await page.locator('#page-form button').click();
   await page.waitForFunction(n=>SLOTS[0].page===n,n);
   assert.equal(await page.evaluate(()=>R.page),n);
  }
  assert.equal(await page.locator('#page-badge').textContent(),'Pagina Costanti fisiche');
  const saved=await page.evaluate(async()=>{
   openPanel('marks');
   const noteText=$('#panel-body').textContent;
   const record=await DB.get('marks','math-note');
   closePanel();releaseBook();await openBook('included-matematica-blu-5');
   return {noteText,record};
  });
  assert.equal(saved.record.page,97);assert.match(saved.noteText,/Pagina 1413/);
  await page.waitForFunction(()=>navigation.labels?.length===935&&SLOTS[0].page===900);
  assert.equal(await page.evaluate(()=>R.page),900,'Position is saved in stable PDF coordinates');
  // Exercise the sidecar path used by original PDFs without duplicating the full 144 MB source.
  await page.route('**/prepared/included-matematica-blu-5/**/manifest.json',async r=>{
   const response=await r.fetch();const m=await response.json();m.navigation={};await r.fulfill({response,json:m});
  });
  await page.evaluate(async()=>{
   const book=includedBooks.find(b=>b.id==='included-matematica-blu-5');book.navigationUrl='library/navigation/matematica-blu-5.json';
   releaseBook();await openBook(book.id);
  });
  await page.waitForFunction(()=>navigation.source?.verified);
  assert.equal(await page.evaluate(()=>printedPage(924)),'C233');
  await page.route('**/library/navigation/matematica-blu-5.json',async r=>{
   const response=await r.fetch();const meta=await response.json();meta.sourceSha256='wrong-edition';await r.fulfill({response,json:meta});
  });
  await page.evaluate(async()=>{releaseBook();await openBook('included-matematica-blu-5');});
  await page.waitForFunction(()=>navigation.status.includes('non disponibile'));
  assert.equal(await page.evaluate(()=>navigation.labels),null,'Wrong-edition metadata never changes pagination');
  assert.deepEqual(errors,[]);
  console.log(JSON.stringify({engine:engineName,covers:10,chapters:13,labels:935,sidecar:true,wrongEditionRejected:true,annotationPage:saved.record.page}));
 }finally{await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
