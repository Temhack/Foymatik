import {SCALE_PROFILES,capacityGrams} from './deviceHelpers.js';
import {AOE_CATALOG,AOE_CALIBRATION_SPECS,AOE_REFERENCE_SETS,catalogDevice} from './aoeCatalog.js';
// AOE örneklerinin değişmeyen prosedür / metot metinleri. Gerçek kütle
// sertifikası numaraları ve ölçüm şartları örnekten kopyalanmaz.
const KERMAN={procedure:'Referans M1 sınıfı kütleler ile karşılaştırma yöntemine göre ölçümler yapılmıştır.',method:'T-16 Terazi Doğrulama Talimatı'};
const METRO={procedure:'M1 Sınıfı kütleler ile terazi kullanıldığı yerde karşılaştırma yöntemine göre doğrulaması yapılmıştır.',method:'DT.04 Doğrulama Talimatı'};
export function templateFor(firm,kind,defaults={}){
  const saved=defaults.templates?.[firm+'-'+kind]||{};
  if(kind!=='AOE')return saved;
  const base=firm==='Kerman'?KERMAN:METRO;
  return {...base,...Object.fromEntries(Object.entries(saved).filter(([,v])=>String(v??'').trim()))};
}
export const AOE_TOLERANCE_FIELDS=[['tolerance1','1. ölçüm toleransı (g)'],['tolerance2','2. ölçüm toleransı (g)']];
export function gramField(value){
  const s=String(value??'').trim();
  return s&&/^[-+\d.,/\s]+$/.test(s)?s+' g':s;
}


// Doğrulama için kapasite/çözünürlük önerisi; gerçek ölçüm ve tolerans
// alanları asla bu tablodan değiştirilmez.
const normalizedResolution=v=>String(v??'').toLowerCase().replace(/g|\s/g,'').replace(/,/g,'.');
const gramNumber=v=>{
  const raw=String(v??'').trim();
  if(!/^\+?(?:\d+(?:[.,]\d+)?|[.,]\d+)$/.test(raw))return null;
  const n=Number(raw.replace(',','.'));
  return Number.isFinite(n)&&n>0?n:null;
};
const packageCapacity=p=>p.capacity===220?'82/220':p.capacity===6000?'3000/6000':p.capacity===30000&&p.resolution.includes('/')?'15000/30000':String(p.capacity);
export const AOE_SCALE_PACKAGES=SCALE_PROFILES.map(p=>({
  id:p.capacity+':'+normalizedResolution(p.resolution),
  capacity:p.capacity,resolution:p.resolution,minimum:p.min,
  range:p.capacity+' g',
  label:packageCapacity(p)+' g · '+p.resolution+' · Min '+p.min+' g',
  points:[p.min,...p.loads.slice(1)].map(gramNumber).filter(n=>n!==null),
}));
// Additional equipment ranges explicitly documented by the verification examples.
const extraPackages=[...AOE_CATALOG,...AOE_CALIBRATION_SPECS].filter((e,i,all)=>all.findIndex(v=>v.capacity===e.capacity&&normalizedResolution(v.resolution)===normalizedResolution(e.resolution))===i)
  .filter(e=>!AOE_SCALE_PACKAGES.some(p=>p.capacity===e.capacity&&normalizedResolution(p.resolution)===normalizedResolution(e.resolution)))
  .map(e=>({id:e.capacity+':'+normalizedResolution(e.resolution),capacity:e.capacity,resolution:e.resolution,range:e.capacity+' g',label:e.capacity+' g · '+e.resolution+' · Belge örneği',points:e.points.map(([n])=>n)}));
export const AOE_AVAILABLE_PACKAGES=[...AOE_SCALE_PACKAGES,...extraPackages];
export const aoePackageIdFor=(range,resolution)=>range&&resolution?AOE_AVAILABLE_PACKAGES.find(p=>p.capacity===capacityGrams(gramField(range))&&normalizedResolution(p.resolution)===normalizedResolution(resolution))?.id||'':'';
export function matchAoePackage(measurements,{range='',resolution=''}={}){
  const points=[gramNumber(measurements?.[0]?.ref),gramNumber(measurements?.[1]?.ref)];
  const capacity=String(range).trim()?capacityGrams(gramField(range)):null;
  const wanted=normalizedResolution(resolution),rangeSet=String(range).trim()!=='';
  // Var olan açık kapasite/çözünürlük bilgisine ters bir profili seçme.
  const compatible=AOE_SCALE_PACKAGES.filter(p=>(!rangeSet||p.capacity===capacity)&&(!wanted||normalizedResolution(p.resolution)===wanted));
  const complete=points.every(n=>n!==null)&&points[0]!==points[1];
  const candidates=complete?compatible.filter(p=>points.every(n=>p.points.includes(n))):[];
  const partial=compatible.filter(p=>points.some(n=>n!==null&&p.points.includes(n))&&!candidates.includes(p));
  return {
    autoId:candidates.length===1?candidates[0].id:'',
    candidateIds:candidates.map(p=>p.id),partialIds:partial.map(p=>p.id),
    state:!complete?'incomplete':candidates.length===1?'matched':candidates.length>1?'ambiguous':'unmatched'
  };
}


// Use the old calibration table and documented validation pairs separately.
// Known device identity takes precedence over a speculative capacity based on test weights.
const unanimous=(list,key)=>{
  if(!list.length)return '';
  const values=list.map(e=>String(e[key]??'').trim());
  return values.every(v=>v&&v.toUpperCase()===values[0].toUpperCase())?values[0]:'';
};
const capacityOf=v=>capacityGrams(gramField(v));
const profileMatches=(entry,range,resolution)=>
  (!range||entry.capacity===capacityOf(range))&&(!resolution||normalizedResolution(entry.resolution)===normalizedResolution(resolution));
export function suggestAoe(device,firm,{range='',resolution=''}={}){
  const points=[0,1].map(i=>gramNumber(device.measurements?.[i]?.ref));
  const complete=points.every(n=>n!==null)&&points[0]!==points[1];
  const known=catalogDevice(device.asset);
  const compatible=entry=>profileMatches(entry,range,resolution)&&points.every(n=>n===null||n<=entry.capacity);
  const knownUsable=known&&compatible(known);
  const photo=matchAoePackage(device.measurements,{range,resolution});
  const photoProfile=AOE_SCALE_PACKAGES.find(p=>p.id===photo.autoId);
  const pairExamples=complete?AOE_CATALOG.filter(e=>compatible(e)&&points.every(n=>e.points.some(([p])=>p===n))):[];
  const pairProfiles=new Set(pairExamples.map(e=>e.capacity+':'+normalizedResolution(e.resolution)));
  const pairProfile=pairProfiles.size===1?pairExamples[0]:null;
  const selected=knownUsable?known:photoProfile||pairProfile;
  const resolvedRange=range||(selected?selected.capacity+' g':'');
  const resolvedResolution=resolution||(selected?.resolution||'');
  const hasProfile=!!(resolvedRange&&resolvedResolution);
  const examples=hasProfile?AOE_CATALOG.filter(e=>profileMatches(e,resolvedRange,resolvedResolution)):[]; 
  const sameKnown=knownUsable&&hasProfile&&profileMatches(known,resolvedRange,resolvedResolution);
  const sameText=(a,b)=>String(a??'').trim().toLocaleUpperCase('tr-TR')===String(b??'').trim().toLocaleUpperCase('tr-TR');
  // A different make/model may have a different accuracy class despite matching
  // capacity and resolution. For identified devices, use compatible examples.
  const identityMatches=e=>!sameKnown||
    ((!known.manufacturer||sameText(e.manufacturer,known.manufacturer))&&
     (!known.model||known.model==='-'||sameText(e.model,known.model)));
  const firmExamples=examples.filter(e=>e.firm===firm&&identityMatches(e));
  // Never reuse a tolerance from a different load or a different company.
  const toleranceFor=point=>{
    if(point===null)return '';
    const own=knownUsable&&known.firm===firm?known.points.find(([n])=>n===point):null;
    if(own)return own[1];
    const limits=new Set(firmExamples.flatMap(e=>e.points.filter(([n])=>n===point).map(([,t])=>t)));
    return limits.size===1?[...limits][0]:'';
  };
  const suggestedModel=sameKnown?known.model:unanimous(examples,'model');
  const suggestedManufacturer=sameKnown?known.manufacturer:unanimous(examples,'manufacturer');
  return {
    range:resolvedRange,resolution:resolvedResolution,
    manufacturer:suggestedManufacturer,model:suggestedModel,
    reference:AOE_REFERENCE_SETS[firm]||'',
    tolerance1:toleranceFor(points[0]),tolerance2:toleranceFor(points[1]),
    source:sameKnown?'device':photoProfile?'table':pairProfile?'certificate':hasProfile?'explicit':'unknown',
    asset:sameKnown?known.asset:'',
    conflict:!!(known&&!knownUsable),
    referenceSuggested:!!AOE_REFERENCE_SETS[firm]
  };
}
