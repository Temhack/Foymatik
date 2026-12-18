// Sertifika taslakları yalnızca seçilen föyün mevcut verilerini kullanır.
export const FIRMS = ['Kerman', 'Metroloji'];
export const PROCEDURES = ['Kalibrasyon', 'Doğrulama'];
export const CATEGORIES = {
  scale: ['AOE', 'Terazi'],
  two: ['MT', 'DT', 'SBT', 'Sabit', 'Fırın'],
  three: ['MT', 'DT', 'SBT', 'Sabit', 'Fırın'],
  laser: ['MT', 'Lazer Termometre'],
};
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
const display = v => has(v) ? str(v) : '—';
const lineNames = ['Min', '%25', '%50', '%75', '%100'];
export function certificateFor(record, device, options) {
  if (!record || !device || !has(device.asset)) throw new Error('Varlık numarası eksik.');
  if (!FIRMS.includes(options.firm) || !PROCEDURES.includes(options.procedure) || !(CATEGORIES[record.type] || []).includes(options.category)) {
    throw new Error('Firma, sertifika türü ve cihaz grubunu seç.');
  }
  const scale = record.type === 'scale';
  const rows = device.measurements || [];
  const sections = [];
  let missing = 0, invalid = 0, measured = 0;
  function pair(a,b) {
    if (!has(a) || !has(b)) missing++;
    if ((has(a) && !parseMeasurement(a)) || (has(b) && !parseMeasurement(b))) invalid++;
    if (parseMeasurement(a) && parseMeasurement(b)) measured++;
  }
  if (scale) {
    const table = lineNames.map((label,i) => {
      const load = device.loads?.[i], reading = rows[i]?.reading, after = device.adjusted?.[i];
      pair(load, reading);
      if (has(after) && !parseMeasurement(after)) invalid++;
      return [label, display(load), display(reading), display(deviation(load, reading)), display(after)];
    });
    sections.push({title:'Gösterge hatası testi (g)', headers:['Yük', 'Uygulanan', 'Gösterge', 'Sapma', 'Ayar sonrası'], rows:table});
    for (const [title,load,values] of [['Tekrarlanabilirlik testi (g)',device.repeatLoad,device.repeat],['Merkez dışı yükleme / Köşe testi (g)',device.eccentricLoad,device.eccentric]]) {
      sections.push({title, headers:['Sıra', 'Uygulanan yük', 'Gösterge', 'Sapma'], rows:Array.from({length:5},(_,i)=>{
        const reading = values?.[i];
        pair(load,reading);
        return [String(i+1),display(load),display(reading),display(deviation(load,reading))];
      })});
    }
  } else {
    const count = record.type==='laser' ? 4 : record.type==='three' ? 3 : 2;
    const build = (start,end) => Array.from({length:end-start},(_,idx)=>{
      const i=start+idx, row=rows[i] || {};
      pair(row.ref,row.reading);
      return [String(idx+1),display(row.ref),display(row.reading),display(deviation(row.ref,row.reading))];
    });
    const headers=['Ölçüm', 'Referans (°C)', 'Gösterge (°C)', 'Sapma (°C)'];
    sections.push({title:'Sıcaklık ölçüm sonuçları',headers,rows:build(0,record.type==='laser'?2:count)});
    if (record.type==='laser') sections.push({title:'Lazer ölçüm sonuçları',headers,rows:build(2,4)});
  }
  const fields = [
    ['Varlık no', device.asset],
    ['Cihaz grubu', options.category],
    ['Müşteri / birim', record.customer],
    ['Ölçüm tarihi', dateText(valueOr(device.date,record.date))],
    ['Ölçümü yapan', valueOr(device.operator,record.operator)],
    ['Referans', valueOr(device.reference,record.reference)],
    ['Marka / model', device.brand],
    ['Seri no', device.serial],
    ['Kullanım yeri', device.location],
    ['Çalışma aralığı', device.range],
    ['Çözünürlük', device.resolution],
  ].map(([label,value])=>[label,display(value)]);
  return {
    asset:str(device.asset).trim(), firm:options.firm, category:options.category, procedure:options.procedure,
    source:str(record.title), fields, sections, missing, invalid, measured,
    notes:[...(has(record.notes)?[[scale?'Sıcaklık / nem':'Genel not',str(record.notes)]]:[]),...(has(device.notes)?[['Cihaz açıklaması',str(device.notes)]]:[])],
  };
}
export const certificateFilename = (cert, index) => {
  const name = cert.asset.replace(/[^\p{L}\p{N}._-]+/gu,'-').replace(/^\.+/,'').slice(0,80) || 'cihaz';
  return (index == null ? '' : String(index+1).padStart(3,'0')+'-') + name + '-'+cert.firm+'-taslak.pdf';
};
