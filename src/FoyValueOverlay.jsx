import React,{useEffect,useRef,useState} from 'react';
import {Check,X} from 'lucide-react';
import './foyValueOverlay.css';

const boxStyle=(f,W,H)=>({left:f.x/W*100+'%',top:f.y/H*100+'%',width:f.w/W*100+'%',height:f.h/H*100+'%'});
const displayValue=f=>f.inputType==='header'?[f.value.date,f.value.customer].filter(Boolean).join(' · '):String(f.value??'');
function InlineFoyValue({field,W,H,value,onChange,onApply,onCancel}){
  const input=useRef(null),container=useRef(null);
  useEffect(()=>{
    input.current?.focus();
    if(field.inputType!=='date'&&field.inputType!=='header')input.current?.select();
  },[]);
  useEffect(()=>{
    const outside=e=>{if(container.current&&!container.current.contains(e.target))onApply();};
    document.addEventListener('pointerdown',outside,true);
    return()=>document.removeEventListener('pointerdown',outside,true);
  },[onApply]);
  const x=field.x/W*100,y=field.y/H*100,w=field.w/W*100;
  const bottom=field.y+field.h>H*.87;
  const style={
    left:'clamp(0px, '+x+'%, calc(100% - 205px))',
    width:'min(100%, max('+Math.min(w,100)+'%, 205px))',
    ...(bottom?{bottom:Math.max(0,100-(field.y+field.h)/H*100)+'%'}:{top:y+'%'})
  };
  function keyDown(e){
    if(e.key==='Escape'){e.preventDefault();e.stopPropagation();onCancel();}
    else if(e.key==='Enter'&&(field.inputType!=='textarea'||e.ctrlKey||e.metaKey)){
      e.preventDefault();e.stopPropagation();onApply();
    }
  }
  const shared={ref:input,onKeyDown:keyDown,onChange:e=>onChange(e.target.value),'aria-label':'Yeni değer'};
  return <div ref={container} className="foy-inline-value" style={style} onClick={e=>e.stopPropagation()} onPointerDown={e=>e.stopPropagation()} onBlur={e=>{if(e.relatedTarget&&!e.currentTarget.contains(e.relatedTarget))onApply();}}>
    <div className="foy-inline-label" title={field.label}>{field.deviceLabel?field.deviceLabel+' · ':''}{field.label}</div>
    {field.inputType==='header'?<div className="foy-inline-header-fields">
      <label>Föy tarihi<input ref={input} type="date" aria-label="Föy tarihi" value={value.date||''} onChange={e=>onChange({...value,date:e.target.value})} onKeyDown={keyDown}/></label>
      <label>Müşteri<input aria-label="Müşteri" type="text" value={value.customer||''} onChange={e=>onChange({...value,customer:e.target.value})} onKeyDown={keyDown}/></label>
    </div>:field.inputType==='textarea'?<textarea {...shared} rows={4} value={value}/>:<div className="foy-inline-input-row">
      <input {...shared} type={field.inputType==='date'?'date':'text'} inputMode={field.inputType==='decimal'?'decimal':undefined} value={value}/>
      {field.inputType==='decimal'&&<button type="button" className="foy-inline-sign" title="İşareti değiştir" aria-label="Değerin işaretini değiştir" onClick={()=>{onChange(String(value).startsWith('-')?String(value).slice(1):'-'+value);input.current?.focus();}}>±</button>}
    </div>}
    {field.inherited&&<div className="foy-inline-inherit">Boş bırakılırsa ortak föy bilgisi kullanılır.</div>}
    <div className="foy-inline-actions"><small>{field.inputType==='textarea'?'Ctrl + Enter':'Enter'} · Kaydet</small><button type="button" aria-label="Düzenlemeyi iptal et" title="İptal (Esc)" onClick={onCancel}><X size={16}/></button><button type="button" className="foy-inline-confirm" aria-label="Değeri kaydet" title="Kaydet" onClick={onApply}><Check size={17}/></button></div>
  </div>;
}
export default function FoyValueOverlay({fields,W,H,onUpdate}){
  const [draft,setDraft]=useState(null),draftRef=useRef(null);
  function sync(next){draftRef.current=next;setDraft(next);}
  function apply(){
    const d=draftRef.current;if(!d)return;
    sync(null);
    if(JSON.stringify(d.value)!==JSON.stringify(d.field.value))onUpdate(d.field,d.value);
  }
  function open(field){
    if(draftRef.current?.field.id===field.id)return;
    if(draftRef.current)apply();
    sync({field,value:field.inputType==='header'?{...field.value}:String(field.value??'')});
  }
  return <div className={'foy-value-overlay '+(draft?'is-typing':'')}>
    {fields.map(field=><button type="button" key={field.id} className={'foy-value-target '+(draft?.field.id===field.id?'is-current':'')} style={boxStyle(field,W,H)} aria-label={'Düzenle: '+(field.deviceLabel?field.deviceLabel+' · ':'')+field.label} title={field.label+' · '+(displayValue(field)||'Boş')+' · Çift tıkla'} onDoubleClick={e=>{e.preventDefault();e.stopPropagation();open(field)}} onPointerUp={e=>{if(e.pointerType==='touch'){e.preventDefault();open(field)}}} onClick={e=>{e.stopPropagation();if(e.detail===0)open(field)}}/>)}
    {draft&&<InlineFoyValue key={draft.field.id} field={draft.field} W={W} H={H} value={draft.value} onChange={value=>sync({...draftRef.current,value})} onApply={apply} onCancel={()=>sync(null)}/>}
  </div>;
}
