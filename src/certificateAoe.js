import {SCALE_PROFILES,capacityGrams} from './deviceHelpers.js';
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
