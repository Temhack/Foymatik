import {jsPDF} from 'jspdf';
import {certificateFilename,certificateZipFilenames,isDeviationOutOfTolerance,certificateHasTD} from './certificateData.js';
import {CERTIFICATE_LOGOS,KERMAN_TAGLINE} from './certificateLogos.js';
import {CERTIFICATE_FRAMES} from './certificateFrames.js';

// PDF points, matching the Excel A4 exports (not CSS pixels).
const W=595.32,H=841.92,FAMILY='FoymatikCertificate';
const fontFiles={normal:'LiberationSans-Regular.ttf',bold:'LiberationSans-Bold.ttf',italic:'LiberationSans-Italic.ttf'};
const fontPath=name=>import.meta.env.BASE_URL+'certificate-fonts/'+name;
const measureCtx=()=>document.createElement('canvas').getContext('2d');
const black='#000000';
let fontPromise;
function asBase64(buffer){
  const bytes=new Uint8Array(buffer);let binary='';
  for(let i=0;i<bytes.length;i+=0x6000)binary+=String.fromCharCode(...bytes.subarray(i,i+0x6000));
  return btoa(binary);
}
async function fonts(){
  if(!fontPromise)fontPromise=Promise.all(Object.entries(fontFiles).map(async ([style,name])=>{
    const response=await fetch(fontPath(name));
    if(!response.ok)throw Error('Sertifika yazı tipi yüklenemedi.');
    const buffer=await response.arrayBuffer();
    const face=new FontFace(FAMILY,buffer,{weight:style==='bold'?'700':'400',style:style==='italic'?'italic':'normal'});
    await face.load();document.fonts.add(face);
    return {style,name,base64:asBase64(buffer)};
  })).catch(e=>{fontPromise=null;throw e});
  return fontPromise;
}
function canvasFont(size,style){return `${style==='italic'?'italic ':''}${style==='bold'?'700 ':'400 '}${size}px "${FAMILY}"`}
const text=v=>String(v??'').trim();
const shown=v=>text(v)==='—'?'':text(v);
const round=n=>Number(n.toFixed(3));
function wrap(ctx,value,width,size,style='normal'){
  ctx.font=canvasFont(size,style);
  const result=[];
  for(const paragraph of String(value??'').replace(/\r\n?/g,'\n').split('\n')){
    let line='';
    for(const word of paragraph.trim().split(/\s+/).filter(Boolean)){
      const candidate=line?line+' '+word:word;
      if(ctx.measureText(candidate).width<=width){line=candidate;continue;}
      if(line){result.push(line);line='';}
      for(const ch of word){
        if(line&&ctx.measureText(line+ch).width>width){result.push(line);line='';}
        line+=ch;
      }
    }
    result.push(line);
  }
  return result;
}
class Page {
  constructor(ctx,frame){this.ctx=ctx;this.commands=[];for(const [x,y,w,h,stroke] of CERTIFICATE_FRAMES[frame])this.rect(x,y,w,h,stroke);}
  rect(x,y,w,h,stroke=0,color=black){this.commands.push({kind:'rect',x,y,w,h,stroke,color});}
  line(x,y,x2,y2,width=.96,color=black){this.commands.push({kind:'line',x,y,x2,y2,width,color});}
  width(value,size,style){this.ctx.font=canvasFont(size,style);return this.ctx.measureText(value).width;}
  t(value,x,y,size=9.96,style='normal',align='left',max=Infinity,label='Alan',color=black){
    value=text(value);if(!value)return;
    if(value.includes('\n')){this.p(value,x,y,max,size,2,style,align,label,color);return;}
    let actual=size;
    const width=this.width(value,size,style);
    if(width>max)actual=Math.max(5.8,round(size*max/width));
    // Font metrics can round at fractional sizes. Recheck and step down
    // rather than rejecting an otherwise valid device ID after one estimate.
    while(this.width(value,actual,style)>max+.15&&actual>5.8){
      actual=Math.max(5.8,round(actual-.2));
    }
    if(this.width(value,actual,style)>max+.15)throw Error(label+' sertifika alanına sığmıyor. Lütfen metni kısalt.');
    this.commands.push({kind:'text',value,x,y,size:actual,style,align,color});
  }
  p(value,x,y,width,size=9,maxLines=2,style='normal',align='left',label='Alan',color=black,leading=1.24){
    value=text(value);if(!value)return;
    let actual=size, lines=wrap(this.ctx,value,width,actual,style);
    while(lines.length>maxLines&&actual>6){actual=Math.max(6,round(actual-.25));lines=wrap(this.ctx,value,width,actual,style);}
    if(lines.length>maxLines)throw Error(label+' sertifika alanına sığmıyor. Lütfen metni kısalt.');
    lines.forEach((line,i)=>this.t(line,x,y+i*actual*leading,actual,style,align,width,label,color));
  }
  label(tr,en,x,y,size=9.96,enSize=6.96,gap=10){this.t(tr,x,y,size,'bold');if(en)this.t(en,x,y+gap,enSize,'italic');}
  pic(image,x,y,w,h,stretch=false){
    if(!image)return;
    const iw=image.naturalWidth,ih=image.naturalHeight;
    if(!stretch){const s=Math.min(w/iw,h/ih);const dw=iw*s,dh=ih*s;x+=(w-dw)/2;y+=(h-dh)/2;w=dw;h=dh;}
    this.commands.push({kind:'image',image,x,y,w,h});
  }
}
const images=new Map();
function loadImage(src,cache=false){
  if(cache&&images.has(src))return images.get(src);
  const promise=new Promise((resolve,reject)=>{const im=new Image();im.onload=()=>resolve(im);im.onerror=()=>reject(Error('Logo veya imza görseli açılamadı.'));im.src=src;});
  if(cache){images.set(src,promise);promise.catch(()=>images.delete(src));}
  return promise;
}
const monthCode=(date,separator='-')=>{const m=String(date).match(/^\d{1,2}\.(\d{1,2})\.(\d{4})$/);return m?m[1].padStart(2,'0')+separator+m[2].slice(-2):shown(date);};
const capName=(v)=>{const s=text(v);return s?s[0].toLocaleUpperCase('tr-TR')+s.slice(1):s;};
function splitReference(value){
  const original=shown(value);if(!original)return {device:'',manufacturer:'',serial:'',certificate:'',trace:''};
  const result={device:'',manufacturer:'',serial:'',certificate:'',trace:''};
  const parts=original.split(/\n|\s*·\s*/).map(v=>v.trim()).filter(Boolean);
  const device=[];
  for(const part of parts){
    const m=part.match(/^(Seri\s*(?:no(?:su)?\.?|numarası)|Sertifika\s*(?:no(?:su)?\.?|numarası)|İzlenebilirlik|Izlenebilirlik|İmalatçı(?:sı)?|Üretici)\s*:\s*(.*)$/iu);
    if(!m){device.push(part);continue;}
    const label=m[1].toLocaleLowerCase('tr-TR');
    const key=label.startsWith('seri')?'serial':label.startsWith('sertifika')?'certificate':label.includes('zlenebilirlik')?'trace':'manufacturer';
    result[key]=result[key]?result[key]+'; '+m[2]:m[2];
  }
  const head=device.join(' ');
  const maker=head.match(/^(.*?)\s+[—–]\s+(.+)$/);
  result.device=capName(maker?maker[1]:head);
  if(maker)result.manufacturer=result.manufacturer||maker[2];
  return result;
}
// Known strings in the local approved settings have compact labels. Expand only
// those known phrases into the bilingual form used by the sample certificates.
function procedureLines(value){
  const v=shown(value);
  if(v==='Referans termometre ile kalibrasyon banyosunda karşılaştırma yöntemi')return ['Referans termometre ile kalibrasyon banyosu ile karşılaştırma yöntemine göre ölçümler alınmıştır.','Measurements were taken using the comparison method against a reference thermometer in a calibration bath.'];
  if(v==='Referans termometre, kalibrasyon banyosu ve Blackbody siyah cisim kalibratörü ile karşılaştırma yöntemi')return ['Referans termometre ile kalibrasyon banyosu ve Blackbody siyah cisim kalibratörü ile karşılaştırma yöntemine göre ölçümler alınmıştır.','Measurements were taken by comparison with a reference thermometer, bath and blackbody calibrator.'];
  if(v==='Referans termometre karşılaştırma yöntemi')return ['Referans termometre karşılaştırma yöntemine göre ölçümler yapılmıştır.','Measurements were taken according to the reference thermometer comparison method.'];
  if(v==='Referans M1 sınıfı kütleler ile karşılaştırma yöntemine göre ölçümler yapılmıştır.')return [v,'Measurements were performed by comparison with reference Class M1 masses.'];
  if(v==='M1 Sınıfı kütleler ile terazi kullanıldığı yerde karşılaştırma yöntemine göre doğrulaması yapılmıştır.')return [v,'Verification was performed on site by comparison with Class M1 masses.'];
  return [v,''];
}
function methodLines(value){
  const v=shown(value);
  if(v==='T-15 Göstergeli Sıcaklık Ölçer Doğrulama Talimatı')return [v+"'na uygun olarak yapılmıştır.",'Performed according to the T-15 temperature gauge verification instruction.'];
  if(v==='T-16 Terazi Doğrulama Talimatı')return [v+"'na uygun olarak yapılmıştır.",'Performed according to the T-16 Scale Verification Instruction.'];
  const m=v.match(/^(DT\.\d+) Doğrulama Talimatı$/i);
  if(m)return [m[1]+' Doğrulama talimatına uygun olarak yapılmıştır.','Verification '+m[1]+' made according to instructions.'];
  return [v,''];
}
const TR_NOTICE='Bu sertifika, laboratuvarın yazılı izni olmadan kısmen kopyalanıp çoğaltılamaz. İmzasız sertifikalar geçersizdir.';
const EN_NOTICE='This certificate shall not be reproduced other than in full except with the permission of the laboratory. Certificates without signature are invalid.';
function disclaimer(p,kerman,y,signed){
  const x=kerman?36.1:34.1;
  p.t(TR_NOTICE,x,y,kerman?8.04:7.68,'normal','left',520);
  p.t(EN_NOTICE,x,y+10.9,kerman?6.96:6.72,'italic','left',520);
  p.t(signed?'Görsel imza ve kaşe · Elektronik imza değildir.':'ONAYSIZ TASLAK · Yetkili kontrol ve imza gerektirir.',x,y+21.8,7.3,signed?'normal':'bold','left',520,'Durum');
  p.t(kerman?'KER.01/03.08.2026-02':'MET-14/12.08.2026',kerman?20.8:9.5,838,9.96);
}
function kermanContact(p,y){
  p.t('Tel :0(216) 310 63 92',36.1,y,8.04);
  p.t('Fax :0(216) 492 40 54',155.5,y,8.04);
  for(const [v,x] of [['info@kermanlab.com',275.2],['www.kermanlab.com',418.5]]){
    p.t(v,x,y,9.96,'normal','left',Infinity,'İletişim','#0000ff');p.line(x,y+1.5,x+p.width(v,9.96,'normal'),y+1.5,.55,'#0000ff');
  }
}
function idBox(p,asset,date,coords,kerman,separator='-'){
  const [x,top,w,half]=coords;
  p.t(asset,x+w/2,top+half/2+3.2,kerman?9.96:9.6,'bold','center',w-5,'Varlık numarası');
  p.t(monthCode(date,separator),x+w/2,top+half+half/2+3.2,kerman?9.96:9.6,'bold','center',w-5,'Sertifika tarihi');
}
function pageNum(p,page,total,kerman){
  p.t('Sayfa :',kerman?36.4:34.3,kerman?64.2:72.7,kerman?9.96:9.6);
  p.t(page+(kerman?' / ':'/')+total,kerman?91.7:76.3,kerman?64.2:72.7,kerman?11.04:10.56,'normal');
  p.t('Page',kerman?36.1:34.1,kerman?76.1:85.3,kerman?8.04:7.68,'italic');
}
function kermanHeader(p,cert,date,num,signed,logo,tagline){
  if(num===1){
    p.pic(logo,37.08,62.25,165.24,50.34,true);
    p.pic(tagline,37.83,121.08,202.6,25.30,true);
    p.t('KERMAN',321.5,68.2,11.04,'bold','center');
    p.t('LABORATUVAR CİHAZLARI SAN. Ve TİC. LTD. ŞTİ.',346.2,83.5,11.04,'bold','center');
    p.t('Y.Dudullu Mah.Aydemir Sk.Ekin San.Sit.B Blok No:51',238.1,111.3,9.96,'italic');
    p.t('Ümraniye/İSTANBUL',309.2,123.7,9.96,'italic');
    p.t('Doğrulama Sertifikası',249.3,160,14.04,'bold');
    p.t('Verification Certificate',261.9,181,12,'italic');
    idBox(p,cert.asset,date,[470.17,141.1,60.5,19.64],true);
    if(!signed)p.t('ONAYSIZ TASLAK',36.4,186.5,8,'bold');
  }else{
    pageNum(p,num,3,true);
    p.t('KERMAN',273.4,54.6,11.04,'bold');
    p.t('LABORATUVAR CİHAZLARI SAN. Ve TİC. LTD. ŞTİ.',176.8,64.2,11.04,'bold');
    p.t('Y.Dudullu Mah.Aydemir Sk.Ekin San.Sit.B Blok No:51',212.7,82.2,8.04,'italic');
    p.t('Ümraniye/İSTANBUL',270.6,92.5,8.04,'italic');
    idBox(p,cert.asset,date,num===2?[469.17,71.86,60,19.83]:[468.42,65.37,60,19.75],true,num===3&&['DT','AOE'].includes(cert.category)?'.':'-');
  }
}
function metroHeader(p,cert,date,num,signed,logo){
  if(num===1){
    p.pic(logo,36.48,40.44,132.6,42.72,true);
    p.t('METROLOJİKAL KALİBRASYON',182,81,13.44,'bold');
    p.t('Barış Mah. Belediye Cad. Ginza Lavinya No 30/495',175.6,118.6,9.6,'italic');
    p.t('Beylikdüzü - İSTANBUL',233.8,130.6,9.6,'italic');
    p.t('Doğrulama  Sertifikası',214.8,162,13.44,'bold');
    p.t('Verification of Certificate',222.4,183.2,11.52,'italic');
    idBox(p,cert.asset,date,[454.56,137.76,68.28,24.72],false);
    if(!signed)p.t('ONAYSIZ TASLAK',34.3,192,8,'bold');
  }else{
    pageNum(p,2,2,false);
    p.t('METROLOJİKAL KALİBRASYON',214.7,72.7,10.56,'bold');
    p.t('Barış Mah. Belediye Cad. Ginza Lavinya No 30/495',207,91.3,7.68,'italic');
    p.t('Beylikdüzü - İSTANBUL',254.4,101.3,7.68,'italic');
    idBox(p,cert.asset,date,[455.4,72.24,72.72,24.6],false);
  }
}
function signatures(p,cert,art,kerman,signed){
  const centers=kerman?[89,176,309,441]:[79,159,280,470];
  const y=kerman?553.2:666.1,sz=kerman?9.96:9.6,es=kerman?8.04:7.68;
  const trs=kerman?['Mühür/Kaşe','Yayımlandığı Tarih','Verifikasyonu Yapan','Onaylayan']:['Mühür/Kaşe','Yayımlandığı Tarih','Doğrulama Yapan','Onaylayan/ Approval'];
  const ens=kerman?['Seal','Date','Verification by','Approval']:['Seal','Date','Verification Performed','Tarih/ Date'];
  for(let i=0;i<4;i++){p.t(trs[i],centers[i],y,sz,'bold','center',i===0?100:145);p.t(ens[i],centers[i],y+11.8,es,'italic','center',142);}
  const date=signed?cert.issueDate:'';
  p.t(date,centers[1],kerman?576.9:690.2,kerman?9.96:8.64,'bold','center',100);
  if(!signed){p.t(shown(cert.fields.find(a=>a[0]==='Ölçümü yapan')?.[1]),centers[2],kerman?576.9:687.6,kerman?6.96:6.72,'normal','center',138,'Doğrulamayı yapan');return;}
  p.t(cert.artwork.verifierName,centers[2],kerman?576.9:687.6,kerman?6.96:6.72,'normal','center',138,'Doğrulamayı yapan');
  p.t(cert.artwork.approverName,centers[3],kerman?576.9:687.6,kerman?6.96:6.72,'normal','center',138,'Onaylayan');
  const places=kerman?[[38.6,601.8,167.1,70.4],[218.7,598.3,145.6,67],[371.2,589.1,180.4,108.3]]:[[56.6,705.5,122.1,55.8],[217.4,698.9,133.6,55.8],[367.7,698.2,161.7,60.7]];
  art.forEach((im,i)=>p.pic(im,...places[i]));
}
function kermanCover(ctx,cert,f,logo,tagline,art,signed){
  const p=new Page(ctx,'kermanCover');kermanHeader(p,cert,f('Ölçüm tarihi'),1,signed,logo,tagline);
  const colon=(y)=>p.t(':',179.7,y,9.96);
  p.label('Cihazın Sahibi / Adresi','Customer / Adress',36.4,214.7);colon(215.5);
  p.p(f('Müşteri / birim'),203.4,214.6,348,9,3,'normal','left','Cihazın sahibi / adresi');
  const rows=[['Makine / Cihaz','Instrument / Device','Cihaz',257.1,250.7,262.7],['İmalatçı','Manufacturer','Marka',295.2,288.9,300.9],['Model','Model','Model',333.4,327,339],['Seri Numarası','Serial Number','',371.6,365.2,377],['Tanım Numarası','Definition Number','Varlık no',409.7,403.4,402.4],['Verifikasyon Tarihi','Date of Verification','Ölçüm tarihi',447.9,441.5,440.6]];
  for(const [tr,en,key,ly,cy,vy] of rows){p.label(tr,en,36.4,ly);colon(cy);if(key)p.p(f(key),203.4,vy,key==='Varlık no'?90:345,9,2,'normal','left',tr);}
  p.label('Müşteri Tanım No','Cust. Identification No',299.1,409.5);p.t(':',383.1,409.5);p.t(cert.asset,394.5,402.4,9,'normal','left',155,'Müşteri tanım no');
  p.label('Sertifikanın Sayfa Sayısı','Number of pages of the certificate',36.4,486.1);colon(479.7);p.t('3',203.6,492.2,9.96,'bold');
  signatures(p,cert,art,true,signed);kermanContact(p,729.1);disclaimer(p,true,741,signed);return p;
}
function envTable(p,cert,k){
  const cent=k?[309,380,452,524]:[294,372,444,514];
  const y=k?247.8:537.4,labels=['Başlangıç/Start','Bitiş/Finish','Ortalama / Avg.','Belirsizlik/uncer ±'];
  if(!k)p.t('Ölçüm Birimi',205.1,y,7.68,'normal','center',92);
  labels.forEach((v,i)=>p.t(v,cent[i],y,k?8.04:7.68,'normal','center',k?68:76));
  const rows=cert.environment||[];
  for(let i=0;i<2;i++){
    const r=rows[i]||{}, yy=k?259.3+i*11.9:548.8+i*12.2;
    p.t(i?'Nem (% rh)/Hum.':'Sıcaklık (°C)/Temp',k?203.3:205.1,yy,k?8.04:7.68,'normal',k?'left':'center',k?68:94);
    [r.start,r.end,r.average,r.uncertainty].forEach((v,j)=>p.t(v,cent[j],yy+.8,k?9:8.64,'normal','center',k?66:74,'Çevre şartı'));
  }
}
function referenceTable(p,cert,k,multi=false){
  const refs=(multi?shown(cert).split(/\n\s*\n/):[shown(cert)]).filter(Boolean).map(splitReference);
  if(refs.length>(k?2:3))throw Error('Referans tablosuna en fazla '+(k?2:3)+' cihaz sığar.');
  if(k){
    p.t('Verifikasyonda kullanılan cihazlar',36.4,297.2,9.96,'bold');p.t('/Equipments',195.6,297.2,8.04,'italic');
    const xs=[34.92,177.74,273.29,368.83,464.38,560.38],heads=['Cihaz / Device','İmalatçısı / Man.','Seri No./ Sr. N.','Sertifika No./ Cert. N.','İzlenebilirlik/Traceability'];
    heads.forEach((v,i)=>p.t(v,(xs[i]+xs[i+1])/2,307.2,7.6,'normal','center',xs[i+1]-xs[i]-4));
    refs.forEach((ref,r)=>{
      const values=[ref.device.toLocaleUpperCase('tr-TR'),ref.manufacturer,ref.serial,ref.certificate,ref.trace];
      values.forEach((v,i)=>p.p(v,i===0?36.1:(xs[i]+xs[i+1])/2,r===0?(i===0?318.8:325):343,Math.max(1,xs[i+1]-xs[i]-6),8.04,i===0&&r===0?2:1,'normal',i===0?'left':'center',heads[i]));
    });
  }else{
    p.label('Doğrulamada Kullanılan Cihazlar:','Equipments used in calibration',34.3,575.3,9.6,7.68,9.9);
    const xs=[33,202.92,307.68,432.6,551.16],heads=['Cihaz / Device','Seri No./ Sr. N.','Sertifika No./ Cert. N.','İzlenebilirlik/Traceability'];
    heads.forEach((v,i)=>p.t(v,i===0?34.1:(xs[i]+xs[i+1])/2,595.3,7.68,'normal',i===0?'left':'center',xs[i+1]-xs[i]-4));
    refs.forEach((ref,r)=>{
      const values=[ref.device+(ref.manufacturer?' — '+ref.manufacturer:''),ref.serial,ref.certificate,ref.trace];
      values.forEach((v,i)=>p.p(v,i===0?34.1:(xs[i]+xs[i+1])/2,608.2+11.88*r,xs[i+1]-xs[i]-6,7.68,1,'normal',i===0?'left':'center',heads[i]));
    });
  }
}
function kermanDetails(ctx,cert,f,signed){
  const p=new Page(ctx,'kermanDetails');kermanHeader(p,cert,f('Ölçüm tarihi'),2,signed);
  const colon=y=>p.t(':',173.1,y,9.96);
  p.label('Makine / Cihaz','Instrument / Device',36.4,123.6);colon(129.6);p.t(f('Cihaz'),179.5,129.6,9,'normal','left',375,'Makine / cihaz');
  p.label('Bulunduğu Yer','Place',36.4,147.4);colon(153.4);p.p(f('Kullanım yeri'),179.5,153.4,375,9,2,'normal','left','Bulunduğu yer');
  p.t('Cihazın Laboratuvara',36.4,170.9,9.96,'bold');p.label('Kabul Tarihi','Date of receipt of Device',36.4,183.7);colon(177.1);p.t(cert.receiptDate,179.5,176.8,9);
  p.label('Prosedür','Procedures',36.4,206.8);colon(212.8);
  const [proc,procEn]=procedureLines(cert.procedureText);p.p(proc,179.5,206.7,374,9,2,'normal','left','Prosedür');p.t(procEn,179.5,227.2,6.96,'italic','left',374,'Prosedür (EN)');
  p.label('Çevre Şartları','Environmental Conditions',36.4,248.4);colon(254.4);envTable(p,cert,true);
  referenceTable(p,f('Referans'),true,cert.category==='AOE');
  p.t('Cihaza ait bilgiler',36.4,355.4,9.96,'bold');p.t('The information for device',131.4,355.4,6.96,'italic');
  const labels=[['Üretici','Manufacturer','Marka',367.2,371.6],['Model','Model','Model',388.4,392.3],['Seri No.','Serial Number','',409.5,413.4]];
  labels.forEach(([tr,en,key,ly,vy])=>{p.t(tr,36.4,ly);p.t(en,35.9,ly+10,6.96,'italic');p.t(':',126,vy,8.04);if(key)p.t(f(key),131.8,vy,9,'normal','left',161,tr);});
  p.t('Tip',299.1,368.1);p.t(':',322.8,367.1,8.04);p.t('Type',298.6,377.2,6.96,'italic');p.t(cert.deviceType,346.8,367.2,9,'normal','left',204,'Cihaz tipi');
  for(const [label,en,key,y] of [['Ölçüm Aralığı','Measurement range','Çalışma aralığı',409.5],['Çözünürlük','Resolution','Çözünürlük',430.6]]){
    p.t(label,299.1,y);p.t(en,298.6,y+10,6.96,'italic');p.t(':',388.8,y+4,8.04);p.t(f(key),529.5,y+4.4,9,'bold','right',134,label);
  }
  for(const [tr,en,y] of [
    ['Ölçüm sonuçlarının şartnamelere veya standartlara uygunluk beyanı:','Conformity with requirements or specifications:',508.5],
    ['Feragat beyanı:','Disclaimer:',544.2],
    ['Karar kuralının açık tanımı:','Definition of Decision Rule:',579.8]
  ]){p.t(tr,36.4,y,9.96);p.t(en,36.1,y+11.9,8.04,'italic');}
  p.label('Açıklamalar','Description',36.4,615.4);p.t(':',173.8,620.7,8.04);
  p.t('Uygunluk değerlendirmesi müşteriye bırakılmıştır.',179.5,639.1,9,'normal','left',374);
  p.label('Verifikasyon Metodu','Calibration method',36.4,663);p.t(':',173.1,669,9.96);
  const [method,methodEn]=methodLines(cert.method);p.t(method,179.7,663.8,9.96,'normal','left',374,'Doğrulama metodu');p.t(methodEn,179.7,673.4,6.96,'italic','left',374,'Doğrulama metodu (EN)');
  kermanContact(p,685.7);disclaimer(p,true,697.5,signed);return p;
}
function metroCover(ctx,cert,f,logo,art,signed){
  const p=new Page(ctx,'metroCover');metroHeader(p,cert,f('Ölçüm tarihi'),1,signed,logo);
  const colon=y=>p.t(':',159.4,y,9.6);
  p.label('Cihazın Sahibi / Adresi','Customer / Adress',34.3,212.9,9.6,7.68,10.5);colon(211.9);
  p.p(f('Müşteri / birim'),181.9,210.8,362,8.64,3,'normal','left','Cihaz sahibi / adresi',black,1.35);
  p.label('Makine / Cihaz','Instrument / Device',34.3,245.6,9.6,7.68,10.6);colon(246);p.t(f('Cihaz'),181.9,244.9,8.64,'normal','left',362,'Makine / cihaz');
  p.t('İmalatçı /',34.3,270.7,9.6,'bold');p.t('Manuf.',75.1,270.7,7.68,'italic');colon(271.1);p.t(f('Marka'),181.9,270,8.64,'normal','left',362,'İmalatçı');
  p.label('Bulunduğu Yer','Place',34.3,283,9.6,6.72,9.6);colon(283);p.t(f('Kullanım yeri'),181.9,282.1,8.64,'normal','left',362,'Bulunduğu yer');
  p.label('Model','Model',34.3,304.6,9.6,7.68,10.5);colon(304.9);p.t(f('Model'),181.9,303.8,8.64,'normal','left',362,'Model');
  p.t('Seri No/',34.3,328.9,9.6,'bold');p.t('Ser. No',70.4,328.9,7.68,'italic');colon(328.7);
  p.label('Tanım Numarası','Definition Number',34.3,341.5,9.6,7.68,10.6);colon(341.9);p.t(cert.asset,181.9,340.8,8.64,'normal','left',96,'Tanım no');
  p.label('Müşteri Tanım No','Cust. Identification No',282.1,341.4,9.6,7.68,10.7);p.t(':',362.5,341.4,9.6);p.t(cert.asset,388.9,340.9,8.64,'normal','left',154,'Müşteri tanım no');
  p.label('Doğrulama Tarihi','Date of Verification',34.3,368,9.6,7.68,10.6);colon(368.4);p.t(f('Ölçüm tarihi'),181.9,367.3,8.64);
  p.label('Sertifikanın Sayfa Sayısı','Number of pages of the certificate',34.3,391.1,9.6,7.68,10.5);colon(391.4);p.t('2',182,396.7,9.6);
  for(const [tr,en,key,y] of [['Ölçüm Aralığı','Measurement range','Çalışma aralığı',416.3],['Çözünürlük','Resolution','Çözünürlük',437.9]]){p.label(tr,en,34.2,y,8.64,6.72,9.6);colon(y+.3);p.t(f(key),181.9,y-.1,8.64,'normal','left',362,tr);}
  p.t('Cihazın Laboratuvara',34.3,459.1,9.6,'bold');p.label('Kabul Tarihi','Date of receipt of Device',34.3,471.5,9.6,6.72,9.5);p.t(':',153.1,465.2,9.6);p.t(cert.receiptDate,159.4,465.2,8.64);
  p.label('Prosedür','Procedures',34.3,493,9.6,6.72,9.6);p.t(':',153.1,497.6,9.6);
  const [proc,procEn]=procedureLines(cert.procedureText);p.p(proc,159.1,481.8,386,7.68,2,'normal','left','Prosedür');p.t(procEn,159.1,500,6.72,'italic','left',386,'Prosedür (EN)');
  // For the standard short form, the English baseline is the original 490.7.
  if(proc&&procEn&&p.width(proc,7.68,'normal')<=386){p.commands[p.commands.length-1].y=490.7;}
  p.label('Doğrulama Metodu','Calibration method',34.3,514.6,9.6,6.72,9.6);p.t(':',153.1,520.3,9.6);
  const [method,methodEn]=methodLines(cert.method);p.t(method,159.4,514.8,9.6,'normal','left',386,'Doğrulama metodu');p.t(methodEn,159.4,524,6.72,'italic','left',386,'Doğrulama metodu (EN)');
  p.label('Çevre Şartları','Environmental Conditions',34.3,538.3,9.6,6.72,9.6);p.t(':',153.1,544.2,9.6);envTable(p,cert,false);
  referenceTable(p,f('Referans'),false,cert.category==='AOE');signatures(p,cert,art,false,signed);
  p.t('e-mail:metrolojikal@gmail.com',411.5,785.8,7.68);disclaimer(p,false,797.2,signed);return p;
}
function drawTable(p,xs,top,headerH,rowH,rows,headers,opts={}){
  const {font=9.96,kerman=false,laser=false}=opts;
  const bottom=top+headerH+rowH*rows.length;
  // Fill only the out-of-tolerance deviation cell, before drawing the borders/text.
  const deviationCol=xs.length-3;
  rows.forEach((row,i)=>{
    if(isDeviationOutOfTolerance(row[deviationCol],row[deviationCol+1])){
      p.rect(xs[deviationCol],top+headerH+i*rowH,xs[deviationCol+1]-xs[deviationCol],rowH,0,'#ff0000');
    }
  });
  xs.forEach(x=>p.line(x,top,x,bottom,.96));
  p.line(xs[0],top,xs.at(-1),top,.96);for(let i=0;i<=rows.length;i++)p.line(xs[0],top+headerH+i*rowH,xs.at(-1),top+headerH+i*rowH,.96);
  headers.forEach((items,i)=>{
    const mid=(xs[i]+xs[i+1])/2;
    // Per-column baselines are centered in the header exactly as Excel lays them out.
    items.forEach(([label,sz,style,dy])=>p.t(label,mid,top+dy,sz,style,'center',xs[i+1]-xs[i]-3,'Tablo başlığı'));
  });
  rows.forEach((row,i)=>{
    const cy=top+headerH+rowH*(i+.5)+font*.34;
    row.forEach((value,j)=>{
      const mid=(xs[j]+xs[j+1])/2,w=xs[j+1]-xs[j]-5;
      if(kerman&&j===0&&String(value).includes('\n')){
        const lines=String(value).split('\n');lines.forEach((l,k)=>p.t(l,mid,cy-6.2+k*12.4,font,'normal','center',w,'Ölçüm bölgesi'));
      }else p.t(value,mid,cy,font,'normal','center',w,'Ölçüm sonucu');
    });
  });
  return bottom;
}
function kermanResults(ctx,cert,f,signed){
  const p=new Page(ctx,'kermanResults');kermanHeader(p,cert,f('Ölçüm tarihi'),3,signed);
  p.t('Ölçüm Sonuçları',36.1,124.2,9,'bold');p.t('/ ',110.2,124.2,9.96);p.t('Measuring Results',115.7,124.2,6.96,'italic');p.t(':',174.3,124.2,9.96);p.t(cert.unit,208.5,124.2,9.96);
  if(cert.category==='DT'&&cert.emissivity)p.t(cert.emissivity+' Emisivite',275.2,123.6,9.96);
  const rows=cert.sections[0].rows.map((r,i)=>[cert.category==='AOE'?r[0]:i<2||cert.category!=='DT'?'Saplama Prop Ölçümü':'Infrared (Lazer) Ölçümü'+(cert.distance?'\n(Ölçüm Mesafesi '+cert.distance+')':''),...r.slice(1)]);
  const headers=[
    [['Ölçüm Bölgesi',9.96,'bold',26.6],['Measurement Zone',9.96,'italic',39.1]],
    [['Referans Değer',8.04,'bold',21.7],['Reference Values',8.04,'italic',32.1],[cert.unit,8.04,'italic',42.4]],
    [['Test Cihazı',8.04,'bold',16.4],['Değeri',8.04,'bold',27],['Test Device Value',8.04,'italic',37.4],[cert.unit,8.04,'italic',47.7]],
    [['Sapma',8.04,'bold',21.7],['Deviation',8.04,'italic',32.1],[cert.unit,8.04,'italic',42.4]],
    [['Tolerans',8.04,'bold',21.7],['Tolerance',8.04,'italic',32.1],[cert.unit,8.04,'italic',42.4]]
  ];
  const bottom=drawTable(p,[58.32,201.65,273.29,344.95,416.59,488.26],162.26,59.4,35.65,rows,headers,{font:9.96,kerman:true});
  extraNotes(p,cert,bottom+24,36.4,520,700);disclaimer(p,true,740.5,signed);return p;
}
function metroResults(ctx,cert,f,signed){
  const p=new Page(ctx,'metroResults');metroHeader(p,cert,f('Ölçüm tarihi'),2,signed);
  p.t('Ölçüm Sonuçları',34.2,146.5,9.6,'bold');p.t('/ ',112.8,146.5,8.64,'bold');p.t('Measurement Result',117.6,146.5,7.68,'italic');p.t(': '+cert.unit,188.8,146.5,8.64,'bold');
  const headers=(laser=false)=>[
    [['Referans Değer',7.68,'bold',laser?28.0:21.9],['Reference Values',7.68,'italic',laser?38.1:32],[cert.unit,7.68,'italic',laser?48:42]],
    [['Test Cihazı Gösterge',7.68,'bold',laser?18:16.9],['Değeri',7.68,'bold',laser?28:27],['Test Device Indicator Value',7.68,'italic',laser?38.1:37.1],...(laser&&cert.emissivity?[['Emisivite '+cert.emissivity,7.68,'italic',48]]:[]),[cert.unit,7.68,'italic',laser?(cert.emissivity?58:48):47]],
    [['Sapma',7.68,'bold',laser?28:21.9],['Deviation',7.68,'italic',laser?38.1:32],[cert.unit,7.68,'italic',laser?48:42]],
    [['Tolerans',7.68,'bold',laser?28:21.9],['Tolerance',7.68,'italic',laser?38.1:32],[cert.unit,7.68,'italic',laser?48:42]]
  ];
  const xs=[72.6,180.24,280.32,360.72,455.28];
  let rows=cert.sections[0].rows.map(r=>r.slice(1));
  if(cert.category==='AOE'){p.t('Terazi Göstergesi /',193.5,194,9.6,'bold');p.t('Scale Indicator',280,194,7.68,'italic');}
  if(cert.category==='DT'){p.t('Ürün Saplama Probu /',172.8,194,9.6,'bold');p.t('Food Immersion Probe',275.4,194,7.68,'italic');}
  let bottom=drawTable(p,xs,208.08,59.4,23.76,cert.category==='DT'?rows.slice(0,2):rows,headers(),{font:9.6});
  if(cert.category==='DT'){
    p.t('Lazer Ölçüm Göstergesi /',155.8,348.5,9.6,'bold');p.t('laser measurement indicator',273.6,348.5,7.68,'italic');
    bottom=drawTable(p,xs,362.52,71.28,23.76,rows.slice(2),headers(true),{font:9.6});
  }
  extraNotes(p,cert,bottom+24,34.3,510,710);disclaimer(p,false,751.1,signed);return p;
}
function extraNotes(p,cert,y,x,w,limit){
  const notes=(cert.notes||[]).filter(([,v])=>shown(v));
  if(cert.aoeExtra){p.t('AOE: İlk iki ölçüm kullanılır. Fazladan ölçümleri 2’li föyde kontrol edin.',x,y,8.5,'bold','left',w);y+=17;}
  if(cert.missing||cert.invalid||cert.toleranceMissing){
    p.t('Kontrol gerekli / Review required',x,y,9,'bold');y+=13;
    p.t(`${cert.missing||0} eksik ölçüm çifti; ${cert.invalid||0} geçersiz değer; ${cert.toleranceMissing||0} eksik tolerans.`,x,y,8.5,'normal','left',w,'Ölçüm uyarısı');y+=17;
  }
  if(notes.length){
    p.t('Açıklamalar / Remarks',x,y,9,'bold');y+=13;
    const value=notes.map(([k,v])=>k+': '+v).join('\n');
    p.p(value,x,y,w,9,Math.max(1,Math.floor((limit-y)/11.2)+1),'normal','left','Açıklamalar');
  }
}
async function layoutCertificate(cert){
  await fonts();
  const logo=await loadImage(CERTIFICATE_LOGOS[cert.firm],true),k=cert.firm==='Kerman';
  const tagline=k?await loadImage(KERMAN_TAGLINE,true):null;
  const signed=!!cert.artwork;
  const art=signed?await Promise.all([cert.artwork.seal,cert.artwork.verifier,cert.artwork.approver].map(v=>loadImage(v))):null;
  const ctx=measureCtx(),f=label=>shown(cert.fields.find(a=>a[0]===label)?.[1]);
  return k?[kermanCover(ctx,cert,f,logo,tagline,art,signed),kermanDetails(ctx,cert,f,signed),kermanResults(ctx,cert,f,signed)]:[metroCover(ctx,cert,f,logo,art,signed),metroResults(ctx,cert,f,signed)];
}
// Shared vector layout. Preview and actual PDF use the exact same drawing commands.
function drawCanvas(page){
  const canvas=document.createElement('canvas');
  const scale=2.7;canvas.width=Math.round(W*scale);canvas.height=Math.round(H*scale);
  const c=canvas.getContext('2d');c.scale(canvas.width/W,canvas.height/H);c.fillStyle='#fff';c.fillRect(0,0,W,H);
  for(const cmd of page.commands){
    const {kind,x,y,w,h,color}=cmd;
    if(kind==='rect'){if(cmd.stroke){c.strokeStyle=color;c.lineWidth=cmd.stroke;c.strokeRect(x,y,w,h);}else{c.fillStyle=color;c.fillRect(x,y,w,h);}}
    else if(kind==='line'){c.beginPath();c.strokeStyle=color;c.lineWidth=cmd.width;c.moveTo(x,y);c.lineTo(cmd.x2,cmd.y2);c.stroke();}
    else if(kind==='text'){c.font=canvasFont(cmd.size,cmd.style);c.textBaseline='alphabetic';c.textAlign=cmd.align;c.fillStyle=color;c.fillText(cmd.value,x,y);}
    else if(kind==='image')c.drawImage(cmd.image,x,y,w,h);
  }
  return canvas;
}
export async function renderCertificatePages(cert){return (await layoutCertificate(cert)).map(drawCanvas);}
const imageData=new WeakMap();
function pdfImage(im){
  if(imageData.has(im))return imageData.get(im);
  // Always PNG: preserves thin logo and signature strokes, no JPEG recompression.
  const c=document.createElement('canvas');c.width=im.naturalWidth;c.height=im.naturalHeight;c.getContext('2d').drawImage(im,0,0);
  const result=c.toDataURL('image/png');imageData.set(im,result);c.width=0;c.height=0;return result;
}
async function newPdf(){
  const pdf=new jsPDF({orientation:'portrait',unit:'pt',format:[W,H],compress:true,putOnlyUsedFonts:true});
  for(const f of await fonts()){pdf.addFileToVFS(f.name,f.base64);pdf.addFont(f.name,FAMILY,f.style);}
  return pdf;
}
function drawPdf(pdf,page){
  for(const cmd of page.commands){
    const {kind,x,y,w,h,color}=cmd;
    if(kind==='rect'){if(cmd.stroke){pdf.setDrawColor(color);pdf.setLineWidth(cmd.stroke);pdf.rect(x,y,w,h,'S');}else{pdf.setFillColor(color);pdf.rect(x,y,w,h,'F');}}
    else if(kind==='line'){pdf.setDrawColor(color);pdf.setLineWidth(cmd.width);pdf.line(x,y,cmd.x2,cmd.y2);}
    else if(kind==='text'){pdf.setFont(FAMILY,cmd.style);pdf.setFontSize(cmd.size);pdf.setTextColor(color);pdf.text(cmd.value,x,y,{align:cmd.align,baseline:'alphabetic'});}
    else if(kind==='image')pdf.addImage(pdfImage(cmd.image),'PNG',x,y,w,h,undefined,'FAST');
  }
}
async function append(pdf,cert,first){
  for(const page of await layoutCertificate(cert)){
    if(!first)pdf.addPage([W,H],'portrait');drawPdf(pdf,page);first=false;
  }
}
export async function exportCertificates(certs,mode){
  if(!certs.length)throw Error('Önce cihaz seç.');
  if(mode==='zip'){
    const names=certificateZipFilenames(certs),{default:JSZip}=await import('jszip'),zip=new JSZip();
    for(let i=0;i<certs.length;i++){
      const pdf=await newPdf();await append(pdf,certs[i],true);zip.file(names[i],pdf.output('arraybuffer'));
      if(i%5===4)await new Promise(resolve=>setTimeout(resolve,0));
    }
    return {blob:await zip.generateAsync({type:'blob',compression:'STORE'}),name:certs.every(c=>c.artwork)?'Foymatik-sertifikalari.zip':'Foymatik-sertifika-taslaklari.zip',mime:'application/zip'};
  }
  const pdf=await newPdf();
  for(let i=0;i<certs.length;i++){await append(pdf,certs[i],i===0);if(i%5===4)await new Promise(resolve=>setTimeout(resolve,0));}
  return {blob:pdf.output('blob'),name:certs.length===1?certificateFilename(certs[0]):(certs.every(c=>c.artwork)?'Foymatik-toplu-sertifikalari':'Foymatik-toplu-sertifika-taslaklari')+(certs.some(certificateHasTD)?'-TD':'')+'.pdf',mime:'application/pdf'};
}
