import React,{useId,useState} from 'react';
import {ChevronDown,RotateCcw} from 'lucide-react';
import {CERTIFICATE_LOCATIONS} from './certificateLocations.js';

// Kod etiketi yalnızca seçim listesinde bulunur. Kontrollü metin alanı
// serbest yazmayı, klavyeyi ve dokunmatik cihazları destekler.
export default function CertificateLocationPicker({label,value,onChange,onAuto,disabled,placeholder='Listeden seç veya yaz'}){
  const id=useId(),[open,setOpen]=useState(false),[active,setActive]=useState(-1);
  function choose(item){onChange(item.address);setOpen(false);setActive(-1);}
  return <div className="field cert-location" onBlur={e=>{if(!e.currentTarget.contains(e.relatedTarget)){setOpen(false);setActive(-1);}}}>
    <span><label htmlFor={id}>{label}</label>{onAuto&&<button type="button" className="cert-location-auto" disabled={disabled} onClick={()=>{onAuto();setOpen(false);}} title="Cihaz kodundan otomatik konum al"><RotateCcw size={12}/> Koddan al</button>}</span>
    <div className="cert-location-input">
      <input id={id} role="combobox" aria-autocomplete="none" aria-expanded={open&&!disabled} aria-controls={id+'-list'} aria-activedescendant={open&&active>=0?id+'-'+active:undefined}
        autoComplete="off" value={value??''} disabled={disabled} placeholder={placeholder}
        onFocus={()=>{setOpen(true);setActive(-1)}} onClick={()=>setOpen(true)}
        onChange={e=>{onChange(e.target.value);setOpen(true);setActive(-1)}}
        onKeyDown={e=>{
          const n=CERTIFICATE_LOCATIONS.length;
          if(e.key==='ArrowDown'||e.key==='ArrowUp'){e.preventDefault();setOpen(true);setActive(i=>i<0?(e.key==='ArrowDown'?0:n-1):(i+(e.key==='ArrowDown'?1:n-1))%n);}
          if(e.key==='Escape'){setOpen(false);setActive(-1);e.stopPropagation();}
          if(e.key==='Enter'&&open&&active>=0){e.preventDefault();choose(CERTIFICATE_LOCATIONS[active]);}
        }}/>
      <button type="button" disabled={disabled} aria-label={label+' listesini '+(open?'kapat':'aç')} aria-expanded={open} className="cert-location-toggle" onClick={()=>{setOpen(v=>!v);setActive(-1)}}><ChevronDown size={17}/></button>
    </div>
    {open&&!disabled&&<div id={id+'-list'} role="listbox" aria-label={label+' seçenekleri'} className="cert-location-list">
      {CERTIFICATE_LOCATIONS.map((item,i)=><button key={item.address} id={id+'-'+i} role="option" type="button" aria-selected={value===item.address} className={active===i?'active':''} onPointerDown={e=>e.preventDefault()} onClick={()=>choose(item)}>{item.code&&<b>({item.code}) </b>}{item.address}</button>)}
    </div>}
  </div>;
}
