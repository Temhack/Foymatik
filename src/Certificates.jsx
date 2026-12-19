import React,{useEffect,useMemo,useState} from 'react';
import {m as motion,useReducedMotion} from 'motion/react';
import {ArrowLeft, CheckSquare, Download, Eye, FileCheck, FileText, FolderOpen, Package, AlertCircle} from 'lucide-react';
import {FIRMS,supportsCertificate,categoryFor,toleranceText,certificateFor,validDevices,dateText,environmentFor,certificateHasTD} from './certificateData.js';
import {exportCertificates,renderCertificatePages} from './certificatePdf.js';
import {readArtworkSettings,saveArtworkSettings,loadArtworkSettings,clearArtworkProfiles,preferredArtwork,matchingArtwork,validateCertificateDefaults} from './certificateArtwork.js';
import {templateFor,AOE_TOLERANCE_FIELDS,AOE_AVAILABLE_PACKAGES,aoePackageIdFor} from './certificateAoe.js';
import {AOE_CATALOG,AOE_REFERENCE_SETS} from './aoeCatalog.js';
import {resolveCertificateLocation} from './certificateLocations.js';
import CertificateLocationPicker from './CertificateLocationPicker.jsx';
import './certificates.css';
const emptyEnv=()=>({tempStart:'',tempEnd:'',humidityStart:'',humidityEnd:'',tempUncertainty:'0,5',humidityUncertainty:'2'});
const groupFields=[['manufacturer','İmalatçı'],['model','Model'],['range','Ölçüm aralığı'],['resolution','Çözünürlük'],['procedure','Prosedür'],['method','Doğrulama metodu'],['reference','Doğrulamada kullanılan referans cihaz']];

export default function Certificates({records,initialRecordId,onBack,onFile}){
  const reducedMotion=useReducedMotion();
  const eligibleRecords=records.filter(supportsCertificate);
  const initial=eligibleRecords.find(r=>r.id===initialRecordId);
  const [recordId,setRecordId]=useState(initial?.id||'');
  const record=eligibleRecords.find(r=>r.id===recordId);
  const devices=useMemo(()=>validDevices(record),[record]);
  const [selected,setSelected]=useState(()=>validDevices(initial).map(d=>d.id));
  const [firm,setFirm]=useState('');
  const [tolerance,setTolerance]=useState('2');
  const [settings,setSettings]=useState(()=>({profiles:[],defaults:validateCertificateDefaults(null)}));
  const {profiles,defaults}=settings;
  const [groups,setGroups]=useState({});
  const [batch,setBatch]=useState({});
  const [deviceOverrides,setDeviceOverrides]=useState({});
  const [environment,setEnvironment]=useState(emptyEnv);
  const [profileIds,setProfileIds]=useState({});
  const [confirmed,setConfirmed]=useState(false);
  const [issueDate,setIssueDate]=useState('');
  const [artworkStatus,setArtworkStatus]=useState('');
  const [previewId,setPreviewId]=useState('');
  const [busy,setBusy]=useState(false);
  const [error,setError]=useState('');
  const [showPreview,setShowPreview]=useState(false);
  const [images,setImages]=useState([]);
  useEffect(()=>{let live=true;loadArtworkSettings().then(p=>{if(live){setSettings(p);setEnvironment({...emptyEnv(),...p.defaults.environment})}}).catch(()=>{});return()=>{live=false};},[]);
  const chosen=devices.filter(d=>selected.includes(d.id));
  const mtCount=chosen.filter(d=>categoryFor(record,d)==='MT').length;
  const dtCount=chosen.filter(d=>categoryFor(record,d)==='DT').length;
  const aoeCount=chosen.filter(d=>categoryFor(record,d)==='AOE').length;
  const kinds=useMemo(()=>[...(mtCount?['MT']:[]),...(dtCount?['DT']:[]),...(aoeCount?['AOE']:[])],[mtCount>0,dtCount>0,aoeCount>0]);
  const categoryLabel=kinds.join(' + ')||'MT / DT / AOE';
  const profileChoices=useMemo(()=>Object.fromEntries(kinds.map(kind=>[kind,matchingArtwork(profiles,firm,kind)])),[profiles,firm,kinds]);
  const selectedProfiles=useMemo(()=>Object.fromEntries(kinds.map(kind=>{
    const choices=profileChoices[kind]||[];
    const id=profileIds[kind]??(preferredArtwork(choices,firm,kind)||choices[0]?.id||'');
    return [kind,choices.find(p=>p.id===id)||null];
  })),[kinds,profileChoices,profileIds,firm]);
  useEffect(()=>{setProfileIds({})},[profiles,firm]);
  useEffect(()=>{setConfirmed(false)},[recordId,firm,selected,tolerance,groups,batch,deviceOverrides,environment,profileIds,issueDate,settings]);
  function selectRecord(id){
    setRecordId(id);setSelected(validDevices(eligibleRecords.find(r=>r.id===id)).map(d=>d.id));
    setBatch({});setGroups({});setDeviceOverrides({});setEnvironment({...emptyEnv(),...defaults.environment});setTolerance('2');setConfirmed(false);
    setPreviewId('');setShowPreview(false);setError('');
  }
  async function importArtwork(file){
    if(!file)return;setArtworkStatus('');setConfirmed(false);
    try{const p=await readArtworkSettings(file);await saveArtworkSettings(p);setSettings(p);setGroups({});setBatch({});setDeviceOverrides({});setEnvironment({...emptyEnv(),...p.defaults.environment});setArtworkStatus(p.defaults.customer?'İmzalar ve otomatik sertifika bilgileri kaydedildi.':'İmzalar kaydedildi; otomatik bilgiler için güncel JSON dosyasını yükle.');}
    catch(e){setArtworkStatus(e.message);}
  }
  async function removeArtwork(){
    try{await clearArtworkProfiles();setSettings({profiles:[],defaults:validateCertificateDefaults(null)});setEnvironment(emptyEnv());setGroups({});setBatch({});setDeviceOverrides({});setConfirmed(false);setArtworkStatus('Özel ayarlar silindi.');}
    catch(e){setArtworkStatus(e.message);}
  }
  const configured=!!(record&&FIRMS.includes(firm));
  const baseCerts=useMemo(()=>configured?devices.filter(d=>selected.includes(d.id)).map(d=>({id:d.id,cert:certificateFor(record,d,{firm,tolerance,defaults,batch,groups,environment,deviceOverride:deviceOverrides[d.id]})})):[],[configured,devices,selected,record,firm,tolerance,defaults,batch,groups,environment,deviceOverrides]);
  const warningCount=baseCerts.filter(c=>c.cert.missing||c.cert.invalid||c.cert.toleranceMissing).length;
  const tdCount=baseCerts.filter(c=>certificateHasTD(c.cert)).length;
  const incompleteCerts=baseCerts.filter(c=>!c.cert.metadataComplete);
  const incompleteMetadata=incompleteCerts.length;
  const missingLocations=baseCerts.filter(c=>c.cert.locationMissing).length;
  const allProfiles=kinds.length>0&&kinds.every(kind=>!!selectedProfiles[kind]);
  const eligible=!!(allProfiles&&issueDate&&baseCerts.length&&!warningCount&&!incompleteMetadata);
  const signed=confirmed&&eligible;
  const certs=useMemo(()=>signed?baseCerts.map(c=>({...c,cert:{...c.cert,artwork:selectedProfiles[c.cert.category],issueDate:dateText(issueDate)}})):baseCerts,[baseCerts,signed,selectedProfiles,issueDate]);
  const current=certs.find(c=>c.id===previewId)||certs[0];
  const badTolerance=(kinds.some(kind=>kind!=='AOE')&&toleranceText(tolerance)===null)||baseCerts.some(c=>c.cert.invalidTolerance>0);
  const available=certs.length>0&&!busy&&!badTolerance&&(!confirmed||eligible);
  useEffect(()=>{
    if(!showPreview||!current){setImages([]);return;}
    let live=true;
    renderCertificatePages(current.cert).then(p=>{if(live)setImages(p.map(c=>c.toDataURL('image/png')))}).catch(e=>{if(live){setImages([]);setError('Önizleme oluşturulamadı: '+e.message)}});
    return()=>{live=false};
  },[showPreview,current]);
  async function generate(mode){
    if(!available)return;setBusy(true);setError('');
    try{const result=await exportCertificates(certs.map(c=>c.cert),mode);onFile(result.blob,result.name,result.mime);}
    catch(e){setError('Sertifika dosyası oluşturulamadı: '+e.message);}
    finally{setBusy(false);}
  }
  const setBatchValue=(k,value)=>setBatch(prev=>({...prev,[k]:value}));
  const setGroupValue=(kind,k,value)=>setGroups(prev=>{const next={...prev[kind]};if(kind==='AOE'&&value==='')delete next[k];else next[k]=value;return {...prev,[kind]:next}});
  const env=environmentFor(environment);
  const autoPlaces=chosen.map(d=>resolveCertificateLocation(d,{defaults,deviceOverride:deviceOverrides[d.id]}));
  const commonAutoPlace=autoPlaces.length&&autoPlaces.every(v=>v===autoPlaces[0])?autoPlaces[0]:'';
  const clearBatchLocation=()=>setBatch(prev=>{const next={...prev};delete next.location;return next});
  const setDeviceValue=(id,k,value)=>setDeviceOverrides(prev=>{
    const next={...prev[id],[k]:value};
    if(k==='range'||k==='resolution')delete next.aoePackageId;
    return {...prev,[id]:next};
  });
  const chooseAoePackage=(id,packageId)=>setDeviceOverrides(prev=>{
    const next={...prev[id]},pack=AOE_AVAILABLE_PACKAGES.find(p=>p.id===packageId);
    if(pack){next.aoePackageId=pack.id;next.range=pack.range;next.resolution=pack.resolution;}
    else{delete next.aoePackageId;delete next.range;delete next.resolution;}
    return {...prev,[id]:next};
  });
  const resetAoeDevice=id=>setDeviceOverrides(prev=>{const next={...prev[id]};for(const k of ['manufacturer','model','range','resolution','reference','tolerance1','tolerance2','aoePackageId'])delete next[k];return {...prev,[id]:next}});
  const clearDeviceLocation=id=>setDeviceOverrides(prev=>{const next={...prev[id]};delete next.location;return {...prev,[id]:next}});
  const getField=(cert,label)=>{const v=cert.fields.find(f=>f[0]===label)?.[1];return v==='—'?'':v??'';};
  const referencePlaceholder='M1 Sınıfı Kütle Seti — BAYKON\nSeri No: ...\nSertifika No: ...\nİzlenebilirlik: ...';

  return <section className="content certificates-page">
    <button type="button" className="back" onClick={onBack}><ArrowLeft size={17}/> Föylere dön</button>
    <motion.div className="cert-heading" initial={reducedMotion?false:{opacity:0,y:8}} animate={{opacity:1,y:0}} transition={{duration:0.28,ease:[0.22,1,0.36,1]}}><div><h1><FileCheck size={27}/> MT / DT / AOE Sertifikaları</h1><p>Bir föy seç, cihazları işaretle ve doğrulama sertifikalarını topluca hazırla.</p></div></motion.div>
    <div className="cert-layout">
      <div className="cert-main">
        <div className="cert-card">
          <h2><FolderOpen size={20}/> Föy seçimi</h2>
          <label className="field"><span>Kayıtlı föy</span><select aria-label="Kayıtlı föy" value={recordId} disabled={busy} onChange={e=>selectRecord(e.target.value)}>
            <option value="">Föy seç…</option>
            {eligibleRecords.map(r=><option key={r.id} value={r.id}>{r.title} · {dateText(r.date)} · {r.devices?.length||0} cihaz</option>)}
          </select></label>
          {!eligibleRecords.length&&<p className="cert-muted">MT / DT / AOE ölçümleri olan 2’li, 3’lü veya lazer föyünü kaydettikten sonra burada seçebilirsin.</p>}
          {record&&<p className="cert-muted">{devices.length} varlık numaralı cihaz · {mtCount} MT / {dtCount} DT / {aoeCount} AOE seçili</p>}
        </div>
        <div className="cert-card">
          <h2><FileText size={20}/> Sertifika seçimi</h2>
          <div className="cert-fields">
            <label className="field"><span>Firma</span><select aria-label="Firma" value={firm} disabled={busy} onChange={e=>{setFirm(e.target.value);setGroups({});setDeviceOverrides({});setError('')}}><option value="">Firma seç…</option>{FIRMS.map(f=><option key={f}>{f}</option>)}</select></label>
            <label className="field"><span>Cihaz / şablon türü (otomatik)</span><input aria-label="Cihaz / şablon türü" readOnly value={categoryLabel}/></label>
            <label className="field"><span>İşlem türü</span><input readOnly value="Doğrulama / Validasyon"/></label>
          </div>
          <p className="cert-muted">AOE kodlu cihazlar AOE (terazi doğrulama), lazer ölçümü olanlar DT, diğerleri MT olarak hazırlanır. AOE için 2’li föy kullan.</p>
          {configured&&<>{kinds.some(kind=>kind!=='AOE')&&<div className="cert-subfields"><label className="field"><span>Ortak MT / DT toleransı (°C)</span><input inputMode="decimal" value={tolerance} disabled={busy} onChange={e=>setTolerance(e.target.value)}/></label></div>}
          {aoeCount>0&&<p className="cert-muted">AOE değerleri geçmiş belgelerden ve ölçüm paketinden cihaz bazında önerilir. Eksik veya farklı toleransları kontrol et.</p>}
          {badTolerance&&<p className="cert-error">Toleransı negatif olmayan bir sayı olarak gir.</p>}</>}
          <div className="cert-artwork">
            <h3>Özel sertifika ayarları / imza ve kaşe</h3>
            <p className="cert-muted">Güncel JSON dosyasını bir kez içe aktar. Şablon bilgileri ve imza görselleri bu tarayıcıda saklanır.</p>
            <div className="cert-artwork-actions"><label className="field"><span>Özel ayar dosyası (.json)</span><input type="file" accept=".json,application/json" disabled={busy} onChange={e=>{importArtwork(e.target.files?.[0]);e.target.value=''}}/></label>{profiles.length>0&&<button type="button" className="secondary small" disabled={busy} onClick={removeArtwork}>Özel ayarları sil</button>}</div>
            {artworkStatus&&<p className="cert-muted" role="status">{artworkStatus}</p>}
            {!defaults.customer&&<p className="cert-muted">Müşteri ve hazır ölçüm cihazı bilgileri için özel JSON dosyasını kullanabilirsin.</p>}
          </div>
        </div>
        {configured&&<div className="cert-card">
          <h2><FileText size={20}/> Toplu sertifika bilgileri</h2>
          <div className="cert-subfields">
            <label className="field"><span>Cihazın sahibi / adresi</span><textarea rows={3} disabled={busy} value={batch.customer??(record.customer||defaults.customer||'')} onChange={e=>setBatchValue('customer',e.target.value)}/></label>
            <CertificateLocationPicker label="Bulunduğu yer (ortak · isteğe bağlı)" disabled={busy} value={batch.location??commonAutoPlace} placeholder="Boş bırak: her cihaz kendi konumunu kullansın" onChange={v=>setBatchValue('location',v)} onAuto={clearBatchLocation}/>
            <label className="field"><span>Laboratuvara kabul tarihi (isteğe bağlı)</span><input type="date" disabled={busy} value={batch.receiptDate||''} onChange={e=>setBatchValue('receiptDate',e.target.value)}/></label>
          </div>
          {kinds.map(kind=>{
            const key=firm+'-'+kind,tpl=templateFor(firm,kind,defaults),alternatives=defaults.alternatives[key]||[];
            return <div className="cert-template-block" key={kind}>
              <h3>{kind} · Cihaz ve yöntem bilgileri</h3>
              {kind==='AOE'&&<p className="cert-muted">2’li föyün referans değerlerini kullanır. Bilinen varlık kodundan veya ölçüm paketinden kapasite, çözünürlük, imalatçı ve model önerilir; toleranslar firma ve aynı yükteki örneklerden gelir. Ortak bilgileri yalnızca tüm cihazlarda aynı ise doldur.</p>}
              {tpl.source&&<p className="cert-muted">Örnek şablon: {tpl.source}. Föydeki bilgiler önceliklidir. Kullanılan model ve referansı kontrol et; değişiklikler bu gruba uygulanır.</p>}
              {alternatives.length>0&&<label className="field"><span>Örnek model seçimi</span><select disabled={busy} value={groups[kind]?.preset||''} onChange={e=>{const val=e.target.value;setGroups(prev=>({...prev,[kind]:val?{...alternatives[Number(val)-1],preset:val}:{}}))}}><option value="">Varsayılan örnek / föy</option>{alternatives.map((a,i)=><option value={i+1} key={i}>{a.source} · {a.range}</option>)}</select></label>}
              <div className="cert-subfields">{[...groupFields.map(([k,l])=>[k,kind==='AOE'&&['range','resolution'].includes(k)?l+' (g)':l]),...(kind==='AOE'?AOE_TOLERANCE_FIELDS:[]),...(firm==='Kerman'?[['deviceType','Cihaz tipi (ör. Digital)']]:[]),...(kind==='DT'?[['emissivity','Emisivite'],...(firm==='Kerman'?[['distance','Lazer ölçüm mesafesi']]:[])]:[])].map(([key,label])=><label key={key} className="field"><span>{label}</span>{key==='reference'||key==='procedure'||key==='method'?<textarea rows={key==='reference'?(kind==='AOE'?5:3):2} placeholder={key==='reference'&&kind==='AOE'?'Firmaya göre örnek kütle seti otomatik gelir':undefined} disabled={busy} value={groups[kind]?.[key]??tpl[key]??''} onChange={e=>setGroupValue(kind,key,e.target.value)}/>:<input placeholder={kind==='AOE'&&['manufacturer','model','range','resolution','tolerance1','tolerance2'].includes(key)?'Cihazdan otomatik':undefined} inputMode={key.startsWith('tolerance')?'decimal':undefined} disabled={busy} value={groups[kind]?.[key]??tpl[key]??''} onChange={e=>setGroupValue(kind,key,e.target.value)}/>}</label>)}</div>
              {kind==='AOE'&&<><p className="cert-muted">Ortak alanları boş bırakırsan cihaz önerileri kullanılır. Referans kütle setini ve toleransları gerçek ölçüm için doğrula.</p>
              <details className="aoe-catalog"><summary>AOE örnek belge listesi ({AOE_CATALOG.length} cihaz)</summary><p className="cert-muted">Güncel ölçüm değerleri kopyalanmaz. Örneklerde belirtilen referans cihazları:</p><div className="aoe-reference-list">{Object.entries(AOE_REFERENCE_SETS).map(([f,text])=><div key={f}><b>{f}</b><pre>{text}</pre></div>)}</div>
              <div className="aoe-catalog-scroll"><table><thead><tr><th>Varlık</th><th>Firma</th><th>İmalatçı</th><th>Model</th><th>Kapasite</th><th>Çözünürlük</th><th>1. yük / tolerans</th><th>2. yük / tolerans</th></tr></thead><tbody>{AOE_CATALOG.map(e=><tr key={e.asset}><td>{e.asset}</td><td>{e.firm}</td><td>{e.manufacturer}</td><td>{e.model||'Belgede boş'}</td><td>{e.capacity} g</td><td>{e.resolution}</td>{e.points.map(([load,tol])=><td key={load}>{load} g / ±{tol} g</td>)}</tr>)}</tbody></table></div></details></>}
            </div>
          })}
          <div className="cert-template-block">
            <h3>Çevre şartları (bu ölçüm grubu)</h3>
            {env.map((row,i)=>{
              const k=i?'humidity':'temp';
              return <div className="cert-subfields" key={k}>{[['Start','Başlangıç'],['End','Bitiş'],['Uncertainty','Belirsizlik ±']].map(([suffix,label])=><label className="field" key={suffix}><span>{row.label} · {label} ({row.unit})</span><input inputMode="decimal" value={environment[k+suffix]} disabled={busy} onChange={e=>setEnvironment(prev=>({...prev,[k+suffix]:e.target.value}))}/></label>)}<label className="field"><span>{row.label} · Ortalama ({row.unit})</span><input readOnly value={row.average}/></label></div>
            })}
            <p className="cert-muted">{defaults.environmentSource?'Hazır değerler: '+defaults.environmentSource+'. Yeni ölçümde bu değerlerin geçerli olduğunu kontrol et.':'Başlangıç ve bitişi gerçek ölçümlerinden gir.'} Ortalama otomatik hesaplanır.</p>
          </div>
          <p className="cert-muted">Seri numarası, föyde dolu olsa bile sertifikalarda boş bırakılır.</p>
        </div>}
        <div className="cert-card">
          <div className="cert-row"><h2><CheckSquare size={20}/> Cihazlar</h2><span className="cert-count">{chosen.length} / {devices.length} seçili</span></div>
          <div className="cert-row cert-select-actions"><button type="button" className="secondary small" disabled={!devices.length||busy} onClick={()=>setSelected(devices.map(d=>d.id))}>Tümünü seç</button><button type="button" className="secondary small" disabled={!selected.length||busy} onClick={()=>setSelected([])}>Seçimi kaldır</button></div>
          {!devices.length?<p className="cert-muted">Varlık numarası girilmiş cihazlar burada görünür.</p>:<div className="cert-device-list">{devices.map(d=>{
            const selectedNow=selected.includes(d.id),cert=baseCerts.find(c=>c.id===d.id)?.cert;
            const pack=cert?.aoePackage,exact=pack?AOE_AVAILABLE_PACKAGES.filter(p=>pack.candidateIds.includes(p.id)):[],partial=pack?AOE_AVAILABLE_PACKAGES.filter(p=>pack.partialIds.includes(p.id)):[],other=pack?AOE_AVAILABLE_PACKAGES.filter(p=>!pack.candidateIds.includes(p.id)&&!pack.partialIds.includes(p.id)):[];
            const suggestion=cert?.aoeSuggestion;
            const shownPackage=cert?.category==='AOE'&&getField(cert,'Çalışma aralığı')&&getField(cert,'Çözünürlük')?getField(cert,'Çalışma aralığı')+' · '+getField(cert,'Çözünürlük'):'';

            return <div key={d.id} className={'cert-device-wrap'+(selectedNow?' selected':'')}>
              <label className={'cert-device'+(selectedNow?' selected':'')}><input type="checkbox" disabled={busy} checked={selectedNow} onChange={e=>setSelected(prev=>e.target.checked?[...prev,d.id]:prev.filter(id=>id!==d.id))}/><span><strong>{d.asset}</strong><small>{categoryFor(record,d)} · {dateText(d.date||record.date)}{shownPackage?' · '+shownPackage:''}</small></span>{cert&&<small className={cert.missing||cert.invalid||cert.toleranceMissing||certificateHasTD(cert)?'cert-warn':'cert-ok'}>{cert.missing||cert.invalid||cert.toleranceMissing?'Kontrol gerekli':certificateHasTD(cert)?'TD · Tolerans dışı':'Ölçümler tam'}</small>}</label>
              {cert&&<details className="cert-device-details"><summary>Cihaza özel bilgileri düzenle</summary>
                {suggestion&&<div className="cert-template-block">
                  <p className="cert-muted aoe-suggestion">{suggestion.source==='device'?'Varlık kodu eşleşti: '+suggestion.asset:suggestion.source==='table'?'Ölçüm paketi tablosundan önerildi.':suggestion.source==='certificate'?'Geçmiş belgelerdeki iki ölçüm noktasından önerildi.':suggestion.source==='explicit'?'Girilen kapasite ve çözünürlüğe göre örnekler kontrol edildi.':'Tekil kapasite ve çözünürlük henüz belirlenemedi.'} {suggestion.exampleAssets.length>0?'Örnek: '+suggestion.exampleAssets.slice(0,4).join(', ')+(suggestion.exampleAssets.length>4?' ve diğerleri.':'.'):''} Referans cihaz ve toleransların bu ölçümde geçerli olduğunu kontrol et.</p>
                  {suggestion.conflict&&<p className="cert-warn">Eski cihaz kaydıyla mevcut kapasite/ölçüm noktaları farklı. Gerçek cihazı kontrol et.</p>}
                  <button type="button" className="secondary small" disabled={busy} onClick={()=>resetAoeDevice(d.id)}>Otomatik bilgileri geri getir</button>
                </div>}
                {pack&&<div className="cert-template-block">
                  <label className="field"><span>Terazi ölçüm paketi (kapasite / çözünürlük)</span><select aria-label={d.asset+' ölçüm paketi'} disabled={busy} value={deviceOverrides[d.id]?.aoePackageId??(shownPackage?aoePackageIdFor(getField(cert,'Çalışma aralığı'),getField(cert,'Çözünürlük')):'')} onChange={e=>chooseAoePackage(d.id,e.target.value)}>
                    <option value="">Ölçüm noktalarından otomatik eşleştir / profil seç</option>
                    {exact.length>0&&<optgroup label="İki noktası eşleşen paketler">{exact.map(p=><option key={p.id} value={p.id}>{p.label}</option>)}</optgroup>}
                    {partial.length>0&&<optgroup label="Tek noktası eşleşen paketler">{partial.map(p=><option key={p.id} value={p.id}>{p.label}</option>)}</optgroup>}
                    {other.length>0&&<optgroup label="Diğer ölçüm paketleri">{other.map(p=><option key={p.id} value={p.id}>{p.label}</option>)}</optgroup>}
                  </select></label>
                  <p className="cert-muted">{deviceOverrides[d.id]?.aoePackageId?'Ölçüm paketi elle seçildi. Kapasite ve çözünürlüğü cihaz üzerinden doğrula.':suggestion?.source==='device'?'Varlık kodundaki önceki kapasite/çözünürlük kullanıldı. Cihazı kontrol et.':suggestion?.source==='certificate'?'İki referans noktası önceki belgelerdeki bir paketle eşleşti. Cihazı kontrol et.':pack.state==='matched'?'İki referans noktası tek bir ölçüm paketiyle eşleşiyor. Kapasite ve çözünürlüğü cihaz üzerinden doğrula.':pack.state==='ambiguous'?'Birden fazla paket uyuyor. Doğru kapasite ve çözünürlüğü listeden seç.':pack.state==='incomplete'?'Otomatik eşleşme için iki farklı pozitif referans değeri gerekir.':'İki referans noktası birlikte tek bir pakete uymuyor. Gerçek cihaz bilgisine göre listeden seç veya elle gir.'}</p>
                  <button type="button" className="secondary small" disabled={busy} onClick={()=>chooseAoePackage(d.id,'')}>Ölçümden yeniden eşleştir</button>
                </div>}
                <div className="cert-subfields">
                <CertificateLocationPicker label="Bulunduğu yer" value={deviceOverrides[d.id]?.location??getField(cert,'Kullanım yeri')} disabled={busy} onChange={v=>setDeviceValue(d.id,'location',v)} onAuto={()=>clearDeviceLocation(d.id)}/>
                {[['manufacturer','İmalatçı','Marka'],['model','Model','Model'],['range','Ölçüm aralığı','Çalışma aralığı'],['resolution','Çözünürlük','Çözünürlük'],['reference','Referans cihaz','Referans']].map(([k,label,field])=><label className="field" key={k}><span>{label}{cert.category==='AOE'&&['range','resolution'].includes(k)?' (g)':''}</span>{k==='reference'&&cert.category==='AOE'?<textarea rows={5} placeholder={referencePlaceholder} disabled={busy} value={deviceOverrides[d.id]?.[k]??getField(cert,field)} onChange={e=>setDeviceValue(d.id,k,e.target.value)}/>:<input disabled={busy} value={deviceOverrides[d.id]?.[k]??getField(cert,field)} onChange={e=>setDeviceValue(d.id,k,e.target.value)}/>}</label>)}
                {cert.category==='AOE'&&AOE_TOLERANCE_FIELDS.map(([k,label],i)=><label className="field" key={k}><span>{label} · Ref: {cert.sections[0].rows[i][1]} g</span><input inputMode="decimal" disabled={busy} value={deviceOverrides[d.id]?.[k]??(cert.sections[0].rows[i][4]==='—'?'':cert.sections[0].rows[i][4].replace(/^±/,''))} onChange={e=>setDeviceValue(d.id,k,e.target.value)}/></label>)}
              </div>{!cert.metadataComplete&&<p className="cert-muted">Eksik: {cert.metadataMissing.join(', ')}</p>}{cert.aoeExtra&&<p className="cert-error">AOE için 2’li föy kullan. Fazladan ölçüm satırları sertifikaya alınmaz.</p>}</details>}

            </div>
          })}</div>}
        </div>
        {configured&&<div className="cert-card">
          <h2>İmza ve onay</h2>
          {kinds.map(kind=>{
            const profile=selectedProfiles[kind],choices=profileChoices[kind]||[];
            return <div className="cert-profile-block" key={kind}>
              <label className="field"><span>{kind} · Aktif imza profili</span><select aria-label={kind+' aktif imza profili'} value={profile?.id||''} disabled={busy} onChange={e=>setProfileIds(prev=>({...prev,[kind]:e.target.value}))}><option value="">İmzasız taslak</option>{choices.map(p=><option key={p.id} value={p.id}>{p.category} · {p.verifierName} / {p.approverName}</option>)}</select></label>
              {profile&&<><div className="cert-artwork-preview">{[['Kaşe',profile.seal],['Doğrulamayı yapan',profile.verifier],['Onaylayan',profile.approver]].map(([name,src])=><div key={name}><span>{name}</span><img src={src} alt={name}/></div>)}</div><p className="cert-muted">Şablon: {profile.source}. Görsel imza, elektronik imza değildir.</p></>}
            </div>;
          })}
          <div className="cert-subfields"><label className="field"><span>Yayımlandığı tarih</span><input type="date" aria-label="Yayımlandığı tarih" value={issueDate} onChange={e=>setIssueDate(e.target.value)} disabled={busy}/></label></div>
          {allProfiles&&<><label className="cert-confirm"><input type="checkbox" checked={confirmed} disabled={busy} onChange={e=>setConfirmed(e.target.checked)}/><span>Seçili belgelerin ölçüm, çevre şartları, cihaz ve şablon bilgilerini kontrol ettim; bu imza ve kaşeleri bu grupta kullanmaya yetkim var.</span></label>{!eligible&&<p className="cert-muted">Yetki kutusunu işaretleyebilirsin. İmzalı PDF için {!issueDate?'yayımlanma tarihini ve ':''}varsa eksik ölçüm, tolerans ve teknik bilgileri tamamla. Ortak konum zorunlu değildir.{confirmed?' Taslak almak için yetki kutusunun işaretini kaldır.':''}</p>}</>}
          <div className="cert-note"><AlertCircle size={17}/><span>{signed?'Yetkili kullanıcı onayıyla şablondaki imza ve kaşe görselleri uygulanacak.':'Onaysız doğrulama taslağı hazırlanır. Eksik bilgiler varsayılmaz.'}</span></div>
        </div>}
      </div>
      <aside className="cert-card cert-summary">
        <h2>Çıktı</h2><div className="cert-total"><strong>{chosen.length}</strong><span>seçili cihaz</span></div>
        <p className="cert-muted">{configured?`${firm} · ${categoryLabel} · ${signed?'İmzalı görsel':'Taslak'}`:'Firma ve föy seç.'}</p>
        {warningCount>0&&<div className="cert-note"><AlertCircle size={17}/><span>{warningCount} cihazda eksik veya geçersiz ölçüm/tolerans var.</span></div>}
        {tdCount>0&&<div className="cert-note"><AlertCircle size={17}/><span>{tdCount} cihaz tolerans dışı. PDF adlarına -TD eklenir; sınırı aşan sapma hücreleri kırmızı olur.</span></div>}
        {incompleteMetadata>0&&<div className="cert-note"><AlertCircle size={17}/><div><span>{incompleteMetadata} cihazda teknik bilgi veya çevre şartları eksik.</span><details><summary>Eksik alanları göster</summary><ul>{incompleteCerts.map(({id,cert})=><li key={id}><b>{cert.asset}</b>: {cert.metadataMissing.join(', ')}</li>)}</ul></details></div></div>}
        {missingLocations>0&&<p className="cert-muted">{missingLocations} cihazın konumu boş; PDF'de boş kalır. Bu durum imza yetkisini engellemez.</p>}
        <button type="button" className="secondary" disabled={!available} onClick={()=>setShowPreview(v=>!v)}><Eye size={17}/>{showPreview?'Önizlemeyi kapat':'Sertifikaları önizle'}</button>
        <button type="button" className="primary" disabled={!available} onClick={()=>generate('pdf')}><Download size={17}/>{busy?'Hazırlanıyor…':chosen.length===1?'PDF oluştur':'Birleşik PDF oluştur'}</button>
        <button type="button" className="secondary" disabled={!available} onClick={()=>generate('zip')}><Package size={17}/> Ayrı PDF’ler (ZIP)</button>
        <p className="cert-muted">Veri cihazında kalır; kayıtlı föyler değiştirilmez.</p>
      </aside>
    </div>
    {error&&<p className="cert-error" role="alert">{error}</p>}
    {showPreview&&current&&<div className="cert-card cert-preview"><div className="cert-row"><h2><Eye size={20}/> PDF önizleme</h2><label className="field"><span>Görüntülenecek cihaz</span><select aria-label="Görüntülenecek cihaz" value={current.id} onChange={e=>setPreviewId(e.target.value)}>{certs.map(c=><option key={c.id} value={c.id}>{c.cert.asset} · {c.cert.category}</option>)}</select></label></div><div className="cert-pages">{images.map((src,i)=><img key={i} src={src} alt={current.cert.asset+' sertifika, sayfa '+(i+1)}/>)}</div></div>}
  </section>;
}
