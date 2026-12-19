import {jsPDF} from 'jspdf';
import JSZip from 'jszip';
import {normalizeRecord} from './deviceHelpers.js';
import {devicePreviewField,recordPreviewField} from './foyPreviewFields.js';
import {planScaleNotes,drawScaleForm,drawScaleNotesContinuation} from './scaleForm.js';

// Native Canvas: no DOM screenshot, external images, fonts or popups.
const W=794,H=1123;
const safe=s=>String(s||'foy').replace(/[^a-zA-Z0-9çğıöşüÇĞİÖŞÜ_-]+/g,'-').slice(0,55);
const txt=v=>String(v??'');
const date=s=>s&&String(s).includes('-')?String(s).split('-').reverse().join('.'):txt(s);
const configs={two:{cols:3,rows:2},three:{cols:3,rows:3},laser:{cols:3,rows:4},scale:{cols:1,rows:5}};
function canvasPage(){const canvas=document.createElement('canvas');canvas.width=W*2;canvas.height=H*2;const c=canvas.getContext('2d');if(!c)throw Error('Canvas kullanılamıyor');c.scale(2,2);c.fillStyle='#fff';c.fillRect(0,0,W,H);c.fillStyle='#111';c.strokeStyle='#151515';c.lineWidth=1.25;return {canvas,c}}
function text(c,s,x,y,size=13,bold=false,max=500,align='left'){c.font=`${bold?'bold ':''}${size}px Arial, sans-serif`;c.fillStyle='#101010';c.textAlign=align;c.textBaseline='middle';let line=txt(s);while(c.measureText(line).width>max&&line.length>3)line=line.slice(0,-2);c.fillText(line,x,y);c.textAlign='left'}
function line(c,x,y,w,h=0){c.beginPath();c.moveTo(x,y);c.lineTo(x+w,y+h);c.stroke()}
function rect(c,x,y,w,h){c.strokeRect(x,y,w,h)}
function cell(c,s,x,y,w,h,opt={}){rect(c,x,y,w,h);text(c,s,x+(opt.center?w/2:7),y+h/2,opt.size||12,!!opt.bold,w-12,opt.center?'center':'left')}
function wrapLines(c,value,maxWidth,fontSize=12,maxLines=4){
  c.font=`${fontSize}px Arial, sans-serif`;
  const result=[];
  const paragraphs=txt(value).replace(/\r/g,'').split('\n');
  for(const paragraph of paragraphs){
    const words=paragraph.split(/\s+/).filter(Boolean);
    if(!words.length){result.push('');continue;}
    let current='';
    for(const word of words){
      const candidate=current?current+' '+word:word;
      if(c.measureText(candidate).width<=maxWidth){current=candidate;continue;}
      if(current){result.push(current);current='';}
      let remainder=word;
      while(remainder.length>1 && c.measureText(remainder).width>maxWidth){
        let n=1;while(n<remainder.length && c.measureText(remainder.slice(0,n+1)).width<=maxWidth)n++;
        result.push(remainder.slice(0,n));remainder=remainder.slice(n);
      }
      current=remainder;
    }
    if(current)result.push(current);
  }
  if(result.length>maxLines){const visible=result.slice(0,maxLines);let last=visible[maxLines-1];while(last.length>0&&c.measureText(last+'…').width>maxWidth)last=last.slice(0,-1);visible[maxLines-1]=last+'…';return visible;}
  return result;
}
function getOriginalSectionMetrics(recordType, rowsCount, defaultW){
  const laser=recordType==='laser';
  const compact=recordType==='two'||recordType==='three';
  const metaH=compact?23:36;
  const baseNoteH=compact?34:20;
  const headerH=compact?36:60;
  const lazerBar=(laser&&rowsCount>2)?28:0;
  const defaultBlockH=compact?233:415;
  const count=Math.max(1,rowsCount);
  const origRowH=(defaultBlockH - metaH*4 - baseNoteH - headerH - lazerBar)/count;
  const bottomSectionH=headerH + lazerBar + origRowH*count;
  const fixedLabelW=Math.round((defaultW||230.67)*0.40);
  return {laser,compact,metaH,baseNoteH,headerH,lazerBar,defaultBlockH,origRowH,bottomSectionH,fixedLabelW};
}

function instrument(c,d,rec,x,y,w,h,laser,defaultW,emit){
  const rows=d.measurements||[];
  const recordType=laser?'laser':(rec?.type==='three'?'three':'two');
  const m=getOriginalSectionMetrics(recordType,rows.length,defaultW);
  const metaH=m.metaH;
  const label=Math.min(m.fixedLabelW,w*0.55);

  // Üst 4 satır (Tarih, Varlık No, Referans, Kal. Yapan) her zaman orijinal yüksekliğinde ve etiket genişliğinde kalır
  const meta=[['Tarih',date(d.date||rec.date)],['Varlık No',d.asset],['Referans',d.reference||rec.reference],[rec.operatorLabel||'Kal. Yapan',d.operator||rec.operator]];
  meta.forEach((r,i)=>{
    cell(c,r[0],x,y+i*metaH,label,metaH,{bold:true,size:10});
    cell(c,r[1],x+label,y+i*metaH,w-label,metaH,{size:m.compact?11:12});
    const key=['date','asset','reference','operator'][i];
    const raw=key==='date'?d.date||rec.date:key==='asset'?d.asset:key==='reference'?d.reference||rec.reference:d.operator||rec.operator;
    if(emit)emit(devicePreviewField(d,key,r[0],txt(raw),x+label,y+i*metaH,w-label,metaH,{inputType:key==='date'?'date':'text',inherited:key!=='asset'}));
  });

  // Ortadaki açıklama alanı: kutu boyutundaki tüm büyüme/küçülme yalnızca buraya yansır
  const notesY=y+metaH*4;
  const noteH=Math.max(20,h - metaH*4 - m.bottomSectionH);
  rect(c,x,notesY,w,noteH);
  if(emit)emit(devicePreviewField(d,'notes','Not / açıklama',txt(d.notes),x,notesY,w,noteH,{inputType:'textarea'}));
  const noteSize=m.compact?12:11;
  const lineH=m.compact?13:14;
  const available=Math.max(1,Math.floor((noteH-8)/lineH));
  wrapLines(c,d.notes,w-14,noteSize,available).forEach((t,i)=>text(c,t,x+7,notesY+8+i*lineH+lineH/2,noteSize,false,w-14));

  // En alt ölçüm tablosu (Ref Değer, Test Cihazı, Gösterge Değeri ve değer satırları) orijinal yüksekliğinde sabit kalır
  const headY=notesY+noteH;
  const headerH=m.headerH;
  const upperH=headerH/2;
  cell(c,'Ref Değer',x,headY,w*.48,headerH,{center:true,bold:true,size:m.compact?10:11});
  cell(c,'Test Cihazı',x+w*.48,headY,w*.52,upperH,{center:true,bold:true,size:m.compact?10:11});
  cell(c,'Gösterge Değeri',x+w*.48,headY+upperH,w*.52,upperH,{center:true,bold:true,size:m.compact?9:10});

  let yy=headY+headerH;
  const rh=m.origRowH;
  rows.forEach((r,i)=>{
    if(laser&&i===2){cell(c,'LAZER',x,yy,w,28,{center:true,bold:true,size:12});yy+=28;}
    cell(c,r.ref,x,yy,w*.48,rh,{center:true,size:m.compact?12:13});
    cell(c,r.reading,x+w*.48,yy,w*.52,rh,{center:true,size:m.compact?12:13});
    if(emit){
      const label=(laser&&i>=2?'Lazer '+(i-1)+'. ölçüm':(i+1)+'. ölçüm');
      emit(devicePreviewField(d,'measurement',label+' · Referans değer',txt(r.ref),x,yy,w*.48,rh,{index:i,column:'ref',inputType:'decimal'}));
      emit(devicePreviewField(d,'measurement',label+' · Gösterge değeri',txt(r.reading),x+w*.48,yy,w*.52,rh,{index:i,column:'reading',inputType:'decimal'}));
    }
    yy+=rh;
  });
  if(yy<y+h-0.5)rect(c,x,yy,w,y+h-yy);
}
export function getMinBoxSize(recordType, device){
  const rowsCount=(device?.measurements||[]).length || (recordType==='laser'?4:recordType==='three'?3:2);
  const m=getOriginalSectionMetrics(recordType,rowsCount);
  const minW=recordType==='laser'?145:130;
  const minNoteH=24;
  const minH=m.metaH*4 + minNoteH + m.bottomSectionH;
  return {minW,minH};
}

export function computeFoyLayout(record){
 record=normalizeRecord(record);
 const cfg=configs[record.type]||configs.two;
 const compact=record.type==='two'||record.type==='three';
 const cols=cfg.cols;
 const baseRows=record.type==='two'?4:record.type==='three'?4:record.type==='laser'?2:1;
 const left=43,top=compact?73:135,gap=compact?8:10;
 const cw=(W-86-gap*(cols-1))/cols;
 const baseBlockH=compact?233:415;
 const availableHeight=H-67-top;
 const batches=[];
 if(record.type==='scale'){
   const probe=document.createElement('canvas').getContext('2d');
   for(const device of record.devices){
     const scaleNotes=planScaleNotes(probe,device.notes);
     batches.push({devices:[device],scaleNotes});
     scaleNotes.continuations.forEach((lines,i)=>batches.push({devices:[device],scaleNotes,continuation:{lines,index:i+1}}));
   }
 }else{
   for(let i=0;i<record.devices.length;){
     // Açıklama uzadıkça cihaz kartını büyüt; sığmayan cihazları sonraki sayfaya aktar.
     // Böylece açıklama metni dört satırda kesilmez ve ölçüm alanları korunur.
     let rows=baseRows,batch,blockH;
     while(true){
       const per=cols*rows;
       batch=record.devices.slice(i,i+per);
       const maxLines=Math.max(1,...batch.map(d=>{
         const probe=document.createElement('canvas').getContext('2d');
         probe.font='12px Arial, sans-serif';
         return wrapLines(probe,d.notes,cw-14,12,999).length;
       }));
       const requiredH=Math.max(baseBlockH,baseBlockH+(maxLines-4)*13);
       const maxBlockH=(availableHeight-gap*(rows-1))/rows;
       if(requiredH<=maxBlockH || rows===1){blockH=Math.min(requiredH,maxBlockH);break;}
       rows--;
     }
     batches.push({devices:batch,rows,blockH});
     i+=batch.length;
   }
 }
 const customBoxes=record.boxSizes||{};
 const pages=batches.map((batch,page)=>{
  if(record.type==='scale'){
   return {page,isScale:true,devices:batch.devices,scaleNotes:batch.scaleNotes,continuation:batch.continuation,boxes:[]};
  }
  const boxes=[];
  const rowCount=Math.ceil(batch.devices.length/cols);
  const colWidths=Array.from({length:cols},(_,col)=>{
    let w=cw;
    for(let r=0;r<rowCount;r++){
      const d=batch.devices[r*cols+col];
      if(d && customBoxes[d.id]?.w) w=Math.max(w,customBoxes[d.id].w);
    }
    return w;
  });
  const totalCustomW=colWidths.reduce((a,b)=>a+b,0)+gap*(cols-1);
  const maxPageW=W-86;
  const scaleW=totalCustomW>maxPageW ? maxPageW/totalCustomW : 1;
  const finalColWidths=colWidths.map(w=>w*scaleW);
  const colX=[];
  let curX=left;
  for(let col=0;col<cols;col++){
    colX.push(curX);
    curX+=finalColWidths[col]+gap;
  }
  const rowHeights=Array.from({length:rowCount},(_,r)=>{
    let h=batch.blockH;
    for(let col=0;col<cols;col++){
      const d=batch.devices[r*cols+col];
      if(d && customBoxes[d.id]?.h) h=Math.max(h,customBoxes[d.id].h);
    }
    return h;
  });
  const totalCustomH=rowHeights.reduce((a,b)=>a+b,0)+gap*(rowCount-1);
  const scaleH=totalCustomH>availableHeight ? availableHeight/totalCustomH : 1;
  const finalRowHeights=rowHeights.map(h=>h*scaleH);
  const rowY=[];
  let curY=top;
  for(let r=0;r<rowCount;r++){
    rowY.push(curY);
    curY+=finalRowHeights[r]+gap;
  }
  batch.devices.forEach((d,i)=>{
   const col=i%cols,row=Math.floor(i/cols);
   const {minW,minH}=getMinBoxSize(record.type,d);
   const cellMaxW=finalColWidths[col];
   const cellMaxH=finalRowHeights[row];
   const desiredW=customBoxes[d.id]?.w ? customBoxes[d.id].w*scaleW : cellMaxW;
   const desiredH=customBoxes[d.id]?.h ? customBoxes[d.id].h*scaleH : cellMaxH;
   const w=Math.max(Math.min(minW,cellMaxW),Math.min(desiredW,cellMaxW));
   const h=Math.max(Math.min(minH,cellMaxH),Math.min(desiredH,cellMaxH));
   const x=colX[col];
   const y=rowY[row];
   boxes.push({
    device:d,
    deviceId:d.id,
    col,
    row,
    x,
    y,
    w,
    h,
    defaultW:cw,
    defaultH:batch.blockH,
    minW,
    minH,
    maxW:maxPageW - (cols-1)*(minW+gap),
    maxH:availableHeight - (rowCount-1)*(minH+gap)
   });
  });
  return {page,isScale:false,compact,cols,rows:batch.rows,gap,left,top,availableHeight,maxPageW,boxes};
 });
 return {record,W,H,pages};
}

function renderPage(layout,p,page,emit){
 const record=layout.record;
  const {canvas,c}=canvasPage();
  if(p.isScale){
   if(p.continuation)drawScaleNotesContinuation(c,p.devices[0],record,p.continuation.lines,p.continuation.index,W,H,emit);
   else drawScaleForm(c,p.devices[0],record,p.scaleNotes,W,H,emit);
  }else{
   const compact=p.compact;
   text(c,txt(record.title||'Kalibrasyon Föyü').toLocaleUpperCase('tr-TR'),W/2,compact?28:57,compact?15:19,true,710,'center');
   text(c,date(record.date)+(record.customer?' · '+record.customer:''),W-44,compact?46:88,compact?10:11,false,350,'right');
   line(c,42,compact?59:106,W-84);
   if(emit){
    emit(recordPreviewField('title','Föy başlığı',txt(record.title),42,compact?15:40,W-84,compact?25:35));
    emit(recordPreviewField('header','Föy tarihi / müşteri',{date:txt(record.date),customer:txt(record.customer)},W-394,compact?40:75,350,compact?15:25,{inputType:'header'}));
   }
   p.boxes.forEach(b=>{
    instrument(c,b.device,record,b.x,b.y,b.w,b.h,record.type==='laser',b.defaultW,emit);
   });
  }
  if(!p.isScale){
   line(c,42,H-67,W-84);
   text(c,`Ölçüm kayıt föyü · ${page+1} / ${layout.pages.length}`,44,H-48,10);
   text(c,txt(record.operator?(record.operatorLabel||'Kal. Yapan')+': '+record.operator:''),W-44,H-48,10,false,300,'right');
   if(emit)emit(recordPreviewField('operator','Ortak '+(record.operatorLabel||'Kal. Yapan'),txt(record.operator),W-344,H-60,300,24));
  }
  return canvas;
}
export function renderFoyPreview(record){
 const layout=computeFoyLayout(record);
 const pages=layout.pages.map((p,page)=>{
  const fields=[],canvas=renderPage(layout,p,page,f=>fields.push(f));
  return {canvas,fields};
 });
 return {layout,pages};
}
export function renderFoyPages(record){
 const layout=computeFoyLayout(record);
 return layout.pages.map((p,page)=>renderPage(layout,p,page));
}
const toBlob=(canvas,type)=>new Promise((resolve,reject)=>canvas.toBlob(b=>b?resolve(b):reject(Error('Görsel oluşturulamadı')),type,0.95));
export async function makeExportFiles(record,kind){
 const layout=computeFoyLayout(record);
 const total=layout.pages.length;
 if(!total)throw Error('Çıktı oluşturulacak sayfa yok.');
 const base=safe(record.title);
 if(kind==='png'){
   if(total===1){
     const canvas=renderPage(layout,layout.pages[0],0);
     try{return [{blob:await toBlob(canvas,'image/png'),name:base+'-1.png',mime:'image/png'}]}
     finally{canvas.width=0;canvas.height=0}
   }
   // One canvas at a time, avoiding an iOS-sized canvas for an entire document.
   const zip=new JSZip(),digits=Math.max(2,String(total).length);
   for(let i=0;i<total;i++){
     const canvas=renderPage(layout,layout.pages[i],i);
     try{const blob=await toBlob(canvas,'image/png');zip.file(base+'-'+String(i+1).padStart(digits,'0')+'.png',await blob.arrayBuffer())}
     finally{canvas.width=0;canvas.height=0}
   }
   return [{blob:await zip.generateAsync({type:'blob',compression:'STORE'}),name:base+'-PNG-'+total+'-sayfa.zip',mime:'application/zip'}];
 }
 if(kind==='pdf'){
   const pdf=new jsPDF({orientation:'portrait',unit:'mm',format:'a4',compress:true});
   for(let i=0;i<total;i++){
     const canvas=renderPage(layout,layout.pages[i],i);
     try{if(i)pdf.addPage();record.type==='scale'?pdf.addImage(canvas.toDataURL('image/png'),'PNG',0,0,210,297,undefined,'FAST'):pdf.addImage(canvas.toDataURL('image/jpeg',.86),'JPEG',0,0,210,297,undefined,'FAST')}
     finally{canvas.width=0;canvas.height=0}
   }
   return [{blob:pdf.output('blob'),name:base+'.pdf',mime:'application/pdf'}];
 }
 throw Error('Bilinmeyen çıktı türü');
}
