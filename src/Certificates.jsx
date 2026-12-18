import React,{useEffect,useMemo,useState} from 'react';
import {ArrowLeft, CheckSquare, Download, Eye, FileCheck, FileText, FolderOpen, Package, AlertCircle} from 'lucide-react';
import {FIRMS,PROCEDURES,CATEGORIES,certificateFor,validDevices,dateText} from './certificateData.js';
import {exportCertificates,renderCertificatePages} from './certificatePdf.js';
import './certificates.css';

export default function Certificates({records,initialRecordId,onBack,onFile}){
  const [recordId,setRecordId]=useState(()=>records.some(r=>r.id===initialRecordId)?initialRecordId:'');
  const record=records.find(r=>r.id===recordId);
  const devices=useMemo(()=>validDevices(record),[record]);
  const [selected,setSelected]=useState(()=>validDevices(records.find(r=>r.id===initialRecordId)).map(d=>d.id));
  const [firm,setFirm]=useState('');
  const [procedure,setProcedure]=useState('');
  const [category,setCategory]=useState('');
  const [previewId,setPreviewId]=useState('');
  const [busy,setBusy]=useState(false);
  const [error,setError]=useState('');
  const [showPreview,setShowPreview]=useState(false);

  function selectRecord(id){
    setRecordId(id);
    setSelected(validDevices(records.find(r=>r.id===id)).map(d=>d.id));
    setCategory('');setPreviewId('');setShowPreview(false);setError('');
  }
  const configured=!!(record&&FIRMS.includes(firm)&&PROCEDURES.includes(procedure)&&(CATEGORIES[record.type]||[]).includes(category));
  const chosen=devices.filter(d=>selected.includes(d.id));
  const certs=useMemo(()=>configured?devices.filter(d=>selected.includes(d.id)).map(d=>({id:d.id,cert:certificateFor(record,d,{firm,procedure,category})})):[],[configured,devices,selected,record,firm,procedure,category]);
  const current=certs.find(c=>c.id===previewId)||certs[0];
  const available=certs.length>0&&!busy;
  const warningCount=certs.filter(c=>c.cert.missing||c.cert.invalid).length;
  const [images,setImages]=useState([]);
  useEffect(()=>{
    if(!showPreview||!current){setImages([]);return;}
    try{setImages(renderCertificatePages(current.cert).map(c=>c.toDataURL('image/png')));}
    catch(e){setImages([]);setError('Önizleme oluşturulamadı: '+e.message);}
  },[showPreview,current]);

  async function generate(mode){
    if(!available)return;
    setBusy(true);setError('');
    try{const result=await exportCertificates(certs.map(c=>c.cert),mode);onFile(result.blob,result.name,result.mime);}
    catch(e){setError('Sertifika dosyası oluşturulamadı: '+e.message);}
    finally{setBusy(false);}
  }
  return <section className="content certificates-page">
    <button type="button" className="back" onClick={onBack}><ArrowLeft size={17}/> Föylere dön</button>
    <div className="cert-heading"><div><h1><FileCheck size={27}/> Sertifikalar</h1><p>Bir föy seç, cihazları işaretle ve tek işlemde PDF sertifika taslaklarını oluştur.</p></div></div>
    <div className="cert-layout">
      <div className="cert-main">
        <div className="cert-card">
          <h2><FolderOpen size={20}/> Föy seçimi</h2>
          <label className="field"><span>Kayıtlı föy</span><select aria-label="Kayıtlı föy" value={recordId} disabled={busy} onChange={e=>selectRecord(e.target.value)}>
            <option value="">Föy seç…</option>
            {records.map(r=><option key={r.id} value={r.id}>{r.title} · {dateText(r.date)} · {r.devices?.length||0} cihaz</option>)}
          </select></label>
          {!records.length&&<p className="cert-muted">Henüz kayıtlı föyün yok. İlk föyünü oluşturduktan sonra buradan sertifika hazırlayabilirsin.</p>}
          {record&&<p className="cert-muted">{devices.length} varlık numaralı cihaz{record.devices.length!==devices.length?` · ${record.devices.length-devices.length} varlık numarası eksik cihaz listelenmedi`:''}</p>}
        </div>
        <div className="cert-card">
          <h2><FileText size={20}/> Sertifika seçimi</h2>
          <p className="cert-muted">Bu seçimler işaretlediğin tüm cihazlara uygulanır.</p>
          <div className="cert-fields">
            <label className="field"><span>Firma</span><select aria-label="Firma" value={firm} disabled={busy} onChange={e=>{setFirm(e.target.value);setError('')}}><option value="">Firma seç…</option>{FIRMS.map(f=><option key={f}>{f}</option>)}</select></label>
            <label className="field"><span>Cihaz / şablon türü</span><select aria-label="Cihaz / şablon türü" value={category} disabled={!record||busy} onChange={e=>{setCategory(e.target.value);setError('')}}><option value="">Tür seç…</option>{(CATEGORIES[record?.type]||[]).map(t=><option key={t}>{t}</option>)}</select></label>
            <label className="field"><span>İşlem türü</span><select aria-label="İşlem türü" value={procedure} disabled={busy} onChange={e=>{setProcedure(e.target.value);setError('')}}><option value="">İşlem seç…</option>{PROCEDURES.map(p=><option key={p}>{p}</option>)}</select></label>
          </div>
          <div className="cert-note"><AlertCircle size={17}/><span>İlk sürüm genel taslak şablonu kullanır. Firma logoları, ölçüm belirsizliği ve uygunluk/onay bilgileri otomatik üretilmez.</span></div>
        </div>
        <div className="cert-card">
          <div className="cert-row"><h2><CheckSquare size={20}/> Cihazlar</h2><span className="cert-count">{chosen.length} / {devices.length} seçili</span></div>
          <div className="cert-row cert-select-actions"><button type="button" className="secondary small" disabled={!devices.length||busy} onClick={()=>setSelected(devices.map(d=>d.id))}>Tümünü seç</button><button type="button" className="secondary small" disabled={!selected.length||busy} onClick={()=>setSelected([])}>Seçimi kaldır</button></div>
          {!devices.length?<p className="cert-muted">Varlık numarası girilmiş cihazlar burada görünür.</p>:<div className="cert-device-list">
            {devices.map(d=>{
              const selectedNow=selected.includes(d.id);
              const cert=certs.find(c=>c.id===d.id)?.cert;
              return <label key={d.id} className={'cert-device'+(selectedNow?' selected':'')}>
                <input type="checkbox" disabled={busy} checked={selectedNow} onChange={e=>setSelected(prev=>e.target.checked?[...prev,d.id]:prev.filter(id=>id!==d.id))}/>
                <span><strong>{d.asset}</strong><small>{d.date?dateText(d.date):dateText(record.date)}{d.operator||record.operator?' · '+(d.operator||record.operator):''}</small></span>
                {cert&&<small className={cert.missing||cert.invalid?'cert-warn':'cert-ok'}>{cert.missing||cert.invalid?'Kontrol gerekli':'Ölçümler tam'}</small>}
              </label>;
            })}
          </div>}
        </div>
      </div>
      <aside className="cert-card cert-summary">
        <h2>Çıktı</h2>
        <div className="cert-total"><strong>{chosen.length}</strong><span>seçili cihaz</span></div>
        <p className="cert-muted">{configured?`${firm} · ${category} · ${procedure}`:'Firma, cihaz türü ve işlemi seç.'}</p>
        {warningCount>0&&<div className="cert-note"><AlertCircle size={17}/><span>{warningCount} cihazda eksik veya sayı olarak okunamayan değer var. Boş alanlar taslakta boş olarak gösterilir.</span></div>}
        <button type="button" className="secondary" disabled={!available} onClick={()=>setShowPreview(v=>!v)}><Eye size={17}/>{showPreview?'Önizlemeyi kapat':'Sertifikaları önizle'}</button>
        <button type="button" className="primary" disabled={!available} onClick={()=>generate('pdf')}><Download size={17}/>{busy?'Hazırlanıyor…':chosen.length===1?'PDF oluştur':'Birleşik PDF oluştur'}</button>
        <button type="button" className="secondary" disabled={!available} onClick={()=>generate('zip')}><Package size={17}/> Ayrı PDF'ler (ZIP)</button>
        <p className="cert-muted">Veri cihazında kalır; oluşturulan dosyalar kayıtlı föyleri değiştirmez.</p>
      </aside>
    </div>
    {error&&<p className="cert-error" role="alert">{error}</p>}
    {showPreview&&current&&<div className="cert-card cert-preview">
      <div className="cert-row"><h2><Eye size={20}/> PDF önizleme</h2><label className="field"><span>Görüntülenecek cihaz</span><select aria-label="Görüntülenecek cihaz" value={current.id} onChange={e=>setPreviewId(e.target.value)}>{certs.map(c=><option key={c.id} value={c.id}>{c.cert.asset}</option>)}</select></label></div>
      <div className="cert-pages">{images.map((src,i)=><img key={i} src={src} alt={current.cert.asset+' sertifika taslağı, sayfa '+(i+1)}/>)}</div>
    </div>}
  </section>;
}
