/* Small, independently readable PDF sections. One worker per open book. */
function preparedBookTask(url){
  const controller=new AbortController(), records=new Map();
  let stopped=false,worker=null,timer=null;
  const abort=()=>new DOMException('Book closed','AbortError');
  const task={destroy:async()=>{
    stopped=true;controller.abort();clearTimeout(timer);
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
      !p || typeof p.url!=='string' || !Number.isFinite(p.width) || p.width<=0 || !Number.isFinite(p.height) || p.height<=0)))throw new Error('Anteprime non valide');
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
    let searchPromise;
    return {
      numPages:manifest.pages, sourceSha256:manifest.sourceSha256, navigation:manifest.navigation || {},
      getPageLabels:async()=>manifest.navigation?.labels || null,
      getOutline:async()=>null,
      getPreview(n){
        const p=manifest.previews?.[n-1];
        return p?{...p,url:new URL(p.url,base).href}:null;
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
      snapshot:()=>({sections:records.size,active:[...records.values()].reduce((a,r)=>a+r.active,0)})
    };
  })();
  return task;
}
