import {REQUIRED_ROWS, updateScaleProfile} from './deviceHelpers.js';
import {parseMeasurement} from './certificateData.js';

const field=(key,label,numeric=false)=>({id:key,key,label,numeric});
const indexed=(key,index,label,part)=>({id:[key,index,part].filter(x=>x!==undefined).join('-'),key,index,part,label,numeric:true});

export function measurementColumns(type){
  const cols=[field('asset','Varlık no')];
  if(type==='scale'){
    cols.push(field('range','Çalışma aralığı'),field('resolution','Çözünürlük'));
    for(const [i,label] of ['Min','%25','%50','%75','%100'].entries()){
      cols.push(indexed('loads',i,label+' · Yük (g)'),indexed('measurements',i,label+' · Gösterge (g)','reading'),indexed('adjusted',i,label+' · Ayar sonrası (g)'));
    }
    cols.push(field('repeatLoad','Tekrar · Yük (g)',true));
    for(let i=0;i<5;i++)cols.push(indexed('repeat',i,'Tekrar '+(i+1)+' (g)'));
    cols.push(field('eccentricLoad','Köşe · Yük (g)',true));
    for(let i=0;i<5;i++)cols.push(indexed('eccentric',i,'Köşe '+(i+1)+' (g)'));
  }else{
    for(let i=0;i<(REQUIRED_ROWS[type]||2);i++){
      const title=type==='laser'?(i<2?'Normal '+(i+1):'Lazer '+(i-1)):(i+1)+'. ölçüm';
      const unit=type==='laser'?' (°C)':'';
      cols.push(indexed('measurements',i,title+' · Ref.'+unit,'ref'),indexed('measurements',i,title+' · Gösterge'+unit,'reading'));
    }
  }
  return cols;
}

export function cellValue(device,column){
  const {key,index,part}=column;
  return String((index===undefined?device?.[key]:part?device?.[key]?.[index]?.[part]:device?.[key]?.[index])??'');
}

export function writeCell(device,column,value,type){
  const {key,index,part}=column;
  let v=String(value??'');
  if(key==='asset')v=v.toUpperCase();
  if(cellValue(device,column)===v)return device;
  if(type==='scale'&&(key==='range'||key==='resolution')){
    return {...device,[key]:v,...(updateScaleProfile(device,key==='range'?v:device.range,key==='resolution'?v:device.resolution)||{})};
  }
  if(index===undefined){
    const manual=type==='scale'&&['repeatLoad','eccentricLoad'].includes(key)?{_scaleManual:{...device._scaleManual,[key]:true}}:{};
    return {...device,[key]:v,...manual};
  }
  const arr=[...(device[key]||[])];
  arr[index]=part?{...arr[index],[part]:v}:v;
  const manual=type==='scale'&&key==='loads'?{_scaleManual:{...device._scaleManual,loads:Array.from({length:5},(_,i)=>i===index||!!device._scaleManual?.loads?.[i])}}:{};
  return {...device,[key]:arr,...manual};
}

// Excel TSV: preserve empty cells, decimal commas, and quoted cell content.
export function parseGrid(text){
  const src=String(text).replace(/\r\n/g,'\n').replace(/\r/g,'\n');
  const rows=[];let row=[],value='',quoted=false;
  for(let i=0;i<src.length;i++){
    const c=src[i];
    if(c==='"'&&(quoted||value==='')){
      if(quoted&&src[i+1]==='"'){value+='"';i++;}
      else quoted=!quoted;
    }else if(!quoted&&(c==='\t'||c==='\n')){
      row.push(value);value='';
      if(c==='\n'){rows.push(row);row=[];}
    }else value+=c;
  }
  if(quoted)throw Error('Yapıştırılan hücrede kapanmamış tırnak var.');
  if(row.length||value||!src.endsWith('\n'))rows.push([...row,value]);
  return rows;
}
export const validCell=(col,v)=>!col.numeric||!String(v??'').trim()||!!parseMeasurement(v);

export function pasteGrid({devices,columns,grid,row,col,type,createDevice}){
  if(!grid.length||grid.length>200||row<0||col<0)throw Error('Tek seferde en fazla 200 satır yapıştırabilirsin.');
  if(grid.some(r=>r.length+col>columns.length))throw Error('Yapıştırılan sütunlar tablonun dışına taşıyor.');
  if(row+grid.length>devices.length&&col!==0)throw Error('Önce cihaz ekle veya varlık numarası sütunundan başlayarak yapıştır.');
  grid.forEach((r,i)=>r.forEach((v,j)=>{
    if(!validCell(columns[col+j],v)||/[\n\r\t]/.test(v))throw Error((row+i+1)+'. cihaz, '+columns[col+j].label+': geçersiz değer.');
  }));
  const next=[...devices];
  while(next.length<row+grid.length)next.push(createDevice(type));
  grid.forEach((r,i)=>r.forEach((v,j)=>{
    next[row+i]=writeCell(next[row+i],columns[col+j],String(v).trim(),type);
  }));
  // Newly introduced duplicates in the pasted asset column are rejected atomically.
  if(col===0){
    const codes=new Map();
    next.forEach(d=>{const key=String(d.asset||'').trim().toLocaleLowerCase('tr-TR');if(key)codes.set(key,(codes.get(key)||0)+1);});
    for(let i=row;i<row+grid.length;i++){
      const key=String(next[i].asset||'').trim().toLocaleLowerCase('tr-TR');
      if(key&&codes.get(key)>1&&next[i].asset!==devices[i]?.asset)throw Error(next[i].asset+' birden fazla cihazda bulunuyor.');
    }
  }
  return next;
}
