const {chromium,webkit}=require(process.env.PLAYWRIGHT_MODULE || 'playwright');
const fs=require('fs');
(async()=>{for(const engine of (process.env.TEST_WEBKIT ? [webkit] : [chromium])){
const browser=await engine.launch({headless:true,executablePath:engine===chromium ? process.env.CHROME_BIN : undefined});const page=await browser.newPage({viewport:{width:1024,height:768},hasTouch:true});
const assert=require('node:assert/strict');
const errors=[];if(process.env.TEST_DEBUG) page.on('console',m=>console.log(m.type(),m.text()));page.on('pageerror',e=>errors.push(e.message));
if(process.env.PDFJS_TEST_DIR) await page.route('https://cdnjs.cloudflare.com/**',r=>r.fulfill({path:process.env.PDFJS_TEST_DIR+'/'+(r.request().url().includes('worker')?'pdf.worker.min.js':'pdf.min.js'),contentType:'application/javascript'}));
await page.goto(process.env.TEST_URL || 'http://localhost:8765');
// Desktop WebKit does not expose constructible Touch objects. Exercise the same
// handlers with event properties; Chromium additionally receives browser touch input.
await page.evaluate(()=>{window.testTouchEvent=(type,args)=>{const e=new Event(type,{cancelable:args.cancelable});for(const [key,value] of Object.entries(args)) if(key!=='cancelable') Object.defineProperty(e,key,{value});return e;};});

const bytes=Buffer.from('%PDF-1.4\n1 0 obj<</Type/Catalog/Pages 2 0 R>>endobj\n2 0 obj<</Type/Pages/Kids[3 0 R 5 0 R]/Count 2>>endobj\n3 0 obj<</Type/Page/Parent 2 0 R/MediaBox[0 0 612 792]/Resources<</Font<</F1 4 0 R>>>>/Contents 6 0 R>>endobj\n4 0 obj<</Type/Font/Subtype/Type1/BaseFont/Helvetica>>endobj\n5 0 obj<</Type/Page/Parent 2 0 R/MediaBox[0 0 612 792]/Resources<</Font<</F1 4 0 R>>>>/Contents 6 0 R>>endobj\n6 0 obj<</Length 75>>stream\nBT /F1 20 Tf 50 700 Td (Apple Pencil highlight test) Tj 0 -40 Td (Second line) Tj ET\nendstream\nendobj\ntrailer<</Root 1 0 R>>\n%%EOF');
await page.locator('#file-input').setInputFiles({name:'Prova.pdf',mimeType:'application/pdf',buffer:bytes});
if(process.env.TEST_DEBUG){await page.waitForTimeout(3000);console.log('IMPORT',await page.locator('#toast').textContent(),errors);}
await page.locator('#grid .card').first().click();await page.waitForFunction(()=>document.querySelector('.text-layer span'));
if(process.env.TEST_DEBUG)console.log('READER',await page.evaluate(()=>({classes:$('#reader').className,library:$('#library').className,style:getComputedStyle($('#page-badge')).visibility,rect:$('#page-badge').getBoundingClientRect().toJSON(),toast:$('#toast').textContent,doc:!!R.doc,openingVersion})) );
await page.locator('#page-badge').click();await page.locator('#pp-number').fill('2');await page.locator('#page-form button').click();await page.waitForFunction(()=>document.querySelector('#page-badge').textContent==='2 di 2');
// The badge reports the requested destination before its canvas is committed.
await page.waitForFunction(()=>SLOTS[0].page===2 && !pageTurning);
const results=await page.evaluate(async()=>{
 await SLOTS[0].view.textReady;
 const slot=SLOTS[0], el=slot.text.firstChild;
 const before=slot.wrap.getBoundingClientRect(); const x=before.left+before.width/2,y=before.top+250;
 const anchor={x:(x-before.left)/R.zoom,y:(y-before.top)/R.zoom};zoomAt(2,x,y);
 const after=slot.wrap.getBoundingClientRect();
 const drift=Math.hypot(after.left+anchor.x*R.zoom-x,after.top+anchor.y*R.zoom-y);
 const stable=el===slot.text.firstChild;
 const pg=await R.doc.getPage(slot.page),tc=await pg.getTextContent();
 const expectedWidth=tc.items.find(i=>i.str).width*parseFloat(slot.wrap.style.width)/pg.getViewport({scale:1}).width*R.zoom;
 const textWidthError=Math.abs(el.getBoundingClientRect().width-expectedWidth);
 const r=el.getBoundingClientRect();setTool('hl');
 const ev=(type,x)=>new PointerEvent(type,{pointerId:42,pointerType:'pen',clientX:x,clientY:r.top+r.height/2,pressure:.5,bubbles:true,cancelable:true});
 // Synthetic capture has no active pointer; invoke drawing with a harmless capture stub.
 const capture=slot.wrap.setPointerCapture;slot.wrap.setPointerCapture=()=>{};
 inkDown(ev('pointerdown',r.left+3),slot);inkMove(ev('pointermove',r.right-3),slot);await inkUp(ev('pointerup',r.right-3));slot.wrap.setPointerCapture=capture;
 const highlighted=R.marks.length===1 && (await DB.byBook(R.book.id)).length===1;
 await inkUndo();const undone=R.marks.length===0;
 await Promise.all([renderSpread(1),renderSpread(2)]);
 return {drift,textWidthError,stable,highlighted,undone,page:R.page,slot:slot.page};
});

const gestures=await page.evaluate(async()=>{
 zoomAt(1,500,350);stopSharpen();
 const stage=$('#stage'),frame=$('#zoom-frame');const size=frame.style.width;
 const touch=(id,x,y)=>({identifier:id,target:stage,clientX:x,clientY:y});
 stage.dispatchEvent(testTouchEvent('touchstart',{touches:[touch(1,350,350),touch(2,650,350)],cancelable:true}));
 stage.dispatchEvent(testTouchEvent('touchmove',{touches:[touch(1,200,350),touch(2,800,350)],cancelable:true}));
 await new Promise(requestAnimationFrame);
 const stableFrame=frame.style.width===size, preview=$('#spread').style.transform.includes('translate3d');
 stage.dispatchEvent(testTouchEvent('touchend',{touches:[],changedTouches:[touch(1,200,350),touch(2,800,350)]}));
 const committed=R.zoom===2;
 const merged=mergeHighlightRects([[.1,.2,.02,.03],[.12,.2,.02,.03],[.1,.3,.02,.03]]);
 const mark=document.createElement('div');mark.className='mark';document.body.append(mark);
 const style=getComputedStyle(mark),transparent=+style.opacity<.5,square=style.borderRadius==='0px';mark.remove();
 return {stableFrame,preview,committed,merged:merged.length,transparent,square};
});console.log('gestures/highlights',gestures);
if(!gestures.stableFrame||!gestures.preview||!gestures.committed||gestures.merged!==2||!gestures.transparent||!gestures.square)process.exitCode=1;

console.log(engine.name(),results,errors);
assert.ok(results.drift<.1 && results.textWidthError<1 && results.stable && results.highlighted && results.undone && results.slot===2);assert.deepEqual(errors,[]);

// Off-center release at all edges, including zoom below fit width.
const edges=await page.evaluate(async()=>{
  const stage=$('#stage');const nextFrame=()=>new Promise(requestAnimationFrame);
  const touch=(id,x,y)=>({identifier:id,target:stage,clientX:x,clientY:y});
  let worstRelease=0,worstSettle=0;
  for(const [cx,cy] of [[-40,100],[1060,300],[500,30],[500,760]]){
    for(const ratio of [.55,1.03,2.5]){
      resetView();stopSharpen();
      const pair=(r)=>[touch(1,cx-100*r,cy),touch(2,cx+100*r,cy)];
      stage.dispatchEvent(testTouchEvent('touchstart',{touches:pair(1),cancelable:true}));
      stage.dispatchEvent(testTouchEvent('touchmove',{touches:pair(ratio),cancelable:true}));await nextFrame();
      const before=$('#spread').getBoundingClientRect();
      stage.dispatchEvent(testTouchEvent('touchend',{touches:[],changedTouches:pair(ratio)}));
      const after=$('#spread').getBoundingClientRect();
      await new Promise(r=>setTimeout(r,450));
      const settled=$('#spread').getBoundingClientRect();
      worstRelease=Math.max(worstRelease,Math.hypot(before.left-after.left,before.top-after.top));
      worstSettle=Math.max(worstSettle,Math.hypot(before.left-settled.left,before.top-settled.top));
    }
  }
  resetView();stopSharpen();
  const currentPage=R.page;
  stage.dispatchEvent(testTouchEvent('touchstart',{touches:[touch(1,400,300)],cancelable:true}));
  stage.dispatchEvent(testTouchEvent('touchmove',{touches:[touch(1,530,360)],cancelable:true}));await nextFrame();
  const moved={x:camera.x,y:camera.y};
  stage.dispatchEvent(testTouchEvent('touchcancel',{touches:[],changedTouches:[touch(1,530,360)]}));
  return {worstRelease,worstSettle,panned:camera.x===moved.x && camera.y===moved.y && camera.y===16,samePage:R.page===currentPage};
});console.log('edge zoom and pan',edges);
assert.ok(edges.worstRelease<.1 && edges.worstSettle<.1 && edges.panned && edges.samePage);

const paging=await page.evaluate(async()=>{
 const stage=$('#stage');const touch=(id,x,y)=>({identifier:id,target:stage,clientX:x,clientY:y});
 const wait=async()=>{while(pageTurning) await new Promise(r=>setTimeout(r,10));await new Promise(r=>setTimeout(r,170));};
 const swipe=async(dx,cancel=false)=>{
   const x=camera.x;
   stage.dispatchEvent(testTouchEvent('touchstart',{touches:[touch(1,500,300)],cancelable:true}));
   stage.dispatchEvent(testTouchEvent('touchmove',{touches:[touch(1,500+dx,304)],cancelable:true}));
   await new Promise(requestAnimationFrame);
   const fixed=camera.x===x;
   stage.dispatchEvent(testTouchEvent(cancel?'touchcancel':'touchend',{touches:[],changedTouches:[touch(1,500+dx,304)]}));
   await wait();return fixed;
 };
 let fixed=true,correct=true;
 for(const z of [1,2]){
   await renderSpread(1);zoomAt(z,480,320);stopSharpen();
   fixed=(await swipe(-180))&&fixed;correct=correct&&R.page===2;
   fixed=(await swipe(180))&&fixed;correct=correct&&R.page===1;
   await swipe(180);correct=correct&&R.page===1;
   await swipe(-180,true);correct=correct&&R.page===1;
   await swipe(-10);correct=correct&&R.page===1;
 }
 await renderSpread(1);resetView();
 stage.dispatchEvent(testTouchEvent('touchstart',{touches:[touch(1,400,300)],cancelable:true}));
 stage.dispatchEvent(testTouchEvent('touchmove',{touches:[touch(1,403,180)],cancelable:true}));
 await new Promise(requestAnimationFrame);
 const vertical=camera.y<16 && R.page===1;
 stage.dispatchEvent(testTouchEvent('touchcancel',{touches:[],changedTouches:[touch(1,403,180)]}));
 const top=getComputedStyle($('#r-top')),lib=getComputedStyle($('.lib-head'));
 const noBlur=(!top.backdropFilter||top.backdropFilter==='none') && (!top.webkitBackdropFilter||top.webkitBackdropFilter==='none') && top.filter==='none' && (!lib.backdropFilter||lib.backdropFilter==='none');
 return {fixed,correct,vertical,noBlur};
});console.log('swipe paging / headers',paging);assert.ok(Object.values(paging).every(Boolean));

const annotations=await page.evaluate(async()=>{
  resetView();zoomAt(1.8,260,240);stopSharpen();
  const customColor='#7259d3',colorInput=$('#ink-color-input');
  const colorInputInteractive=colorInput.parentElement.tagName==='LABEL' &&
    getComputedStyle(colorInput).display!=='none' && colorInput.getBoundingClientRect().width>0;
  colorInput.value=customColor;colorInput.dispatchEvent(new Event('change',{bubbles:true}));
  const customPickerSelected=$('#ink-color-custom').classList.contains('is-on') && R.color===customColor;
  setTool('hl');
  await SLOTS[0].view.textReady;
  const slot=SLOTS[0],r=slot.text.firstChild.getBoundingClientRect(), y=r.top+r.height/2;
  const ev=(type,x)=>new PointerEvent(type,{pointerId:77,pointerType:'pen',clientX:x,clientY:y,pressure:.5,bubbles:true,cancelable:true});
  const capture=slot.wrap.setPointerCapture;slot.wrap.setPointerCapture=()=>{};
  inkDown(ev('pointerdown',r.left+1),slot);
  const move=ev('pointermove',r.right-1);
  Object.defineProperty(move,'getCoalescedEvents',{value:()=>[ev('pointermove',r.left+r.width*.25),ev('pointermove',r.left+r.width*.6),ev('pointermove',r.right-1)]});
  inkMove(move,slot);await new Promise(requestAnimationFrame);
  const preview=live.preview.firstChild.getBoundingClientRect();
  await inkUp(ev('pointerup',r.right-1));
  const saved=slot.mark.firstChild.getBoundingClientRect();
  const m=R.marks.at(-1),id=R.book.id;
  const previewDrift=Math.max(Math.abs(preview.x-saved.x),Math.abs(preview.y-saved.y),Math.abs(preview.width-saved.width),Math.abs(preview.height-saved.height));
  const wholeText=m.text===slot.text.firstChild.textContent;
  await eraseAt(ev('pointermove',r.left+r.width/2),slot);
  const erased=!R.marks.some(k=>k.id===m.id);
  await inkUndo();const restored=R.marks.some(k=>k.id===m.id);
  inkDown(ev('pointerdown',r.left),slot);inkMove(ev('pointermove',r.left+20),slot);cancelInk();
  const cancelled=R.marks.length===1 && !slot.ink.querySelector('g');
  slot.wrap.setPointerCapture=capture;
  await openBook(id);const persisted=R.marks.length===1 && R.marks[0].text===m.text && R.marks[0].color===customColor;
  setTool('pen');
  const box=slot.wrap.getBoundingClientRect(),penY=box.top+box.height*.7;
  const penEv=(type,x)=>new PointerEvent(type,{pointerId:88,pointerType:'pen',clientX:x,clientY:penY,pressure:.5,bubbles:true,cancelable:true});
  slot.wrap.setPointerCapture=()=>{};
  inkDown(penEv('pointerdown',box.left+50),slot);inkMove(penEv('pointermove',box.left+100),slot);await inkUp(penEv('pointerup',box.left+100));
  const customInk=R.ink.some(s=>s.color===customColor) && slot.ink.querySelector('path:not(.hl)')?.getAttribute('stroke')===customColor;
  await openBook(id);
  const persistedInk=R.ink.some(s=>s.color===customColor && s.tool==='pen');
  return {previewDrift,wholeText,erased,restored,cancelled,persisted,customPickerSelected,customInk,persistedInk,colorInputInteractive,rects:m.rects.length};
});console.log('annotation lifecycle',annotations);
assert.ok(annotations.previewDrift<.1 && annotations.wholeText && annotations.erased && annotations.restored && annotations.cancelled && annotations.persisted && annotations.customPickerSelected && annotations.customInk && annotations.persistedInk && annotations.colorInputInteractive && annotations.rects===1);
await page.setViewportSize({width:390,height:844});
const toolbar=await page.evaluate(()=>{
  $('#ink-bar').classList.add('is-on');
  const bar=$('#ink-bar'),first=bar.querySelector('.ink-tools').getBoundingClientRect();
  const last=$('#ink-pencil-only').getBoundingClientRect();
  return {wrap:getComputedStyle(bar).flexWrap,overflow:getComputedStyle(bar).overflowX,
    oneRow:Math.abs(first.top-last.top)<1,scrolls:bar.scrollWidth>bar.clientWidth};
});
console.log('compact ink toolbar',toolbar);
assert.ok(toolbar.wrap==='nowrap' && toolbar.oneRow && toolbar.scrolls);
await page.setViewportSize({width:1024,height:768});
assert.deepEqual(errors,[]);
if(engine===chromium){
 const cdp=await page.context().newCDPSession(page);
 await page.evaluate(()=>{resetView();setTool('testo');stopSharpen();});
 await cdp.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[{x:800,y:350,id:1},{x:1000,y:350,id:2}]});
 await cdp.send('Input.dispatchTouchEvent',{type:'touchMove',touchPoints:[{x:815,y:350,id:1},{x:985,y:350,id:2}]});
 await page.waitForTimeout(40);
 const before=await page.locator('#spread').boundingBox();
 await cdp.send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});
 await page.waitForTimeout(500);
 const after=await page.locator('#spread').boundingBox();
 assert.ok(Math.abs(before.x-after.x)<.1 && Math.abs(before.y-after.y)<.1);
 console.log('Browser touch input: stable release');
 await cdp.detach();
}
if(process.env.TEST_SCREENSHOT) await page.screenshot({path:process.env.TEST_SCREENSHOT});
await page.setViewportSize({width:390,height:844});await page.waitForTimeout(400);await page.locator('#page-badge').click();
console.log('mobile',await page.locator('#page-pop').boundingBox());await browser.close();
}})().catch(e=>{console.error(e);process.exit(1)});
