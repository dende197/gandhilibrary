const assert=require('node:assert/strict');
const {chromium,webkit}=require(process.env.PLAYWRIGHT_MODULE||'playwright');
const specs=[
 ['letteratura-2',964,[['285',313],['640',668],['777',805]]],
 ['itinerario-arte-4',334,[['V',2],['1',8],['2',9],['99',106],['100',107],['266',273],['320',327],['326',333]]],
 ['chimica-organica',391,[['B 114',262],['CLIL 5',383],['E 2',384]]],
 ['amaldi-2',495,[['2',10],['P 1',49],['41',53],['P16',426],['420',444],['469',493]]],
 ['amaldi-3',507,[['27',35],['P 1',36],['28',38],['P12',377],['358',378]]],
 ['performer-2',651,[['352',358],['TB 44.1',424],['TB105.2',650]]],
 ['forza-pensiero-3a',724,[['III',5],['55',73],['587',605]]],
 ['forza-pensiero-3b',684,[['191',209],['555',573]]],
 ['storia-2',844,[['2',20],['152',170],['811',829]]],
 ['storia-3a',532,[['430',446],['456',472]]],
 ['storia-3b',604,[['246',260],['540',554]]],
];
(async()=>{
 const engine=process.env.TEST_WEBKIT?webkit:chromium,name=process.env.TEST_WEBKIT?'webkit':'chromium';
 const browser=await engine.launch({headless:true,executablePath:engine===chromium?process.env.CHROME_BIN:undefined});
 try{
  const page=await browser.newPage({viewport:process.env.TEST_WEBKIT?{width:390,height:844}:{width:820,height:1180},hasTouch:true,serviceWorkers:'block'}),errors=[],pdfRequests=[];
  page.on('pageerror',e=>errors.push(e.message));page.on('request',r=>{if(/\.(pdf|bin)(?:\?|$)/.test(r.url()))pdfRequests.push(r.url());});
  await page.route('https://cdnjs.cloudflare.com/**',r=>r.fulfill({path:process.env.PDFJS_TEST_DIR+'/'+(r.request().url().includes('worker')?'pdf.worker.min.js':'pdf.min.js'),contentType:'application/javascript'}));
  await page.goto(process.env.TEST_URL||'http://localhost:8769');await page.waitForFunction(()=>includedBooks.length===15);
  await page.waitForFunction(()=>document.querySelectorAll('#catalog-grid .card img').length===includedBooks.length);
  const covers=page.locator('#catalog-grid .card img');assert.equal(await covers.count(),15);
  for(const cover of await covers.all()){await cover.scrollIntoViewIfNeeded();await cover.evaluate(img=>img.decode());}
  assert.equal(pdfRequests.length,0,'The home loads covers without opening books');
  await page.screenshot({path:`/tmp/scaffale-all-covers-${name}.png`,fullPage:true,animations:'disabled'});
  for(const [book,total,samples] of specs){
   const id='included-'+book,markPage=samples[0][1];
   await page.evaluate(async({id,markPage})=>{
    if(R.doc)releaseBook();
    await DB.put('marks',{id:'check-'+id,book:id,page:markPage,color:'giallo',rects:[],text:'Nota esistente',created:1});
    await openBook(id);
   },{id,markPage});
   await page.waitForFunction(({id,total})=>R.book?.id===id&&navigation.source?.verified&&navigation.labels?.length===total,{id,total});
   assert.equal(await page.evaluate(()=>navigation.labels[0]),'Copertina');
   if(book==='amaldi-2'||book==='itinerario-arte-4'){await page.waitForFunction(()=>detailCoversViewport(SLOTS[0]));await page.screenshot({path:`/tmp/scaffale-${book}-cover-${name}.png`});}
   const first=await page.evaluate(()=>{const c=navigation.chapters.find(c=>c.kind==='chapter'||c.kind==='section');return {title:c.title,page:c.page,label:c.label,child:c.children?.[0]};});
   await page.locator('#btn-chapters').click();await page.locator('.chapter-row > .item').filter({has:page.locator('.item-quote',{hasText:first.title})}).first().click();
   await page.waitForFunction(p=>SLOTS[0].page===p,first.page);assert.equal(await page.locator('#page-badge').textContent(),'Pagina '+first.label);
   if(first.child){
    await page.locator('#btn-chapters').click();
    await page.getByText(first.child.title,{exact:true}).first().click();
    await page.waitForFunction(p=>SLOTS[0].page===p,first.child.page);
    assert.equal(await page.locator('#page-badge').textContent(),'Pagina '+first.child.label);
   }
   for(const [label,p] of samples){
    await page.locator('#page-badge').click();await page.locator('#pp-number').fill(label);await page.locator('#page-form button').click();
    await page.waitForFunction(p=>SLOTS[0].page===p,p);
    const canonical=await page.evaluate(p=>navigation.labels[p-1],p);
    assert.equal(await page.locator('#page-badge').textContent(),'Pagina '+canonical);
   }
   const result=await page.evaluate(async({id,markPage})=>{
    const mark=await DB.get('marks','check-'+id),saved=R.page;
    openPanel('marks');const label=printedPage(markPage),visible=$('#panel-body').textContent.includes('Pagina '+label);closePanel();
    releaseBook();await openBook(id);return {mark:mark.page,saved,visible,restored:R.page,sections:R.doc.snapshot().sections};
   },{id,markPage});
   assert.equal(result.mark,markPage);assert.ok(result.visible);assert.equal(result.restored,result.saved);assert.ok(result.sections<=6);
   await page.waitForFunction(()=>navigation.source?.verified);
   if(book==='itinerario-arte-4'||book==='amaldi-2'||book==='performer-2'||book==='storia-3b'){
    await page.locator('#btn-chapters').click();await page.screenshot({path:`/tmp/scaffale-${book}-index-${name}.png`,animations:'disabled'});await page.evaluate(()=>closePanel());
   }
   console.log(JSON.stringify({engine:name,book,labels:total,nestedLink:!!first.child,printedJumps:samples.length,annotationsPreserved:true,reopen:true}));
  }
  assert.deepEqual(errors,[]);
 }finally{await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
