// Doğrulama belgeleri yalnızca föyde gerçekten kaydedilmiş ölçümleri kullanır.
export const FIRMS=['Kerman','Metroloji'];
export const PROCEDURES=['Doğrulama'];
export const CATEGORIES={two:['MT'],three:['MT'],laser:['MT','DT'],scale:[]};
export const supportsCertificate=record=>!!CATEGORIES[record?.type]?.length;
export const str=value=>value==null?'':String(value);
const has=value=>str(value).trim()!=='';
const valueOr=(value,common)=>has(value)?str(value):str(common);
export const validDevices=record=>(record?.devices||[]).filter(d=>has(d.asset));
export const dateText=value=>/^\d{4}-\d{2}-\d{2}$/.test(str(value))?str(value).split('-').reverse().join('.'):str(value);
export function categoryFor(record,device){
  if(!supportsCertificate(record))return '';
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
export function locationFor(asset,locations={}){
  const code=str(asset).toUpperCase().trim();
  return locations[code]||locations[code.split('-')[0]]||'';
}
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
  if(!category||!FIRMS.includes(options.firm)||(options.procedureType&&!PROCEDURES.includes(options.procedureType)))throw Error('Yalnızca MT ve DT doğrulama sertifikaları hazırlanabilir.');
  const rows=device.measurements||[],dual=category==='DT';
  const indices=dual?[0,1,2,3]:record.type==='three'?[0,1,2]:[0,1];
  let missing=0,invalid=0,measured=0,toleranceMissing=0;
  const tol=toleranceText(options.tolerance??'2');
  const results=indices.map(i=>{
    const {ref,reading}=rows[i]||{};
    if(!has(ref)||!has(reading))missing++;
    if((has(ref)&&!parseMeasurement(ref))||(has(reading)&&!parseMeasurement(reading)))invalid++;
    if(parseMeasurement(ref)&&parseMeasurement(reading))measured++;
    if(tol===null)invalid++;
    if(!tol)toleranceMissing++;
    return [dual&&i>=2?'Infrared (lazer) ölçümü':'Saplama prob ölçümü',decimalDisplay(ref),decimalDisplay(reading),display(deviation(ref,reading)),display(tol)];
  });
  const defaults=options.defaults||{}, batch=options.batch||{}, group=options.groups?.[category]||{}, local=options.deviceOverride||{};
  const tpl=defaults.templates?.[options.firm+'-'+category]||{};
  const choose=(key,...fallback)=>[local[key],group[key],...fallback,tpl[key]].find(has)||'';
  // Kullanıcının föy verileri mevcutsa şablon değerini ezebilir; boş olanlar onaylanabilir örnekten gelir.
  const manufacturer=choose('manufacturer',device.brand&&!modelFromBrand(device.brand)?device.brand:device.brand?.split(/\s+/)[0]);
  const model=choose('model',modelFromBrand(device.brand));
  const range=choose('range',device.range),resolution=choose('resolution',device.resolution);
  const customer=valueOr(batch.customer,valueOr(record.customer,defaults.customer));
  const place=valueOr(local.location,valueOr(batch.location,valueOr(device.location,locationFor(device.asset,defaults.locations))));
  const reference=choose('reference',device.reference,record.reference);
  const procedure=choose('procedure'),method=choose('method');
  const date=valueOr(device.date,record.date);
  const environment=environmentFor(options.environment);
  const fields=[
   ['Varlık no',device.asset],['Cihaz grubu',category],['Cihaz','Göstergeli Sıcaklık Ölçer'],
   ['Müşteri / birim',customer],['Ölçüm tarihi',dateText(date)],['Ölçümü yapan',valueOr(device.operator,record.operator)],
   ['Referans',reference],['Marka',manufacturer],['Model',model],['Seri no',''],['Kullanım yeri',place],
   ['Çalışma aralığı',range],['Çözünürlük',resolution],
  ].map(([label,value])=>[label,label==='Seri no'?'':display(value)]);
  return {
   asset:str(device.asset).trim(),firm:options.firm,category,procedure:'Doğrulama',unit:'°C',
   source:str(record.title),fields,sections:[{title:'Termometre göstergesi',headers:['Ölçüm bölgesi','Referans (°C)','Gösterge (°C)','Sapma (°C)','Tolerans (°C)'],rows:results}],
   missing,invalid,measured,toleranceMissing,method,procedureText:procedure,environment,deviceType:choose('deviceType'),
   emissivity:dual?choose('emissivity'):'',distance:dual?choose('distance'):'',receiptDate:dateText(batch.receiptDate||(options.firm==='Kerman'?date:'')),metadataComplete:!!(customer&&place&&manufacturer&&model&&range&&resolution&&reference&&procedure&&method&&environment.every(e=>e.valid&&has(e.uncertainty))),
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
