/* Small, independently readable PDF sections. One worker per open book. */
function preparedBookTask(url){
  const controller=new AbortController(), records=new Map(),turnImages=new Map();
  let stopped=false,worker=null,timer=null;
  const abort=()=>new DOMException('Book closed','AbortError');
  const task={destroy:async()=>{
    stopped=true;controller.abort();clearTimeout(timer);
    for(const r of turnImages.values())if(r.image)r.image.src='';
    turnImages.clear();
    await Promise.allSettled([...records.values()].map(r=>r.task?.destroy()));
    records.clear();worker?.destroy();
  }};
  task.promise=(async()=>{
    const base=new URL(url,location.href);
    const response=await fetch(base,{signal:controller.signal});
    if(!response.ok)throw new Error('Libro preparato non disponibile');
    const manifest=await response.json();
    if(manifest.version!==1 || !Number.isInteger(manifest.pages) || manifest.pages<1 || !Array.isArray(manifest.sections))throw new Error('Manifest del libro non valido');
    let next=1;
    for(const s of manifest.sections){
      if(s.first!==next || !Number.isInteger(s.count) || s.count<1 || typeof s.url!=='string')throw new Error('Sezioni del libro non valide');
      next+=s.count;
    }
    if(next!==manifest.pages+1)throw new Error('Pagine mancanti');
    if(stopped)throw abort();
    if(manifest.previews && (manifest.previews.length!==manifest.pages || manifest.previews.some(p=>
      !p || (p.url===undefined?!manifest.turnTiles:typeof p.url!=='string') || !Number.isFinite(p.width) || p.width<=0 || !Number.isFinite(p.height) || p.height<=0)))throw new Error('Anteprime non valide');
    if(manifest.turnSheets || manifest.turnTiles){
      const sheets=manifest.turnSheets,tiles=manifest.turnTiles;
      if(!manifest.previews || !Array.isArray(sheets) || !Array.isArray(tiles) || tiles.length!==manifest.pages ||
        sheets.some(s=>!s || typeof s.url!=='string' || !Number.isInteger(s.width) || !Number.isInteger(s.height) || s.width<1 || s.height<1 || s.width*s.height>1500000) ||
        tiles.some(t=>!Array.isArray(t) || t.length!==5 || t.some(v=>!Number.isInteger(v)) ||
          !sheets[t[0]] || t[1]<0 || t[2]<0 || t[3]<1 || t[4]<1 ||
          t[1]+t[3]>sheets[t[0]].width || t[2]+t[4]>sheets[t[0]].height))throw new Error('Anteprime di scorrimento non valide');
    }
    async function turnImage(n){
      if(stopped)throw abort();
      const tile=manifest.turnTiles?.[n-1];if(!tile)return null;
      const [index,x,y,width,height]=tile;
      let r=turnImages.get(index);
      if(r){turnImages.delete(index);turnImages.set(index,r);}
      else{
        r={image:null,promise:null};turnImages.set(index,r);
        r.promise=(async()=>{
          // Shared by all pages in the sheet: a new swipe must not restart its download.
          const response=await fetch(new URL(manifest.turnSheets[index].url,base),{signal:controller.signal});
          if(!response.ok)throw new Error('Anteprima di scorrimento non disponibile');
          const blob=await response.blob(),url=URL.createObjectURL(blob),image=new Image();
          image.decoding='async';
          try{
            image.src=url;await image.decode();
            if(stopped){image.src='';throw abort();}
            if(image.naturalWidth!==manifest.turnSheets[index].width || image.naturalHeight!==manifest.turnSheets[index].height){image.src='';throw new Error('Dimensioni anteprima non valide');}
            r.image=image;
          }finally{URL.revokeObjectURL(url);}
          for(const [key,old] of turnImages){
            if(turnImages.size<=3)break;
            if(key===index || !old.image)continue;
            old.image.src='';turnImages.delete(key);
          }
          return image;
        })().catch(error=>{if(turnImages.get(index)===r)turnImages.delete(index);throw error;});
      }
      return {image:await r.promise,x,y,width,height};
    }
    function trim(){
      clearTimeout(timer);
      timer=setTimeout(()=>{
        for(const [key,r] of records){
          if(records.size<=3)break;
          if(r.loading || r.active || r.retained.size)continue;
          records.delete(key);r.task.destroy().catch(()=>{});
        }
      },0);
    }
    async function section(index){
      if(stopped)throw abort();
      let r=records.get(index);
      if(r){records.delete(index);records.set(index,r);return r.promise;}
      const s=manifest.sections[index];
      worker ||= new pdfjsLib.PDFWorker();
      r={retained:new Set(),active:0,loading:true,pages:new Map()};
      r.task=pdfjsLib.getDocument({url:new URL(s.url,base).href,worker,disableAutoFetch:true,disableStream:true,rangeChunkSize:131072,isEvalSupported:false});
      records.set(index,r);
      r.promise=r.task.promise.then(doc=>{
        r.doc=doc;r.loading=false;
        if(stopped)throw abort();
        if(doc.numPages!==s.count)throw new Error('Sezione incompleta');
        return r;
      }).catch(error=>{records.delete(index);r.task.destroy().catch(()=>{});throw error;});
      return r.promise;
    }
    let searchPromise,warming=null;
    return {
      numPages:manifest.pages, sourceSha256:manifest.sourceSha256, navigation:manifest.navigation || {},
      getPageLabels:async()=>manifest.navigation?.labels || null,
      getOutline:async()=>null,
      getPreview(n){
        const p=manifest.previews?.[n-1];
        return p?{...p,url:p.url?new URL(p.url,base).href:null}:null;
      },
      getHdUrl:n=>new URL(`hd/${String(n).padStart(5,'0')}.jpg`,base).href,
      getTurnImage:turnImage,
      warmTurnImages(n,dir){
        if(warming || !manifest.turnTiles)return;
        const target=Math.max(1,Math.min(manifest.pages,n+(dir<0?-32:32)));
        const index=manifest.turnTiles[target-1][0];
        if(turnImages.has(index))return;
        warming=turnImage(target).catch(()=>{}).finally(()=>{warming=null;});
      },
      warmSection(n){
        if(stopped || !Number.isInteger(n) || n<1 || n>manifest.pages)return;
        const index=manifest.sections.findIndex(s=>n>=s.first && n<s.first+s.count);
        if(index<0 || records.has(index))return;
        section(index).then(()=>trim()).catch(()=>{});
      },
      async getSearchText(){
        if(!manifest.search)return null;
        if(!searchPromise)searchPromise=fetch(new URL(manifest.search,base),{signal:controller.signal}).then(async r=>{
          if(!r.ok)throw new Error('Ricerca non disponibile');
          const pages=await r.json();
          if(!Array.isArray(pages)||pages.length!==manifest.pages||pages.some(p=>typeof p!=='string'))throw new Error('Indice di ricerca non valido');
          return pages;
        }).catch(error=>{searchPromise=null;throw error;});
        return searchPromise;
      },
      async getPage(n){
        if(!Number.isInteger(n) || n<1 || n>manifest.pages)throw new Error('Pagina non valida');
        const index=manifest.sections.findIndex(s=>n>=s.first && n<s.first+s.count);
        const r=await section(index);r.retained.add(n);
        if(r.pages.has(n))return r.pages.get(n);
        r.active++;
        try{
          const page=await r.doc.getPage(n-manifest.sections[index].first+1);
          if(stopped)throw abort();
          const proxy={
            getViewport:options=>page.getViewport(options),
            render(options){
              r.active++;const render=page.render(options);
              render.promise.then(()=>{r.active--;trim();},()=>{r.active--;trim();});
              return render;
            },
            async getTextContent(options){
              r.active++;try{return await page.getTextContent(options);}finally{r.active--;trim();}
            },
            cleanup(){r.retained.delete(n);const result=page.cleanup();trim();return result;}
          };
          r.pages.set(n,proxy);return proxy;
        }catch(error){r.retained.delete(n);throw error;}finally{r.active--;trim();}
      },
      destroy:task.destroy,
      snapshot:()=>({sections:records.size,active:[...records.values()].reduce((a,r)=>a+r.active,0),
        turnSheets:turnImages.size,turnPixels:[...turnImages.values()].reduce((a,r)=>a+(r.image?r.image.naturalWidth*r.image.naturalHeight:0),0)})
    };
  })();
  return task;
}
