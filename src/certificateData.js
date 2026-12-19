import {locationFor,resolveCertificateLocation,normalizedAsset} from './certificateLocations.js';
import {templateFor,gramField,matchAoePackage,suggestAoe} from './certificateAoe.js';
export {locationFor};
// Doğrulama belgeleri yalnızca föyde gerçekten kaydedilmiş ölçümleri kullanır.
export const FIRMS=['Kerman','Metroloji'];
export const PROCEDURES=['Doğrulama'];
export const CATEGORIES={two:['MT','AOE'],three:['MT','AOE'],laser:['MT','DT','AOE'],scale:[]};
export const supportsCertificate=record=>!!CATEGORIES[record?.type]?.length;
export const str=value=>value==null?'':String(value);
const has=value=>str(value).trim()!=='';
const valueOr=(value,common)=>has(value)?str(value):str(common);
export const validDevices=record=>(record?.devices||[]).filter(d=>has(d.asset));
export const dateText=value=>/^\d{4}-\d{2}-\d{2}$/.test(str(value))?str(value).split('-').reverse().join('.'):str(value);
export function categoryFor(record,device){
  if(!supportsCertificate(record))return '';
  if(normalizedAsset(device?.asset).includes('AOE'))return 'AOE';
  // Hazır referans değeri tek başına lazer ölçümü değildir.
  return record.type==='laser'&&(device.measurements||[]).slice(2,4).some(r=>has(r?.reading))?'DT':'MT';
}
export function parseMeasurement(value){
  const raw=str(value).trim();
  if(!/^[-+]?(?:\d+(?:[.,]\d+)?|[.,]\d+)$/.test(raw))return null;
  const normalized=raw.replace(',','.');
  const n=Number(normalized);
  return Number.isFinite(n)?{n,decimals:(normalized.split('.')[1]||'').length}:null;
}
export function deviation(reference,reading){
  const r=parseMeasurement(reference),v=parseMeasurement(reading);
  if(!r||!v)return '';
  const places=Math.min(12,Math.max(r.decimals,v.decimals));
  const diff=Number((v.n-r.n).toFixed(places));
  return Number.isFinite(diff)?diff.toFixed(places).replace('.',','):'';
}
export function toleranceText(value){
  if(!has(value))return '';
  const raw=str(value).trim().replace(/^±\s*/,'');
  const parsed=parseMeasurement(raw);
  return parsed&&parsed.n>=0?'±'+raw.replace(/^\+/,'').replace('.',','):null;
}
// Kırmızı hücre ve TD dosya adı aynı sayısal sınır kontrolünü kullanır.
export function isDeviationOutOfTolerance(value,tolerance){
  const delta=parseMeasurement(value);
  const limit=parseMeasurement(str(tolerance).trim().replace(/^±\s*/,''));
  return !!(delta&&limit&&limit.n>=0&&Math.abs(delta.n)>limit.n);
}
export function certificateHasTD(cert){
  return (cert.sections||[]).some(section=>section.rows.some(row=>isDeviationOutOfTolerance(row[3],row[4])));
}
const display=v=>has(v)?str(v):'—';
const decimalDisplay=v=>parseMeasurement(v)?str(v).replace('.',','):display(v);
export function environmentFor(values={}){
  const result=[];
  for(const [label,unit,prefix] of [['Sıcaklık','°C','temp'],['Nem','% RH','humidity']]){
    const a=parseMeasurement(values[prefix+'Start']),b=parseMeasurement(values[prefix+'End']);
    const u=parseMeasurement(values[prefix+'Uncertainty']);
    const validNumber=n=>n&&(prefix!=='humidity'||n.n>=0&&n.n<=100);
    const valid=!!(validNumber(a)&&validNumber(b)&&(!has(values[prefix+'Uncertainty'])||u&&u.n>=0));
    result.push({label,unit,start:validNumber(a)?decimalDisplay(values[prefix+'Start']):'',end:validNumber(b)?decimalDisplay(values[prefix+'End']):'',average:valid?((a.n+b.n)/2).toFixed(1).replace('.',','):'',uncertainty:u&&u.n>=0?decimalDisplay(values[prefix+'Uncertainty']):'',valid});
  }
  return result;
}
function modelFromBrand(brand){return str(brand).match(/\b\d{2}\.\d{4}\b/)?.[0]||'';}
export function certificateFor(record,device,options){
  if(!record||!device||!has(device.asset))throw Error('Varlık numarası eksik.');
  const category=categoryFor(record,device);
  if(!category||!FIRMS.includes(options.firm)||(options.procedureType&&!PROCEDURES.includes(options.procedureType)))throw Error('Yalnızca MT, DT ve AOE doğrulama sertifikaları hazırlanabilir.');
  const rows=device.measurements||[],dual=category==='DT',aoe=category==='AOE',unit=aoe?'g':'°C';
  const indices=aoe?[0,1]:dual?[0,1,2,3]:record.type==='three'?[0,1,2]:[0,1];
  let missing=0,invalid=0,measured=0,toleranceMissing=0,invalidTolerance=0;
  const defaults=options.defaults||{}, batch=options.batch||{}, group=options.groups?.[category]||{}, local=options.deviceOverride||{};
  const tpl=templateFor(options.firm,category,defaults);
  const choose=(key,...fallback)=>Object.hasOwn(local,key)?str(local[key]).trim():Object.hasOwn(group,key)?str(group[key]).trim():[...fallback,tpl[key]].find(has)||'';
  const allowAuto=key=>!Object.hasOwn(local,key)&&!Object.hasOwn(group,key);
  const explicitRange=choose('range',device.range),explicitResolution=choose('resolution',device.resolution);
  const suggested=aoe?suggestAoe(device,options.firm,{range:explicitRange,resolution:explicitResolution}):null;
  const aoeExtra=aoe&&rows.slice(2).some(r=>has(r?.reading));
  if(aoeExtra)invalid++;
  const toleranceAt=i=>aoe?toleranceText(choose('tolerance'+(i+1),suggested?.['tolerance'+(i+1)])):toleranceText(options.tolerance??'2');
  const results=indices.map(i=>{
    const {ref,reading}=rows[i]||{};
    if(!has(ref)||!has(reading))missing++;
    if((has(ref)&&!parseMeasurement(ref))||(has(reading)&&!parseMeasurement(reading)))invalid++;
    if(parseMeasurement(ref)&&parseMeasurement(reading))measured++;
    const tol=toleranceAt(i);
    if(tol===null){invalid++;invalidTolerance++;}
    if(!tol)toleranceMissing++;
    return [aoe?(has(ref)?decimalDisplay(ref)+' g Ölçümü':'Ölçüm '+(i+1)):dual&&i>=2?'Infrared (lazer) ölçümü':'Saplama prob ölçümü',decimalDisplay(ref),decimalDisplay(reading),display(deviation(ref,reading)),display(tol)];
  });
  // Kullanıcının föy verileri mevcutsa şablon değerini ezebilir; boş olanlar onaylanabilir örnekten gelir.
  const manufacturer=choose('manufacturer',device.brand&&!modelFromBrand(device.brand)?device.brand:device.brand?.split(/\s+/)[0],suggested?.manufacturer);
  const model=choose('model',modelFromBrand(device.brand),suggested?.model);
  const range=aoe?gramField(explicitRange||((allowAuto('range')&&suggested)?suggested.range:'')):explicitRange;
  const resolution=aoe?gramField(explicitResolution||((allowAuto('resolution')&&suggested)?suggested.resolution:'')):explicitResolution;
  const aoePackage=aoe?matchAoePackage(rows,{range,resolution}):null;
  const customer=valueOr(batch.customer,valueOr(record.customer,defaults.customer));
  const place=resolveCertificateLocation(device,options);
  const reference=choose('reference',device.reference,record.reference,tpl.reference,suggested?.reference);
  const procedure=choose('procedure'),method=choose('method');
  const date=valueOr(device.date,record.date);
  const environment=environmentFor(options.environment);
  // Konum ortak olmak zorunda değil. Eşleşmeyen konum PDF'de boş kalabilir.
  // Gerçek ölçümler ve diğer teknik bilgiler için mevcut imza kontrolü korunur.
  const metadataMissing=[
    ['Cihazın sahibi / adresi',customer],['İmalatçı',manufacturer],['Model',model],
    ['Ölçüm aralığı',range],['Çözünürlük',resolution],['Referans cihaz',reference],
    ['Prosedür',procedure],['Doğrulama metodu',method]
  ].filter(([,v])=>!has(v)).map(([label])=>label);
  if(!environment.every(e=>e.valid&&has(e.uncertainty)))metadataMissing.push('Çevre şartları');
  const fields=[
   ['Varlık no',device.asset],['Cihaz grubu',category],['Cihaz',aoe?'Terazi':'Göstergeli Sıcaklık Ölçer'],
   ['Müşteri / birim',customer],['Ölçüm tarihi',dateText(date)],['Ölçümü yapan',valueOr(device.operator,record.operator)],
   ['Referans',reference],['Marka',manufacturer],['Model',model],['Seri no',''],['Kullanım yeri',place],
   ['Çalışma aralığı',range],['Çözünürlük',resolution],
  ].map(([label,value])=>[label,label==='Seri no'||label==='Kullanım yeri'?str(value):display(value)]);
  return {
   asset:str(device.asset).trim(),firm:options.firm,category,procedure:'Doğrulama',unit,
   source:str(record.title),fields,sections:[{title:aoe?'Terazi göstergesi':'Termometre göstergesi',headers:['Ölçüm bölgesi',...['Referans','Gösterge','Sapma','Tolerans'].map(v=>v+' ('+unit+')')],rows:results}],
   missing,invalid,measured,toleranceMissing,invalidTolerance,aoeExtra,aoePackage,aoeSuggestion:suggested,method,procedureText:procedure,environment,deviceType:choose('deviceType'),
   emissivity:dual?choose('emissivity'):'',distance:dual?choose('distance'):'',receiptDate:dateText(batch.receiptDate||(options.firm==='Kerman'?date:'')),metadataComplete:metadataMissing.length===0,metadataMissing,locationMissing:!has(place),
   notes:[...(has(record.notes)?[['Genel not',str(record.notes)]]:[]),...(has(device.notes)?[['Cihaz açıklaması',str(device.notes)]]:[])],
  };
}
// Tekli PDF ve ZIP içindeki belgeler cihaz koduyla, sınır aşımında -TD ile adlandırılır.
const safeAsset=cert=>cert.asset.replace(/[^\p{L}\p{N}._-]+/gu,'-').replace(/^\.+/,'').slice(0,80)||'cihaz';
export const certificateFilename=cert=>safeAsset(cert)+(certificateHasTD(cert)?'-TD':'')+'.pdf';
export function certificateZipFilenames(certs){
 const names=certs.map(certificateFilename),seen=new Set(),seenAssets=new Set();
 for(let i=0;i<names.length;i++){
  const name=names[i],key=name.toLowerCase(),asset=safeAsset(certs[i]).toLowerCase();
  if(seen.has(key)||seenAssets.has(asset))throw Error('Aynı PDF adı birden fazla cihazda oluşuyor: '+name+'. Her cihaz kodu benzersiz olmalıdır.');
  seen.add(key);seenAssets.add(asset);
 }
 return names;
}
