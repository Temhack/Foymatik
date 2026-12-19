import React,{useCallback,useEffect,useRef,useState} from 'react';
import {ArrowLeft,FileUp,FilePenLine,MousePointer2,SquareDashed,Undo2,Download,ZoomIn,ZoomOut,ShieldCheck,AlertCircle,FileText,LoaderCircle,Plus,Scissors,FileArchive,FileImage,FileSpreadsheet,ScanText,Search,X,Merge,ChevronRight,Check,GripVertical} from 'lucide-react';
import {openPdf,extractPdfRegions} from './pdfEngine.js';
import {clamp,outputName,sourceTextRect} from './pdfEditing.js';
import {movePage,normalizeRotation,parseSplitRanges,effectiveRegions,matchRegions,fileStem} from './pdfWorkspace.js';
import {exportWorkspacePDF,splitWorkspace,exportWorkspaceImages,exportWorkspaceExcel} from './pdfWorkspaceExport.js';
import PdfPageView from './PdfPageView.jsx';
import './pdfEditor.css';

const MB=1024*1024,MAX_FILE=30*MB,MAX_TOTAL=60*MB,MAX_PAGES=150,EMPTY=[];
const TYPES={pdf:'application/pdf',zip:'application/zip'};
const SIZE_OPTIONS={quality:{label:'Yüksek kalite',scale:2.2,quality:.86},balanced:{label:'Dengeli',scale:1.65,quality:.75},small:{label:'Küçük dosya',scale:1.15,quality:.62}};
const readableSize=n=>n>=MB?(n/MB).toFixed(2).replace('.',',')+' MB':Math.max(1,Math.round(n/1024))+' KB';
const originalLayout=(sources,pages,edits)=>{
  const keys=[...new Set(pages.map(p=>p.sourceId))];if(keys.length!==1)return false;
  const key=keys[0];return pages.length===sources[key].doc.numPages&&pages.every((p,i)=>p.sourceId===key&&p.n===i+1&&!p.rotation&&!edits[p.id]?.length);
};
export default function PdfEditor({onFile,onBack,onClearFile}){
  const [sources,setSources]=useState({}),[pages,setPages]=useState([]),[edits,setEdits]=useState({}),[history,setHistory]=useState([]);
  const [ocr,setOcr]=useState({}),[draft,setDraft]=useState(null),[mode,setMode]=useState('text'),[zoom,setZoom]=useState(100);
  const [job,setJob]=useState(''),[status,setStatus]=useState(''),[error,setError]=useState(''),[dirty,setDirty]=useState(false);
  const [dragging,setDragging]=useState(false),[dropTarget,setDropTarget]=useState(null),[dialog,setDialog]=useState(null),[ranges,setRanges]=useState(''),[compression,setCompression]=useState('balanced');
  const [query,setQuery]=useState(''),[results,setResults]=useState(null);
  const picker=useRef(null),appendPicker=useRef(null),sourcesRef=useRef({}),native=useRef({}),serial=useRef(0),dragId=useRef(null),draftRef=useRef(null),workerRef=useRef(null),alive=useRef(true),working=useRef(false);
  const locked=!!job;
  const visibleCount=pages.reduce((n,p)=>n+(edits[p.id]?.length||0),0);
  const activeSources=[...new Set(pages.map(p=>p.sourceId))];
  const name=pages.length?sources[pages[0].sourceId]?.name||'Belge':'Belge';
  const baseName=activeSources.length>1?fileStem(name)+'-birlesik':fileStem(name);
  const onRegions=useCallback((id,items)=>{native.current[id]=items},[]);
  useEffect(()=>{alive.current=true;return()=>{alive.current=false;Object.values(sourcesRef.current).forEach(s=>s.task.destroy().catch(()=>{}));workerRef.current?.terminate().catch(()=>{});};},[]);
  useEffect(()=>{
    if(!dirty&&!draft)return;
    const warn=e=>{e.preventDefault();e.returnValue='';};
    window.addEventListener('beforeunload',warn);return()=>window.removeEventListener('beforeunload',warn);
  },[dirty,draft]);
  function clearDraft(){draftRef.current=null;setDraft(null);}
  function syncDraft(next){draftRef.current=next;setDraft(next);}
  function invalidate(){onClearFile?.();setDirty(true);setResults(null);}
  function remember(nextPages,nextEdits){
    setHistory(h=>[...h.slice(-39),{pages,edits}]);setPages(nextPages);setEdits(nextEdits);invalidate();
  }
  function startJob(label){
    if(working.current)return false;
    working.current=true;setJob(label);setStatus(label);setError('');return true;
  }
  function endJob(){working.current=false;setJob('');}
  async function loadFiles(input,append=false){
    const files=Array.from(input||[]);if(!files.length||working.current)return;
    if(!append&&(dirty||draftRef.current)&&!confirm('Mevcut PDF değişiklikleri kaybolacak. Yeni belge açılsın mı?'))return;
    if(files.some(f=>f.size>MAX_FILE)){setError('Her bir PDF en fazla 30 MB olabilir.');return;}
    const size=files.reduce((n,f)=>n+f.size,0)+(append?Object.values(sourcesRef.current).reduce((n,s)=>n+s.bytes.byteLength,0):0);
    if(size>MAX_TOTAL){setError('Toplam PDF boyutu 60 MB sınırını aşıyor.');return;}
    if(!startJob('PDF açılıyor…'))return;
    const added={},entries=[];
    let pending=null;
    try{
      for(let i=0;i<files.length;i++){
        const file=files[i];setStatus('Dosya '+(i+1)+' / '+files.length+' açılıyor…');
        const bytes=new Uint8Array(await file.arrayBuffer());
        if(!new TextDecoder().decode(bytes.subarray(0,1024)).includes('%PDF-'))throw Error(file.name+' geçerli bir PDF değil.');
        const task=openPdf(bytes);pending=task;let password=false;
        task.onPassword=()=>{password=true;task.destroy().catch(()=>{});};
        let doc;try{doc=await task.promise;}catch(e){if(password)throw Error('Şifreli PDF’ler desteklenmiyor: '+file.name);throw e;}
        if((append?pages.length:0)+entries.length+doc.numPages>MAX_PAGES)throw Error('En fazla 150 sayfa birleştirilebilir.');
        const sourceId='src-'+(++serial.current);added[sourceId]={task,doc,bytes,name:file.name};pending=null;
        for(let n=1;n<=doc.numPages;n++){
          const pdfPage=await doc.getPage(n),v=pdfPage.getViewport({scale:1});
          if(!Number.isFinite(v.width)||!Number.isFinite(v.height)||v.width<=0||v.height<=0)throw Error('Geçersiz sayfa boyutu.');
          entries.push({id:'p-'+(++serial.current),sourceId,n,width:v.width,height:v.height,rotation:0});
        }
      }
      if(!alive.current)throw Error('Çalışma kapatıldı.');
      const previous=sourcesRef.current,next=append?{...previous,...added}:added;
      sourcesRef.current=next;setSources(next);clearDraft();setDialog(null);setMode('text');onClearFile?.();setError('');setResults(null);
      if(append){remember([...pages,...entries],edits);setStatus(entries.length+' sayfa eklendi. PDF kaydet ile birleştir.');}
      else{setPages(entries);setEdits({});setHistory([]);setOcr({});native.current={};setDirty(files.length>1);setZoom(100);setStatus(files.length>1?'PDF’ler birleştirmeye hazır.':'PDF açıldı. Yazıyı çift tıkla.');Object.values(previous).forEach(s=>s.task.destroy().catch(()=>{}));}
    }catch(e){pending?.destroy().catch(()=>{});Object.values(added).forEach(s=>s.task.destroy().catch(()=>{}));setError(e.message||'PDF açılamadı.');}
    finally{endJob();if(picker.current)picker.current.value='';if(appendPicker.current)appendPicker.current.value='';}
  }
  function beginEdit(entry,item){
    if(working.current)return;
    // Apply a previous open edit before opening the new one.
    if(draftRef.current&&draftRef.current.pageId!==entry.id)applyDraft();
    syncDraft({...item,sourceRect:sourceTextRect(item),pageId:entry.id,initial:{...item}});
    setMode('text');setStatus('');
  }
  function updateDraft(patch){if(draftRef.current)syncDraft({...draftRef.current,...patch});}
  function applyDraft(){
    const current=draftRef.current;if(!current)return;
    const entry=pages.find(p=>p.id===current.pageId);clearDraft();
    if(!entry||working.current)return;
    const {initial,pageId,...rest}=current;
    const ready={...rest,text:String(rest.text??''),fontSize:clamp(Number(rest.fontSize)||10,.5,200),w:clamp(Number(rest.w)||1,1,entry.width),h:clamp(Number(rest.h)||1,1,entry.height)};
    const fields=['text','fontSize','x','y','w','h','color','background','family','bold','italic','align'];
    if(ready.kind!=='manual'&&fields.every(k=>ready[k]===initial[k]))return;
    const list=edits[pageId]||EMPTY;
    if(ready.kind==='manual'&&list.some(e=>e.id===ready.id)&&fields.every(k=>ready[k]===initial[k]))return;
    remember(pages,{...edits,[pageId]:[...list.filter(e=>e.id!==ready.id),ready]});setStatus('Metin değişikliği uygulandı.');
  }
  function moveText(entry,item,next){
    if(locked||!edits[entry.id]?.some(e=>e.id===item.id))return;
    if(Math.abs(item.x-next.x)<.001&&Math.abs(item.y-next.y)<.001)return;
    remember(pages,{...edits,[entry.id]:edits[entry.id].map(e=>e.id===item.id?next:e)});
    setStatus('Metin taşındı. Geri al ile önceki konuma dönebilirsin.');
  }
  function restoreDraft(){
    const current=draftRef.current;if(!current)return;clearDraft();
    remember(pages,{...edits,[current.pageId]:(edits[current.pageId]||EMPTY).filter(e=>e.id!==current.id)});setStatus('Orijinal metin geri getirildi.');
  }
  function undo(){
    if(locked||!history.length)return;clearDraft();const last=history.at(-1);setPages(last.pages);setEdits(last.edits);setHistory(h=>h.slice(0,-1));invalidate();setStatus('Son işlem geri alındı.');
  }
  function rotate(id,angle){if(locked)return;clearDraft();remember(pages.map(p=>p.id===id?{...p,rotation:normalizeRotation(p.rotation+angle)}:p),edits);}
  function remove(id){if(locked||pages.length<=1)return;clearDraft();remember(pages.filter(p=>p.id!==id),edits);setStatus('Sayfa silindi. Geri al ile geri getirebilirsin.');}
  function move(id,step){if(locked)return;const i=pages.findIndex(p=>p.id===id),target=pages[i+step];if(target){clearDraft();remember(movePage(pages,id,target.id),edits);}}
  function dragStart(e,id){if(locked){e.preventDefault();return;}dragId.current=id;setDropTarget(id);e.dataTransfer.effectAllowed='move';e.dataTransfer.setData('text/plain',id);}
  function dragEnd(){dragId.current=null;setDropTarget(null);}
  function drop(id){if(dragId.current&&dragId.current!==id&&!locked){clearDraft();remember(movePage(pages,dragId.current,id),edits);setStatus('Sayfa sırası değiştirildi.');}dragEnd();}
  async function getItems(entry){
    if(!Object.hasOwn(native.current,entry.id))native.current[entry.id]=await extractPdfRegions(sources[entry.sourceId].doc,entry.n);
    return effectiveRegions(native.current[entry.id],ocr[entry.id],edits[entry.id]);
  }
  async function find(){
    if(!query.trim()){setResults(null);return;}
    if(!startJob('Metin aranıyor…'))return;
    try{
      const found={};let n=0;
      for(const entry of pages){setStatus('Aranıyor: '+(++n)+' / '+pages.length);const matches=matchRegions(await getItems(entry),query);
        if(matches.length)found[entry.id]={ids:matches.map(m=>m.id),snippet:matches.map(m=>m.text).join(' ').slice(0,130)};
      }
      setMode('text');setResults(found);const first=pages.find(p=>found[p.id]);
      setStatus(first?Object.keys(found).length+' sayfada eşleşme bulundu.':'Metin bulunamadı. Taranmış sayfalarda önce OCR çalıştır.');
    }catch(e){setError('Arama yapılamadı: '+e.message);}finally{endJob();}
  }
  const progress=label=>(n,total)=>setStatus(label+' '+n+' / '+total);
  async function perform(kind){
    if(!pages.length||working.current)return;
    let groups;
    if(kind==='split'){try{groups=parseSplitRanges(ranges,pages.length);}catch(e){setError(e.message);return;}}
    if(!startJob(kind==='ocr'?'OCR hazırlanıyor…':'Çıktı hazırlanıyor…'))return;
    onClearFile?.();setDialog(null);clearDraft();
    try{
      let output;
      if(kind==='save'){
        const blob=originalLayout(sources,pages,edits)?new Blob([sources[pages[0].sourceId].bytes],{type:TYPES.pdf}):await exportWorkspacePDF(sources,pages,edits,{onProgress:progress('PDF hazırlanıyor:')});
        output={blob,name:activeSources.length>1?baseName+'.pdf':outputName(name),mime:TYPES.pdf};
        setDirty(false);setStatus('Yeni PDF hazır · '+readableSize(blob.size)+'.');
      }else if(kind==='split'){
        const blob=await splitWorkspace(sources,pages,edits,groups,baseName,progress('Bölünüyor:'));
        output={blob,name:baseName+'-bolunmus.zip',mime:TYPES.zip};setStatus(groups.length+' ayrı PDF hazır.');
      }else if(kind==='compress'){
        const regular=originalLayout(sources,pages,edits)?new Blob([sources[pages[0].sourceId].bytes],{type:TYPES.pdf}):await exportWorkspacePDF(sources,pages,edits,{onProgress:progress('Normal PDF ölçülüyor:')});
        const compact=await exportWorkspacePDF(sources,pages,edits,{compression:SIZE_OPTIONS[compression],onProgress:progress('Sıkıştırılıyor:')});
        const smaller=compact.size<regular.size,blob=smaller?compact:regular;
        output={blob,name:baseName+(smaller?'-sikistirildi.pdf':'-optimize.pdf'),mime:TYPES.pdf};
        setStatus(smaller?readableSize(regular.size)+' → '+readableSize(blob.size)+' · %'+Math.round((1-blob.size/regular.size)*100)+' küçüldü.':'Dosya zaten küçük; sıkıştırma fayda sağlamadı. Daha küçük normal PDF korundu.');
      }else if(kind==='png'||kind==='jpg'){
        output=await exportWorkspaceImages(sources,pages,edits,kind,baseName,progress('Görsel hazırlanıyor:'));setStatus(pages.length+' sayfanın '+kind.toUpperCase()+' çıktısı hazır.');
      }else if(kind==='excel'){
        const result=await exportWorkspaceExcel(pages,getItems,progress('Excel hazırlanıyor:'));
        output={...result,name:baseName+'.xlsx'};setStatus('Excel hazır.'+(result.noText?' '+result.noText+' sayfada metin yok; OCR önerilir.':' Tablo düzenini kontrol et.'));
      }
      if(output)onFile(output.blob,output.name,output.mime);
    }catch(e){console.error(e);setError('İşlem tamamlanamadı: '+(e.message||String(e)));}finally{endJob();}
  }
  async function runOcr(selected){
    if(!selected.length||!startJob('OCR başlatılıyor…'))return;
    setDialog(null);clearDraft();
    try{
      const {recognizePdfPages}=await import('./pdfOcr.js');let recognized=0;
      await recognizePdfPages(sources,selected,{
        onProgress:(n,total,phase,p)=>setStatus('OCR '+n+' / '+total+' · '+(phase==='recognizing text'?'Yazılar tanınıyor':phase==='rendering'?'Sayfa hazırlanıyor':'Dil motoru hazırlanıyor')+(Number.isFinite(p)?' %'+Math.round(p*100):'')),
        onPage:(id,items)=>{recognized+=items.length;setOcr(prev=>({...prev,[id]:items}));},onWorker:w=>{workerRef.current=w;}
      });
      setResults(null);setMode('text');setStatus(recognized+' kelime tanındı. Yazıları kontrol et; çift tıklayarak düzenleyebilir, arayabilir veya Excel’e aktarabilirsin.');
    }catch(e){console.error(e);setError('OCR tamamlanamadı: '+(e.message||String(e)));}finally{endJob();}
  }
  function scrollTo(id){document.getElementById('pdf-page-'+id)?.scrollIntoView({behavior:'smooth',block:'start'});}
  const chooseMode=next=>{if(draftRef.current)applyDraft();setMode(next);if(next==='region')setStatus('Sayfada düzenlemek istediğin alanın etrafına kutu çiz.');};
  const searchCount=results?Object.keys(results).length:0;
  return <section className="content pdf-editor">
    <header className="section-heading pdf-editor-title"><div><h1><FilePenLine size={24}/> PDF Düzenleme</h1><p>PDF’leri düzenle, birleştir, dönüştür ve cihazında kaydet.</p></div><button className="secondary" onClick={onBack}><ArrowLeft size={16}/> Ana ekran</button></header>
    <input ref={picker} type="file" multiple accept=".pdf,application/pdf" hidden onChange={e=>loadFiles(e.target.files,false)}/>
    <input ref={appendPicker} type="file" multiple accept=".pdf,application/pdf" hidden onChange={e=>loadFiles(e.target.files,true)}/>
    {error&&<div role="alert" className="pdf-message pdf-error"><AlertCircle size={17}/><span>{error}</span><button aria-label="Hatayı kapat" onClick={()=>setError('')}><X size={16}/></button></div>}
    {!pages.length?<div className={'pdf-drop '+(dragging?'is-dragging':'')} onDragOver={e=>{e.preventDefault();setDragging(true)}} onDragLeave={()=>setDragging(false)} onDrop={e=>{e.preventDefault();setDragging(false);loadFiles(e.dataTransfer.files,false)}}>
      <div className="pdf-drop-icon">{locked?<LoaderCircle className="pdf-spin" size={32}/>:<FileUp size={32}/>}</div>
      <h2>{locked?'PDF açılıyor…':'PDF dosyalarını seç'}</h2><p>Bir veya birden fazla PDF yükle. Dosya başına 30 MB · toplam 60 MB · 150 sayfa.</p>
      <button className="primary" disabled={locked} onClick={()=>picker.current.click()}><FileUp size={18}/> PDF seç</button>
      <small><ShieldCheck size={15}/> Belgelerin cihazında işlenir; sunucuya yüklenmez.</small>{locked&&<span role="status">{status}</span>}
    </div>:<>
      <div className="pdf-filebar"><div className="pdf-file-info"><FileText size={24}/><div><b title={name}>{name}{activeSources.length>1?' + '+(activeSources.length-1)+' PDF':''}</b><small>{pages.length} sayfa · {visibleCount} metin değişikliği {dirty?' · Kaydedilmedi':''}</small></div></div>
      <div className="pdf-file-actions"><button className="secondary" disabled={locked} onClick={()=>picker.current.click()}><FileUp size={16}/> Yeni PDF</button><button className="secondary" disabled={locked} onClick={()=>appendPicker.current.click()}><Merge size={17}/> PDF ekle / birleştir</button><button className="primary" disabled={locked} onClick={()=>perform('save')}><Download size={17}/> PDF kaydet</button></div></div>
      <div className="pdf-command">
        <div className="pdf-command-row">
          <div className="pdf-tool-group"><button disabled={locked} className={'pdf-tool '+(mode==='text'?'active':'')} onClick={()=>chooseMode('text')} aria-pressed={mode==='text'}><MousePointer2 size={17}/> Metni düzenle</button><button disabled={locked} className={'pdf-tool '+(mode==='region'?'active':'')} onClick={()=>chooseMode('region')} aria-pressed={mode==='region'}><SquareDashed size={17}/> Alan seç / yazı ekle</button><button className="pdf-tool" disabled={locked||!history.length} onClick={undo}><Undo2 size={17}/> Geri al</button></div>
          <div className="pdf-tool-group"><button className="pdf-tool" disabled={locked} onClick={()=>{setRanges('');setDialog('split')}}><Scissors size={17}/> Böl</button><button className="pdf-tool" disabled={locked} onClick={()=>setDialog('compress')}><FileArchive size={17}/> Sıkıştır</button><button className="pdf-tool" disabled={locked} onClick={()=>setDialog('convert')}><FileImage size={17}/> Dönüştür</button><button className="pdf-tool" disabled={locked} onClick={()=>setDialog('ocr')}><ScanText size={17}/> OCR</button></div>
        </div>
        <div className="pdf-command-row pdf-search-row">
          <form className="pdf-search" onSubmit={e=>{e.preventDefault();find();}}><Search size={17}/><input aria-label="PDF içinde ara" value={query} placeholder="PDF içinde metin ara…" onChange={e=>{setQuery(e.target.value);setResults(null)}} disabled={locked}/>{query&&<button className="pdf-icon" type="button" disabled={locked} aria-label="Aramayı temizle" onClick={()=>{setQuery('');setResults(null)}}><X size={15}/></button>}<button className="secondary" disabled={locked||!query.trim()} type="submit">Ara</button></form>
          <div className="pdf-tool-group pdf-zoom-group"><button className="pdf-icon" disabled={locked||zoom<=75} onClick={()=>setZoom(z=>Math.max(75,z-25))} aria-label="Uzaklaştır"><ZoomOut size={17}/></button><button className="pdf-zoom" onClick={()=>setZoom(100)} title="Yakınlaştırmayı sıfırla">{zoom}%</button><button className="pdf-icon" disabled={locked||zoom>=250} onClick={()=>setZoom(z=>Math.min(250,z+25))} aria-label="Yakınlaştır"><ZoomIn size={17}/></button><span className="pdf-total">{pages.length} sayfa</span></div>
        </div>
        <div className="pdf-order-row"><span>Sayfa sırası</span><div className="pdf-order-strip" aria-label="Sayfa sırasını sürükleyerek değiştir">{pages.map((p,i)=><button type="button" key={p.id} draggable={!locked} disabled={locked} className={'pdf-order-chip '+(dropTarget===p.id&&dragId.current!==p.id?'drop-target':'')} title={sources[p.sourceId].name+' · orijinal sayfa '+p.n} aria-label={'Sırala: sayfa '+(i+1)} onClick={()=>scrollTo(p.id)} onDragStart={e=>dragStart(e,p.id)} onDragEnd={dragEnd} onDragOver={e=>{if(dragId.current&&!locked){e.preventDefault();e.dataTransfer.dropEffect='move';setDropTarget(p.id)}}} onDrop={e=>{e.preventDefault();drop(p.id)}}><GripVertical size={13}/>{i+1}{p.rotation? <span className="pdf-order-rotation">↻</span>:null}</button>)}</div></div>
        {results&&<div className="pdf-search-results"><strong>{searchCount?searchCount+' sayfada eşleşme':'Eşleşme bulunamadı'}</strong>{pages.map((p,i)=>results[p.id]&&<button key={p.id} onClick={()=>scrollTo(p.id)}><span>Sayfa {i+1} · {results[p.id].snippet}</span><ChevronRight size={14}/></button>)}</div>}
        {(job||status)&&<div className={'pdf-job-status '+(job?'working':'')} role="status">{job?<LoaderCircle size={15} className="pdf-spin"/>:<Check size={15}/>}<span>{status||job}</span></div>}
      </div>
      <div className="pdf-stack-hint"><span>{mode==='region'?'Sayfada bir kutu çiz; yazıyı doğrudan o alana ekle.':'Yazıya çift tıkla (telefonda dokun); kaydettiğin altın çerçeveli metni sürükleyerek taşı.'}</span><span>{pages.length} sayfa</span></div>
      <div className="pdf-page-stack">{pages.map((entry,index)=><PdfPageView key={entry.id} entry={entry} index={index} total={pages.length} source={sources[entry.sourceId]} edits={edits[entry.id]||EMPTY} ocr={ocr[entry.id]||EMPTY} ocrDone={Object.hasOwn(ocr,entry.id)} mode={mode} zoom={zoom} locked={locked} draft={draft?.pageId===entry.id?draft:null} searchHits={results?.[entry.id]?.ids||EMPTY} dropTarget={dropTarget===entry.id&&dragId.current!==entry.id}
        onRegions={onRegions} onMoveText={moveText} onEdit={beginEdit} onUpdate={updateDraft} onApply={applyDraft} onCancel={clearDraft} onRestore={restoreDraft} onRotate={rotate} onDelete={remove} onMove={move} onDragStart={dragStart} onDragEnd={dragEnd} onDragOver={id=>{if(dragId.current)setDropTarget(id)}} onDrop={drop} onOcr={entry=>runOcr([entry])} onStatus={setStatus}/>)}</div>
    </>}
    <details className="pdf-note"><summary><ShieldCheck size={17}/> PDF düzenleme hakkında</summary><p>İşlemler cihazında yapılır. Çalışma bellekten yürütülür; kaydetmeden sekmeyi kapatma. Metni değiştirilen sayfalar ve sıkıştırılmış sayfalar görüntüye dönüştürülür; diğer sayfalar PDF içeriğinden kopyalanır. İmza, form ve belgeye özgü özellikler korunmayabilir. OCR Türkçe ve İngilizce yazıları tanır, hatalı okuyabilir ve sonuçları arama, düzenleme ve Excel aktarımında kullanır; PDF’ye otomatik aranabilir metin katmanı eklemez. Excel aktarımı sayfadaki metin konumlarından tablo tahmin eder. Yalnızca düzenleme yetkin olan belgeleri kullan.</p></details>
    {dialog&&<div className="pdf-dialog-backdrop" onPointerDown={e=>{if(e.target===e.currentTarget)setDialog(null)}}><section className="pdf-dialog" role="dialog" aria-modal="true" aria-label={dialog==='split'?'PDF böl':dialog==='compress'?'PDF sıkıştır':dialog==='convert'?'PDF dönüştür':'OCR'}><header><h2>{dialog==='split'?'PDF böl':dialog==='compress'?'PDF sıkıştır':dialog==='convert'?'PDF dönüştür':'Yazıları tanı (OCR)'}</h2><button className="pdf-icon" aria-label="Pencereyi kapat" onClick={()=>setDialog(null)}><X size={20}/></button></header>
      {dialog==='split'&&<><p>Mevcut sayfa sırasına göre aralıkları yaz. Her aralık ayrı bir PDF olarak ZIP dosyasına eklenir.</p><label>Sayfa aralıkları ({pages.length} sayfa)<input autoFocus value={ranges} onChange={e=>setRanges(e.target.value)} placeholder="Örn. 1-2, 3, 4-5"/></label><small>Boş bırakırsan her sayfa ayrı PDF olur.</small><button className="primary" onClick={()=>perform('split')}><Scissors size={17}/> Ayrı PDF’ler oluştur (ZIP)</button></>}
      {dialog==='compress'&&<><p>Görüntü kalitesini seç. Sıkıştırma tüm sayfaları görsele dönüştürür; seçilebilir metin ve dijital imza korunmaz. Orijinalden büyük çıkarsa daha küçük olan normal PDF verilir.</p><div className="pdf-compression-options">{Object.entries(SIZE_OPTIONS).map(([key,value])=><label key={key}><input type="radio" name="compression" checked={compression===key} onChange={()=>setCompression(key)}/>{value.label}</label>)}</div><button className="primary" onClick={()=>perform('compress')}><FileArchive size={17}/> Sıkıştır ve kaydet</button></>}
      {dialog==='convert'&&<><p>Tüm sayfaları mevcut sırayla dışa aktar. PNG/JPG çok sayfada ZIP olarak hazırlanır. Excel metin konumlarından sütunları tahmin eder; taranmış belgelerde önce OCR kullan.</p><div className="pdf-convert-options"><button className="secondary" onClick={()=>perform('excel')}><FileSpreadsheet size={20}/> Excel (.xlsx)</button><button className="secondary" onClick={()=>perform('png')}><FileImage size={20}/> PNG görseller</button><button className="secondary" onClick={()=>perform('jpg')}><FileImage size={20}/> JPG görseller</button></div></>}
      {dialog==='ocr'&&<><p>Türkçe ve İngilizce yazıları tarayıcı içinde tanır. İlk kullanımda dil motoru yüklenir, uzun belgelerde işlem zaman alabilir. Tanınan değerleri mutlaka gözden geçir.</p><button className="primary" onClick={()=>runOcr(pages)}><ScanText size={17}/> Tüm sayfaları tanı ({pages.length})</button><small>Yalnızca bir sayfayı tanımak için o sayfanın başlığındaki OCR düğmesini kullan.</small></>}
    </section></div>}
  </section>;
}
