// Föy tipine göre ölçüm satırlarını ve seri cihaz adlarını tek noktadan yönetir.
export const REQUIRED_ROWS = {two:2, three:3, laser:4, scale:5};

// Kullanıcının gönderdiği "Terazi Kalibrasyon Ölçüm Paketleri" tablosundaki değerler.
// Kapasiteler gram cinsindendir; aynı kapasitede birden fazla satır varsa çözünürlükle eşleştirilir.
export const SCALE_PROFILES = [
  {capacity:220,resolution:'0,00001/0,0001 g',min:'50',loads:['','100','150','200','220'],repeat:'200',corner:'100'},
  {capacity:600,resolution:'0,01 g',min:'2',loads:['','150','300','450','600'],repeat:'500',corner:'200'},
  {capacity:1000,resolution:'0,001 g',min:'0,02',loads:['','250','500','750','1000'],repeat:'500',corner:'500'},
  {capacity:2000,resolution:'0,01 g',min:'5',loads:['','500','1000','1500','2000'],repeat:'1000',corner:'650'},
  {capacity:4000,resolution:'0,01 g',min:'5',loads:['','1000','2000','3000','4000'],repeat:'2000',corner:'2000'},
  {capacity:5000,resolution:'0,5 g',min:'10',loads:['','1250','2500','3750','5000'],repeat:'2500',corner:'2000'},
  {capacity:5000,resolution:'1 g',min:'20',loads:['','1250','2500','3750','5000'],repeat:'2500',corner:'2000'},
  {capacity:6000,resolution:'1 g / 2 g',min:'20',loads:['','1500','3000','4500','6000'],repeat:'5000',corner:'2000'},
  {capacity:10000,resolution:'1 g',min:'20',loads:['','2500','5000','7500','10000'],repeat:'5000',corner:'5000'},
  {capacity:10000,resolution:'2 g',min:'40',loads:['','2500','5000','7500','10000'],repeat:'5000',corner:'5000'},
  {capacity:15000,resolution:'2 g',min:'40',loads:['','3750','7500','11250','15000'],repeat:'10000',corner:'5000'},
  {capacity:30000,resolution:'5 g',min:'100',loads:['','7500','15000','22500','30000'],repeat:'20000',corner:'10000'},
  {capacity:30000,resolution:'5 g / 10 g',min:'200',loads:['','7500','15000','22500','30000'],repeat:'20000',corner:'10000'},
  {capacity:35000,resolution:'0,1 g',min:'50',loads:['','5000','10000','15000','20000'],repeat:'20000',corner:'10000'},
  {capacity:50000,resolution:'10 g',min:'200',loads:['','12500','25000','37500','50000'],repeat:'25000',corner:'20000'},
  {capacity:150000,resolution:'50 g',min:'1000',loads:['','37500','75000','112500','150000'],repeat:'100000',corner:'50000'},
  {capacity:1000000,resolution:'200 g',min:'4000',loads:['','250000','500000','750000','1000000'],repeat:'500000',corner:'500000'},
];
const normResolution=s=>String(s??'').toLocaleLowerCase('tr-TR').replace(/\s+/g,'').replace(/,/g,'.');
export function scaleProfile(range,resolution=''){
  const capacity=capacityGrams(range);
  if(capacity===null)return null;
  const matches=SCALE_PROFILES.filter(p=>p.capacity===capacity);
  if(!matches.length)return null;
  const wanted=normResolution(resolution);
  const matched=wanted && matches.find(p=>{
    const normalized=normResolution(p.resolution);
    return normalized===wanted || normalized.split('/').some(part=>part===wanted);
  });
  return matched || matches[0];
}
function sameValue(a,b){return String(a??'').trim().replace(',','.')===String(b??'').trim().replace(',','.');}
export function updateScaleProfile(device,newRange,newResolution=device?.resolution||''){
  const old=device?._scaleAutoProfile || scaleProfile(device?.range,device?.resolution||'');
  const next=scaleProfile(newRange,newResolution);
  if(!next)return old?{_scaleAutoProfile:old}:null;
  const loads=Array.from({length:5},(_,i)=>{
    const current=String(device?.loads?.[i]??'');
    if(device?._scaleManual?.loads?.[i])return current;
    const oldValue=i===0?(old?.min??''):(old?.loads?.[i]??'');
    const nextValue=i===0?next.min:next.loads[i];
    return !current.trim() || (old && sameValue(current,oldValue)) ? nextValue : current;
  });
  const updateAuto=(key,current,oldValue,nextValue)=>device?._scaleManual?.[key] ? current : (!String(current??'').trim() || (old && sameValue(current,oldValue)) ? nextValue : current);
  return {
    loads,
    _scaleAutoProfile:next,
    repeatLoad:updateAuto('repeatLoad',device?.repeatLoad,old?.repeat,next.repeat),
    eccentricLoad:updateAuto('eccentricLoad',device?.eccentricLoad,old?.corner,next.corner)
  };
}

export function normalizeRecord(record){
  if (!record || !Array.isArray(record.devices)) return record;
  const expected = REQUIRED_ROWS[record.type] || 2;
  return {...record, devices: record.devices.map(device => {
    const measurements = Array.isArray(device.measurements) ? device.measurements : [];
    const filled = measurements.length >= expected ? measurements :
      [...measurements, ...Array.from({length:expected-measurements.length},()=>({ref:'',reading:''}))];
    if(record.type!=='scale')return {...device,measurements:filled};
    // Ölçüm alanlarını koru; boşaltılmış otomatik değerler açılışta yeniden doldurulmaz.
    return {...device,measurements:filled};
  })};
}

export function inferSeries(asset){
  const match = String(asset || '').match(/^(.*?)(\d+)$/);
  return match ? {prefix:match[1], start:match[2]} : {prefix:'IST-MT',start:'11'};
}

export function buildSeries({prefix,start,end,existingNames=[]}){
  const p = String(prefix ?? '').trim();
  const firstText = String(start ?? '').trim();
  const lastText = String(end ?? '').trim();
  if (!p) throw Error('Cihaz adı ön ekini gir. Örnek: ist-mt');
  if (!/^\d+$/.test(firstText) || !/^\d+$/.test(lastText)) throw Error('Başlangıç ve bitiş pozitif tam sayı olmalı.');
  const first = Number(firstText),last = Number(lastText);
  if (!Number.isSafeInteger(first) || !Number.isSafeInteger(last) || first<0 || last<first) throw Error('Bitiş numarası başlangıçtan küçük olamaz.');
  if (last-first+1 > 200) throw Error('Tek seferde en fazla 200 cihaz oluşturabilirsin.');
  const used = new Set(existingNames.map(x=>String(x).trim().toLowerCase()));
  const names = [];
  for(let i=first; i<=last; i++){
    const name = p+String(i).padStart(firstText.length,'0');
    const key = name.toLowerCase();
    if(!used.has(key)){ names.push(name);used.add(key); }
  }
  return names;
}

export function isEmptyDevice(device){
  if(!device) return false;
  const fields = ['asset','reference','operator','date','brand','serial','location','range','resolution','notes','repeatLoad','eccentricLoad'];
  return fields.every(k=>!String(device[k]||'').trim()) &&
    (device.measurements||[]).every(r=>!String(r.ref||'').trim()&&!String(r.reading||'').trim()) &&
    ['adjusted','repeat','eccentric','loads'].every(k=>(device[k]||[]).every(v=>!String(v||'').trim()));
}

// Terazinin en büyük kapasitesini al: "15 kg", "6/15 kg", "15.000 g".
// Birim yazılmamışsa sessizce kg varsaymayız: yanlış kalibrasyon yükü tehlikelidir.
export function capacityGrams(range){
  const input=String(range??'').trim().toLowerCase().replace(/\s+/g,'');
  const unit=(input.match(/(kg|kilogram|gr|gram|g|ton|tonne|t)$/)||[])[1];
  if(!unit)return null;
  const part=input.slice(0,-unit.length).split('/').at(-1);
  if(!part || !/^[0-9]+(?:[.,][0-9]+)*$/.test(part))return null;
  // Nokta binlik ayracı ise: 15.000; virgül ondalık ise: 15,5
  // 15.000 g = 15000 g; 15.000 kg = 15 kg kabul edilir.
  const numeric = ['g','gr','gram'].includes(unit) && /^\d{1,3}(?:\.\d{3})+$/.test(part)
    ? part.replace(/\./g,'')
    : part.replace(',', '.');
  if(!/^\d+(?:\.\d+)?$/.test(numeric))return null;
  const amount=Number(numeric);
  const factor={kg:1000,kilogram:1000,gr:1,gram:1,g:1,ton:1000000,tonne:1000000,t:1000000}[unit];
  return Number.isFinite(amount)&&amount>0 ? amount*factor:null;
}

function formatGrams(n){return String(Number(n.toFixed(5))).replace('.',',')}
export function suggestedScaleLoads(range){
  const max=capacityGrams(range);
  return max===null ? null : ['',.25,.50,.75,1].map((p,i)=>i===0?'':formatGrams(max*p));
}

// Manuel düzeltilen yükleri koru; sadece boş veya önceki aralıktan otomatik gelenleri yenile.
export function updateScaleLoads(currentLoads, oldRange, newRange){
  const old=scaleProfile(oldRange);
  const next=scaleProfile(newRange);
  if(!next)return Array.from({length:5},(_,i)=>String(currentLoads?.[i]??''));
  return Array.from({length:5},(_,i)=>{
    const present=String(currentLoads?.[i]??'');
    const oldValue=i===0?(old?.min??''):old?.loads?.[i]??'';
    const nextValue=i===0?next.min:next.loads[i];
    if(!present.trim() || (old && sameValue(present,oldValue)))return nextValue;
    return present;
  });
}

// Sadece kaynak/referans alanları; varlık no, gösterge ve ayar sonrası ASLA kopyalanmaz.
export function copyReferenceFields(target,source,type){
  if(!target||!source)return target;
  const measurements=(target.measurements||[]).map((row,i)=>({
    ...row,ref:source.measurements?.[i]?.ref??''
  }));
  const common={...target,reference:source.reference||'',measurements};
  if(type!=='scale')return common;
  return {...common,
    loads:Array.from({length:5},(_,i)=>source.loads?.[i]??''),
    repeatLoad:source.repeatLoad||'',eccentricLoad:source.eccentricLoad||''
  };
}
