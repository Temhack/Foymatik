import {devicePreviewField,recordPreviewField} from './foyPreviewFields.js';
// Terazi formunun koordinatları, kullanıcının A4 örneğindeki 1131 × 1600
// yerleşiminden alınmıştır. Ölçüm değerleri her zaman kayıtlı cihazdan gelir.
const PAGE_W=1131,PAGE_H=1600;
const X=66,R=1067,M=648,L=282,RL=811,LOAD=379,REPEAT=500;
const NOTE_TOP=290,NOTE_BOTTOM=451,MAX_GROW=96;
const value=v=>String(v??'');
const font=(size,bold=false,italic=false)=>`${italic?'italic ':''}${bold?'bold ':''}${size}px Arial, "Liberation Sans", sans-serif`;
function write(c,v,x,y,size=24,{bold=false,italic=false,align='left',width=Infinity}={}){
  const s=value(v);if(!s)return;
  c.font=font(size,bold,italic);
  const measured=c.measureText(s).width;
  if(measured>width)c.font=font(size*width/measured,bold,italic);
  c.fillStyle='#111';c.textAlign=align;c.textBaseline='middle';
  c.fillText(s,x,y);
}
function wrap(c,v,w,size){
  c.font=font(size);
  if(!value(v))return [];
  const out=[];
  for(const paragraph of value(v).replace(/\r\n?/g,'\n').split('\n')){
    let row='';
    for(const word of paragraph.trim().split(/\s+/).filter(Boolean)){
      if(row&&c.measureText(row+' '+word).width>w){out.push(row);row='';}
      if(row){row+=' '+word;continue;}
      for(const ch of word){
        if(row&&c.measureText(row+ch).width>w){out.push(row);row='';}
        row+=ch;
      }
    }
    out.push(row);
  }
  return out;
}
// Normal kısa açıklamada referans formun boyutları hiç değişmez.
// Uzun açıklamalar alt boşluğa doğru büyür; okunamayacak kadar küçülmek
// yerine çok uzun açıklamaların kalanı ayrı bir devam sayfasında gösterilir.
export function planScaleNotes(c,notes){
  const available=NOTE_BOTTOM-NOTE_TOP+MAX_GROW-24, width=R-M-30;
  for(let size=24;size>=16;size--){
    const lines=wrap(c,notes,width,size),leading=size*1.3;
    const need=lines.length*leading+24;
    if(need<=available+24)return {size,leading,lines,extra:Math.max(0,Math.ceil(need-(NOTE_BOTTOM-NOTE_TOP))),continuations:[]};
  }
  const size=16,leading=size*1.3,lines=wrap(c,notes,width,size);
  const rows=Math.floor(available/leading)-1;
  // Devam sayfası aynı satır genişliğinde bölünüp, daha geniş sütunda çizilir.
  // Satırların tamamı korunur; boş satırlar da atlanmaz.
  const rest=lines.slice(rows),continuations=[];
  for(let i=0;i<rest.length;i+=48)continuations.push(rest.slice(i,i+48));
  return {size,leading,lines:lines.slice(0,rows),extra:MAX_GROW,continuations};
}
function stroke(c,x1,y1,x2,y2){
  c.beginPath();c.moveTo(x1,y1);c.lineTo(x2,y2);c.stroke();
}
function center(c,v,x1,x2,y,size=24,opt={}){
  write(c,v,(x1+x2)/2,y,size,{align:'center',width:x2-x1-14,...opt});
}
const label={bold:true,italic:true};
const dt=s=>/^\d{4}-\d{2}-\d{2}$/.test(value(s))?value(s).split('-').reverse().join('.'):value(s);
function dot(c,x,y,r=5.4){
  c.beginPath();c.arc(x,y,r,0,Math.PI*2);c.fillStyle='#fff';c.fill();c.stroke();
}
function drawPositionDiagrams(c,offset){
  const top=1281+offset,bottom=1401+offset;
  const a=694,b=887,xc=(a+b)/2,yc=(top+bottom)/2;
  c.lineWidth=1.65;
  c.strokeRect(a,top,b-a,bottom-top);
  stroke(c,a,top,b,bottom);stroke(c,b,top,a,bottom);
  stroke(c,xc,top,xc,bottom);stroke(c,a,yc,b,yc);
  // Ölçüm sırası örnekle aynı: 1 merkez; 2 sol alt; 3 sol üst;
  // 4 sağ üst; 5 sağ alt. Okuma satırları da aynı sıradadır.
  const p=[[xc,yc],[a+48,yc+30],[a+48,yc-30],[b-48,yc-30],[b-48,yc+30]];
  p.forEach(([x,y])=>dot(c,x,y,5.5));
  [[xc-5,yc-17,1],[a+33,yc+25,2],[a+33,yc-17,3],[b-30,yc-14,4],[b-30,yc+26,5]]
    .forEach(([x,y,n])=>write(c,n,x,y,17,{bold:true,align:'center'}));
  const ox=937,rx=45,ry=59;
  c.beginPath();c.ellipse(ox,yc,rx,ry,0,0,Math.PI*2);c.stroke();
  stroke(c,ox,yc-ry,ox,yc+ry);stroke(c,ox-rx,yc,ox+rx,yc);
  const diagonals=[[-1,1],[-1,-1],[1,-1],[1,1]];
  diagonals.forEach(([dx,dy])=>stroke(c,ox,yc,ox+dx*rx/Math.sqrt(2),yc+dy*ry/Math.sqrt(2)));
  dot(c,ox,yc,5);
  diagonals.forEach(([dx,dy])=>dot(c,ox+dx*23,yc+dy*27,4.8));
  [[ox-5,yc-15,1],[ox-35,yc+20,2],[ox-35,yc-15,3],[ox+35,yc-15,4],[ox+35,yc+20,5]]
    .forEach(([x,y,n])=>write(c,n,x,y,16,{bold:true,align:'center'}));
}
export function drawScaleForm(c,d,rec,plan,W,H,emit){
  const {extra,lines,size,leading}=plan, Y=y=>y+(y>=NOTE_BOTTOM?extra:0);
  const sx=W/PAGE_W,sy=H/PAGE_H;
  const field=(key,label,v,x1,y1,x2,y2,options={})=>emit?.(devicePreviewField(d,key,label,value(v),x1*sx,Y(y1)*sy,(x2-x1)*sx,(Y(y2)-Y(y1))*sy,options));
  c.save();c.scale(W/PAGE_W,H/PAGE_H);
  c.strokeStyle='#161616';c.lineWidth=2;c.lineCap='butt';c.lineJoin='miter';
  // Gri başlık şeritleri temiz basılır; taranmış kağıttaki lekeler yoktur.
  for(const [a,b] of [[451,486],[533,569],[837,873],[1160,1196]]){
    c.fillStyle='#f4f4f4';c.fillRect(X,Y(a),R-X,b-a);
  }
  c.strokeRect(X,14,R-X,Y(1473)-14);
  const h=(y,a=X,b=R)=>stroke(c,a,Y(y),b,Y(y));
  const v=(x,a,b)=>stroke(c,x,Y(a),x,Y(b));
  // Başlık, cihaz bilgileri ve fiziksel etiket için iki bölmeli boş alan.
  [72,115,158,202,246,290,451,486,533,569,606,651,698,745,791,837,873,1160,1196].forEach(y=>h(y));
  v(L,72,451);v(M,72,451);v(RL,72,246);
  center(c,'TERAZİ KALİBRASYON FORMU',X,R,43,27,label);
  const rows=[
    ['Varlık No:',d.asset,'Kullanım Yeri:',d.location],
    ['Marka / Modeli:',d.brand,'Sıcaklık / Nem :',rec.notes],
    ['Çalışma Aralığı:',d.range,'Seri No:',d.serial],
    ['Varlık Çözünürlüğü:',d.resolution,'Ölçümü Yapan:',d.operator||rec.operator],
    ['Kalibrasyon Tarihi:',dt(d.date||rec.date),'Yapılan İş / Açıklama:',''],
  ];
  [93.5,136.5,180,224,268].forEach((y,i)=>{
    const [ll,lv,rl,rv]=rows[i];
    write(c,ll,X+6,y,20,{...label,width:L-X-12});write(c,lv,L+21,y,25,{width:M-L-35});
    if(i===4)center(c,rl,M,R,y,20,label);
    else{
      write(c,rl,M+6,y,19.5,{...label,width:RL-M-12});write(c,rv,RL+17,y,25,{width:R-RL-29});
    }
  });
  if(emit){
    const metaY=[72,115,158,202,246,290];
    ['asset','brand','range','resolution','date'].forEach((key,i)=>field(key,rows[i][0],key==='date'?d.date||rec.date:d[key],L,metaY[i],M,metaY[i+1],{inputType:key==='date'?'date':'text',inherited:key==='date'}));
    field('location','Kullanım yeri',d.location,RL,72,R,115);
    emit(recordPreviewField('notes','Sıcaklık / nem',value(rec.notes),RL*sx,115*sy,(R-RL)*sx,(158-115)*sy));
    field('serial','Seri no',d.serial,RL,158,R,202);
    field('operator','Ölçümü yapan',d.operator||rec.operator,RL,202,R,246,{inherited:true});
    field('notes','Yapılan iş / açıklama',d.notes,M,290,R,451,{inputType:'textarea'});
  }
  write(c,'Etiket Kontrolü:',X+6,(NOTE_TOP+Y(NOTE_BOTTOM))/2,20,{...label,width:L-X-12});
  // Etiket Kontrolü yazısının sağındaki bölme bilerek boş tutulur.
  lines.forEach((s,i)=>write(c,s,M+15,NOTE_TOP+12+leading*(i+.5),size,{width:R-M-30}));
  if(plan.continuations.length)write(c,'Açıklama sonraki sayfada devam ediyor.',M+15,Y(NOTE_BOTTOM)-13,15,{italic:true,width:R-M-30});
  center(c,'KALİBRASYONDA KULLANILAN REFERANSLAR',X,R,Y(468.5),21,label);
  center(c,d.reference||rec.reference,X,R,Y(509.5),25);
  field('reference','Kalibrasyonda kullanılan referans',d.reference||rec.reference,X,486,R,533,{inherited:true});
  center(c,'GÖSTERGE HATASI TESTİ',X,R,Y(551),22,label);
  // Üç sütun: uygulanan yük, gösterge ve ayar sonrası.
  v(LOAD,569,837);v(M,569,837);
  center(c,'Uygulanan Yük, L',X,LOAD,Y(587.5),20,label);
  center(c,'Gösterge Değeri     I [ g ]',LOAD,M,Y(587.5),20,label);
  center(c,'Ayar Sonrası   I [ g ]',M,R,Y(587.5),20,label);
  const indicatorY=[606,651,698,745,791,837];
  ['Min','25%','50%','75%','100%'].forEach((name,i)=>{
    const y=Y((indicatorY[i]+indicatorY[i+1])/2);
    write(c,name,X+6,y,20,{italic:true,width:72});
    write(c,d.loads?.[i],X+79,y,25,{width:LOAD-X-94});
    center(c,d.measurements?.[i]?.reading,LOAD,M,y,25);
    center(c,d.adjusted?.[i],M,R,y,25);
    field('loads',name+' · Uygulanan yük',d.loads?.[i],X+73,indicatorY[i],LOAD,indicatorY[i+1],{index:i,inputType:'decimal'});
    field('measurement',name+' · Gösterge değeri',d.measurements?.[i]?.reading,LOAD,indicatorY[i],M,indicatorY[i+1],{index:i,column:'reading',inputType:'decimal'});
    field('adjusted',name+' · Ayar sonrası',d.adjusted?.[i],M,indicatorY[i],R,indicatorY[i+1],{index:i,inputType:'decimal'});
  });
  // Tekrarlanabilirlik: uygulanan yük, fotoğraftaki gibi açıklamanın üstünde.
  center(c,'TEKRARLANABİLİRLİK TESTİ',X,R,Y(855),22,label);
  v(REPEAT,873,1160);
  [930,977,1023,1069,1115].forEach(y=>h(y,REPEAT,R));
  center(c,'Gösterge Değeri',REPEAT,R,Y(892),21,label);
  center(c,'I [ g ]',REPEAT,R,Y(917),21,label);
  center(c,d.repeatLoad,X,REPEAT,Y(978),25);
  field('repeatLoad','Tekrarlanabilirlik · Uygulanan yük',d.repeatLoad,X,956,REPEAT,991,{inputType:'decimal'});
  center(c,'Uygulanan Yük, L [ g ]',X,REPEAT,Y(1004),21,label);
  center(c,'0,5 Max ≤ L ≤ Max',X,REPEAT,Y(1033),21,label);
  const repeatY=[930,977,1023,1069,1115,1160];
  repeatY.slice(0,-1).forEach((y,i)=>{center(c,d.repeat?.[i],REPEAT,R,Y((y+repeatY[i+1])/2),25);field('repeat','Tekrarlanabilirlik · '+(i+1)+'. gösterge',d.repeat?.[i],REPEAT,y,R,repeatY[i+1],{index:i,inputType:'decimal'});});
  // Merkez dışı: yük için tek birleşik hücre, 1–5 ölçüm ve iki şekil.
  center(c,'MERKEZ DIŞI YÜKLEME TESTİ',X,R,Y(1178),22,label);
  v(LOAD,1196,1473);v(M,1196,1473);v(427,1252,1473);
  h(1252,LOAD,R);[1298,1343,1387,1432].forEach(y=>h(y,LOAD,M));
  center(c,'Gösterge Değeri     I [ g ]',LOAD,M,Y(1224),20,label);
  center(c,'Konum',M,R,Y(1224),20,label);
  center(c,d.eccentricLoad,X,LOAD,Y(1295),25);
  field('eccentricLoad','Merkez dışı · Uygulanan yük',d.eccentricLoad,X,1272,LOAD,1309,{inputType:'decimal'});
  center(c,'Uygulanan Yük, L [ g ]',X,LOAD,Y(1323),20,label);
  center(c,'L > Max / 3',X,LOAD,Y(1352),21,label);
  const cornerY=[1252,1298,1343,1387,1432,1473];
  cornerY.slice(0,-1).forEach((y,i)=>{
    const cy=Y((y+cornerY[i+1])/2);
    center(c,i+1,LOAD,427,cy,20,label);
    center(c,d.eccentric?.[i],427,M,cy,25);
    field('eccentric','Köşe testi · '+(i+1)+'. gösterge',d.eccentric?.[i],427,y,M,cornerY[i+1],{index:i,inputType:'decimal'});
  });
  drawPositionDiagrams(c,extra);
  c.restore();
}
export function drawScaleNotesContinuation(c,d,rec,lines,index,W,H,emit){
  c.save();c.scale(W/PAGE_W,H/PAGE_H);
  c.strokeStyle='#161616';c.lineWidth=2;
  c.strokeRect(X,60,R-X,1450);
  center(c,'TERAZİ KALİBRASYON FORMU',X,R,92,27,label);
  stroke(c,X,125,R,125);
  write(c,'Varlık No: '+value(d.asset),X+16,151,22,{bold:true,width:R-X-32});
  write(c,'Kalibrasyon Tarihi: '+dt(d.date||rec.date),X+16,183,22,{width:R-X-32});
  stroke(c,X,213,R,213);
  center(c,'YAPILAN İŞ / AÇIKLAMA (DEVAM '+index+')',X,R,244,22,label);
  lines.forEach((s,i)=>write(c,s,X+20,282+i*24,20,{width:R-X-40}));
  if(emit){
    const sx=W/PAGE_W,sy=H/PAGE_H;
    emit(devicePreviewField(d,'asset','Varlık no',value(d.asset),(X+16)*sx,133*sy,(R-X-32)*sx,31*sy));
    emit(devicePreviewField(d,'date','Kalibrasyon tarihi',value(d.date||rec.date),(X+16)*sx,166*sy,(R-X-32)*sx,38*sy,{inputType:'date',inherited:true}));
    emit(devicePreviewField(d,'notes','Yapılan iş / açıklama (tüm metin)',value(d.notes),X*sx,263*sy,(R-X)*sx,(Math.max(311,282+lines.length*24)-263)*sy,{inputType:'textarea'}));
  }
  c.restore();
}
