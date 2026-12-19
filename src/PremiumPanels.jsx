import React,{useMemo,useRef,useState} from 'react';
import {ArrowUpRight,ArrowRight,Clock3,FileText,FolderOpen,Search,Download,Upload,ShieldCheck,ChevronRight,Trash2,Plus,CheckCircle2,AlertCircle,Settings2,X,FileCheck} from 'lucide-react';
import {queryRecords,matchingDevice,recordStats,makeBackup,readBackup,mergeBackup,planBulk,applyBulkPlan,liveDeviation} from './premiumData.js';

const formatDate=v=>v?String(v).split('-').reverse().join('.'):'—';
const modified=v=>v?new Date(v).toLocaleString('tr-TR',{day:'numeric',month:'short',hour:'2-digit',minute:'2-digit'}):'—';
export function Dashboard({records,types,onCreate,onOpen,onRecords,onCertificates,onBackup}){
  const stats=recordStats(records);
  const recent=queryRecords(records).slice(0,5);
  const latest=recent[0];
  return <section className="content premium-home">
    <div className="dashboard-hero">
      <div className="hero-main"><h1>Ölçüm çalışma alanın</h1><p>Föylerini hazırla, ölçümlerini kaydet ve doğrulama belgelerini oluştur.</p><div className="hero-actions">{latest?<button className="primary" onClick={()=>onOpen(latest)}><Clock3 size={17}/> Son föye devam et <ArrowRight size={17}/></button>:<button className="primary" onClick={()=>onCreate('two')}><Plus size={17}/> Yeni 2’li föy</button>}<button className="secondary" onClick={onRecords}><FolderOpen size={17}/> Tüm kayıtlar</button></div></div>
      <div className="hero-stats"><div><span>Kayıtlı föy</span><strong>{records.length}</strong></div><div><span>Toplam cihaz</span><strong>{stats.devices}</strong></div><div><span>Ölçüm çifti tamamlanan cihaz</span><strong>{stats.measured}<small> / {stats.devices}</small></strong></div></div>
    </div>
    <div className="dashboard-section-title"><h2>Yeni föy oluştur</h2><span>Ölçüm türünü seç</span></div>
    <div className="template-grid dashboard-templates">{Object.entries(types).map(([key,t])=>{const Icon=t.icon;return <button key={key} className="template-card" onClick={()=>onCreate(key)}><div className={'tile-icon '+key}><Icon size={24}/></div><strong>{t.label}</strong><span>{t.description}</span><div className="tile-end">Föy oluştur <ArrowUpRight size={18}/></div></button>})}</div>
    <div className="dashboard-lower"><div className="recent-panel"><div className="dashboard-section-title"><h2><Clock3 size={18}/> Son kullanılan föyler</h2><button className="dashboard-link" onClick={onRecords}>Tümü <ChevronRight size={16}/></button></div>{recent.length?recent.map(r=>{const Icon=types[r.type]?.icon||FileText;return <button className="recent-record" key={r.id} onClick={()=>onOpen(r)}><div className="recent-icon"><Icon size={19}/></div><div><b>{r.title}</b><small>{r.devices.length} cihaz · {modified(Math.max(r.modified||0,r.lastOpened||0))}</small></div><ChevronRight size={18}/></button>}):<div className="recent-empty"><FileText size={25}/><b>Henüz föy yok</b><span>Oluşturduğun föyler burada görünecek.</span></div>}</div>
      <div className="dashboard-quick"><h2>Hızlı işlemler</h2><button className="quick-action" onClick={onCertificates}><FileCheck size={23}/><div><b>Sertifika oluştur</b><small>MT ve DT doğrulama belgeleri</small></div><ChevronRight size={17}/></button><button className="quick-action" onClick={onBackup}><ShieldCheck size={23}/><div><b>Yedekleme ve geri yükleme</b><small>Föylerini JSON dosyasında sakla</small></div><ChevronRight size={17}/></button><div className="local-info"><CheckCircle2 size={16}/> Verilerin yalnızca bu tarayıcıda saklanır.</div></div></div>
  </section>;
}

export function RecordsPanel({records,types,onOpen,onCreate,onDelete,onBackup}){
  const [query,setQuery]=useState(''),[type,setType]=useState(''),[sort,setSort]=useState('recent'),[from,setFrom]=useState(''),[to,setTo]=useState(''),[dates,setDates]=useState(false);
  const filtered=useMemo(()=>queryRecords(records,{query,type,sort,from,to}),[records,query,type,sort,from,to]);
  const clear=()=>{setQuery('');setType('');setSort('recent');setFrom('');setTo('')};
  return <section className="content archive-premium"><div className="section-heading"><div><h1>Kayıtlı föyler</h1><p>Föy, müşteri, cihaz kodu veya ölçümü yapan kişiye göre ara.</p></div><div className="archive-actions"><button className="secondary" onClick={onBackup}><ShieldCheck size={17}/> Yedekle / Geri yükle</button><button className="primary" onClick={onCreate}><Plus size={17}/> Yeni föy</button></div></div>
    <div className="archive-filters"><label className="search-box"><Search size={19}/><input aria-label="Föylerde ara" placeholder="Örn. IST-MT222, müşteri veya föy adı" value={query} onChange={e=>setQuery(e.target.value)}/>{query&&<button type="button" aria-label="Aramayı temizle" onClick={()=>setQuery('')}><X size={16}/></button>}</label><label><span>Föy türü</span><select aria-label="Föy türü" value={type} onChange={e=>setType(e.target.value)}><option value="">Tümü</option>{Object.entries(types).map(([key,t])=><option key={key} value={key}>{t.label}</option>)}</select></label><label><span>Sırala</span><select aria-label="Sırala" value={sort} onChange={e=>setSort(e.target.value)}><option value="recent">Son kullanılan</option><option value="oldest">En eski</option><option value="date">Ölçüm tarihi</option><option value="name">Föy adı (A-Z)</option></select></label><button className="secondary date-filter" aria-expanded={dates} onClick={()=>setDates(v=>!v)}><Settings2 size={16}/> Tarih{from||to?' •':''}</button>{dates&&<div className="archive-dates"><label><span>Başlangıç</span><input type="date" value={from} onChange={e=>setFrom(e.target.value)}/></label><label><span>Bitiş</span><input type="date" value={to} onChange={e=>setTo(e.target.value)}/></label></div>}</div>
    <div className="archive-results"><span>{filtered.length} / {records.length} föy</span>{(query||type||from||to||sort!=='recent')&&<button className="dashboard-link" onClick={clear}>Filtreleri temizle</button>}</div>
    {!filtered.length?<div className="empty">{records.length?'Bu filtrelerle eşleşen föy bulunamadı.':'Henüz kayıt yok. İlk föyünü oluşturarak başla.'}</div>:<div className="record-list">{filtered.map(r=>{const index=matchingDevice(r,query);const Icon=types[r.type]?.icon||FileText;return <div className="record archive-record" key={r.id}><div className="record-icon"><Icon size={22}/></div><div className="record-main"><b>{r.title}</b><small>{types[r.type]?.label} · {r.devices.length} cihaz · {formatDate(r.date)}{r.customer?' · '+r.customer:''}</small>{index>=0&&<span className="record-match">Cihaz: {r.devices[index].asset}</span>}</div><button className="secondary" onClick={()=>onOpen(r,index>=0?index:0)}>Devam et <ChevronRight size={16}/></button><button title="Sil" aria-label={r.title+' sil'} className="icon-button danger" onClick={()=>onDelete(r)}><Trash2 size={18}/></button></div>})}</div>}
  </section>;
}

export function BackupPanel({records,onRestore,onExport,makeId,onBack}){
  const input=useRef(null);const [incoming,setIncoming]=useState(null),[name,setName]=useState(''),[mode,setMode]=useState('skip'),[message,setMessage]=useState(null),[busy,setBusy]=useState(false);
  const conflicts=incoming?.filter(r=>records.some(x=>x.id===r.id)).length||0;
  async function load(e){
    const file=e.target.files?.[0];e.target.value='';if(!file)return;
    setIncoming(null);setMessage(null);setBusy(true);
    try{if(file.size>10_000_000)throw Error('Yedek 10 MB sınırını aşıyor.');const r=readBackup(await file.text());setIncoming(r);setName(file.name);}
    catch(error){setMessage({error:true,text:error.message});}finally{setBusy(false)}
  }
  function restore(){
    if(!incoming)return;
    const result=mergeBackup(records,incoming,mode,makeId);
    if(!result.added){setMessage({error:false,text:'Yeni kayıt bulunamadı. Mevcut föyler korundu.'});return;}
    if(!window.confirm(result.added+' föy eklenecek; mevcut föylerin üzerine yazılmayacak. Devam edilsin mi?'))return;
    try{onRestore(result.records);setMessage({error:false,text:result.added+' föy geri yüklendi. '+result.skipped+' mevcut kayıt atlandı.'});setIncoming(null);}
    catch(error){setMessage({error:true,text:error.message});}
  }
  return <section className="content backup-premium"><button className="back" onClick={onBack}>‹ Kayıtlara dön</button><div className="section-heading"><div><h1>Yedekleme ve geri yükleme</h1><p>Föylerini başka bir telefona veya bilgisayara güvenli şekilde taşı.</p></div></div>
    <div className="backup-grid"><div className="backup-card"><div className="tile-icon"><Download size={26}/></div><h2>Yedek al</h2><p>Tüm föyler, cihazlar, ölçümler ve kutu ayarları tek bir JSON dosyasında.</p><p className="backup-count">{records.length} föy</p><button className="primary" onClick={()=>onExport(makeBackup(records))}><Download size={17}/> JSON yedeğini indir</button></div><div className="backup-card"><div className="tile-icon"><Upload size={26}/></div><h2>Geri yükle</h2><p>Föymatik yedek dosyanı seç. Önce içerik kontrol edilir; mevcut kayıtlarının üzerine yazılmaz.</p><input ref={input} type="file" accept=".json,application/json" onChange={load} hidden/><button className="secondary" disabled={busy} onClick={()=>input.current?.click()}><Upload size={17}/> {busy?'Dosya okunuyor…':'Yedek dosyası seç'}</button>{incoming&&<div className="backup-preview"><strong>{name}</strong><span>{incoming.length} föy · {conflicts} eşleşen kayıt</span><label>Mevcut föylerle eşleşenler<select value={mode} onChange={e=>setMode(e.target.value)}><option value="skip">Mevcut olanı koru, atla</option><option value="copy">Yedek kopyası olarak ekle</option></select></label><button className="primary" onClick={restore}>Geri yüklemeyi onayla</button><button className="dashboard-link" onClick={()=>setIncoming(null)}>İptal</button></div>}</div></div>
    {message&&<div role="status" className={'grid-message'+(message.error?' error':'')}>{message.text}</div>}<div className="local-info backup-note"><ShieldCheck size={19}/> Dosya yalnızca senin cihazında işlenir. İmza ve firma ayarları bu föy yedeğinin parçası değildir.</div>
  </section>;
}

export const emptyBulkDraft=()=>({text:'',mode:'pairs',references:[],existing:'skip',review:false});
export function SmartBulk({record,createDevice,onApply,draft,onDraft}){
  const {text,mode,references,existing,review}=draft;
  const setField=(key,value)=>onDraft(p=>({...p,[key]:typeof value==='function'?value(p[key]):value}));
  const setText=v=>setField('text',v),setMode=v=>setField('mode',v),setReferences=v=>setField('references',v),setExisting=v=>setField('existing',v),setReview=v=>setField('review',v);
  const plan=useMemo(()=>planBulk(text,record,{mode,references,existing}),[text,record,mode,references,existing]);
  const counts=Object.fromEntries(['new','fill','skip','error'].map(key=>[key,plan.rows.filter(r=>r.status===key).length]));
  const labels={new:'Yeni',fill:'Boşları doldur',skip:'Atla',error:'Hata'};
  return <div className="bulk-panel smart-bulk"><div className="smart-options"><label>Giriş biçimi<select value={mode} onChange={e=>{setMode(e.target.value);setReview(false)}}><option value="pairs">Cihaz + referans / gösterge çiftleri</option><option value="readings">Cihaz + yalnızca gösterge değerleri</option></select></label><label>Mevcut cihazlar<select value={existing} onChange={e=>{setExisting(e.target.value);setReview(false)}}><option value="skip">Atla (mevcut kayıtları koru)</option><option value="fill">Sadece boş ölçümleri doldur</option></select></label></div>{mode==='readings'&&<div className="common-refs">{record.devices[0].measurements.map((_,i)=><label key={i}>{i+1}. referans<input inputMode="decimal" value={references[i]||''} onChange={e=>{setReferences(v=>{const next=[...v];next[i]=e.target.value;return next});setReview(false)}} placeholder="İsteğe bağlı"/></label>)}</div>}
    <p>Boşluk, Excel sekmesi veya noktalı virgülle ayrılmış satırlar yapıştır. Sadece cihaz kodu da yeterli; boş Excel hücreleri korunur.</p><textarea aria-label="Toplu ölçüm satırları" rows={5} value={text} onChange={e=>{setText(e.target.value);setReview(false)}} placeholder={mode==='pairs'?'IST-MT256 -18 -17.9 90 89.55\nIST-MT257':'IST-MT256 -17.9 89.55\nIST-MT257 -18.1 90.2'}/>
    <button className="secondary" type="button" disabled={!text.trim()} onClick={()=>setReview(true)}><Search size={16}/> Satırları önizle</button>
    {review&&<><div className="bulk-summary"><span>{counts.new} yeni</span><span>{counts.fill} güncelleme</span><span>{counts.skip} atlanacak</span><span className={counts.error?'bulk-errors':''}>{counts.error} hata</span></div>{plan.error&&<div className="grid-message error">{plan.error}</div>}{plan.rows.length>0&&<div className="bulk-review-scroll"><table><thead><tr><th>Satır</th><th>Cihaz</th><th>Durum / ölçümler</th></tr></thead><tbody>{plan.rows.map(r=><tr key={r.line}><td>{r.line}</td><td>{r.asset||'—'}</td><td><b className={'bulk-state '+r.status}>{labels[r.status]}</b>{r.reason&&<small>{r.reason}</small>}{r.measurements.length>0&&<small>{r.measurements.map(m=>(m.ref||'—')+' / '+(m.reading||'—')).join(' · ')}</small>}</td></tr>)}</tbody></table></div>}<button className="primary" type="button" disabled={!!plan.error||!!counts.error||!counts.new&&!counts.fill} onClick={()=>{const result=applyBulkPlan(record,plan,createDevice);onApply(result,counts);setText('');setReview(false)}}><Plus size={17}/> {counts.new+counts.fill} cihazı aktar</button>{counts.error>0&&<small>Önce hatalı satırları düzelt. Hiçbir veri henüz değiştirilmedi.</small>}</>}
    </div>;
}
export function ToleranceControl({value,onChange,type}){
  const invalid=value!==undefined&&String(value).trim()!==''&&(!/^\+?(?:\d+(?:[.,]\d+)?|[.,]\d+)$/.test(String(value).trim())||!Number.isFinite(Number(String(value).replace(',','.'))));
  return <div className="tolerance-control"><label><span>Sapma sınırı ± {type==='scale'?'(g)':''}</span><input aria-label="Sapma sınırı" inputMode="decimal" value={value||''} onChange={e=>onChange(e.target.value)} placeholder="Örn. 2" aria-invalid={invalid||undefined}/></label><small>{invalid?'Sınır pozitif veya sıfır sayı olmalı.':'Gösterge − referans. Sınır girersen aşan değerler işaretlenir; resmi uygunluk kararı değildir.'}</small></div>;
}
export function DeviationBadge({reference,reading,tolerance,prefix='Sapma'}){
  const d=liveDeviation(reference,reading,tolerance);
  return <span className={'deviation-badge '+d.status} title={d.status==='over'?'Girilen sapma sınırı aşıldı':d.status==='within'?'Girilen sapma sınırı içinde':'Gösterge − referans'}><span>{prefix}</span><b>{d.text}</b>{d.status==='over'&&<AlertCircle size={13}/>}</span>;
}
