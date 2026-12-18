import {jsPDF} from 'jspdf';
import {certificateFilename} from './certificateData.js';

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
// Önizleme ve PDF tamamen aynı çizimi kullanır. Uzun notlar sayfalara bölünür.
export function renderCertificatePages(cert) {
  const pages=[];
  const accent=cert.firm==='Metroloji'?'#16665d':'#255484';
  let ctx,y;
  function newPage(){
    const canvas=document.createElement('canvas');canvas.width=W*2;canvas.height=H*2;
    ctx=canvas.getContext('2d');ctx.scale(2,2);box(ctx,0,0,W,H,'#fff',null);
    pages.push({canvas,ctx});
    box(ctx,M,35, W-2*M,5,accent,null);
    draw(ctx,cert.firm+'  /  '+cert.category,M,54,16,accent,true);
    draw(ctx,cert.procedure+' Sertifikası Taslağı',M,82,29,ink,true);
    draw(ctx,'Varlık no: '+cert.asset,M,121,15,muted,true);
    box(ctx,W-M-94,51,94,25,'#fff4dc','#b78a35');
    draw(ctx,'TASLAK',W-M-80,57,12,'#875c16',true);
    y=157;
  }
  function ensure(height){if(y+height>BOTTOM)newPage();}
  const contentW=W-2*M;
  function heading(title){
    ensure(65);box(ctx,M,y,contentW,31,accent,null);draw(ctx,title,M+11,y+8,14,'#fff',true);y+=31;
  }
  function tableRow(cells,widths,opts={}) {
    const size=opts.header?12:14,lineH=opts.header?16:19;
    let remaining=cells.map((cell,i)=>wrap(ctx,cell,widths[i]-18,size,opts.header));
    while(remaining.some(a=>a.length)){
      let capacity=Math.floor((BOTTOM-y-14)/lineH);
      if(capacity<1){newPage();capacity=Math.floor((BOTTOM-y-14)/lineH);}
      const part=remaining.map(lines=>lines.splice(0,capacity));
      const rh=14+Math.max(...part.map(l=>l.length))*lineH;
      let x=M;
      part.forEach((lines,i)=>{
        box(ctx,x,y,widths[i],rh,opts.header?'#edf2f7':i===0?'#f7f9fb':'#ffffff');
        lines.forEach((s,j)=>draw(ctx,s,x+9,y+7+j*lineH,size,ink,opts.header));
        x+=widths[i];
      });
      y+=rh;
    }
  }
  newPage();
  heading('Cihaz ve ölçüm bilgileri');
  for(const field of cert.fields)tableRow(field,[185,contentW-185]);
  y+=18;
  for(const section of cert.sections){
    const widths=section.headers.map((_,i)=>i===0?104:(contentW-104)/(section.headers.length-1));
    heading(section.title);tableRow(section.headers,widths,{header:true});
    for(const row of section.rows)tableRow(row,widths);
    y+=18;
  }
  if(cert.notes.length){
    heading('Not / açıklama');
    for(const [label,content] of cert.notes){
      const lines=wrap(ctx,content,contentW-22,14);
      ensure(43);draw(ctx,label,M+11,y+7,13,muted,true);y+=28;
      for(const s of lines){ensure(20);draw(ctx,s,M+11,y,14);y+=19;}
      y+=10;
    }
  }
  heading('Kontrol ve onay');
  const warning='Bu taslak Föymatik ölçüm kayıtlarından oluşturulmuştur. Sapma = gösterge − referans/uygulanan yük. Ölçüm belirsizliği, uygunluk kararı ve yetkili onayı hesaplanmamış veya verilmemiştir.';
  tableRow([warning],[contentW]);
  if(cert.missing||cert.invalid)tableRow([`Kontrol gerekli: ${cert.missing} eksik ölçüm çifti, ${cert.invalid} geçersiz sayı.`],[contentW]);
  for(let i=0;i<pages.length;i++){
    const p=pages[i];box(p.ctx,M,H-52,contentW,1,border,null);
    draw(p.ctx,'Föymatik · Onaysız taslak',M,H-39,11,muted);
    draw(p.ctx,`${i+1} / ${pages.length}`,W-M-50,H-39,11,muted);
  }
  return pages.map(p=>p.canvas);
}
function append(pdf,cert,first){
  const pages=renderCertificatePages(cert);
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
    const {default:JSZip}=await import('jszip');
    const zip=new JSZip();
    for(let i=0;i<certs.length;i++){
      const pdf=newPdf();append(pdf,certs[i],true);
      zip.file(certificateFilename(certs[i],i),pdf.output('arraybuffer'));
      // Tarayıcıya arayüzü güncellemesi için fırsat ver.
      if(i%5===4)await new Promise(resolve=>setTimeout(resolve,0));
    }
    return {blob:await zip.generateAsync({type:'blob',compression:'STORE'}),name:'Foymatik-sertifika-taslaklari.zip',mime:'application/zip'};
  }
  const pdf=newPdf();
  for(let i=0;i<certs.length;i++){
    append(pdf,certs[i],i===0);
    if(i%5===4)await new Promise(resolve=>setTimeout(resolve,0));
  }
  return {blob:pdf.output('blob'),name:certs.length===1?certificateFilename(certs[0]):'Foymatik-toplu-sertifika-taslaklari.pdf',mime:'application/pdf'};
}
