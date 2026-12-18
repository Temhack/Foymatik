import React,{useEffect,useMemo,useState} from 'react';
import {ArrowLeft, CheckSquare, Download, Eye, FileCheck, FileText, FolderOpen, Package, AlertCircle} from 'lucide-react';
import {FIRMS,CATEGORIES,SCALE_ROWS,isWeight,toleranceText,templateTolerances,WEIGHT_PRESETS,certificateFor,validDevices,dateText} from './certificateData.js';
import {exportCertificates,renderCertificatePages} from './certificatePdf.js';
import {readArtworkFile,saveArtworkProfiles,loadArtworkProfiles,clearArtworkProfiles,preferredArtwork} from './certificateArtwork.js';
import './certificates.css';

export default function Certificates({records,initialRecordId,onBack,onFile}){
  const [recordId,setRecordId]=useState(()=>records.some(r=>r.id===initialRecordId)?initialRecordId:'');
  const record=records.find(r=>r.id===recordId);
  const devices=useMemo(()=>validDevices(record),[record]);
  const [selected,setSelected]=useState(()=>validDevices(records.find(r=>r.id===initialRecordId)).map(d=>d.id));
  const [firm,setFirm]=useState('');
  const [tolerance,setTolerance]=useState('');
  const [tolerances,setTolerances]=useState(['','','','']);
  const [scaleMode,setScaleMode]=useState('auto');
  const [scaleRows,setScaleRows]=useState([0,4]);
  const [method,setMethod]=useState('');
  const [conditions,setConditions]=useState('');
  const [category,setCategory]=useState('');
  const [previewId,setPreviewId]=useState('');
  const [busy,setBusy]=useState(false);
  const [error,setError]=useState('');
  const [showPreview,setShowPreview]=useState(false);
  const [weightPreset,setWeightPreset]=useState('');
  const [profiles,setProfiles]=useState([]);
  const [profileId,setProfileId]=useState('');
  const [confirmed,setConfirmed]=useState(false);
  const [issueDate,setIssueDate]=useState('');
  const [artworkStatus,setArtworkStatus]=useState('');
  useEffect(()=>{let live=true;loadArtworkProfiles().then(p=>{if(live)setProfiles(p)}).catch(()=>{});return()=>{live=false};},[]);
  useEffect(()=>{setProfileId(preferredArtwork(profiles,firm,category));},[profiles,firm,category]);
  useEffect(()=>{setConfirmed(false)},[recordId,firm,category,selected,tolerance,tolerances,weightPreset,scaleMode,scaleRows,method,conditions,profileId,issueDate]);
  const profile=profiles.find(p=>p.id===profileId&&p.firm===firm);
  async function importArtwork(file){
    if(!file)return;setArtworkStatus('');setConfirmed(false);
    try{const p=await readArtworkFile(file);await saveArtworkProfiles(p);setProfiles(p);setArtworkStatus('İmza ve kaşe profilleri bu tarayıcıya kaydedildi.');}
    catch(e){setArtworkStatus(e.message);}
  }
  async function removeArtwork(){try{await clearArtworkProfiles();setProfiles([]);setProfileId('');setConfirmed(false);setArtworkStatus('Özel imza ve kaşe profilleri silindi.');}catch(e){setArtworkStatus(e.message);}}

  function selectRecord(id){
    setRecordId(id);
    setSelected(validDevices(records.find(r=>r.id===id)).map(d=>d.id));
    setCategory('');setWeightPreset('');setTolerance('');setTolerances(['','','','']);setScaleMode('auto');setScaleRows([0,4]);setMethod('');setConditions('');setPreviewId('');setShowPreview(false);setError('');
  }
  const configured=!!(record&&FIRMS.includes(firm)&&(CATEGORIES[record.type]||[]).includes(category));
  const chosen=devices.filter(d=>selected.includes(d.id));
  const weight=isWeight(category);
  const baseCerts=useMemo(()=>configured?devices.filter(d=>selected.includes(d.id)).map(d=>({id:d.id,cert:certificateFor(record,d,{firm,category,tolerance,tolerances,weightPreset,scaleRows:scaleMode==='manual'?scaleRows:undefined,method,conditions})})):[],[configured,devices,selected,record,firm,category,tolerance,tolerances,weightPreset,scaleMode,scaleRows,method,conditions]);
  const presetMismatch=baseCerts.some(c=>c.cert.presetMismatch);
  const eligible=!!(profile&&issueDate&&baseCerts.length&&baseCerts.every(({cert})=>!cert.missing&&!cert.invalid&&!cert.needsRows&&!cert.toleranceMissing&&!cert.presetMismatch));
  const signed=confirmed&&eligible;
  const certs=useMemo(()=>signed?baseCerts.map(c=>({...c,cert:{...c.cert,artwork:profile,issueDate:dateText(issueDate)}})):baseCerts,[baseCerts,signed,profile,issueDate]);
  const current=certs.find(c=>c.id===previewId)||certs[0];
  const needRows=certs.some(c=>c.cert.needsRows);
  const pointCount=weight?2:category==='Fırın'?(record?.type==='three'?3:2):0;
  const badTolerance=!weightPreset&&[tolerance,...tolerances.slice(0,pointCount)].some(t=>toleranceText(t)===null);
  const available=certs.length>0&&!busy&&!needRows&&!badTolerance&&!presetMismatch&&(!confirmed||eligible);
  const warningCount=certs.filter(c=>c.cert.missing||c.cert.invalid).length;
  const [images,setImages]=useState([]);
  useEffect(()=>{
    if(!showPreview||!current){setImages([]);return;}
    let live=true;
    renderCertificatePages(current.cert).then(p=>{if(live)setImages(p.map(c=>c.toDataURL('image/png')))}).catch(e=>{if(live){setImages([]);setError('Önizleme oluşturulamadı: '+e.message)}});
    return()=>{live=false};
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
    <div className="cert-heading"><div><h1><FileCheck size={27}/> Sertifikalar</h1><p>Bir föy seç, cihazları işaretle ve tek işlemde doğrulama (validasyon) sertifikalarını hazırla.</p></div></div>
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
            <label className="field"><span>Firma</span><select aria-label="Firma" value={firm} disabled={busy} onChange={e=>{setFirm(e.target.value);setWeightPreset('');setError('')}}><option value="">Firma seç…</option>{FIRMS.map(f=><option key={f}>{f}</option>)}</select></label>
            <label className="field"><span>Cihaz / şablon türü</span><select aria-label="Cihaz / şablon türü" value={category} disabled={!record||busy} onChange={e=>{const c=e.target.value;setCategory(c);setWeightPreset('');const defaults=templateTolerances(c,record.type);setTolerance(defaults.common);setTolerances(defaults.points);setError('')}}><option value="">Tür seç…</option>{(CATEGORIES[record?.type]||[]).map(t=><option key={t}>{t}</option>)}</select></label>
            <label className="field"><span>İşlem türü</span><input readOnly value="Doğrulama / Validasyon"/></label>
          </div>
          {configured&&<><div className="cert-subfields">
            <label className="field"><span>Ortak tolerans ({weight?'g':'°C'}) — isteğe bağlı</span><input inputMode="decimal" placeholder="Örn. 2" value={tolerance} disabled={busy||!!weightPreset} onChange={e=>setTolerance(e.target.value)}/></label>
            {Array.from({length:pointCount},(_,i)=>i).map(i=><label key={i} className="field"><span>{i+1}. ölçüme özel tolerans ({weight?'g':'°C'})</span><input inputMode="decimal" placeholder="Ortak toleransı kullan" value={tolerances[i]} disabled={busy||!!weightPreset} onChange={e=>setTolerances(old=>old.map((v,j)=>i===j?e.target.value:v))}/></label>)}
          </div>
          {weight&&<label className="field cert-preset"><span>Terazi tolerans şablonu (isteğe bağlı)</span><select aria-label="Terazi tolerans şablonu" disabled={busy} value={weightPreset} onChange={e=>setWeightPreset(e.target.value)}><option value="">Elle belirle</option>{(WEIGHT_PRESETS[firm]||[]).map(p=><option key={p.id} value={p.id}>{p.label}</option>)}</select></label>}
          {weight&&<p className="cert-muted">Şablon toleransını yalnızca ilgili cihaz için geçerliyse seç. Yükler şablonla birebir aynı olmalıdır.</p>}
          {presetMismatch&&<p className="cert-error" role="alert">Seçili ölçümlerin yükleri tolerans şablonuyla eşleşmiyor. Farklı şablon seç veya toleransı elle gir.</p>}
          {badTolerance&&<p className="cert-error" role="alert">Toleransı negatif olmayan bir sayı olarak gir.</p>}
          {weight&&<p className="cert-muted">{record.type==='scale'?'Yalnızca gösterge hatası bölümünden iki ölçüm alınır. Tekrar, köşe ve ayar sonrası değerler sertifikaya eklenmez.':'2’li föydeki referans ve gösterge değerleri gram olarak kullanılır.'}</p>}
          {record.type==='scale'&&<div className="cert-subfields">
            <label className="field"><span>Alınacak iki ölçüm</span><select aria-label="Alınacak iki ölçüm" value={scaleMode} onChange={e=>setScaleMode(e.target.value)} disabled={busy}><option value="auto">Girilen iki göstergeyi bul</option><option value="manual">Tüm cihazlar için satır seç</option></select></label>
            {scaleMode==='manual'&&[0,1].map(i=><label className="field" key={i}><span>{i+1}. ölçüm satırı</span><select aria-label={`${i+1}. ölçüm satırı`} value={scaleRows[i]} disabled={busy} onChange={e=>setScaleRows(prev=>prev.map((v,j)=>j===i?Number(e.target.value):v))}>{SCALE_ROWS.map((label,j)=><option key={label} value={j}>{label}</option>)}</select></label>)}
          </div>}
          {category==='DT'&&<p className="cert-muted">Lazer termometre föyündeki ilk iki değer prob, sonraki iki değer infrared ölçümüdür.</p>}
          <details className="cert-details"><summary>Ek sertifika bilgileri (isteğe bağlı)</summary>
            <div className="cert-subfields"><label className="field"><span>Prosedür / doğrulama metodu</span><textarea rows={3} value={method} disabled={busy} onChange={e=>setMethod(e.target.value)} placeholder="Kullanılan talimat / yöntem"/></label>
            <label className="field"><span>Çevre şartları</span><textarea rows={3} value={conditions} disabled={busy} onChange={e=>setConditions(e.target.value)} placeholder="Sıcaklık, nem vb."/></label></div>
          </details></>}
          <div className="cert-artwork">
            <h3>İmza ve kaşe profilleri</h3>
            <p className="cert-muted">Özel ayar dosyasını bir kez içe aktar. Görseller yalnızca bu tarayıcıda saklanır; sunucuya yüklenmez.</p>
            <div className="cert-artwork-actions"><label className="field"><span>Özel ayar dosyası (.json)</span><input type="file" accept=".json,application/json" disabled={busy} onChange={e=>{importArtwork(e.target.files?.[0]);e.target.value=''}}/></label>{profiles.length>0&&<button type="button" className="secondary small" disabled={busy} onClick={removeArtwork}>Kayıtlı imzaları sil</button>}</div>
            {artworkStatus&&<p className="cert-muted" role="status">{artworkStatus}</p>}
            {configured&&profiles.length>0&&<><div className="cert-subfields">
              <label className="field"><span>Aktif imza profili</span><select aria-label="Aktif imza profili" value={profileId} disabled={busy} onChange={e=>setProfileId(e.target.value)}><option value="">İmzasız taslak</option>{profiles.filter(p=>p.firm===firm).map(p=><option key={p.id} value={p.id}>{p.category} · {p.verifierName} / {p.approverName}</option>)}</select></label>
              <label className="field"><span>Yayımlandığı tarih</span><input type="date" aria-label="Yayımlandığı tarih" value={issueDate} onChange={e=>setIssueDate(e.target.value)} disabled={busy}/></label>
            </div>
            {profile&&<><div className="cert-artwork-preview">{[['Kaşe',profile.seal],['Doğrulamayı yapan',profile.verifier],['Onaylayan',profile.approver]].map(([name,src])=><div key={name}><span>{name}</span><img src={src} alt={name}/></div>)}</div>
              <p className="cert-muted">Şablon: {profile.source}. Görsel imza, elektronik imza değildir.</p>
              <label className="cert-confirm"><input type="checkbox" checked={confirmed} disabled={busy||!eligible} onChange={e=>setConfirmed(e.target.checked)}/><span>Seçili belgelerin yetkili kontrolü tamamlandı; bu imza ve kaşeleri bu grupta kullanmaya yetkim var.</span></label>
              {!eligible&&<p className="cert-muted">İmza eklemek için yayımlanma tarihi, tüm ölçümler ve toleranslar eksiksiz olmalıdır.</p>}
            </>}</>}
          </div>
          <div className="cert-note"><AlertCircle size={17}/><span>{signed?'Yetkili kullanıcı onayıyla şablondaki imza ve kaşe görselleri uygulanacak. Uygunluk kararı otomatik hesaplanmaz.':'Onaysız doğrulama taslağı hazırlanır. Eksik bilgiler ve onay varsayılmaz.'}</span></div>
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
                {cert&&<small className={cert.needsRows||cert.missing||cert.invalid?'cert-warn':'cert-ok'}>{cert.needsRows?'İki satır seç':cert.missing||cert.invalid?'Kontrol gerekli':'Ölçümler tam'}</small>}
              </label>;
            })}
          </div>}
        </div>
      </div>
      <aside className="cert-card cert-summary">
        <h2>Çıktı</h2>
        <div className="cert-total"><strong>{chosen.length}</strong><span>seçili cihaz</span></div>
        <p className="cert-muted">{configured?`${firm} · ${category} · Doğrulama${signed?' · İmzalı görsel':' · Taslak'}`:'Firma ve cihaz türünü seç.'}</p>
        {needRows&&<div className="cert-note"><AlertCircle size={17}/><span>En az bir terazide ikiden fazla gösterge girilmiş veya aynı satır iki kez seçilmiş. Farklı iki ölçüm satırı seç.</span></div>}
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
      <div className="cert-pages">{images.map((src,i)=><img key={i} src={src} alt={current.cert.asset+' sertifika, sayfa '+(i+1)}/>)}</div>
    </div>}
  </section>;
}
