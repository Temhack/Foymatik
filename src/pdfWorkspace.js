// Stable page IDs keep edits attached to their original page when pages move.
export const normalizeRotation=angle=>((Number(angle)||0)%360+360)%360;
export const rotatedSize=(width,height,angle)=>normalizeRotation(angle)%180===90?{width:height,height:width}:{width,height};
export function movePage(pages,id,targetId){
  if(id===targetId)return pages;
  const from=pages.findIndex(p=>p.id===id),to=pages.findIndex(p=>p.id===targetId);
  if(from<0||to<0)return pages;
  const next=pages.slice(),[entry]=next.splice(from,1);next.splice(to,0,entry);return next;
}
export function parseSplitRanges(value,pageCount){
  const str=String(value??'').trim();
  if(!str) return Array.from({length:pageCount},(_,i)=>[i]);
  const groups=str.split(/[,;\n]+/).map(g=>g.trim()).filter(Boolean);
  if(!groups.length||groups.length>pageCount)throw Error('Geçerli sayfa aralıkları gir.');
  const used=new Set();
  return groups.map(group=>{
    const m=/^(\d+)(?:\s*-\s*(\d+))?$/.exec(group);
    if(!m)throw Error('Aralık biçimi: 1-2, 3, 4-5');
    const a=Number(m[1]),b=Number(m[2]||m[1]);
    if(a<1||b<a||b>pageCount)throw Error('Sayfa aralığı 1 ile '+pageCount+' arasında olmalı.');
    return Array.from({length:b-a+1},(_,i)=>{
      const p=a+i-1;if(used.has(p))throw Error('Bir sayfa birden fazla aralıkta kullanılmış.');
      used.add(p);return p;
    });
  });
}
export const foldPdfText=s=>String(s??'').normalize('NFKD').replace(/[\u0300-\u036f]/g,'').toLocaleLowerCase('tr').replace(/ı/g,'i').replace(/\s+/g,' ').trim();
export function effectiveRegions(native,ocr,edits){
  const indexed=new Map((native||[]).map(v=>[v.id,v]));
  // OCR is supplemental. Avoid overlapping native PDF text.
  for(const v of ocr||[]){
    const duplicate=(native||[]).some(n=>{
      if(Math.abs(n.angle||0)>.1)return false;
      const iw=Math.min(n.x+n.w,v.x+v.w)-Math.max(n.x,v.x);
      const ih=Math.min(n.y+n.h,v.y+v.h)-Math.max(n.y,v.y);
      return iw>0&&ih>0&&iw*ih>Math.min(n.w*n.h,v.w*v.h)*.35;
    });
    if(!duplicate)indexed.set(v.id,v);
  }
  for(const edit of edits||[])indexed.set(edit.id,edit);
  return [...indexed.values()];
}
export function matchRegions(items,query){
  const q=foldPdfText(query);
  if(!q)return [];
  const list=items.filter(i=>foldPdfText(i.text).includes(q));
  if(list.length)return list;
  // Match across text runs on the same visual line.
  const rows=visualRows(items);
  for(const row of rows){
    const text=foldPdfText(row.items.map(i=>i.text).join(' '));
    if(text.includes(q))list.push(...row.items);
  }
  return list;
}
export function visualRows(items){
  const sorted=items.filter(i=>String(i.text??'').trim()).slice().sort((a,b)=>a.y-b.y||a.x-b.x);
  const rows=[];
  for(const item of sorted){
    const mid=item.y+item.h/2;
    let row=rows.findLast(r=>Math.abs(r.mid-mid)<=Math.max(3,Math.min(r.h,item.h)*.45));
    if(!row){row={mid,h:item.h,items:[]};rows.push(row);}
    row.items.push(item);
  }
  return rows.map(row=>({...row,items:row.items.sort((a,b)=>a.x-b.x)}));
}
// Heuristic table reconstruction. Preserve strings/decimals and do not infer measurements.
export function regionsToGrid(items){
  const rows=visualRows(items);
  if(!rows.length)return [];
  const anchors=[];
  for(const row of rows)for(const item of row.items){
    const near=anchors.find(a=>Math.abs(a.x-item.x)<=Math.max(5,Math.min(item.h,12)*.7));
    if(near){near.count++;near.x+=(item.x-near.x)/near.count;}else anchors.push({x:item.x,count:1});
  }
  // Excessively fragmented PDFs get a readable line-by-line export, not thousands of columns.
  if(anchors.length>60)return rows.map(r=>[r.items.map(i=>i.text).join(' ')]);
  anchors.sort((a,b)=>a.x-b.x);
  return rows.map(row=>{
    const cells=Array(anchors.length).fill('');
    for(const item of row.items){
      let index=0;
      for(let j=1;j<anchors.length;j++)if(Math.abs(anchors[j].x-item.x)<Math.abs(anchors[index].x-item.x))index=j;
      cells[index]+=(cells[index]?' ':'')+item.text;
    }
    return cells;
  });
}
export const fileStem=name=>(String(name||'Belge').replace(/\.pdf$/i,'').replace(/[^\p{L}\p{N}._ -]+/gu,'-').slice(0,90)||'Belge');
