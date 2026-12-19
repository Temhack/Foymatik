import React,{useEffect,useLayoutEffect,useRef,useState} from 'react';
import {ArrowUp,ArrowDown,GripVertical,RotateCcw,RotateCw,Trash2,ScanText,LoaderCircle,Check,X,Settings2} from 'lucide-react';
import {renderPdfPage,drawPreview} from './pdfEngine.js';
import {sampleBackground,FONTS,clamp,regionBetween,moveTextRegion} from './pdfEditing.js';
import {effectiveRegions,rotatedSize,normalizeRotation} from './pdfWorkspace.js';

const EMPTY=[];
function InlineEditor({draft,onUpdate,onApply,onCancel,onRestore,modified,style}){
  const field=useRef(null),box=useRef(null),[format,setFormat]=useState(false);
  useEffect(()=>{field.current?.focus();field.current?.select();},[draft.id]);
  useEffect(()=>{const outside=e=>{if(box.current&&!box.current.contains(e.target))onApply();};document.addEventListener("pointerdown",outside,true);return()=>document.removeEventListener("pointerdown",outside,true);},[onApply]);
  return <div className="pdf-inline-editor" ref={box} style={style} onPointerDown={e=>e.stopPropagation()} onBlur={e=>{if(e.relatedTarget&&!e.currentTarget.contains(e.relatedTarget))onApply();}}>
    <textarea ref={field} aria-label="Yeni metin" rows={draft.text?.includes('\n')?3:1} value={draft.text} onChange={e=>onUpdate({text:e.target.value})} onKeyDown={e=>{if(e.key==='Escape'){e.preventDefault();onCancel();}else if(e.key==='Enter'&&!e.shiftKey){e.preventDefault();onApply();}}} placeholder="Metin gir…" style={{color:draft.color,background:draft.background,fontWeight:draft.bold?'bold':'normal',fontStyle:draft.italic?'italic':'normal',fontFamily:FONTS.find(f=>f.id===draft.family)?.css}}/>
    <div className="pdf-inline-actions"><span>Enter · uygula</span><button type="button" title="Biçim ayarları" aria-label="Biçim ayarları" aria-expanded={format} onClick={()=>setFormat(s=>!s)}><Settings2 size={15}/></button>{modified&&<button type="button" title="Orijinal yazıyı geri getir" aria-label="Orijinal yazıyı geri getir" onClick={onRestore}><RotateCcw size={15}/></button>}<button type="button" title="İptal" aria-label="Metni düzenlemeyi iptal et" onClick={onCancel}><X size={15}/></button><button className="confirm" type="button" aria-label="Metni uygula" title="Metni uygula" onClick={onApply}><Check size={16}/></button></div>
    {format&&<div className="pdf-inline-format">
      <label>Yazı tipi<select value={draft.family} onChange={e=>onUpdate({family:e.target.value})}>{FONTS.map(f=><option key={f.id} value={f.id}>{f.label}</option>)}</select></label>
      <label>Boyut (pt)<input type="number" min=".5" max="200" step=".5" value={draft.fontSize} onChange={e=>onUpdate({fontSize:e.target.value})}/></label>
      <label>Metin rengi<input type="color" value={draft.color} onChange={e=>onUpdate({color:e.target.value})}/></label><label>Arka plan<input type="color" value={draft.background} onChange={e=>onUpdate({background:e.target.value})}/></label>
      <label>Genişlik (pt)<input type="number" min="1" step="1" value={draft.w} onChange={e=>onUpdate({w:e.target.value})}/></label><label>Yükseklik (pt)<input type="number" min="1" step="1" value={draft.h} onChange={e=>onUpdate({h:e.target.value})}/></label>
      <div className="pdf-inline-format-row"><button aria-pressed={draft.bold} onClick={()=>onUpdate({bold:!draft.bold})}><b>B</b></button><button aria-pressed={draft.italic} onClick={()=>onUpdate({italic:!draft.italic})}><i>I</i></button><select aria-label="Hizalama" value={draft.align} onChange={e=>onUpdate({align:e.target.value})}><option value="left">Sol</option><option value="center">Orta</option><option value="right">Sağ</option></select></div>
    </div>}
  </div>;
}
export default function PdfPageView({entry,index,total,source,edits=EMPTY,ocr=EMPTY,ocrDone,mode,zoom,locked,draft,searchHits=EMPTY,dropTarget,onRegions,onMoveText,onEdit,onUpdate,onApply,onCancel,onRestore,onRotate,onDelete,onMove,onDragStart,onDragEnd,onDragOver,onDrop,onOcr,onStatus}){
  const root=useRef(null),shell=useRef(null),canvas=useRef(null),drag=useRef(null),textDrag=useRef(null);
  const [near,setNear]=useState(index<2),[rendered,setRendered]=useState(null),[rendering,setRendering]=useState(false),[error,setError]=useState(''),[retry,setRetry]=useState(0),[region,setRegion]=useState(null);
  const [moving,setMoving]=useState(null);
  const active=draft?.pageId===entry.id;
  const shouldRender=near||active;
  useEffect(()=>{
    if(!root.current||!('IntersectionObserver' in window)){setNear(true);return;}
    const observer=new IntersectionObserver(([target])=>setNear(target.isIntersecting),{rootMargin:'1100px 0px'});
    observer.observe(root.current);return()=>observer.disconnect();
  },[]);
  useEffect(()=>{
    if(!shouldRender){setRendered(null);setRendering(false);return;}
    let cancelled=false,result=null,task=null;
    setError('');setRendering(true);
    renderPdfPage(source.doc,entry.n,1.7,true,t=>{task=t;if(cancelled)t.cancel();},3500000).then(r=>{
      result=r;
      if(cancelled){r.canvas.width=r.canvas.height=0;return;}
      setRendered(r);onRegions(entry.id,r.items);
    }).catch(e=>{if(!cancelled)setError(e.message||'Sayfa açılamadı.');}).finally(()=>{if(!cancelled)setRendering(false);});
    return()=>{cancelled=true;task?.cancel();if(result)result.canvas.width=result.canvas.height=0;};
  },[shouldRender,source,entry.n,retry,onRegions,entry.id]);
  useLayoutEffect(()=>{if(shouldRender&&rendered?.canvas.width&&canvas.current)drawPreview(canvas.current,rendered,moving?edits.map(e=>e.id===moving.id?moving:e):edits);},[rendered,edits,moving,shouldRender]);
  const size=rotatedSize(entry.width,entry.height,entry.rotation),items=effectiveRegions(rendered?.items||EMPTY,ocr,moving?edits.map(e=>e.id===moving.id?moving:e):edits);
  const angle=normalizeRotation(entry.rotation);
  function select(item){
    if(locked||!rendered||!rendered.canvas.width)return;
    const existing=edits.find(e=>e.id===item.id);
    const selected=existing||{...item,background:sampleBackground(rendered.canvas.getContext('2d'),item,rendered.scale)};
    onEdit(entry,selected);
  }
  const boxStyle=b=>({left:b.x/entry.width*100+'%',top:b.y/entry.height*100+'%',width:b.w/entry.width*100+'%',height:b.h/entry.height*100+'%',transform:'rotate('+((b.angle||0)*180/Math.PI)+'deg)'});
  const editorStyle=b=>{
    const maxWidth=Math.max(0,entry.width-b.x);
    return {left:clamp(b.x/entry.width*100,0,Math.max(0,100-24))+'%',top:clamp(b.y/entry.height*100,0,96)+'%',width:Math.min(95,Math.max(25,Math.min(b.w,maxWidth)/entry.width*100))+'%',transformOrigin:'0 0',transform:'rotate('+((b.angle||0)*180/Math.PI)+'deg)'};
  };
  function point(e){
    const rect=shell.current.getBoundingClientRect();
    const x=clamp((e.clientX-rect.left)/rect.width*size.width,0,size.width),y=clamp((e.clientY-rect.top)/rect.height*size.height,0,size.height);
    if(angle===90)return {x:y,y:entry.height-x};
    if(angle===180)return {x:entry.width-x,y:entry.height-y};
    if(angle===270)return {x:entry.width-y,y:x};
    return {x,y};
  }
  function startText(e,item){
    if(locked||active||e.button!==0||!edits.some(v=>v.id===item.id))return;
    e.stopPropagation();
    textDrag.current={item,start:point(e),clientX:e.clientX,clientY:e.clientY,pointerId:e.pointerId,next:null};
    e.currentTarget.setPointerCapture(e.pointerId);
  }
  function moveText(e){
    const d=textDrag.current;if(!d||d.pointerId!==e.pointerId)return;
    if(!d.next&&Math.hypot(e.clientX-d.clientX,e.clientY-d.clientY)<4)return;
    e.preventDefault();e.stopPropagation();
    const p=point(e),next=moveTextRegion(d.item,p.x-d.start.x,p.y-d.start.y,entry);
    d.next=next;setMoving(next);
  }
  function endText(e,item){
    const d=textDrag.current;
    if(d?.pointerId===e.pointerId){
      textDrag.current=null;setMoving(null);e.stopPropagation();
      if(d.next){e.preventDefault();onMoveText(entry,d.item,d.next);return;}
    }
    if(e.pointerType==='touch')select(item);
  }
  function cancelText(){textDrag.current=null;setMoving(null);}
  function keyText(e,item){
    if(locked||active||!edits.some(v=>v.id===item.id))return;
    const arrows={ArrowLeft:[-1,0],ArrowRight:[1,0],ArrowUp:[0,-1],ArrowDown:[0,1]};
    const direction=arrows[e.key];if(!direction)return;
    e.preventDefault();e.stopPropagation();
    const step=e.shiftKey?10:1,r=angle*Math.PI/180,dx=direction[0]*step,dy=direction[1]*step;
    onMoveText(entry,item,moveTextRegion(item,dx*Math.cos(r)+dy*Math.sin(r),-dx*Math.sin(r)+dy*Math.cos(r),entry));
  }
  function start(e){
    if(mode!=='region'||locked||!rendered||e.button!==0)return;
    e.preventDefault();e.currentTarget.setPointerCapture(e.pointerId);const p=point(e);
    drag.current={start:p,pointerId:e.pointerId};setRegion({...p,w:0,h:0});
  }
  function move(e){if(drag.current?.pointerId===e.pointerId)setRegion(regionBetween(drag.current.start,point(e),entry));}
  function finish(e){
    if(drag.current?.pointerId!==e.pointerId)return;
    const rect=regionBetween(drag.current.start,point(e),entry);drag.current=null;setRegion(null);
    if(rect.w<3||rect.h<3){onStatus('Metin için daha geniş bir alan çiz.');return;}
    const box={id:'manual-'+(globalThis.crypto?.randomUUID?.()||Date.now()+Math.random()),kind:'manual',...rect,angle:0,ascent:.8,text:'',original:'',fontSize:Math.min(14,rect.h*.8),family:'sans',color:'#000000',align:'left',bold:false,italic:false};
    select(box);
  }
  return <article className={'pdf-page-card '+(dropTarget?'drop-target ':'')+(active?'editing-page':'')} data-page-id={entry.id} id={'pdf-page-'+entry.id} ref={root} onDragOver={e=>{if(!locked){e.preventDefault();onDragOver(entry.id);}}} onDrop={e=>{e.preventDefault();onDrop(entry.id);}}>
    <header className="pdf-page-head">
      <div className="pdf-page-label-group"><button className="pdf-icon pdf-grip" disabled={locked} draggable={!locked} title="Sürükle ve sırala" aria-label={'Sayfa '+(index+1)+' sürükle'} onDragStart={e=>onDragStart(e,entry.id)} onDragEnd={onDragEnd}><GripVertical size={19}/></button><div><b>Sayfa {index+1}</b><small title={source.name}>{source.name} · orijinal {entry.n}</small></div>{edits.length>0&&<span className="pdf-edited-tag">{edits.length} değişiklik</span>}{ocrDone&&<span className="pdf-edited-tag">OCR · {ocr.length}</span>}</div>
      <div className="pdf-page-actions">
        <button className="pdf-icon" disabled={locked||index===0} onClick={()=>onMove(entry.id,-1)} title="Yukarı taşı" aria-label={'Sayfa '+(index+1)+' yukarı taşı'}><ArrowUp size={16}/></button>
        <button className="pdf-icon" disabled={locked||index===total-1} onClick={()=>onMove(entry.id,1)} title="Aşağı taşı" aria-label={'Sayfa '+(index+1)+' aşağı taşı'}><ArrowDown size={16}/></button>
        <button className="pdf-icon" disabled={locked} onClick={()=>onRotate(entry.id,-90)} title="Sola döndür" aria-label={'Sayfa '+(index+1)+' sola döndür'}><RotateCcw size={17}/></button>
        <button className="pdf-icon" disabled={locked} onClick={()=>onRotate(entry.id,90)} title="Sağa döndür" aria-label={'Sayfa '+(index+1)+' sağa döndür'}><RotateCw size={17}/></button>
        <button className="pdf-icon pdf-ocr-page" disabled={locked} title="Bu sayfanın yazılarını tanı" aria-label={'Sayfa '+(index+1)+' OCR'} onClick={()=>onOcr(entry)}><ScanText size={17}/><span>OCR</span></button>
        <button className="pdf-icon pdf-delete-page" disabled={locked||total<=1} title="Sayfayı sil" aria-label={'Sayfa '+(index+1)+' sil'} onClick={()=>onDelete(entry.id)}><Trash2 size={17}/></button>
      </div>
    </header>
    <div className="pdf-page-viewport">
      <div className="pdf-page-fit" style={{width:zoom+'%',maxWidth:Math.max(380,size.width*1.35)*zoom/100+'px'}}>
        <div className={'pdf-page-shell '+(mode==='region'?'region-mode':'')} style={{aspectRatio:size.width+'/'+size.height}} ref={shell} onPointerDown={start} onPointerMove={move} onPointerUp={finish} onPointerCancel={()=>{drag.current=null;setRegion(null);}}>
          {shouldRender&&rendered?.canvas.width>0?<div className="pdf-paper-stage" style={{width:entry.width/size.width*100+'%',height:entry.height/size.height*100+'%',transform:'translate(-50%, -50%) rotate('+angle+'deg)'}}>
            <canvas ref={canvas} aria-label={'PDF sayfa '+(index+1)}/>
            {mode==='text'&&items.map(item=><button key={item.id} className={'pdf-text-box '+(edits.some(e=>e.id===item.id)?'changed ':'')+(searchHits.includes(item.id)?'search-hit ':'')+(active&&draft.id===item.id?'selected ':'')+(moving?.id===item.id?'moving':'')} type="button" title={(item.text||item.original||'Boş alan')+(edits.some(e=>e.id===item.id)?' · Sürükleyerek taşı / çift tıklayarak düzenle':'')} aria-label={'Metni düzenle: '+(item.text||item.original||'Boş alan')} style={boxStyle(item)} onDoubleClick={()=>select(item)} onPointerDown={e=>startText(e,item)} onPointerMove={moveText} onPointerUp={e=>endText(e,item)} onPointerCancel={cancelText} onKeyDown={e=>keyText(e,item)} onClick={e=>{if(e.detail===0)select(item)}}/>)}
            {region&&<div className="pdf-region-box" style={boxStyle(region)}/>}
            {active&&<InlineEditor key={draft.id} draft={draft} style={editorStyle(draft)} onUpdate={onUpdate} onApply={onApply} onCancel={onCancel} onRestore={onRestore} modified={edits.some(e=>e.id===draft.id)}/>}
          </div>:<div className="pdf-page-placeholder">{error?<><span>Sayfa görüntülenemedi: {error}</span><button className="secondary" onClick={()=>setRetry(i=>i+1)}>Yeniden dene</button></>:rendering?<><LoaderCircle size={20} className="pdf-spin"/> Sayfa yükleniyor…</>:'Sayfa '+(index+1)}</div>}
        </div>
      </div>
    </div>
    {near&&rendered&&!items.length&&<div className="pdf-scan-hint"><ScanText size={15}/> Seçilebilir metin bulunamadı. <button onClick={()=>onOcr(entry)} disabled={locked}>OCR ile yazıları tanı</button></div>}
  </article>;
}
