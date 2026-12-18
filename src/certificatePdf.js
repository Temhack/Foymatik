import {jsPDF} from 'jspdf';
import {certificateFilename,certificateZipFilenames} from './certificateData.js';
import {CERTIFICATE_LOGOS} from './certificateLogos.js';

const W=794,H=1123,M=48,BOTTOM=H-65;
const FONT='Arial, sans-serif';
const ink='#172333',muted='#46586d',border='#ced8e1';
function wrap(ctx,value,width,size=14,bold=false) {
  ctx.font=`${bold?'bold ':''}${size}px ${FONT}`;
  const lines=[];
  for(const paragraph of String(value??'').replace(/\r\n?/g,'\n').split('\n')){
    if (!paragraph) {lines.push('');continue;}
    let line='';
    for(const word of paragraph.split(/\s+/)){
      const candidate=line?line+' '+word:word;
      if(ctx.measureText(candidate).width<=width){line=candidate;continue;}
      if(line){lines.push(line);line='';}
      for(const ch of word){
        if(line && ctx.measureText(line+ch).width>width){lines.push(line);line='';}
        line+=ch;
      }
    }
    lines.push(line);
  }
  return lines;
}
function draw(ctx,value,x,y,size=14,color=ink,bold=false){
  ctx.font=`${bold?'bold ':''}${size}px ${FONT}`;
  ctx.textBaseline='top';ctx.fillStyle=color;ctx.fillText(String(value??''),x,y);
}
function box(ctx,x,y,w,h,fill,stroke=border){
  if(fill){ctx.fillStyle=fill;ctx.fillRect(x,y,w,h);}
  if(stroke){ctx.strokeStyle=stroke;ctx.lineWidth=1;ctx.strokeRect(x,y,w,h);}
}
// Firma örneklerindeki sayfa düzeni: Kerman kapak/bilgiler/sonuç; Metroloji bilgiler/sonuç.
// Kamuya açık kod yalnızca firma logolarını içerir. İmzalar yerel ve yetkili kullanıcı seçimine bağlıdır.
const logoCache=new Map();
function loadImage(src){
  return new Promise((resolve,reject)=>{
    const im=new Image();
    im.onload=()=>resolve(im);
    im.onerror=()=>reject(Error('Logo veya imza görseli açılamadı.'));
    im.src=src;
  });
}
function logoFor(firm){
  if(!logoCache.has(firm))logoCache.set(firm,loadImage(CERTIFICATE_LOGOS[firm]).catch(e=>{logoCache.delete(firm);throw e;}));
  return logoCache.get(firm);
}
function fitPicture(ctx,img,x,y,w,h){
  const scale=Math.min(w/img.naturalWidth,h/img.naturalHeight);
  const dw=img.naturalWidth*scale,dh=img.naturalHeight*scale;
  ctx.drawImage(img,x+(w-dw)/2,y+(h-dh)/2,dw,dh);
}
export async function renderCertificatePages(cert) {
  const logo=await logoFor(cert.firm);
  const signed=!!cert.artwork;
  const art=signed?await Promise.all([cert.artwork.seal,cert.artwork.verifier,cert.artwork.approver].map(loadImage)):null;
  const pages=[];
  const kerman=cert.firm==='Kerman';
  const x=M, cw=W-2*M, right=W-M;
  const rule='#333333', black='#171717';
  const f=label=>{const v=cert.fields.find(a=>a[0]===label)?.[1];return v==='—'?'':v||'';};
  let ctx,y,kind;
  function center(value,cx,top,size=14,bold=false){
    ctx.font=`${bold?'bold ':''}${size}px ${FONT}`;
    draw(ctx,value,cx-ctx.measureText(String(value)).width/2,top,size,black,bold);
  }
  function newPage(part){
    const canvas=document.createElement('canvas');canvas.width=W*2;canvas.height=H*2;
    ctx=canvas.getContext('2d');ctx.scale(2,2);
    box(ctx,0,0,W,H,'#fff',null);box(ctx,x,42,cw,H-104,null,rule);
    pages.push({canvas,ctx});kind=part;
    fitPicture(ctx,logo,x+12,54,174,kerman?42:56);
    if(kerman)draw(ctx,'LABORATUVAR CİHAZLARI',x+17,100,10,black,true);
    const first=pages.length===1;
    if(first){
      center('Doğrulama Sertifikası',W/2,130,24,true);
      center('Verification Certificate',W/2,162,14);
    }else{
      center('Doğrulama Sertifikası',W/2,70,18,true);
      center('Verification Certificate',W/2,94,12);
    }
    const bw=148,bx=right-bw-14,by=first?118:59;
    const assetLines=wrap(ctx,cert.asset,bw-12,12,true);
    const safeLines=assetLines.slice(0,3);
    const bh=Math.max(53,10+safeLines.length*15+17);
    box(ctx,bx,by,bw,bh,'#fff',rule);
    safeLines.forEach((line,i)=>center(line,bx+bw/2,by+6+i*15,12,true));
    const date=f('Ölçüm tarihi');
    center(/^\d{2}\.\d{2}\.\d{4}$/.test(date)?date.slice(3,5)+'-'+date.slice(-2):date,bx+bw/2,by+bh-17,11);
    if(!signed)draw(ctx,'ONAYSIZ TASLAK',x+16,first?188:126,10,black,true);
    y=first?209:150;
    box(ctx,x,y-7,cw,1,rule,null);
  }
  const limit=H-92;
  function ensure(h){if(y+h>limit)newPage(kind);}
  function splitLabels(label){const a=String(label).split('|');return a;}
  function title(tr,en){
    ensure(42);
    box(ctx,x,y,cw,37,'#fff',rule);
    draw(ctx,tr,x+12,y+5,14,black,true);
    if(en)draw(ctx,en,x+12,y+21,11,black);
    y+=37;
  }
  function field(label,value,{compact=!kerman||kind==='details',blank=false}={}){
    const [tr,en]=splitLabels(label);
    const labelW=compact?200:217;
    const valueSize=compact?12:14;
    let lines=wrap(ctx,value||(blank?'':'—'),cw-labelW-26,valueSize),first=true;
    const lineH=valueSize+3;
    const pad=compact?4:7, labelH=compact?13:15;
    while(lines.length){
      ensure(46);
      const cap=Math.max(1,Math.floor((limit-y-12)/lineH));
      const take=lines.splice(0,cap);
      const labelLines=wrap(ctx,tr,labelW-24,compact?12:13,true);
      const rh=Math.max(kerman&&kind==='identity'?60:28,en?2*pad+labelLines.length*labelH+10:28,2*pad+take.length*lineH);
      if(y+rh>limit){lines=[...take,...lines];newPage(kind);continue;}
      if(first){
        labelLines.forEach((l,i)=>draw(ctx,l,x+12,y+pad+i*labelH,compact?12:13,black,true));
        if(en)draw(ctx,en,x+12,y+pad+labelLines.length*labelH,10,black);
        draw(ctx,':',x+labelW-10,y+pad,12,black);
      }
      take.forEach((l,i)=>draw(ctx,l,x+labelW+5,y+pad+i*lineH,valueSize,black));
      y+=rh;first=false;
    }
  }
  function gap(n=10){y+=n;}
  function approval(){
    ensure(146);
    y=Math.max(y+8,limit-158);
    box(ctx,x,y,cw,1,rule,null);y+=10;
    const labels=[['Mühür / Kaşe','Seal'],['Yayımlandığı tarih','Date of issue'],['Doğrulamayı yapan','Verification by'],['Onaylayan','Approval']];
    labels.forEach(([tr,en],i)=>{
      const mid=x+(i+.5)*cw/4;
      center(tr,mid,y,12,true);center(en,mid,y+15,10);
      const name=i===1?(signed?cert.issueDate:''):i===2?(signed?cert.artwork.verifierName:f('Ölçümü yapan')):i===3&&signed?cert.artwork.approverName:'';
      if(name){const lines=wrap(ctx,name,cw/4-12,11);lines.slice(0,2).forEach((l,j)=>center(l,mid,y+30+j*12,11));}
      const image=art&&(i===0?art[0]:i===2?art[1]:i===3?art[2]:null);
      if(image)fitPicture(ctx,image,mid-cw/8+7,y+56,cw/4-14,62);
    });
    y+=120;
  }
  function identity(){
    field('Cihazın sahibi / adresi|Customer / Address',f('Müşteri / birim'));
    field('Makine / Cihaz|Instrument / Device',f('Cihaz'));
    field('İmalatçı|Manufacturer',f('Marka'));
    field('Model|Model',f('Model'));
    field('Seri numarası|Serial number','',{blank:true});
    field('Tanım no / Müşteri tanım no|Identification number',cert.asset+' / '+cert.asset);
    field('Doğrulama tarihi|Date of verification',f('Ölçüm tarihi'));
    if(!kerman&&cert.nextDate)field('Gelecek doğrulama tarihi|Next verification date',cert.nextDate);
  }
  function environmentTable(){
    const titleH=26, headH=29, rowH=29, total=titleH+headH+rowH*2;
    ensure(total);
    box(ctx,x,y,cw,titleH,'#fff',rule);draw(ctx,'Çevre şartları / Environmental conditions',x+11,y+6,13,black,true);y+=titleH;
    const widths=[196,118,118,118,152],headers=['Ölçüm birimi','Başlangıç / Start','Bitiş / Finish','Ortalama / Avg.','Belirsizlik ±'];
    function row(values,h,bold){
      let xx=x;
      values.forEach((v,i)=>{box(ctx,xx,y,widths[i],h,'#fff',rule);center(v||'—',xx+widths[i]/2,y+8,11,bold);xx+=widths[i]});
      y+=h;
    }
    row(headers,headH,true);
    for(const r of cert.environment||[])row([r.label+' ('+r.unit+')',r.start,r.end,r.average,r.uncertainty],rowH,false);
  }
  function details(){
    field('Bulunduğu yer|Place',f('Kullanım yeri'),{compact:true});
    field('Cihazın laboratuvara kabul tarihi|Date of receipt of device',cert.receiptDate,{compact:true,blank:true});
    field('Ölçüm aralığı|Measurement range',f('Çalışma aralığı'),{compact:true});
    field('Çözünürlük|Resolution',f('Çözünürlük'),{compact:true});
    if(kerman)field('Seri numarası|Serial number','',{compact:true,blank:true});
    field('Prosedür|Procedure',cert.procedureText,{compact:true});
    field('Doğrulama metodu|Verification method',cert.method,{compact:true});
    environmentTable();
    field('Doğrulamada kullanılan cihaz|Reference equipment',f('Referans'),{compact:true});
    if(signed&&f('Ölçümü yapan'))field('Ölçümü yapan|Measurement operator',f('Ölçümü yapan'),{compact:true});
    if(kerman)field('Açıklamalar|Remarks','Uygunluk değerlendirmesi müşteriye bırakılmıştır.',{compact:true});
    if(cert.notes.length){
      for(const [label,value] of cert.notes)field(label,value,{compact:true});
    }
  }
  newPage('identity');identity();
  if(kerman){
    approval();
    newPage('details');title('Cihaza ve doğrulamaya ait bilgiler','Device and verification information');details();
  }else{
    details();approval();
  }
  newPage('results');
  title('Ölçüm Sonuçları / Measurement Results',cert.unit);
  const section=cert.sections[0];
  let zone=kerman;
  const widths=zone?[180,118,138,110,106]:[154,178,148,172];
  const tw=widths.reduce((a,b)=>a+b,0),tx=(W-tw)/2;
  const headings=zone?[
    'Ölçüm bölgesi\nMeasurement zone',
    'Referans değer\nReference value\n'+cert.unit,
    'Test cihazı değeri\nTest device value\n'+cert.unit,
    'Sapma\nDeviation\n'+cert.unit,
    'Tolerans\nTolerance\n'+cert.unit,
  ]:[
    'Referans değer\nReference value\n'+cert.unit,
    'Test cihazı gösterge değeri\nTest device indicator value\n'+cert.unit,
    'Sapma\nDeviation\n'+cert.unit,
    'Tolerans\nTolerance\n'+cert.unit,
  ];
  function resultRow(values,header=false){
    const sz=header?12:14,lh=header?16:20;
    const lines=values.map((v,i)=>wrap(ctx,v,widths[i]-14,sz,header));
    const rh=Math.max(header?78:45,20+Math.max(...lines.map(a=>a.length))*lh);
    ensure(rh);let xx=tx;
    lines.forEach((arr,i)=>{
      box(ctx,xx,y,widths[i],rh,'#fff',rule);
      arr.forEach((l,j)=>center(l,xx+widths[i]/2,y+(rh-arr.length*lh)/2+j*lh,sz,header));
      xx+=widths[i];
    });y+=rh;
  }
  function resultsTable(label,rows){
    gap(20);ensure(140);center(label,W/2,y,14,true);y+=27;
    resultRow(headings,true);
    for(const row of rows)resultRow(zone?row:row.slice(1));
  }
  if(cert.category==='DT'&&!kerman){
    resultsTable('Ürün saplama probu / Food immersion probe',section.rows.slice(0,2));
    resultsTable('Lazer ölçüm göstergesi / Laser measurement indicator'+(cert.emissivity?' · Emisivite '+cert.emissivity:''),section.rows.slice(2));
  }else{
    const rows=section.rows.map((row,i)=>i>=2&&cert.category==='DT'&&cert.distance?[row[0]+' ('+cert.distance+')',...row.slice(1)]:row);
    resultsTable(section.title+(cert.category==='DT'&&cert.emissivity?' · Emisivite '+cert.emissivity:''),rows);
  }
  if(cert.missing||cert.invalid){gap(12);field('Kontrol gerekli|Review required',`${cert.missing} eksik ölçüm çifti; ${cert.invalid} geçersiz değer.`);}
  for(let i=0;i<pages.length;i++){
    const p=pages[i];
    ctx=p.ctx;
    draw(ctx,signed?'Görsel imza ve kaşe · Elektronik imza değildir.':'Onaysız taslak · Yetkili kontrol ve imza gerektirir.',x,H-55,11,black);
    draw(ctx,`Sayfa / Page ${i+1} / ${pages.length}`,right-120,H-55,11,black,true);
  }
  return pages.map(p=>p.canvas);
}
async function append(pdf,cert,first){
  const pages=await renderCertificatePages(cert);
  for(const canvas of pages){
    if(!first)pdf.addPage();
    pdf.addImage(canvas.toDataURL('image/jpeg',.92),'JPEG',0,0,210,297,undefined,'FAST');
    first=false;
  }
}
const newPdf=()=>new jsPDF({orientation:'portrait',unit:'mm',format:'a4',compress:true});
export async function exportCertificates(certs,mode){
  if(!certs.length)throw new Error('Önce cihaz seç.');
  if(mode==='zip'){
    const names=certificateZipFilenames(certs);
    const {default:JSZip}=await import('jszip');
    const zip=new JSZip();
    for(let i=0;i<certs.length;i++){
      const pdf=newPdf();await append(pdf,certs[i],true);
      zip.file(names[i],pdf.output('arraybuffer'));
      // Tarayıcıya arayüzü güncellemesi için fırsat ver.
      if(i%5===4)await new Promise(resolve=>setTimeout(resolve,0));
    }
    return {blob:await zip.generateAsync({type:'blob',compression:'STORE'}),name:certs.every(c=>c.artwork)?'Foymatik-sertifikalari.zip':'Foymatik-sertifika-taslaklari.zip',mime:'application/zip'};
  }
  const pdf=newPdf();
  for(let i=0;i<certs.length;i++){
    await append(pdf,certs[i],i===0);
    if(i%5===4)await new Promise(resolve=>setTimeout(resolve,0));
  }
  return {blob:pdf.output('blob'),name:certs.length===1?certificateFilename(certs[0]):certs.every(c=>c.artwork)?'Foymatik-toplu-sertifikalari.pdf':'Foymatik-toplu-sertifika-taslaklari.pdf',mime:'application/pdf'};
}

