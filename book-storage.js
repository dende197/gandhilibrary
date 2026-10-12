/* Book files and lightweight shelf metadata deliberately live in separate stores. */
const BOOK_CHUNK_SIZE = 4 * 1024 * 1024;
function bookMetadata(book){
  const {file, ...meta} = book;
  return meta;
}
const DB = (() => {
  let connection;
  const request = req => new Promise((resolve,reject)=>{
    req.onsuccess=()=>resolve(req.result);req.onerror=()=>reject(req.error);
  });
  const open = () => connection ||= new Promise((resolve,reject)=>{
    const r=indexedDB.open('scaffale',3);
    r.onupgradeneeded=()=>{
      const d=r.result;
      if(!d.objectStoreNames.contains('books')) d.createObjectStore('books',{keyPath:'id'});
      for(const name of ['marks','ink']) if(!d.objectStoreNames.contains(name))
        d.createObjectStore(name,{keyPath:'id'}).createIndex('book','book');
      if(!d.objectStoreNames.contains('bookMeta')){
        const meta=d.createObjectStore('bookMeta',{keyPath:'id'});
        // One legacy record at a time, once. Never getAll() the PDF payloads.
        const cursor=r.transaction.objectStore('books').openCursor();
        cursor.onsuccess=()=>{
          const row=cursor.result;if(!row)return;
          meta.put({...bookMetadata(row.value),storage:'legacy'});
          row.continue();
        };
      }
      if(!d.objectStoreNames.contains('bookChunks'))
        d.createObjectStore('bookChunks',{keyPath:['book','index']}).createIndex('book','book');
    };
    r.onsuccess=()=>{
      const d=r.result;
      d.onversionchange=()=>{d.close();connection=null;};resolve(d);
    };
    r.onerror=()=>{connection=null;reject(r.error);};
    r.onblocked=()=>{if(typeof toast==='function')toast('Chiudi le altre finestre di Scaffale per aggiornare la libreria');};
  });
  async function write(stores,fn){
    const d=await open();
    return new Promise((resolve,reject)=>{
      const t=d.transaction(stores,'readwrite');
      t.oncomplete=resolve;t.onabort=()=>reject(t.error||new Error('Salvataggio interrotto'));
      t.onerror=()=>{};
      try{fn(t);}catch(error){t.abort();reject(error);}
    });
  }
  const migrations=new Map();
  async function prepareLocal(book){
    if(book.storage!=='legacy')return book;
    if(migrations.has(book.id))return migrations.get(book.id);
    const migration=(async()=>{
      let old=await api.get('books',book.id);
      if(!old?.file)throw new Error('PDF non disponibile');
      const size=old.file.byteLength ?? old.file.size;
      for(let offset=0,index=0;offset<size;offset+=BOOK_CHUNK_SIZE,index++){
        const part=old.file.slice(offset,Math.min(size,offset+BOOK_CHUNK_SIZE));
        const data=part instanceof ArrayBuffer?part:await part.arrayBuffer();
        await api.put('bookChunks',{book:book.id,index,data});
      }
      old=null;
      // Atomic switch: the original remains intact if copying fails or the app closes.
      const latest=await api.get('bookMeta',book.id);
      if(!latest)throw new Error('Libro eliminato');
      const ready={...latest,storage:'chunks',bytes:size,chunkSize:BOOK_CHUNK_SIZE};
      await write(['bookMeta','books'],t=>{
        t.objectStore('bookMeta').put(ready);t.objectStore('books').delete(book.id);
      });
      return ready;
    })();
    migrations.set(book.id,migration);
    try{return await migration;}finally{migrations.delete(book.id);}
  }
  const api={
    async all(store){
      if(store==='books'||store==='bookChunks')throw new Error('Use metadata for the shelf');
      return request((await open()).transaction(store).objectStore(store).getAll());
    },
    async get(store,id){return request((await open()).transaction(store).objectStore(store).get(id));},
    async put(store,val){await write([store],t=>t.objectStore(store).put(val));},
    async del(store,id){await write([store],t=>t.objectStore(store).delete(id));},
    async byBook(id,store='marks'){
      return request((await open()).transaction(store).objectStore(store).index('book').getAll(id));
    },
    async delBook(id){
      if(migrations.has(id))await migrations.get(id).catch(()=>{});
      await write(['books','bookMeta','bookChunks','marks','ink'],t=>{
        t.objectStore('books').delete(id);t.objectStore('bookMeta').delete(id);
        for(const name of ['bookChunks','marks','ink']){
          const store=t.objectStore(name),r=store.index('book').openKeyCursor(IDBKeyRange.only(id));
          r.onsuccess=()=>{const c=r.result;if(c){store.delete(c.primaryKey);c.continue();}};
        }
      });
    },
    async importFile(file,meta){
      try{
        for(let offset=0,index=0;offset<file.size;offset+=BOOK_CHUNK_SIZE,index++){
          const data=await file.slice(offset,offset+BOOK_CHUNK_SIZE).arrayBuffer();
          await api.put('bookChunks',{book:meta.id,index,data});
        }
        await api.put('bookMeta',{...meta,bytes:file.size,storage:'chunks',chunkSize:BOOK_CHUNK_SIZE});
      }catch(error){await api.delBook(meta.id);throw error;}
    },
    prepareLocal
  };
  return api;
})();

/* PDF.js asks for byte ranges. The transport retains up to eight 4 MB chunks; PDF.js manages its own buffers. */
class BookRangeTransport extends pdfjsLib.PDFDataRangeTransport{
  constructor(book,onError){
    super(book.bytes,new Uint8Array(0));
    this.book=book;this.onError=onError;this.cache=new Map();this.pending=new Map();this.waiting=[];this.active=0;
    this.maxCachedChunks=8;this.maxConcurrentChunks=4;
    this.controller=new AbortController();this.stopped=false;
  }
  pump(){
    while(!this.stopped && this.active<this.maxConcurrentChunks && this.waiting.length){
      const job=this.waiting.shift();this.active++;
      this.readChunk(job.index).then(job.resolve,job.reject).finally(()=>{
        this.active--;this.pending.delete(job.index);this.pump();
      });
    }
  }
  chunk(index){
    if(this.stopped)return Promise.reject(new DOMException('Aborted','AbortError'));
    if(this.cache.has(index)){
      const data=this.cache.get(index);this.cache.delete(index);this.cache.set(index,data);return Promise.resolve(data);
    }
    if(this.pending.has(index))return this.pending.get(index);
    const promise=new Promise((resolve,reject)=>this.waiting.push({index,resolve,reject}));
    this.pending.set(index,promise);this.pump();return promise;
  }
  async readChunk(index){
    let data;
    if(this.book.parts){
      const res=await fetch(this.book.parts[index],{signal:this.controller.signal});
      if(!res.ok)throw new Error('Download non riuscito');
      data=new Uint8Array(await res.arrayBuffer());
    }else{
      const row=await DB.get('bookChunks',[this.book.id,index]);
      if(!row)throw new Error('Parte del PDF non disponibile');
      data=new Uint8Array(row.data);
    }
    if(this.stopped)throw new DOMException('Aborted','AbortError');
    const expected=Math.min(this.book.chunkSize,this.book.bytes-index*this.book.chunkSize);
    if(data.length!==expected)throw new Error('Dimensione del PDF non valida');
    this.cache.set(index,data);
    while(this.cache.size>this.maxCachedChunks)this.cache.delete(this.cache.keys().next().value);
    return data;
  }

  requestDataRange(begin,end){
    return (async()=>{
      if(this.stopped)return;
      const data=new Uint8Array(end-begin),size=this.book.chunkSize;
      for(let offset=begin;offset<end;){
        const index=Math.floor(offset/size),chunk=await this.chunk(index);
        const start=offset-index*size,length=Math.min(end-offset,chunk.length-start);
        data.set(chunk.subarray(start,start+length),offset-begin);offset+=length;
      }
      if(!this.stopped)this.onDataRange(begin,data);
    })().catch(error=>{if(!this.stopped){this.abort();this.onError(error);}});
  }
  abort(){
    this.stopped=true;this.controller.abort();this.cache.clear();
    for(const job of this.waiting.splice(0))job.reject(new DOMException('Aborted','AbortError'));
    this.pending.clear();
  }
}
function bookSource(book,onError){
  // Keep HTTP ranges enabled; disabling streaming makes disableAutoFetch effective.
  if(book.url)return {url:book.url,disableStream:true,disableAutoFetch:true,rangeChunkSize:131072,isEvalSupported:false};
  return {range:new BookRangeTransport(book,onError),disableStream:true,disableAutoFetch:true,rangeChunkSize:131072,isEvalSupported:false};
}
