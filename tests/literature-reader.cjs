const assert=require('node:assert/strict');
const {chromium,webkit}=require(process.env.PLAYWRIGHT_MODULE||'playwright');
(async()=>{
 const engine=process.env.TEST_WEBKIT?webkit:chromium;
 const browser=await engine.launch({headless:true,executablePath:engine===chromium?process.env.CHROME_BIN:undefined});
 const engineName=process.env.TEST_WEBKIT?'webkit':'chromium';
 try{
  const page=await browser.newPage({viewport:process.env.TEST_WEBKIT?{width:390,height:844}:{width:820,height:1180},hasTouch:true,serviceWorkers:'block'});
  const errors=[];page.on('pageerror',e=>errors.push(e.message));
  await page.route('https://cdnjs.cloudflare.com/**',r=>r.fulfill({path:process.env.PDFJS_TEST_DIR+'/'+(r.request().url().includes('worker')?'pdf.worker.min.js':'pdf.min.js'),contentType:'application/javascript'}));
  await page.goto(process.env.TEST_URL||'http://localhost:8768');
  await page.waitForFunction(()=>includedBooks.some(b=>b.id==='included-letteratura-2'));
  const cover=page.locator('#catalog-grid .card').filter({hasText:'Letteratura visione del mondo'}).locator('img');
  await cover.scrollIntoViewIfNeeded();await cover.evaluate(img=>img.decode());
  await page.evaluate(async()=>{
   await DB.put('marks',{id:'lit-note',book:'included-letteratura-2',page:668,color:'giallo',rects:[],text:'Nota sui Promessi Sposi',created:1});
   await openBook('included-letteratura-2');
  });
  await page.waitForFunction(()=>navigation.source?.verified&&navigation.labels?.length===964);
  assert.equal(await page.evaluate(()=>navigation.chapters.filter(c=>c.kind==='section').length),6);
  await page.locator('#btn-chapters').click();
  await page.locator('.chapter-row > .item').filter({hasText:'Sezione 5 · Manzoni'}).click();
  await page.waitForFunction(()=>SLOTS[0].page===628);
  assert.equal(await page.locator('#page-badge').textContent(),'Pagina 600');
  await page.locator('#btn-chapters').click();
  await page.locator('.chapter-row > .item').filter({hasText:'17 · I Promessi Sposi'}).click();
  await page.waitForFunction(()=>SLOTS[0].page===668);
  assert.equal(await page.locator('#page-badge').textContent(),'Pagina 640');
  await page.locator('#btn-chapters').click();
  await page.locator('.chapter-row > .item').filter({hasText:'3 Storia della colonna infame'}).click();
  await page.waitForFunction(()=>SLOTS[0].page===745);
  assert.equal(await page.locator('#page-badge').textContent(),'Pagina 717');
  for(const [label,n] of [['VIII',10],['2',30],['285',313],['777',805]]){
   await page.locator('#page-badge').click();await page.locator('#pp-number').fill(label);await page.locator('#page-form button').click();
   await page.waitForFunction(n=>SLOTS[0].page===n,n);
  }
  assert.equal(await page.locator('#page-badge').textContent(),'Pagina 777');
  await page.locator('#btn-chapters').click();
  await page.locator('.chapter-row > .item').filter({hasText:'19 · I Canti'}).scrollIntoViewIfNeeded();
  await page.screenshot({path:`/tmp/scaffale-literature-index-${engineName}.png`,animations:'disabled'});
  // Deeply nested edits persist without mutating the publisher's reset copy.
  const replies=['Metro dei Canti (personale)','765'];const dialog=d=>d.accept(replies.shift());page.on('dialog',dialog);
  await page.getByRole('button',{name:'Modifica o rimuovi 3 Lingua e metro dei Canti',exact:true}).click();
  await page.waitForFunction(()=>JSON.stringify(R.book.chapters).includes('Metro dei Canti (personale)'));
  page.off('dialog',dialog);
  await page.evaluate(async()=>{releaseBook();await openBook('included-letteratura-2');});
  await page.waitForFunction(()=>navigation.source?.verified&&JSON.stringify(navigation.chapters).includes('Metro dei Canti (personale)'));
  assert.ok(await page.evaluate(()=>!JSON.stringify(navigation.source.chapters).includes('(personale)')));
  await page.locator('#btn-chapters').click();
  await page.locator('.chapter-settings > summary').click();
  await page.getByRole('button',{name:'Ripristina l’indice verificato',exact:true}).click();
  await page.waitForFunction(()=>!JSON.stringify(navigation.chapters).includes('(personale)'));
  const note=await page.evaluate(async()=>{
   openPanel('marks');const text=$('#panel-body').textContent,record=await DB.get('marks','lit-note');closePanel();return {text,page:record.page};
  });
  assert.equal(note.page,668);assert.match(note.text,/Pagina 640/);
  await page.locator('#page-badge').click();await page.locator('#pp-number').fill('PDF 962');await page.locator('#page-form button').click();
  await page.waitForFunction(()=>SLOTS[0].page===962);
  assert.equal(await page.locator('#page-badge').textContent(),'Pagina Bianca');
  await page.evaluate(async()=>{releaseBook();await openBook('included-letteratura-2');});
  await page.waitForFunction(()=>navigation.source?.verified&&SLOTS[0].page===962);
  assert.deepEqual(errors,[]);
  console.log(JSON.stringify({engine:engineName,sections:6,chapters:20,labels:964,nestedLinks:true,nestedEditReset:true,annotationPage:note.page,restoredPage:962}));
 }finally{await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
