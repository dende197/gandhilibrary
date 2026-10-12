const assert=require('node:assert/strict');
const {chromium,webkit}=require(process.env.PLAYWRIGHT_MODULE||'playwright');
(async()=>{
 const engine=process.env.TEST_WEBKIT?webkit:chromium;
 const browser=await engine.launch({headless:true,executablePath:engine===chromium?process.env.CHROME_BIN:undefined});
 try{
  const page=await browser.newPage({viewport:{width:390,height:844},hasTouch:true,serviceWorkers:'block'});
  const errors=[];page.on('pageerror',error=>errors.push(error.message));
  await page.route('https://cdnjs.cloudflare.com/**',r=>r.fulfill({path:process.env.PDFJS_TEST_DIR+'/'+(r.request().url().includes('worker')?'pdf.worker.min.js':'pdf.min.js'),contentType:'application/javascript'}));
  await page.goto(process.env.TEST_URL||'http://localhost:8766');
  await page.waitForFunction(()=>includedBooks.length>0);
  await page.evaluate(async()=>{await openBook('included-forza-pensiero-3a');});
  await page.waitForFunction(()=>navigation.labels?.length>0);
  const first=await page.evaluate(()=>navigation.labels.indexOf('1')+1);
  assert.ok(first>1);
  await page.locator('#page-badge').click();await page.locator('#pp-number').fill('1');await page.locator('#page-form button').click();
  await page.waitForFunction(n=>SLOTS[0].page===n,first);
  assert.equal(await page.locator('#page-badge').textContent(),'Pagina 1');
  await page.locator('#btn-chapters').click();
  await page.waitForFunction(()=>document.querySelectorAll('#panel-body .item').length>0);
  const replies=['Capitolo corretto','PDF 30'];
  const editDialog=dialog=>dialog.accept(replies.shift());page.on('dialog',editDialog);
  await page.locator('.chapter-edit').first().click();
  await page.waitForFunction(()=>document.querySelector('#panel-body .item').textContent.includes('Capitolo corretto'));
  page.off('dialog',editDialog);
  await page.getByRole('button',{name:'Salva le voci riconosciute',exact:true}).click();
  await page.waitForFunction(()=>R.book.chapters?.some(c=>c.title==='Capitolo corretto'&&c.page===30));
  await page.screenshot({path:'/tmp/scaffale-index-mobile.png',animations:'disabled'});
  const chapter=await page.locator('#panel-body .item:not([disabled])').first().textContent();
  await page.locator('#panel-body .item:not([disabled])').first().click();
  await page.waitForFunction(()=>!document.querySelector('#panel').classList.contains('is-on'));
  const expected=await page.evaluate(()=>targetPage);
  await page.waitForFunction(n=>SLOTS[0].page===n,expected);
  const lifecycle=await page.evaluate(async()=>{
   for(const n of [20,70,130,180,220,260,300,340,380,420,460,500]){await renderSpread(n);stopSharpen();}
   await new Promise(resolve=>setTimeout(resolve,100));
   const state={cache:PageStore.snapshot(),documents:R.doc.snapshot()};
   const savedPage=R.page;releaseBook();await openBook('included-forza-pensiero-3a');stopSharpen();
   state.restored=R.page===savedPage;return state;
  });
  assert.ok(lifecycle.cache.entries<=6);assert.ok(lifecycle.documents.sections<=6);assert.ok(lifecycle.restored);
  const search=await page.evaluate(async()=>{openPanel('search');await runSearch('Feuerbach');return {results:$('#panel-body').querySelectorAll('.item').length,sections:R.doc.snapshot().sections};});
  assert.ok(search.results>0);assert.ok(search.sections<=6);
  await page.evaluate(()=>closePanel());
  await page.locator('#page-badge').click();await page.locator('#pp-number').fill('PDF 5');await page.locator('#page-form button').click();
  await page.waitForFunction(()=>SLOTS[0].page===5);
  await page.locator('#btn-chapters').click();
  page.once('dialog',dialog=>dialog.accept('1'));
  await page.getByRole('button',{name:'Imposta il numero stampato su questa pagina',exact:true}).click();
  await page.waitForFunction(()=>R.book.pageOffset===4);
  await page.evaluate(async()=>{releaseBook();await openBook('included-forza-pensiero-3a');});
  await page.waitForFunction(()=>navigation.labels?.length>0);
  assert.equal(await page.locator('#page-badge').textContent(),'Pagina 1');
  assert.ok(await page.evaluate(()=>navigation.chapters.some(c=>c.title==='Capitolo corretto'&&c.page===30)));
  assert.equal(await page.evaluate(()=>navigation.candidates.length),0,'Reviewed suggestions do not reappear on reopening');
  assert.deepEqual(errors,[]);
  console.log(JSON.stringify({chapter,lifecycle,search,printedPageOne:first}));
 }finally{await browser.close();}
})().catch(error=>{console.error(error);process.exitCode=1;});
