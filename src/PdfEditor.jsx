import React,{useEffect,useRef,useState} from 'react';
import {ArrowLeft,FileUp,FilePenLine,MousePointer2,SquareDashed,Undo2,Download,ChevronLeft,ChevronRight,ZoomIn,ZoomOut,Trash2,X,Check,ShieldCheck,AlertCircle,FileText,LoaderCircle} from 'lucide-react';
import {openPdf,renderPdfPage,drawPreview,exportEditedPDF} from './pdfEngine.js';
import {FONTS,clamp,regionBetween,pageEdits,outputName,sampleBackground} from './pdfEditing.js';
import './pdfEditor.css';

const LIMIT=30*1024*1024;
export default function PdfEditor({onFile,onBack,onClearFile}) {
  const [file,setFile]=useState(null),[doc,setDoc]=useState(null),[page,setPage]=useState(1);
  const [source,setSource]=useState(null),[loading,setLoading]=useState(false),[rendering,setRendering]=useState(false);
  const [error,setError]=useState(''),[status,setStatus]=useState(''),[edits,setEdits]=useState([]),[history,setHistory]=useState([]);
  const [draft,setDraft]=useState(null),[mode,setMode]=useState('text'),[region,setRegion]=useState(null),[zoom,setZoom]=useState(100);
  const [exporting,setExporting]=useState(false),[dragging,setDragging]=useState(false);
  const picker=useRef(null),canvas=useRef(null),paper=useRef(null),loadingTask=useRef(null),loadId=useRef(0),bytes=useRef(null),drag=useRef(null),inspector=useRef(null);
  const id=useRef(0),activeRender=useRef(null);
  const changes=pageEdits(edits,page),items=source?.items||[];
  const editedPages=new Set(edits.map(e=>e.page)).size;
  const locked=loading||exporting;
  const busy=locked||rendering;
  useEffect(()=>()=>{loadId.current++;activeRender.current?.cancel();loadingTask.current?.destroy().catch(()=>{});},[]);
  useEffect(()=>{
    if(!edits.length)return;
    const warn=e=>{e.preventDefault();e.returnValue='';};
    window.addEventListener('beforeunload',warn);return()=>window.removeEventListener('beforeunload',warn);
  },[edits.length]);
  useEffect(()=>{
    if(!doc)return;
    let cancelled=false,rendered=null,task=null;
    setSource(null);setRendering(true);setDraft(null);setRegion(null);drag.current=null;setError('');
    renderPdfPage(doc,page,2,true,t=>{task=t;activeRender.current=t;if(cancelled)t.cancel();}).then(result=>{
      rendered=result;
      if(cancelled){result.canvas.width=0;result.canvas.height=0;return;}
      setSource({...result,page,doc});
    }).catch(e=>{if(!cancelled)setError('Sayfa görüntülenemedi: '+(e.message||'Bilinmeyen hata'));}).finally(()=>{
      if(!cancelled)setRendering(false);
      if(activeRender.current===task)activeRender.current=null;
    });
    return()=>{cancelled=true;task?.cancel();if(rendered){rendered.canvas.width=0;rendered.canvas.height=0;}};
  },[doc,page]);
  useEffect(()=>{if(source?.page===page&&source?.doc===doc&&source.canvas.width>0)drawPreview(canvas.current,source,changes);},[source,edits,page,doc]);
  async function load(fileToLoad) {
    if(!fileToLoad||locked)return;
    if(fileToLoad.size>LIMIT){setError('PDF dosyası en fazla 30 MB olabilir.');return;}
    if(edits.length&&!window.confirm('Bu PDF üzerindeki değişiklikler silinecek. Yeni dosya açılsın mı?'))return;
    const request=++loadId.current;
    setLoading(true);setError('');setStatus('');
    let task;
    try {
      const data=new Uint8Array(await fileToLoad.arrayBuffer());
      if(!new TextDecoder().decode(data.subarray(0,1024)).includes('%PDF-'))throw new Error('Geçerli bir PDF dosyası seç.');
      task=openPdf(data);let password=false;
      task.onPassword=()=>{password=true;task.destroy().catch(()=>{});};
      let next;
      try{next=await task.promise;}catch(e){if(password)throw new Error('Şifre korumalı PDF’ler bu beta sürümünde desteklenmiyor.');throw e;}
      if(request!==loadId.current){await task.destroy();return;}
      if(next.numPages>150)throw new Error('Tek dosyada en fazla 150 sayfa düzenlenebilir.');
      activeRender.current?.cancel();
      const old=loadingTask.current;loadingTask.current=task;
      onClearFile?.();setDoc(next);bytes.current=data;setFile(fileToLoad);setPage(1);setSource(null);setEdits([]);setHistory([]);setDraft(null);setMode('text');setZoom(100);
      if(old)old.destroy().catch(()=>{});
    }catch(e){task?.destroy().catch(()=>{});if(request===loadId.current)setError(e.message||'PDF açılamadı.');}
    finally{if(request===loadId.current)setLoading(false);if(picker.current)picker.current.value='';}
  }
  function showInspector(){if(window.innerWidth<=700)requestAnimationFrame(()=>inspector.current?.scrollIntoView({block:"nearest",behavior:"instant"}));}
  function select(item) {
    if(busy||!source)return;
    const existing=changes.find(e=>e.id===item.id);
    const selected=existing||{...item,page,background:sampleBackground(source.canvas.getContext('2d'),item,source.scale)};
    setDraft({...selected});setStatus('');setRegion(null);setMode('text');showInspector();
  }
  function remember(next) {
    onClearFile?.();setHistory(prev=>[...prev.slice(-39),edits]);setEdits(next);
  }
  function apply() {
    if(!draft||busy)return;
    const ready={...draft,text:String(draft.text??''),fontSize:clamp(Number(draft.fontSize)||10,.5,200),w:clamp(Number(draft.w)||1,1,source.viewport.width),h:clamp(Number(draft.h)||1,1,source.viewport.height)};
    remember([...edits.filter(e=>!(e.id===ready.id&&e.page===page)),ready]);
    setDraft(ready);setMode('text');setStatus('Değişiklik sayfaya uygulandı.');
  }
  function restore() {
    if(!draft||busy)return;
    const existing=changes.some(e=>e.id===draft.id);
    if(existing)remember(edits.filter(e=>!(e.id===draft.id&&e.page===page)));
    setDraft(null);setStatus(existing?'Orijinal alan geri getirildi.':'');setRegion(null);
  }
  function undo() {
    if(!history.length||busy)return;
    onClearFile?.();setEdits(history.at(-1));setHistory(history.slice(0,-1));setDraft(null);setRegion(null);setStatus('Son işlem geri alındı.');
  }
  function turn(n) {
    if(!doc||busy||n<1||n>doc.numPages||n===page)return;
    setPage(n);setStatus('');
  }
  function point(e) {
    const rect=paper.current.getBoundingClientRect();
    return {x:clamp((e.clientX-rect.left)/rect.width*source.viewport.width,0,source.viewport.width),y:clamp((e.clientY-rect.top)/rect.height*source.viewport.height,0,source.viewport.height)};
  }
  function startRegion(e) {
    if(mode!=='region'||busy||!source||e.button!==0)return;
    e.preventDefault();e.currentTarget.setPointerCapture(e.pointerId);
    const p=point(e);drag.current={start:p,pointerId:e.pointerId};setRegion({x:p.x,y:p.y,w:0,h:0});setDraft(null);
  }
  function moveRegion(e) {
    if(!drag.current||drag.current.pointerId!==e.pointerId)return;
    setRegion(regionBetween(drag.current.start,point(e),source.viewport));
  }
  function finishRegion(e) {
    if(!drag.current||drag.current.pointerId!==e.pointerId)return;
    const rect=regionBetween(drag.current.start,point(e),source.viewport);
    drag.current=null;setRegion(null);
    if(rect.w<3||rect.h<3){setStatus('Metin için biraz daha geniş bir alan çiz.');return;}
    const newBox={id:'manual-'+(++id.current),kind:'manual',page,...rect,angle:0,ascent:.8,text:'',original:'',fontSize:Math.min(14,rect.h*.8),family:'sans',color:'#000000',align:'left',bold:false,italic:false};
    setDraft({...newBox,background:sampleBackground(source.canvas.getContext('2d'),newBox,source.scale)});setStatus('Alan seçildi. Yeni metni yaz ve uygula.');setMode('text');showInspector();
  }
  async function save() {
    if(!doc||!edits.length||busy)return;
    setExporting(true);setError('');setDraft(null);
    try{
      const blob=await exportEditedPDF(doc,bytes.current,edits,(n,total)=>setStatus('PDF hazırlanıyor: '+n+' / '+total));
      onFile(blob,outputName(file.name),'application/pdf');setStatus('Yeni PDF hazır. Orijinal dosya değişmedi.');
    }catch(e){console.error(e);setError('PDF kaydedilemedi: '+(e.message||'Bilinmeyen hata'));}
    finally{setExporting(false);}
  }
  const boxStyle=b=>({left:(b.x/source.viewport.width*100)+'%',top:(b.y/source.viewport.height*100)+'%',width:(b.w/source.viewport.width*100)+'%',height:(b.h/source.viewport.height*100)+'%',transform:'rotate('+((b.angle||0)*180/Math.PI)+'deg)'});
  const update=patch=>setDraft(d=>({...d,...patch}));
  const currentItems=items.map(i=>changes.find(c=>c.id===i.id)||i).concat(changes.filter(c=>c.kind==='manual'));
  return <section className="content pdf-editor">
    <header className="section-heading pdf-editor-title"><div><h1><FilePenLine size={24}/> PDF Düzenleme <span className="pdf-beta">Beta</span></h1><p>Bir PDF aç, metni seçip değiştir ve yeni dosyayı kaydet.</p></div><button className="secondary" onClick={onBack}><ArrowLeft size={16}/> Ana ekran</button></header>
    <input ref={picker} type="file" accept=".pdf,application/pdf" hidden onChange={e=>load(e.target.files?.[0])}/>
    {error&&<div role="alert" className="pdf-message pdf-error"><AlertCircle size={17}/><span>{error}</span><button aria-label="Hatayı kapat" onClick={()=>setError('')}><X size={16}/></button></div>}
    {!doc?<div className={'pdf-drop '+(dragging?'is-dragging':'')} onDragOver={e=>{e.preventDefault();setDragging(true)}} onDragLeave={()=>setDragging(false)} onDrop={e=>{e.preventDefault();setDragging(false);load(e.dataTransfer.files?.[0])}}>
      <div className="pdf-drop-icon">{loading?<LoaderCircle className="pdf-spin" size={32}/>:<FileUp size={32}/>}</div>
      <h2>{loading?'PDF açılıyor…':'Düzenlenecek PDF’yi seç'}</h2><p>Dosyayı buraya sürükle veya cihazından seç. En fazla 30 MB / 150 sayfa.</p>
      <button className="primary" disabled={loading} onClick={()=>picker.current.click()}><FileUp size={18}/> PDF seç</button>
      <small><ShieldCheck size={15}/> Dosya cihazında işlenir; sunucuya yüklenmez.</small><small className="pdf-limitation">Düzenlenen sayfalar görüntü olarak kaydedilir. Dijital imzalar ve seçilebilir metin korunmaz.</small>
    </div>:<>
      <div className="pdf-filebar"><div className="pdf-file-info"><FileText size={22}/><div><b title={file?.name}>{file?.name}</b><small>{doc.numPages} sayfa · {edits.length} değişiklik · {editedPages} düzenlenen sayfa</small></div></div><div className="pdf-file-actions"><button className="secondary" disabled={locked} onClick={()=>picker.current.click()}><FileUp size={17}/> Başka PDF</button><button className="primary" disabled={busy||!edits.length} onClick={save}><Download size={17}/>{exporting?'Hazırlanıyor…':'PDF kaydet'}</button></div></div>
      <div className="pdf-tools">
        <div className="pdf-tool-group"><button disabled={busy} className={mode==='text'?'pdf-tool active':'pdf-tool'} onClick={()=>{setMode('text');setRegion(null)}} aria-pressed={mode==='text'}><MousePointer2 size={17}/> Metin seç</button><button disabled={busy} className={mode==='region'?'pdf-tool active':'pdf-tool'} onClick={()=>{setMode('region');setDraft(null);setStatus('Düzenlemek istediğin alanın etrafına kutu çiz.')}} aria-pressed={mode==='region'}><SquareDashed size={17}/> Alan seç / yazı ekle</button><button className="pdf-tool" disabled={busy||!history.length} onClick={undo}><Undo2 size={17}/> Geri al</button></div>
        <div className="pdf-tool-group pdf-page-controls"><button className="pdf-icon" disabled={busy||page<=1} onClick={()=>turn(page-1)} aria-label="Önceki sayfa"><ChevronLeft size={19}/></button><label><span className="pdf-page-label">Sayfa</span> <select aria-label="Sayfa" value={page} disabled={busy} onChange={e=>turn(Number(e.target.value))}>{Array.from({length:doc.numPages},(_,i)=><option key={i} value={i+1}>{i+1}</option>)}</select><span className="pdf-page-total">/ {doc.numPages}</span></label><button className="pdf-icon" disabled={busy||page>=doc.numPages} onClick={()=>turn(page+1)} aria-label="Sonraki sayfa"><ChevronRight size={19}/></button><span className="pdf-tool-divider"/><button className="pdf-icon" disabled={busy||zoom<=75} onClick={()=>setZoom(z=>Math.max(75,z-25))} aria-label="Uzaklaştır"><ZoomOut size={17}/></button><button className="pdf-zoom" onClick={()=>setZoom(100)} title="Yakınlaştırmayı sıfırla">{zoom}%</button><button className="pdf-icon" disabled={busy||zoom>=250} onClick={()=>setZoom(z=>Math.min(250,z+25))} aria-label="Yakınlaştır"><ZoomIn size={17}/></button></div>
      </div>
      <div className="pdf-workspace">
        <div className="pdf-preview-panel">
          <div className="pdf-preview-head"><b>Sayfa {page}</b><small>{rendering?'Sayfa yükleniyor…':mode==='region'?'Bir alan çiz':items.length?items.length+' metin alanı · seçmek için dokun':'Seçilebilir metin yok · alan seç'}</small></div>
          <div className="pdf-scroller">
            {source?<div className="pdf-paper-space" style={{width:zoom+'%',maxWidth:source.viewport.width*zoom/100*1.35+'px'}}><div ref={paper} className={'pdf-paper '+(mode==='region'?'region-mode':'')} onPointerDown={startRegion} onPointerMove={moveRegion} onPointerUp={finishRegion} onPointerCancel={()=>{drag.current=null;setRegion(null)}} style={{aspectRatio:source.viewport.width+'/'+source.viewport.height}}>
              <canvas ref={canvas} aria-label={'PDF sayfa '+page}/>
              {mode==='text'&&currentItems.map(item=><button key={item.id} type="button" className={'pdf-text-box '+(draft?.id===item.id?'selected ':'')+(changes.some(e=>e.id===item.id)?'changed':'')} aria-label={'Metni düzenle: '+(item.text||item.original||'Boş alan')} title={item.text||item.original||'Boş alan'} style={boxStyle(item)} onClick={()=>select(item)}/>)}
              {draft?.kind==='manual'&&!currentItems.some(i=>i.id===draft.id)&&<div className="pdf-region-box" style={boxStyle(draft)}/>}
              {region&&<div className="pdf-region-box" style={boxStyle(region)}/>}
            </div></div>:<div className="pdf-preview-empty">{rendering?<><LoaderCircle size={24} className="pdf-spin"/> Sayfa hazırlanıyor…</>:'Sayfa önizlemesi yok.'}</div>}
          </div>
        </div>
        <aside className="pdf-inspector" ref={inspector}>
          <h2><FilePenLine size={18}/> Metni düzenle</h2>
          {!draft?<div className="pdf-inspector-empty"><MousePointer2 size={30}/><b>Sayfadan bir yazı seç</b><p>Yazıyı tıklayarak değiştirebilir veya <b>Alan seç / yazı ekle</b> ile yeni bir kutu çizebilirsin.</p></div>:<>
            {draft.kind==='text'&&<div className="pdf-original"><small>Orijinal metin</small><span>{draft.original}</span></div>}
            <label>Yeni metin<textarea rows={4} value={draft.text} onChange={e=>update({text:e.target.value})} placeholder="Boş bırakırsan alanın yazısı silinir."/></label>
            <div className="pdf-field-grid"><label>Yazı tipi<select value={draft.family} onChange={e=>update({family:e.target.value})}>{FONTS.map(f=><option key={f.id} value={f.id}>{f.label}</option>)}</select></label><label>Boyut (pt)<input type="number" min=".5" max="200" step=".5" value={Math.round(draft.fontSize*100)/100} onChange={e=>update({fontSize:e.target.value})}/></label></div>
            <div className="pdf-field-grid"><label>Metin rengi<input type="color" value={draft.color} onChange={e=>update({color:e.target.value})}/></label><label>Arka plan<input type="color" value={draft.background} onChange={e=>update({background:e.target.value})}/></label></div>
            <div className="pdf-field-grid"><label>Genişlik (pt)<input type="number" min="1" max={source?.viewport.width} step="1" value={Math.round(draft.w*100)/100} onChange={e=>update({w:e.target.value})}/></label><label>Yükseklik (pt)<input type="number" min="1" max={source?.viewport.height} step="1" value={Math.round(draft.h*100)/100} onChange={e=>update({h:e.target.value})}/></label></div>
            <div className="pdf-format"><button className={draft.bold?'active':''} aria-label="Kalın" aria-pressed={draft.bold} onClick={()=>update({bold:!draft.bold})}><b>B</b></button><button className={draft.italic?'active':''} aria-label="İtalik" aria-pressed={draft.italic} onClick={()=>update({italic:!draft.italic})}><i>I</i></button><select aria-label="Hizalama" value={draft.align} onChange={e=>update({align:e.target.value})}><option value="left">Sola hizala</option><option value="center">Ortala</option><option value="right">Sağa hizala</option></select></div>
            <button className="primary pdf-apply" disabled={busy} onClick={apply}><Check size={17}/> Değişikliği uygula</button><button className="secondary pdf-reset" disabled={busy} onClick={restore}><Trash2 size={16}/> Alanı geri yükle / iptal</button>
          </>}
          {changes.length>0&&<div className="pdf-changes"><b>Bu sayfadaki değişiklikler ({changes.length})</b>{changes.map(c=><button key={c.id} onClick={()=>select(c)}><span>{c.text||'(Silinen metin)'}</span><ChevronRight size={16}/></button>)}</div>}
          {status&&<div className="pdf-status" role="status">{status}</div>}
        </aside>
      </div>
    </>}
    <details className="pdf-note"><summary><ShieldCheck size={17}/> PDF düzenleme hakkında</summary><p>Bu beta görsel metin değiştirme aracıdır. Düzenlenen sayfalar yüksek çözünürlüklü görüntü olarak yeniden oluşturulur; metin seçilebilirliği, birebir yazı tipi, etkileşimli form alanları ve dijital imzalar korunmayabilir. Dokunmadığın sayfalar orijinal sayfa içeriğinden kopyalanır. Taranmış PDF’lerde otomatik yazı tanıma yoktur; alan seçerek metin ekleyebilirsin. Yalnızca düzenleme yetkin olan belgeleri kullan. Çalışma tarayıcı belleğindedir; sekme yenilendiğinde kapanır.</p></details>
  </section>;
}
