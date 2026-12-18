// Doğrulama taslakları, seçili föyde gerçekten kaydedilmiş ölçümleri kullanır.
export const FIRMS = ['Kerman', 'Metroloji'];
export const PROCEDURES = ['Doğrulama'];
export const CATEGORIES = {
  scale: ['AOE', 'Terazi'],
  two: ['MT', 'SBT', 'Sabit', 'Fırın', 'AOE', 'Terazi'],
  three: ['MT', 'SBT', 'Sabit', 'Fırın'],
  laser: ['DT', 'MT', 'Lazer Termometre'],
};
export const SCALE_ROWS = ['Min', '%25', '%50', '%75', '%100'];
export const isWeight = category => category === 'AOE' || category === 'Terazi';
export const str = value => value == null ? '' : String(value);
const has = value => str(value).trim() !== '';
const valueOr = (value, common) => has(value) ? str(value) : str(common);
export const validDevices = record => (record?.devices || []).filter(d => has(d.asset));
export const dateText = value => /^\d{4}-\d{2}-\d{2}$/.test(str(value)) ? str(value).split('-').reverse().join('.') : str(value);
export function parseMeasurement(value) {
  const raw = str(value).trim();
  if (!/^[-+]?(?:\d+(?:[.,]\d+)?|[.,]\d+)$/.test(raw)) return null;
  const normalized = raw.replace(',', '.');
  const n = Number(normalized);
  return Number.isFinite(n) ? {n, decimals: (normalized.split('.')[1] || '').length} : null;
}
export function deviation(reference, reading) {
  const r = parseMeasurement(reference), v = parseMeasurement(reading);
  if (!r || !v) return '';
  const places = Math.min(12, Math.max(r.decimals, v.decimals));
  const diff = Number((v.n - r.n).toFixed(places));
  return Number.isFinite(diff) ? diff.toFixed(places).replace('.', ',') : '';
}
export function toleranceText(value) {
  if(!has(value))return '';
  const raw=str(value).trim().replace(/^±\s*/,'');
  const parsed=parseMeasurement(raw);
  return parsed&&parsed.n>=0?'±'+raw.replace(/^\+/,'').replace('.',','):null;
}
const display = v => has(v) ? str(v) : '—';
const decimalDisplay = v => parseMeasurement(v) ? str(v).replace('.',',') : display(v);
const instrumentNames = {AOE:'Terazi',Terazi:'Terazi',MT:'Göstergeli sıcaklık ölçer',DT:'Dual termometre',SBT:'Sıcaklık ölçer',Sabit:'Sabit termometre',Fırın:'Fırın','Lazer Termometre':'Lazer termometre'};

export function certificateFor(record, device, options) {
  if (!record || !device || !has(device.asset)) throw new Error('Varlık numarası eksik.');
  if (!FIRMS.includes(options.firm) || (options.procedure && !PROCEDURES.includes(options.procedure)) || !(CATEGORIES[record.type] || []).includes(options.category)) {
    throw new Error('Firma ve cihaz grubunu seç.');
  }
  const weight=isWeight(options.category), unit=weight?'g':'°C';
  const dual=options.category==='DT', laser=options.category==='Lazer Termometre';
  const rows=device.measurements||[];
  let missing=0,invalid=0,measured=0,needsRows=false;
  const tolerances=options.tolerances||[];
  function makeRow(label,ref,reading,index){
    if (!has(ref) || !has(reading)) missing++;
    if ((has(ref) && !parseMeasurement(ref)) || (has(reading) && !parseMeasurement(reading))) invalid++;
    if (parseMeasurement(ref) && parseMeasurement(reading)) measured++;
    const tol=toleranceText(valueOr(tolerances[index],options.tolerance));
    if(tol===null)invalid++;
    return [label,decimalDisplay(ref),decimalDisplay(reading),display(deviation(ref,reading)),display(tol)];
  }
  let results=[];
  if(record.type==='scale'){
    // Otomatik doldurulan yükler tek başına ölçüm değildir. Yalnızca gösterge girilen satırlar alınır.
    let indices;
    if(Array.isArray(options.scaleRows)){
      indices=options.scaleRows;
      needsRows=indices.length!==2||indices[0]===indices[1]||indices.some(i=>!Number.isInteger(i)||i<0||i>=5);
      if(needsRows)indices=[];
    }else{
      indices=SCALE_ROWS.map((_,i)=>i).filter(i=>has(rows[i]?.reading));
      if(indices.length>2){needsRows=true;indices=[];}
    }
    results=Array.from({length:2},(_,i)=>{
      const idx=indices[i],load=device.loads?.[idx], reading=rows[idx]?.reading;
      return makeRow(has(load)?decimalDisplay(load)+' g ölçümü':(i+1)+'. ölçüm',load,reading,i);
    });
  }else if(weight){
    results=Array.from({length:2},(_,i)=>makeRow(has(rows[i]?.ref)?decimalDisplay(rows[i].ref)+' g ölçümü':(i+1)+'. ölçüm',rows[i]?.ref,rows[i]?.reading,i));
  }else{
    const indices=dual?[0,1,2,3]:laser?[2,3]:record.type==='three'?[0,1,2]:[0,1];
    results=indices.map((idx,i)=>{
      const label=dual?(idx<2?'Saplama prob ölçümü':'Infrared (lazer) ölçümü'):laser?'Infrared (lazer) ölçümü':options.category==='MT'?'Saplama prob ölçümü':(i+1)+'. ölçüm';
      return makeRow(label,rows[idx]?.ref,rows[idx]?.reading,i);
    });
  }
  const fields=[
    ['Varlık no',device.asset],
    ['Cihaz grubu',options.category],
    ['Cihaz',instrumentNames[options.category]||options.category],
    ['Müşteri / birim',record.customer],
    ['Ölçüm tarihi',dateText(valueOr(device.date,record.date))],
    ['Ölçümü yapan',valueOr(device.operator,record.operator)],
    ['Referans',valueOr(device.reference,record.reference)],
    ['Marka / model',device.brand],
    ['Seri no',device.serial],
    ['Kullanım yeri',device.location],
    ['Çalışma aralığı',device.range],
    ['Çözünürlük',device.resolution],
  ].map(([label,value])=>[label,display(value)]);
  return {
    asset:str(device.asset).trim(),firm:options.firm,category:options.category,procedure:'Doğrulama',unit,
    source:str(record.title),fields,sections:[{title:weight?'Terazi göstergesi':'Termometre göstergesi',headers:['Ölçüm bölgesi','Referans ('+unit+')','Gösterge ('+unit+')','Sapma ('+unit+')','Tolerans ('+unit+')'],rows:results}],missing,invalid,measured,needsRows,
    method:str(options.method),conditions:str(options.conditions),
    notes:[...(has(record.notes)?[['Genel not',str(record.notes)]]:[]),...(has(device.notes)?[['Cihaz açıklaması',str(device.notes)]]:[])],
  };
}
export const certificateFilename = (cert, index) => {
  const name = cert.asset.replace(/[^\p{L}\p{N}._-]+/gu,'-').replace(/^\.+/,'').slice(0,80) || 'cihaz';
  return (index == null ? '' : String(index+1).padStart(3,'0')+'-') + name + '-'+cert.firm+'-taslak.pdf';
};
