/* Synthetic rendering benchmark and cache/scheduler regressions.
   Run against a local server; the measurements are not iPad frame-rate claims. */
const assert=require('node:assert/strict');
const {chromium,webkit}=require(process.env.PLAYWRIGHT_MODULE||'playwright');
function fixture(){
 const objects=['<< /Type /Catalog /Pages 2 0 R >>','', '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>'];
 const kids=[];
 for(let p=1;p<=10;p++){
  const page=objects.length+1,stream=page+1;kids.push(`${page} 0 R`);
  objects.push(`<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Resources << /Font << /F1 3 0 R >> >> /Contents ${stream} 0 R >>`);
  let content='0.92 0.94 0.96 rg\n';
  for(let i=0;i<3500;i++)content+=`${30+(i%70)*7} ${35+Math.floor(i/70)*13} 5 8 re f\n`;
  content+='0 0 0 rg\n';
  for(let i=0;i<55;i++)content+=`BT /F1 10 Tf 40 ${750-i*12} Td (Page ${p} - Reading performance fixture, line ${i+1}) Tj ET\n`;
  objects.push(`<< /Length ${Buffer.byteLength(content)} >>\nstream\n${content}endstream`);
 }
 objects[1]=`<< /Type /Pages /Kids [${kids.join(' ')}] /Count 10 >>`;
 let pdf='%PDF-1.4\n',offsets=[0];
 objects.forEach((o,i)=>{offsets.push(Buffer.byteLength(pdf));pdf+=`${i+1} 0 obj\n${o}\nendobj\n`;});
 const xref=Buffer.byteLength(pdf);pdf+=`xref\n0 ${objects.length+1}\n0000000000 65535 f \n`;
 offsets.slice(1).forEach(n=>pdf+=`${String(n).padStart(10,'0')} 00000 n \n`);
 pdf+=`trailer\n<< /Size ${objects.length+1} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF`;
 return Buffer.from(pdf);
}
(async()=>{
 const engine=process.env.TEST_WEBKIT?webkit:chromium;
 const browser=await engine.launch({headless:true,executablePath:engine===chromium?process.env.CHROME_BIN:undefined});
 try{
  const page=await browser.newPage({viewport:{width:1024,height:768},deviceScaleFactor:2,hasTouch:true,serviceWorkers:'block',reducedMotion:'no-preference'});
  const errors=[];page.on('pageerror',e=>errors.push(e.message));
  if(process.env.PDFJS_TEST_DIR)await page.route('https://cdnjs.cloudflare.com/**',r=>r.fulfill({path:process.env.PDFJS_TEST_DIR+'/'+(r.request().url().includes('worker')?'pdf.worker.min.js':'pdf.min.js'),contentType:'application/javascript'}));
  if(process.env.BEFORE_APP)await page.route('**/app.js',r=>r.fulfill({path:process.env.BEFORE_APP,contentType:'application/javascript'}));
  await page.goto(process.env.TEST_URL||'http://localhost:8765');
  await page.locator('#file-input').setInputFiles({name:'Performance.pdf',mimeType:'application/pdf',buffer:fixture()});
  await page.locator('#grid .card').first().click();await page.waitForFunction(()=>document.querySelector('.text-layer span'));
  if(!process.env.BEFORE_APP)await page.waitForFunction(()=>PageStore.snapshot().keys.some(k=>k.startsWith('2:')),null,{timeout:15000});
  else await page.waitForTimeout(900);
  const benchmark=await page.evaluate(async()=>{
   stopSharpen();const times=[];const start=typeof PageStore==='undefined'?null:PageStore.snapshot();
   for(let i=0;i<8;i++){
    const t=performance.now();await renderSpread(i%2?1:2);stopSharpen();times.push(performance.now()-t);
   }
   const sorted=[...times].sort((a,b)=>a-b);
   return {times,medianMs:(sorted[3]+sorted[4])/2,maxMs:sorted.at(-1),before:start,after:typeof PageStore==='undefined'?null:PageStore.snapshot()};
  });
  console.log(JSON.stringify({engine:engine.name(),mode:process.env.BEFORE_APP?'before':'after',benchmark}));
  if(process.env.BEFORE_APP)return;
  assert.equal(benchmark.after.renders,benchmark.before.renders,'Cached round-trips must not render PDFs again');
  // Let the automatic scheduler preload both sides of page 3.
  await page.evaluate(async()=>{await renderSpread(3);});
  await page.waitForFunction(()=>['2:','4:'].every(prefix=>PageStore.snapshot().keys.some(k=>k.startsWith(prefix))),null,{timeout:15000});
  const reuse=await page.evaluate(async()=>{
   stopSharpen();const initial=PageStore.snapshot();
   const marker={id:'cache-test',book:R.book.id,page:3,color:'giallo',rects:[[.1,.1,.2,.02]],text:'cache annotation',note:'',created:Date.now()};
   R.marks.push(marker);drawMarksFor(SLOTS[0]);
   await renderSpread(4);stopSharpen();await renderSpread(3);stopSharpen();
   const freshMark=SLOTS[0].mark.children.length===1;
   R.marks=[];await renderSpread(4);await renderSpread(3);stopSharpen();
   return {freshMark,removed:SLOTS[0].mark.children.length===0,initial,final:PageStore.snapshot()};
  });
  assert.ok(reuse.freshMark&&reuse.removed);assert.equal(reuse.initial.renders,reuse.final.renders);
  const inertia=await page.evaluate(async()=>{
   stopSharpen();PageStore.clear();await renderSpread(3);stopSharpen();
   window.canvasStarts=0;
   for(let n=1;n<=R.doc.numPages;n++){
    const p=await R.doc.getPage(n),render=p.render.bind(p);p.render=(...args)=>{window.canvasStarts++;return render(...args);};
   }
   zoomAt(2,500,350);stopSharpen();camera.y=-300;layoutZoom();
   coast({vy:-2,time:performance.now(),bounds:{min:-10000,max:16}});scheduleSharpen();
   await new Promise(r=>setTimeout(r,600));
   const during={moving:!!motionFrame,starts:window.canvasStarts,pending:PageStore.snapshot().pending};
   stopMotion();scheduleSharpen();return during;
  });
  console.log('inertia',inertia);
  assert.ok(inertia.moving);assert.equal(inertia.starts,0,'No raster work while inertia is active');
  await page.waitForFunction(()=>window.canvasStarts>0,null,{timeout:15000});
  const interruption=await page.evaluate(async()=>{
   stopMotion();stopSharpen();
   const started=PageStore.get(8,false,true).then(()=>false,e=>['AbortError','RenderingCancelledException','AbortException'].includes(e.name));
   await new Promise(r=>setTimeout(r,0));
   const stage=$('#stage'),start=new Event('touchstart',{cancelable:true});
   Object.defineProperty(start,'touches',{value:[{identifier:7,clientX:400,clientY:300}]});stage.dispatchEvent(start);
   const cancelled=await started;
   const during=PageStore.snapshot();
   const end=new Event('touchcancel');Object.defineProperty(end,'touches',{value:[]});stage.dispatchEvent(end);
   stopMotion();stopSharpen();
   return {cancelled,pending:during.pending,stale:during.keys.some(k=>k.startsWith('8:'))};
  });
  assert.ok(interruption.cancelled && interruption.pending===0 && !interruption.stale);
  const bounded=await page.evaluate(async()=>{
   stopMotion();stopSharpen();resetView();stopSharpen();
   for(let n=1;n<=10;n++){await renderSpread(n);stopSharpen();}
   return PageStore.snapshot();
  });
  assert.ok(bounded.entries<=bounded.maxEntries && bounded.pixels<=bounded.maxPixels);
  assert.ok(bounded.evictions>0);
  await page.evaluate(async()=>{R.spread=true;await renderSpread(2);});
  await page.waitForFunction(()=>['4:2:','5:2:'].every(prefix=>PageStore.snapshot().keys.some(k=>k.startsWith(prefix))),null,{timeout:15000});
  const spread=await page.evaluate(async()=>{stopSharpen();const n=PageStore.snapshot().renders;await renderSpread(4);stopSharpen();return {pages:SLOTS.map(s=>s.page),newRenders:PageStore.snapshot().renders-n};});
  assert.deepEqual(spread.pages,[4,5]);assert.equal(spread.newRenders,0);
  await page.setViewportSize({width:820,height:768});
  await page.waitForFunction(()=>SLOTS[0].view?.key.includes(':820:'));
  const resize=await page.evaluate(()=>PageStore.snapshot());assert.ok(resize.keys.every(k=>k.includes(':820:')));
  await page.evaluate(async()=>{const id=R.book.id;await openBook(id);stopSharpen();});
  const reopened=await page.evaluate(()=>({pages:SLOTS.map(s=>s.page),cache:PageStore.snapshot()}));
  assert.ok(reopened.cache.keys.every(k=>k.includes(':1:820:')));
  const burst=await page.evaluate(async()=>{
   stopSharpen();PageStore.clear();const original=R.doc.getPage.bind(R.doc);
   let active=0,peak=0,calls=0;
   R.doc.getPage=async n=>{active++;peak=Math.max(peak,active);calls++;try{await new Promise(r=>setTimeout(r,100));return await original(n);}finally{active--;}};
   try{
    const tasks=[];for(let n=1;n<=10;n++){tasks.push(renderSpread(n));await new Promise(r=>setTimeout(r,5));}
    await Promise.all(tasks);stopSharpen();return {peak,calls,page:SLOTS[0].page,target:targetPage,busy:pageTurning,cache:PageStore.snapshot()};
   }finally{R.doc.getPage=original;}
  });
  assert.ok(burst.peak<=2,'At most two PDF pages may be prepared at once');
  assert.ok(burst.calls<=3,'Superseded pages must not keep a render backlog');
  assert.equal(burst.page,10);assert.equal(burst.target,10);assert.equal(burst.busy,false);
  assert.equal(burst.cache.pending,0);assert.equal(burst.cache.running,0);assert.equal(burst.cache.queued,0);
  console.log('Rapid local PDF turns',burst);
  assert.deepEqual(errors,[]);
  console.log(JSON.stringify({reuse,inertia,interruption,bounded,spread,resize,reopened}));
 }finally{await browser.close();}
})().catch(e=>{console.error(e);process.exit(1)});
