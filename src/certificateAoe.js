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
