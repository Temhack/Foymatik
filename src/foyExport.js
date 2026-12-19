import {jsPDF} from 'jspdf';
import JSZip from 'jszip';
import {normalizeRecord} from './deviceHelpers.js';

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

function instrument(c,d,rec,x,y,w,h,laser,defaultW){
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
  });

  // Ortadaki açıklama alanı: kutu boyutundaki tüm büyüme/küçülme yalnızca buraya yansır
  const notesY=y+metaH*4;
  const noteH=Math.max(20,h - metaH*4 - m.bottomSectionH);
  rect(c,x,notesY,w,noteH);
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
    yy+=rh;
  });
  if(yy<y+h-0.5)rect(c,x,yy,w,y+h-yy);
}
function scalePage(c,d,rec){
  // Tek cihaz = tam 1 A4, etiket alanı gerçek etiketi sonradan yapıştırmak için boş.
  const x=48, w=W-96, right=x+w;
  c.lineWidth=1.1;
  const titleY=44,titleH=39;
  cell(c,'TERAZİ KALİBRASYON FORMU',x,titleY,w,titleH,{bold:true,center:true,size:20});
  let y=titleY+titleH;
  const rowH=31;
  const leftLabel=148,leftValue=255,rightLabel=121,rightValue=w-leftLabel-leftValue-rightLabel;
  const info=[
    ['Varlık No:',d.asset,'Kullanım Yeri:',d.location],
    ['Marka / Modeli:',d.brand,'Sıcaklık / Nem:',rec.notes],
    ['Çalışma Aralığı:',d.range,'Seri No:',d.serial],
    ['Varlık Çözünürlüğü:',d.resolution,'Ölçümü Yapan:',d.operator||rec.operator],
    ['Kalibrasyon Tarihi:',date(d.date||rec.date),'Yapılan İş / Açıklama:','']
  ];
  info.forEach((r,i)=>{
    cell(c,r[0],x,y,leftLabel,rowH,{bold:true,size:11});
    cell(c,r[1],x+leftLabel,y,leftValue,rowH,{size:13});
    if(i===4){cell(c,r[2],x+leftLabel+leftValue,y,rightLabel+rightValue,rowH,{bold:true,center:true,size:11});}
    else{
      cell(c,r[2],x+leftLabel+leftValue,y,rightLabel,rowH,{bold:true,size:11});
      cell(c,r[3],x+leftLabel+leftValue+rightLabel,y,rightValue,rowH,{size:12});
    }
    y+=rowH;
  });
  const labelW=leftLabel+leftValue, noteW=w-labelW;
  const noteLines=wrapLines(c,d.notes||'',noteW-18,12,99);
  const noteH=Math.max(105,Math.min(155,24+noteLines.length*16));
  rect(c,x,y,labelW,noteH);
  text(c,'Etiket Kontrolü:',x+7,y+17,12,true,labelW-14);
  // DİKKAT: Etiket kutusunun kalanına hiçbir metin, resim veya örnek etiket çizilmez.
  rect(c,x+labelW,y,noteW,noteH);
  noteLines.forEach((t,i)=>text(c,t,x+labelW+9,y+19+i*16,12,false,noteW-18));
  y+=noteH;
  const band=(label)=>{
    c.fillStyle='#f2f3f4'; c.fillRect(x,y,w,26); c.fillStyle='#111';
    cell(c,label,x,y,w,26,{center:true,bold:true,size:13});
    y+=26;
  };
  band('KALİBRASYONDA KULLANILAN REFERANSLAR');
  cell(c,d.reference||rec.reference,x,y,w,32,{size:12});y+=32;
  band('GÖSTERGE HATASI TESTİ');
  // Başlıktaki ölçüm türleri orijinal örneğe uygun şekilde üç sütun.
  const widths=[216,242,w-458];
  const xs=[x,x+widths[0],x+widths[0]+widths[1]];
  ['Uygulanan Yük, L  [g]','Gösterge Değeri  I  [g]','Ayar Sonrası  I  [g]']
    .forEach((v,i)=>cell(c,v,xs[i],y,widths[i],31,{center:true,bold:true,size:11}));
  y+=31;
  const levels=['Min','25%','50%','75%','100%'];
  levels.forEach((name,i)=>{
    const r=(d.measurements||[])[i]||{};
    const rowY=y+i*31;
    cell(c,`${name}   ${d.loads?.[i]||''}`,xs[0],rowY,widths[0],31,{size:12});
    cell(c,r.reading||'',xs[1],rowY,widths[1],31,{size:13});
    cell(c,d.adjusted?.[i]||'',xs[2],rowY,widths[2],31,{size:13});
  });
  y+=5*31;
  band('TEKRARLANABİLİRLİK TESTİ');
  const left=w*.45, testRight=w-left;
  rect(c,x,y,left,195);
  text(c,'Uygulanan Yük, L [g]',x+10,y+27,12,true,left-68);
  text(c,d.repeatLoad||'',x+left-12,y+27,15,true,62,'right');
  text(c,'0,5 Max ≤ L ≤ Max',x+left/2,y+88,12,true,left-18,'center');
  cell(c,'Gösterge Değeri  I  [g]',x+left,y,testRight,31,{center:true,bold:true,size:12});
  (d.repeat||[]).slice(0,5).forEach((v,i)=>cell(c,v,x+left,y+31+i*32.8,testRight,32.8,{size:13}));
  y+=195;
  band('MERKEZ DIŞI YÜKLEME TESTİ');
  const loadW=218,measureW=186,diagramW=w-loadW-measureW;
  cell(c,'Uygulanan Yük, L  [g]',x,y,loadW,31,{bold:true,center:true,size:11});
  cell(c,'Gösterge Değeri  I  [g]',x+loadW,y,measureW,31,{bold:true,center:true,size:11});
  cell(c,'Konum',x+loadW+measureW,y,diagramW,31,{bold:true,center:true,size:12});
  y+=31;
  const eccH=5*36;
  rect(c,x,y,loadW,eccH);
  text(c,'Uygulanan Yük, L [g]',x+10,y+27,12,true,loadW-68);
  text(c,d.eccentricLoad||'',x+loadW-12,y+27,15,true,62,'right');
  text(c,'L > Max / 3',x+loadW/2,y+80,12,true,loadW-16,'center');
  (d.eccentric||[]).slice(0,5).forEach((v,i)=>{
    cell(c,String(i+1),x+loadW,y+i*36,30,36,{center:true,bold:true,size:12});
    cell(c,v,x+loadW+30,y+i*36,measureW-30,36,{size:13});
  });
  const diagX=x+loadW+measureW;
  rect(c,diagX,y,diagramW,eccH);
  // Beş konumlu yükleme çizimi: dikdörtgen ve dairesel terazi yüzeyleri.
  const bx=diagX+16,by=y+48,bw=132,bh=86,cx=bx+bw/2,cy=by+bh/2;
  rect(c,bx,by,bw,bh);
  line(c,bx,by,bw,bh);line(c,bx+bw,by,-bw,bh);
  line(c,cx,by,0,bh);line(c,bx,cy,bw,0);
  c.fillStyle='#fff';c.beginPath();c.arc(cx,cy,5,0,Math.PI*2);c.fill();c.stroke();
  const pts=[[cx,cy],[bx+29,by+24],[bx+29,by+62],[bx+103,by+24],[bx+103,by+62]];
  pts.forEach(([xx,yy],i)=>{c.beginPath();c.arc(xx,yy,3.5,0,2*Math.PI);c.fill();c.stroke();
    text(c,String(i+1),xx+(i===0?9: i===1||i===2?9:-15),yy+(i===0?-12:12),10,true,20);
  });
  const circleX=diagX+diagramW-49,circleY=cy,radius=39;
  c.beginPath();c.ellipse(circleX,circleY,37,46,0,0,Math.PI*2);c.stroke();
  line(c,circleX,circleY-46,0,92);
  line(c,circleX-37,circleY,74,0);
  [[-22,-27],[-22,27],[22,-27],[22,27]].forEach(([dx,dy])=>line(c,circleX,circleY,dx,dy));
  text(c,'1',circleX,circleY-7,10,true,12,'center');
  [[-21,-20,3],[-21,24,2],[21,-20,4],[21,24,5]].forEach(([dx,dy,n])=>text(c,String(n),circleX+dx,circleY+dy,10,true,10,'center'));
  // Son satır y = 1073; A4 kağıdın altından 50px güvenli pay.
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
   for(let i=0;i<record.devices.length;i++)batches.push({devices:[record.devices[i]],rows:1,blockH:415});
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
   return {page,isScale:true,devices:batch.devices,boxes:[]};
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

function renderPage(layout,p,page){
 const record=layout.record;
  const {canvas,c}=canvasPage();
  if(p.isScale){
   scalePage(c,p.devices[0],record);
  }else{
   const compact=p.compact;
   text(c,txt(record.title||'Kalibrasyon Föyü').toLocaleUpperCase('tr-TR'),W/2,compact?28:57,compact?15:19,true,710,'center');
   text(c,date(record.date)+(record.customer?' · '+record.customer:''),W-44,compact?46:88,compact?10:11,false,350,'right');
   line(c,42,compact?59:106,W-84);
   p.boxes.forEach(b=>{
    instrument(c,b.device,record,b.x,b.y,b.w,b.h,record.type==='laser',b.defaultW);
   });
  }
  if(!p.isScale){
   line(c,42,H-67,W-84);
   text(c,`Ölçüm kayıt föyü · ${page+1} / ${layout.pages.length}`,44,H-48,10);
   text(c,txt(record.operator?(record.operatorLabel||'Kal. Yapan')+': '+record.operator:''),W-44,H-48,10,false,300,'right');
  }
  return canvas;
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
     try{if(i)pdf.addPage();pdf.addImage(canvas.toDataURL('image/jpeg',.86),'JPEG',0,0,210,297,undefined,'FAST')}
     finally{canvas.width=0;canvas.height=0}
   }
   return [{blob:pdf.output('blob'),name:base+'.pdf',mime:'application/pdf'}];
 }
 throw Error('Bilinmeyen çıktı türü');
}
