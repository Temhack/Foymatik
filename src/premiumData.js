import {parseMeasurement, deviation} from './certificateData.js';
import {REQUIRED_ROWS,isEmptyDevice} from './deviceHelpers.js';
import {parseGrid} from './measurementTable.js';

export const foldSearch=value=>String(value??'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().replace(/ı/g,'i').trim();
const assetKey=v=>foldSearch(v).replace(/\s+/g,'');
const nonempty=v=>String(v??'').trim()!=='';
const sameMeasurement=(a,b)=>{const x=parseMeasurement(a),y=parseMeasurement(b);return x&&y?x.n===y.n:String(a).trim()===String(b).trim()};
export const recentTime=r=>Math.max(Number(r.lastOpened)||0,Number(r.modified)||0);
export function queryRecords(records,{query='',type='',sort='recent',from='',to=''}={}){
  const terms=foldSearch(query).split(/\s+/).filter(Boolean);
  return records.filter(r=>{
    if(type&&r.type!==type)return false;
    const dates=[r.date,...r.devices.map(d=>d.date)].filter(Boolean);
    if((from||to)&&!dates.some(d=>(!from||d>=from)&&(!to||d<=to)))return false;
    const text=foldSearch([r.title,r.customer,r.operator,r.reference,r.notes,r.date,...r.devices.flatMap(d=>[d.asset,d.reference,d.operator,d.date,d.notes,d.serial,d.brand,d.location])].join(' '));
    return terms.every(q=>text.includes(q)||r.devices.some(d=>assetKey(d.asset).includes(assetKey(q))));
  }).sort((a,b)=>sort==='name'?a.title.localeCompare(b.title,'tr'):sort==='date'?String(b.date||'').localeCompare(String(a.date||'')):sort==='oldest'?recentTime(a)-recentTime(b):recentTime(b)-recentTime(a));
}
export function matchingDevice(r,query){
  const q=assetKey(query);return q?r.devices.findIndex(d=>nonempty(d.asset)&&assetKey(d.asset).includes(q)):-1;
}
export function liveDeviation(reference,reading,tolerance=''){
  if(!nonempty(reference)||!nonempty(reading))return {text:'—',status:'empty'};
  const ref=parseMeasurement(reference),test=parseMeasurement(reading);
  if(!ref||!test)return {text:'Geçersiz sayı',status:'invalid'};
  const text=deviation(reference,reading);
  if(!text)return {text:'Geçersiz sayı',status:'invalid'};
  const limit=parseMeasurement(tolerance);
  const value=parseMeasurement(text);
  if(!limit||limit.n<0||!value)return {text,status:'neutral'};
  return {text,status:Math.abs(value.n)>limit.n?'over':'within'};
}
export function deviceDeviations(device,type,tolerance=''){
  if(type==='scale')return device.measurements.flatMap((r,i)=>[liveDeviation(device.loads?.[i],r.reading,tolerance),liveDeviation(device.loads?.[i],device.adjusted?.[i],tolerance)]);
  return device.measurements.map(r=>liveDeviation(r.ref,r.reading,tolerance));
}
export function recordStats(records){
  let devices=0,measured=0;
  for(const r of records)for(const d of r.devices){devices++;const rows=d.measurements.slice(0,REQUIRED_ROWS[r.type]);if(nonempty(d.asset)&&rows.length===REQUIRED_ROWS[r.type]&&rows.every((m,i)=>!!parseMeasurement(r.type==='scale'?d.loads?.[i]:m.ref)&&!!parseMeasurement(m.reading)))measured++;}
  return {devices,measured};
}

// Explicit modes: mixed pairs vs readings-only with user-supplied common references.
export function planBulk(text,record,{mode='pairs',references=[],existing='skip'}={}){
  const count=REQUIRED_ROWS[record.type];
  if(record.type==='scale'||!count)return {rows:[],error:'Terazi için tablo görünümünü kullan.'};
  if(String(text).length>150000)return {rows:[],error:'Girdi çok uzun. En fazla 200 cihazı tek seferde aktar.'};
  const lines=String(text).replace(/^\uFEFF/,'').split(/\r?\n/).map((raw,i)=>({raw,line:i+1})).filter(x=>x.raw.trim());
  if(!lines.length)return {rows:[],error:''};
  if(lines.length>201)return {rows:[],error:'Tek seferde en fazla 200 cihaz aktarabilirsin.'};
  const rows=[],seen=new Set();
  const saved=new Map();
  record.devices.forEach((d,i)=>{const key=assetKey(d.asset);if(key)saved.set(key,saved.has(key)?-2:i)});
  let common=Array.from({length:count},(_,i)=>String(references[i]??'').trim());
  if(mode==='readings'&&(common.some(v=>v&&!parseMeasurement(v))))return {rows:[],error:'Ortak referans alanlarına geçerli sayı yaz.'};
  for(const {raw,line} of lines){
    let cells;
    try {
      if(raw.includes('\t'))cells=parseGrid(raw)[0].map(v=>v.trim());
      else if(raw.includes(';'))cells=parseGrid(raw.replace(/;/g,'\t'))[0].map(v=>v.trim());
      else cells=raw.trim().split(/\s+/);
    }catch(e){rows.push({line,asset:'',status:'error',reason:e.message});continue;}
    const first=String(cells[0]||'').trim();
    if(!rows.length&&line===lines[0].line&&/^(varlik no\.?|varlik numarasi|cihaz kodu|cihaz adi|asset|device|cihaz)$/.test(foldSearch(first)))continue;
    const asset=first.toUpperCase(),key=assetKey(asset),values=cells.slice(1);
    while(values.length&&values.at(-1)==='')values.pop();
    const entry={line,asset,status:'new',reason:'',measurements:[]};
    if(!asset||asset.length>160)Object.assign(entry,{status:'error',reason:'Cihaz kodu eksik veya geçersiz.'});
    else if(seen.has(key))Object.assign(entry,{status:'error',reason:'Girdide yinelenen cihaz kodu.'});
    else if(values.length>count*(mode==='readings'?1:2))Object.assign(entry,{status:'error',reason:'Bu föy türü için fazla ölçüm değeri.'});
    else if(values.some(v=>v&&!parseMeasurement(v)))Object.assign(entry,{status:'error',reason:'Sayı olarak okunamayan ölçüm.'});
    else{
      seen.add(key);
      entry.measurements=Array.from({length:count},(_,i)=>mode==='readings'?{ref:common[i],reading:values[i]??''}:{ref:values[i*2]??'',reading:values[i*2+1]??''});
      if(saved.has(key)){
        const index=saved.get(key);entry.index=index;
        if(existing==='fill'&&index>=0){
          const d=record.devices[index];
          const conflict=entry.measurements.some((r,i)=>['ref','reading'].some(k=>nonempty(r[k])&&nonempty(d.measurements[i]?.[k])&&!sameMeasurement(r[k],d.measurements[i][k])));
          const fills=entry.measurements.some((r,i)=>['ref','reading'].some(k=>nonempty(r[k])&&!nonempty(d.measurements[i]?.[k])));
          if(fills&&conflict){entry.status='error';entry.reason='Mevcut ölçümle farklı değer var. Yanlış referans/gösterge eşleşmesini önlemek için satırı kontrol et.';}
          else{entry.status=fills?'fill':'skip';entry.reason=fills?'Sadece boş alanlar doldurulacak.':'Doldurulacak boş alan yok.';}
        }else{entry.status='skip';entry.reason=index<0?'Föyde birden fazla aynı kod var.':'Cihaz zaten kayıtlı.';}
      }
    }
    rows.push(entry);
  }
  if(rows.length>200)return {rows:[],error:'Tek seferde en fazla 200 cihaz aktarabilirsin.'};
  return {rows,error:''};
}
export function applyBulkPlan(record,plan,createDevice){
  if(plan.error||plan.rows.some(r=>r.status==='error'))throw Error('Önce hatalı satırları düzelt.');
  const actionable=plan.rows.filter(r=>r.status==='new'||r.status==='fill');
  if(!actionable.length)throw Error('Aktarılacak yeni değer veya cihaz yok.');
  const reusable=record.devices.length===1&&isEmptyDevice(record.devices[0]);
  const devices=reusable?[]:[...record.devices];
  let first=-1;
  for(const row of actionable){
    if(row.status==='new'){
      if(first<0)first=devices.length;
      const d=reusable&&!devices.length?record.devices[0]:createDevice(record.type);
      devices.push({...d,asset:row.asset,measurements:row.measurements});
    }else{
      if(first<0)first=row.index;
      const d=devices[row.index];
      devices[row.index]={...d,measurements:d.measurements.map((m,i)=>({...m,...Object.fromEntries(['ref','reading'].filter(k=>!nonempty(m[k])&&nonempty(row.measurements[i]?.[k])).map(k=>[k,row.measurements[i][k]]))}))};
    }
  }
  return {devices,first};
}

export const BACKUP_FORMAT='foymatik-backup';
export function makeBackup(records){return JSON.stringify({format:BACKUP_FORMAT,version:1,exportedAt:new Date().toISOString(),records},null,2)}
const object=v=>v!==null&&typeof v==='object'&&!Array.isArray(v);
const isText=v=>v===undefined||typeof v==='string';
const textFields=['title','date','operator','operatorLabel','reference','customer','notes','tolerance'];
const deviceText=['asset','reference','operator','date','brand','serial','location','range','resolution','notes','repeatLoad','eccentricLoad'];
const safeId=v=>typeof v==='string'&&v.length>0&&v.length<=180&&!['__proto__','constructor','prototype'].includes(v);
export function readBackup(raw){
  if(typeof raw!=='string'||raw.length>10_000_000)throw Error('Yedek dosyası çok büyük.');
  let input;try{input=JSON.parse(raw,(key,value)=>{if(['__proto__','constructor','prototype'].includes(key))throw Error('Geçersiz alan');return value})}catch{throw Error('Yedek geçerli bir JSON dosyası değil.')}
  const source=Array.isArray(input)?input:input?.format===BACKUP_FORMAT&&input?.version===1?input.records:null;
  if(!Array.isArray(source)||source.length>5000)throw Error('Bu Föymatik yedek biçimi desteklenmiyor.');
  const ids=new Set();
  return source.map((r,i)=>{
    const fail=()=>{throw Error('Yedekte '+(i+1)+'. föyün yapısı geçersiz. Hiçbir kayıt değiştirilmedi.')};
    if(!object(r)||!safeId(r.id)||ids.has(r.id)||!Object.hasOwn(REQUIRED_ROWS,r.type)||!nonempty(r.title)||!textFields.every(k=>isText(r[k]))||!Array.isArray(r.devices)||!r.devices.length||r.devices.length>10000||!Number.isFinite(r.modified)||r.lastOpened!==undefined&&!Number.isFinite(r.lastOpened))fail();
    ids.add(r.id);
    const deviceIds=new Set();
    const devices=r.devices.map(d=>{
      if(!object(d)||!safeId(d.id)||deviceIds.has(d.id)||!deviceText.every(k=>isText(d[k]))||!Array.isArray(d.measurements)||d.measurements.length>20||d.measurements.some(m=>!object(m)||!isText(m.ref)||!isText(m.reading)))fail();
      deviceIds.add(d.id);
      const arrays={};
      for(const key of ['adjusted','repeat','eccentric','loads']){
        if(d[key]!==undefined&&(!Array.isArray(d[key])||d[key].length>20||d[key].some(v=>typeof v!=='string')))fail();
        arrays[key]=Array.from({length:Math.max(5,d[key]?.length||0)},(_,j)=>d[key]?.[j]??'');
      }
      if(d._scaleManual!==undefined&&(!object(d._scaleManual)||['repeatLoad','eccentricLoad'].some(k=>d._scaleManual[k]!==undefined&&typeof d._scaleManual[k]!=='boolean')||d._scaleManual.loads!==undefined&&(!Array.isArray(d._scaleManual.loads)||d._scaleManual.loads.some(x=>typeof x!=='boolean'))))fail();
      if(d._scaleAutoProfile!==undefined&&(!object(d._scaleAutoProfile)||!Array.isArray(d._scaleAutoProfile.loads)||d._scaleAutoProfile.loads.some(v=>typeof v!=='string')||!['min','repeat','corner','resolution'].every(k=>isText(d._scaleAutoProfile[k]))))fail();
      return {...d,...arrays,asset:String(d.asset||'').toUpperCase(),measurements:Array.from({length:Math.max(REQUIRED_ROWS[r.type],d.measurements.length)},(_,j)=>({ref:d.measurements[j]?.ref??'',reading:d.measurements[j]?.reading??''}))};
    });
    if(r.boxSizes!==undefined&&(!object(r.boxSizes)||Object.values(r.boxSizes).some(v=>!object(v)||['w','h'].some(k=>v[k]!==undefined&&(!Number.isFinite(v[k])||v[k]<=0||v[k]>5000)))))fail();
    return {...r,devices};
  });
}
export function mergeBackup(current,incoming,mode='skip',makeId){
  const seen=new Set(current.map(r=>r.id)),next=[...current];let added=0,skipped=0;
  for(const r of incoming){
    if(seen.has(r.id)){
      if(mode!=='copy'){skipped++;continue;}
      const original=r;const id=makeId();const mapping=new Map(r.devices.map(d=>[d.id,makeId()]));
      next.push({...original,id,title:r.title+' (yedek)',devices:r.devices.map(d=>({...d,id:mapping.get(d.id)})),...(r.boxSizes?{boxSizes:Object.fromEntries(Object.entries(r.boxSizes).filter(([k])=>mapping.has(k)).map(([k,v])=>[mapping.get(k),v]))}:{})});seen.add(id);
    }else{next.push(r);seen.add(r.id);}
    added++;
  }
  return {records:next,added,skipped};
}
