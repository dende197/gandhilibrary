/* Printed page labels are separate from stable, one-based PDF annotation coordinates. */
const BookNavigation=(()=>{
  const normalized=value=>String(value).trim().toLowerCase().replace(/^sigma\s*(?=\d)/,'σ').replace(/^(clil|tb|[a-zσ])\s+(?=\d)/,'$1');
  function label(page,labels,offset=null){
    if(Number.isInteger(offset))return page-offset>0?String(page-offset):`PDF ${page}`;
    return labels?.[page-1] || String(page);
  }
  function resolve(value,total,labels,offset=null){
    const text=String(value).trim();
    const explicit=/^pdf\s*(\d+)$/i.exec(text);
    if(explicit){const n=Number(explicit[1]);return n>=1&&n<=total?n:null;}
    if(Number.isInteger(offset)){
      if(!/^\d+$/.test(text))return null;
      const n=Number(text)+offset;return Number(text)>0&&n>=1&&n<=total?n:null;
    }
    if(labels){
      const matches=labels.flatMap((v,i)=>normalized(v)===normalized(text)?[i+1]:[]);
      return matches.length===1?matches[0]:null;
    }
    const n=Number(text);return Number.isInteger(n)&&n>=1&&n<=total?n:null;
  }
  function reviewed(value,total,sourceSha256){
    const bad=()=>{throw new Error('Indice verificato incompatibile con questo PDF');};
    if(value?.version!==1 || value.verified!==true || value.pages!==total ||
       !sourceSha256 || value.sourceSha256!==sourceSha256 ||
       !Array.isArray(value.labels) || value.labels.length!==total ||
       value.labels.some(v=>typeof v!=='string'||!v.trim()) ||
       new Set(value.labels.map(normalized)).size!==total || !Array.isArray(value.chapters))bad();
    function check(items,first=1,last=total,depth=0){
      if(depth>3)bad();
      for(const c of items){
        if(!c || typeof c.title!=='string' || !c.title.trim() || !Number.isInteger(c.page) || c.page<first || c.page>last ||
           (c.label!==undefined && c.label!==value.labels[c.page-1]) ||
           (c.endPage!==undefined && (!Number.isInteger(c.endPage)||c.endPage<c.page||c.endPage>last)))bad();
        if(c.children!==undefined){if(!Array.isArray(c.children))bad();check(c.children,c.page,c.endPage||last,depth+1);}
      }
    }
    check(value.chapters);return value;
  }
  function lines(content){
    const rows=[];
    for(const item of content.items){
      if(!item.str?.trim())continue;
      const y=item.transform[5],x=item.transform[4];
      let row=rows.find(r=>Math.abs(r.y-y)<3);
      if(!row){row={y,items:[]};rows.push(row);}row.items.push({x,width:item.width||0,str:item.str});
    }
    return rows.sort((a,b)=>b.y-a.y).flatMap(r=>{
      const items=r.items.sort((a,b)=>a.x-b.x);
      return [items.map((item,i)=>((i&&item.x-items[i-1].x-items[i-1].width>12)?'    ':i?' ':'')+item.str).join('')];
    });
  }
  function candidates(textLines,sourcePage){
    return textLines.flatMap(line=>{
      const match=/^(.{4,180}?)(?:\s{3,}|\s*[.·…]{2,}\s*)([A-Z]?\d{1,4}|[ivxlcdm]{1,8})\s*$/i.exec(line.trim());
      if(!match || !/[a-zà-ü]/i.test(match[1]) || /^(indice|sommario|contents)\b/i.test(match[1]))return [];
      return [{title:match[1].replace(/[.·…\s]+$/,'').trim(),label:match[2],sourcePage}];
    });
  }
  return {label,resolve,reviewed,lines,candidates};
})();
