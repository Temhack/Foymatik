import React, {useEffect,useRef,useState} from 'react';
import {createRoot} from 'react-dom/client';
import {m as motion,LazyMotion,domAnimation,MotionConfig,useReducedMotion} from 'motion/react';
import {makeExportFiles,renderFoyPreview} from './foyExport.js';
import FoyValueOverlay from './FoyValueOverlay.jsx';
import {applyPreviewValue} from './foyPreviewFields.js';
import ExcelJS from 'exceljs';
import Certificates from './Certificates.jsx';
const PdfEditor=React.lazy(()=>import('./PdfEditor.jsx'));
import MeasurementTable from './MeasurementTable.jsx';
import {Dashboard,RecordsPanel,BackupPanel,SmartBulk,ToleranceControl,DeviationBadge,emptyBulkDraft} from './PremiumPanels.jsx';
import {normalizeRecord, inferSeries, buildSeries, isEmptyDevice, scaleProfile, updateScaleProfile, copyReferenceFields} from './deviceHelpers.js';

import {FileSpreadsheet, Image as ImageIcon, Printer, Plus, Trash2, ArrowLeft, ArrowRight, Save, ClipboardList, Thermometer, Scale, Layers3, Layers2, FolderOpen, Download, ChevronRight, Copy, AlertCircle, CheckCircle2, Settings2, Pencil, FileText, Move, RotateCcw, Info, FileCheck, Sparkles, ChevronDown, ChevronLeft, Table2, Home, FilePenLine} from 'lucide-react';
import './style.css';
import './appearance.css';
import './workflow.css';
import './premium.css';

const APP_VERSION='v0.16.3';
const KEY='foymatik_records_v1';
const TYPES={
  two:{label:'2’li Föy',name:'2’li ölçüm föyü',cols:3,rows:2,icon:Layers2,description:'Üç cihaz yan yana, standart ölçüm girişleri'},
  three:{label:'3’lü Föy',name:'3’lü ölçüm föyü',cols:3,rows:3,icon:Layers3,description:'Üç cihaz yan yana, çoklu ölçüm sayfası'},
  laser:{label:'Lazer Termometre',name:'Lazer termometre kalibrasyon föyü',cols:3,rows:4,icon:Thermometer,description:'İki normal ölçüm + iki lazer ölçümü'},
  scale:{label:'Terazi Kalibrasyon',name:'Terazi kalibrasyon föyü',cols:1,rows:5,icon:Scale,description:'Gösterge hatası, tekrarlanabilirlik, merkez dışı yükleme'}
};
const uid=()=>crypto?.randomUUID?.()??String(Date.now()+Math.random());
const today=()=>new Date().toLocaleDateString('en-CA');
const blankRows=n=>Array.from({length:n},()=>({ref:'',reading:''}));
const blankDevice=type=>({id:uid(),asset:'',reference:'',operator:'',date:'',brand:'',serial:'',location:'',range:'',resolution:'',notes:'',measurements:blankRows(TYPES[type].rows),adjusted:['','','','',''],repeat:['','','','',''],eccentric:['','','','',''],loads:['','','','','']});
const fresh=type=>({id:uid(),type,title:TYPES[type].name,date:today(),operator:'',operatorLabel:'Kal. Yapan',reference:'',customer:'',notes:'',devices:[blankDevice(type)],modified:Date.now()});
function storageRead(){try{const a=JSON.parse(localStorage.getItem(KEY)||'[]');return Array.isArray(a)?a.map(x=>{const r=normalizeRecord(x);return {...r,devices:(r.devices||[]).map(d=>({...d,asset:String(d.asset||'').toUpperCase()}))}}):[]}catch{return []}}
function downloadBlob(blob,name){const url=URL.createObjectURL(blob);const a=document.createElement('a');a.href=url;a.download=name;document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),4000)}
const safeName=s=>String(s||'foy').replace(/[^a-zA-Z0-9çğıöşüÇĞİÖŞÜ_-]+/g,'-').slice(0,55);
const dateText=s=>s?s.split('-').reverse().join('.'):'';
const labelOf=(o,k)=>o?.[k]||'';

function Sheet({record,previewRef,editBoxes=false,editValues=false,onUpdateBoxSizes,onUpdateValue}){
 const [selectedIds,setSelectedIds]=useState([]);
 const [dragInfo,setDragInfo]=useState(null);
 const dragRef=useRef(null);

 const {layout,images}=React.useMemo(()=>{
  const preview=renderFoyPreview(record);
  const images=preview.pages.map(({canvas,fields})=>{
   try{return {src:canvas.toDataURL('image/png'),fields};}
   finally{canvas.width=canvas.height=0;}
  });
  return {layout:preview.layout,images};
 },[record]);

 useEffect(()=>{
  if(!editBoxes){
   setSelectedIds([]);
   setDragInfo(null);
   dragRef.current=null;
  }
 },[editBoxes]);

 useEffect(()=>{
  if(!dragInfo)return;
  const handlePointerMove=e=>{
   const state=dragRef.current;
   if(!state || !onUpdateBoxSizes)return;
   const rect=state.pageEl.getBoundingClientRect();
   if(!rect.width || !rect.height)return;
   const scaleX=layout.W/rect.width;
   const scaleY=layout.H/rect.height;
   const dx=(e.clientX-state.startClientX)*scaleX;
   const dy=(e.clientY-state.startClientY)*scaleY;

   const nextSizes={...(record.boxSizes||{})};
   state.targets.forEach(t=>{
    let newW=t.startW;
    let newH=t.startH;
    if(state.mode==='right' || state.mode==='corner'){
     newW=Math.max(t.minW,Math.min(t.maxW,Math.round(t.startW+dx)));
    }else if(state.mode==='left'){
     newW=Math.max(t.minW,Math.min(t.maxW,Math.round(t.startW-dx)));
    }
    if(state.mode==='bottom' || state.mode==='corner'){
     newH=Math.max(t.minH,Math.min(t.maxH,Math.round(t.startH+dy)));
    }
    nextSizes[t.id]={w:newW,h:newH};
   });
   onUpdateBoxSizes(nextSizes);
  };
  const handlePointerUp=()=>{
   setDragInfo(null);
   dragRef.current=null;
  };
  window.addEventListener('pointermove',handlePointerMove);
  window.addEventListener('pointerup',handlePointerUp);
  window.addEventListener('pointercancel',handlePointerUp);
  return ()=>{
   window.removeEventListener('pointermove',handlePointerMove);
   window.removeEventListener('pointerup',handlePointerUp);
   window.removeEventListener('pointercancel',handlePointerUp);
  };
 },[dragInfo,layout.W,layout.H,onUpdateBoxSizes,record.boxSizes]);

 const handleBoxClick=(e,boxId)=>{
  e.stopPropagation();
  if(e.shiftKey){
   setSelectedIds(prev=>prev.includes(boxId)?prev.filter(id=>id!==boxId):[...prev,boxId]);
  }else{
   setSelectedIds([boxId]);
  }
 };

 const startResize=(e,pageIndex,box,mode)=>{
  e.stopPropagation();
  e.preventDefault();
  const pageEl=e.currentTarget.closest('.sheet-page-wrap');
  if(!pageEl)return;
  const activeIds=selectedIds.includes(box.deviceId)?selectedIds:[box.deviceId];
  if(!selectedIds.includes(box.deviceId)){
   setSelectedIds([box.deviceId]);
  }
  const allBoxes=layout.pages.flatMap(p=>p.boxes);
  const targets=activeIds.map(id=>{
   const b=allBoxes.find(item=>item.deviceId===id);
   if(!b)return null;
   const saved=record.boxSizes?.[id];
   return {
    id,
    startW:saved?.w ?? b.w,
    startH:saved?.h ?? b.h,
    minW:b.minW,
    maxW:b.maxW,
    minH:b.minH,
    maxH:b.maxH
   };
  }).filter(Boolean);

  const state={
   pageIndex,
   pageEl,
   mode,
   startClientX:e.clientX,
   startClientY:e.clientY,
   targets
  };
  dragRef.current=state;
  setDragInfo({mode,count:targets.length});
 };

 return <div className="shared-sheet-preview" ref={previewRef} onClick={()=>{if(editBoxes)setSelectedIds([])}}>
  {images.map(({src,fields},i)=>{
   const pageLayout=layout.pages[i];
   return <div key={i} className={`sheet-page-wrap ${editBoxes?'is-editing':''}`}>
    <img className="shared-sheet-page" src={src} alt={`Föy sayfası ${i+1}`} draggable={false}/>
    {editValues&&<FoyValueOverlay fields={fields} W={layout.W} H={layout.H} onUpdate={onUpdateValue}/>}
    {editBoxes && pageLayout && !pageLayout.isScale && <div className="box-edit-overlay">
     {pageLayout.boxes.map(b=>{
      const isSelected=selectedIds.includes(b.deviceId);
      const leftPct=(b.x/layout.W)*100;
      const topPct=(b.y/layout.H)*100;
      const widthPct=(b.w/layout.W)*100;
      const heightPct=(b.h/layout.H)*100;
      return <div
       key={b.deviceId}
       className={`box-edit-item ${isSelected?'is-selected':''}`}
       style={{left:`${leftPct}%`,top:`${topPct}%`,width:`${widthPct}%`,height:`${heightPct}%`}}
       onClick={e=>handleBoxClick(e,b.deviceId)}
       title="Seçmek için tıkla, çoklu seçim için Shift + Tıkla"
      >
       <div className="box-edit-badge">
        <span>{b.device.asset || 'Cihaz'}</span>
        <small>{Math.round(b.w)}×{Math.round(b.h)}</small>
       </div>
       <div className="resize-handle handle-left" onPointerDown={e=>startResize(e,i,b,'left')} title="Sol kenardan genişliği değiştir"/>
       <div className="resize-handle handle-right" onPointerDown={e=>startResize(e,i,b,'right')} title="Sağ kenardan genişliği değiştir"/>
       <div className="resize-handle handle-bottom" onPointerDown={e=>startResize(e,i,b,'bottom')} title="Alt kenardan yüksekliği değiştir"/>
       <div className="resize-handle handle-corner" onPointerDown={e=>startResize(e,i,b,'corner')} title="Köşeden genişlik ve yüksekliği değiştir"/>
      </div>;
     })}
    </div>}
   </div>;
  })}
  {editBoxes && selectedIds.length>0 && <div className="box-selection-pill" onClick={e=>e.stopPropagation()}>
   {selectedIds.length} kutu seçili · Kenarlardan veya köşeden sürükleyerek boyutlandır (Shift ile çoklu seçim)
  </div>}
 </div>;
}
function Input({label,value,onChange,placeholder='',type='text'}){return <label className="field"><span>{label}</span><input type={type} value={value||''} onChange={e=>onChange(e.target.value)} placeholder={placeholder}/></label>}
function useMobile(){
 const [mobile,setMobile]=useState(()=>window.matchMedia('(max-width:700px)').matches);
 useEffect(()=>{const query=window.matchMedia('(max-width:700px)');const update=()=>setMobile(query.matches);query.addEventListener?.('change',update);return()=>query.removeEventListener?.('change',update)},[]);
 return mobile;
}
function Fold({open,onToggle,label,icon:Icon,children,className=''}) {
 return <div className={'editor-fold '+className}><button type="button" className="fold-heading" aria-expanded={open} onClick={()=>onToggle(!open)}><Icon size={17}/><b>{label}</b><ChevronDown className="fold-chevron" size={16}/></button>{open&&<div className="fold-body">{children}</div>}</div>;
}
function App(){
 const reducedMotion=useReducedMotion();
 const mobile=useMobile();
 const [splash,setSplash]=useState(()=>!window.matchMedia('(prefers-reduced-motion: reduce)').matches);
 const [generalOpen,setGeneralOpen]=useState(!mobile);
 const [bulkOpen,setBulkOpen]=useState(false);
 const [bulkDraft,setBulkDraft]=useState(emptyBulkDraft);
 const [deviceDetailsOpen,setDeviceDetailsOpen]=useState(false);
 const [keyboardOpen,setKeyboardOpen]=useState(false);
 useEffect(()=>{
   if(!mobile||!window.visualViewport){setKeyboardOpen(false);return;}
   const viewport=window.visualViewport;
   const check=()=>setKeyboardOpen(window.innerHeight-viewport.height>140&&!!document.activeElement?.matches('input,textarea,[contenteditable]'));
   viewport.addEventListener('resize',check);document.addEventListener('focusin',check);document.addEventListener('focusout',check);
   return()=>{viewport.removeEventListener('resize',check);document.removeEventListener('focusin',check);document.removeEventListener('focusout',check)};
 },[mobile]);
 const deviceAreaRef=useRef(null),deviceTabsRef=useRef(null),swipeStart=useRef(null);
 useEffect(()=>{if(!splash)return;const timer=setTimeout(()=>setSplash(false),800);return()=>clearTimeout(timer)},[splash]);
 useEffect(()=>{setGeneralOpen(!mobile)},[mobile]);
 const enter=(delay=0)=>({initial:reducedMotion?false:{opacity:0,y:8},animate:{opacity:1,y:0},transition:{duration:0.28,delay,ease:[0.22,1,0.36,1]}});
 const [records,setRecords]=useState(storageRead);const [active,setActive]=useState(null);const [screen,setScreen]=useState('home');const [pdfVisited,setPdfVisited]=useState(false);const [certRecordId,setCertRecordId]=useState('');const [tab,setTab]=useState(0);const [view,setView]=useState('edit');const [boxEditMode,setBoxEditMode]=useState(false);const [valueEditMode,setValueEditMode]=useState(false);const [notice,setNotice]=useState('');const [busy,setBusy]=useState(false);const [readyFile,setReadyFile]=useState(null);const [selectedRow,setSelectedRow]=useState(0);const [seriesEnabled,setSeriesEnabled]=useState(false);const [seriesPrefix,setSeriesPrefix]=useState('IST-MT');const [seriesStart,setSeriesStart]=useState('11');const [seriesEnd,setSeriesEnd]=useState('20');const sheetRef=useRef(null);
 useEffect(()=>()=>{if(readyFile?.url)URL.revokeObjectURL(readyFile.url)},[readyFile]);
 useEffect(()=>{try{localStorage.setItem(KEY,JSON.stringify(records))}catch{setNotice('Cihaz depolaması dolu; yedek almanız önerilir.')}},[records]);
 
 const current=records.find(r=>r.id===active);
 useEffect(()=>{window.scrollTo(0,0);setNotice('');if(screen!=='editor'||view!=='preview')setValueEditMode(false)},[screen,view]);
 useEffect(()=>{
   const strip=deviceTabsRef.current,button=strip?.querySelector('.active');
   if(!strip||!button)return;
   const box=strip.getBoundingClientRect(),target=button.getBoundingClientRect();
   if(target.left<box.left||target.right>box.right)strip.scrollLeft+=target.left-box.left-(box.width-target.width)/2;
 },[tab,view,active,screen]);
 useEffect(()=>{setSelectedRow(0)},[tab,active]);
 const goDevice=(index,reposition=false)=>{
   if(!current||index<0||index>=current.devices.length||index===tab)return;
   if(reposition&&mobile){
     document.activeElement?.blur?.();
     const area=deviceAreaRef.current;
     if(area&&area.getBoundingClientRect().top<0)area.scrollIntoView({block:'start'});
   }
   setTab(index);
 };
 const beginSwipe=e=>{
   if(!mobile||e.touches.length!==1||e.target.closest?.('input,textarea,select,button,a,summary,[contenteditable],.quick-ref-buttons')){
     swipeStart.current=null;return;
   }
   const t=e.touches[0];swipeStart.current={x:t.clientX,y:t.clientY,id:t.identifier,tab};
 };
 const endSwipe=e=>{
   const start=swipeStart.current;swipeStart.current=null;
   if(!start||start.tab!==tab||e.touches.length)return;
   const t=Array.from(e.changedTouches).find(t=>t.identifier===start.id);if(!t)return;
   const dx=t.clientX-start.x,dy=t.clientY-start.y;
   if(Math.abs(dx)>=60&&Math.abs(dx)>Math.abs(dy)*1.5)goDevice(tab+(dx<0?1:-1),true);
 };
 const flash=msg=>{setNotice(msg);setTimeout(()=>setNotice(''),4000)};
 const open=(r,index=0)=>{setReadyFile(null);setRecords(v=>v.map(x=>x.id===r.id?{...x,lastOpened:Date.now()}:x));setActive(r.id);setTab(Math.max(0,Math.min(index,r.devices.length-1)));setView('edit');setBoxEditMode(false);setValueEditMode(false);setSeriesEnabled(false);setGeneralOpen(!mobile);setBulkOpen(false);setBulkDraft(emptyBulkDraft());setDeviceDetailsOpen(false);setScreen('editor')};
 const openCertificates=(id='')=>{setBoxEditMode(false);setValueEditMode(false);setReadyFile(null);setCertRecordId(id);setScreen('certificates')};
 const openPdfEditor=()=>{setBoxEditMode(false);setValueEditMode(false);setReadyFile(null);setPdfVisited(true);setScreen('pdf-editor')};
 const create=t=>{const r=fresh(t);setRecords(v=>[r,...v]);open(r)};
 const patch=p=>setRecords(v=>v.map(r=>r.id===active?{...r,...p,modified:Date.now()}:r));
 const devPatch=(i,p)=>{if(!current)return;const update={...p};if(Object.prototype.hasOwnProperty.call(update,'asset'))update.asset=String(update.asset||'').toUpperCase();patch({devices:current.devices.map((d,j)=>i===j?{...d,...update}:d)})};
 const devArray=(i,k,j,val)=>{const d=current.devices[i];const arr=[...(d[k]||[])];arr[j]=val;const manual=k==='loads'&&current.type==='scale'?{_scaleManual:{...(d._scaleManual||{}),loads:Array.from({length:5},(_,n)=>n===j?true:!!d._scaleManual?.loads?.[n])}}:{};devPatch(i,{[k]:arr,...manual})};
 const toggleMinus=(i,j,k)=>{const val=current.devices[i].measurements[j][k]||'';measure(i,j,k,val.startsWith('-')?val.slice(1):'-'+val)};
 const measure=(i,j,k,val)=>{const d=current.devices[i];const a=[...d.measurements];a[j]={...a[j],[k]:val};devPatch(i,{measurements:a})};
 const changeRange=value=>{
   const previous=current.devices[tab];
   const updated=updateScaleProfile(previous,value,previous.resolution||'');
   devPatch(tab,{range:value,...(updated||{})});
 };
 const changeResolution=value=>{
   const previous=current.devices[tab];
   const updated=updateScaleProfile(previous,previous.range||'',value);
   devPatch(tab,{resolution:value,...(updated||{})});
 };
 const changeRepeatLoad=value=>{const d=current.devices[tab];devPatch(tab,{repeatLoad:value,_scaleManual:{...(d._scaleManual||{}),repeatLoad:true}})};
 const changeEccentricLoad=value=>{const d=current.devices[tab];devPatch(tab,{eccentricLoad:value,_scaleManual:{...(d._scaleManual||{}),eccentricLoad:true}})};
 const copyPreviousReferences=()=>{
   if(!current || tab<1)return;
   const source=current.devices[tab-1];
   const target=current.devices[tab];
   const existing=current.type==='scale'
     ? [target.reference,...(target.loads||[]),target.repeatLoad,target.eccentricLoad]
     : [target.reference,...(target.measurements||[]).map(x=>x.ref)];
   if(existing.some(x=>String(x||'').trim()) && !confirm('Bu cihazın mevcut referans/yük alanları önceki cihazdakilerle değişecek. Gösterge değerleri korunacak. Devam edilsin mi?'))return;
   const copied=copyReferenceFields(target,source,current.type);
   devPatch(tab,copied);
   flash(`Cihaz ${tab} referansları kopyalandı. Gösterge değerleri korunuyor.`);
 };
 const add=()=>{patch({devices:[...current.devices,blankDevice(current.type)]});setTab(current.devices.length)};
 const remove=()=>{if(current.devices.length===1){flash('En az bir cihaz bulunmalı.');return}if(!confirm('Bu cihazı ve ölçümlerini silmek istiyor musun?'))return;const removedId=current.devices[tab]?.id;const nextBoxSizes=current.boxSizes?Object.fromEntries(Object.entries(current.boxSizes).filter(([k])=>k!==removedId)):undefined;patch({devices:current.devices.filter((_,i)=>i!==tab),...(nextBoxSizes?{boxSizes:nextBoxSizes}:{})});setTab(Math.max(0,tab-1))};
 const toggleSeries=()=>{
   if(!seriesEnabled){
     const suggestion=inferSeries(current?.devices?.[tab]?.asset);
     setSeriesPrefix(suggestion.prefix);setSeriesStart(suggestion.start);
     setSeriesEnd(String(Number(suggestion.start)+9).padStart(suggestion.start.length,'0'));
   }
   setSeriesEnabled(v=>!v);
 };
 const generateSeries=()=>{
   if(!current)return;
   try{
     const reusable=current.devices.length===1 && isEmptyDevice(current.devices[0]);
     const retained=reusable?[]:current.devices;
     const names=buildSeries({prefix:seriesPrefix,start:seriesStart,end:seriesEnd,existingNames:retained.map(d=>d.asset)});
     if(!names.length){flash('Bu aralıktaki tüm cihazlar zaten mevcut.');return;}
     const newDevices=names.map(name=>({...blankDevice(current.type),asset:String(name).toUpperCase()}));
     patch({devices:[...retained,...newDevices]});
     setTab(retained.length);
     setSelectedRow(0);
     flash(`${names.length} cihaz eklendi. Var olan kayıtlar korundu.`);
   }catch(e){flash(e.message);}
 };
 const applySmartBulk=(result,counts)=>{
   patch({devices:result.devices});setTab(result.first);setSelectedRow(0);setBulkOpen(false);
   flash(counts.new+' yeni cihaz · '+counts.fill+' güncelleme · '+counts.skip+' atlandı.');
 };
 const restoreBackup=next=>{
   try{localStorage.setItem(KEY,JSON.stringify(next))}catch{throw Error('Yedek için tarayıcıda yeterli alan yok. Mevcut kayıtlar değişmedi.')}
   setRecords(next);
 };
 const exportBackup=text=>showFile(new Blob([text],{type:'application/json'}),'Foymatik-yedek-'+today()+'.json','application/json');
 const openBackup=()=>{setReadyFile(null);setBoxEditMode(false);setValueEditMode(false);setScreen('backup')};
 const duplicate=()=>{const idMap={};const newDevices=current.devices.map(d=>{const nid=uid();idMap[d.id]=nid;return {...d,id:nid}});const newBoxSizes=current.boxSizes?Object.fromEntries(Object.entries(current.boxSizes).filter(([oldId])=>idMap[oldId]).map(([oldId,sz])=>[idMap[oldId],{...sz}])):undefined;const c={...current,id:uid(),title:current.title+' (kopya)',modified:Date.now(),devices:newDevices,...(newBoxSizes?{boxSizes:newBoxSizes}:{})};setRecords(v=>[c,...v]);open(c)};
 // iPhone'da boş sekme açmıyoruz. Hazır dosyaya kullanıcı ayrı bir dokunuşla erişiyor.
 const showFile=(blob,name,mime)=>{const url=URL.createObjectURL(blob);setReadyFile(prev=>{if(prev?.url)URL.revokeObjectURL(prev.url);return {url,name,mime}});flash('Dosya hazır. Aç / Kaydet bağlantısına dokun.');};
 async function generate(kind){if(!current||busy)return;setBusy(true);setReadyFile(null);try{
  const files=await makeExportFiles(current,kind);
  if(!files.length)throw new Error('Çıktı oluşturulamadı');
  showFile(files[0].blob,files[0].name,files[0].mime);

 }catch(e){console.error('Çıktı hatası:',e);flash('Çıktı oluşturulamadı: '+(e?.message||'Bilinmeyen hata'));}finally{setBusy(false)}}
 const exportPng=()=>generate('png');
 const exportPdf=()=>generate('pdf');
 async function exportExcel(){if(!current)return;setBusy(true);try{const wb=new ExcelJS.Workbook();wb.creator='Föymatik';const ws=wb.addWorksheet('Kalibrasyon', {views:[{state:'frozen',ySplit:2}]});ws.columns=[{header:'Föy',key:'form',width:23},{header:'Tarih',key:'date',width:16},{header:'Varlık No',key:'asset',width:20},{header:'Referans',key:'refDevice',width:22},{header:current.operatorLabel||'Kal. Yapan',key:'operator',width:23},{header:'Test',key:'test',width:26},{header:'Sıra',key:'order',width:10},{header:'Referans / Yük',key:'reference',width:20},{header:'Gösterge Değeri',key:'reading',width:23},{header:'Ayar Sonrası',key:'after',width:20}];const push=(d,test,i,ref,reading,after='')=>ws.addRow({form:TYPES[current.type].label,date:dateText(d.date||current.date),asset:d.asset,refDevice:d.reference||current.reference,operator:d.operator||current.operator,test,order:i+1,reference:ref,reading,after});current.devices.forEach(d=>{if(current.type==='scale'){d.measurements.forEach((r,i)=>push(d,'Gösterge hatası',i,d.loads?.[i]||'',r.reading,d.adjusted?.[i]));d.repeat.forEach((val,i)=>push(d,'Tekrarlanabilirlik',i,d.repeatLoad||'',val));d.eccentric.forEach((val,i)=>push(d,'Merkez dışı',i,d.eccentricLoad||'',val))}else d.measurements.forEach((r,i)=>push(d,current.type==='laser'&&i>=2?'LAZER':'Ölçüm',i,r.ref,r.reading))});ws.getRow(1).font={bold:true,color:{argb:'FFFFFFFF'}};ws.getRow(1).fill={type:'pattern',pattern:'solid',fgColor:{argb:'FF213954'}};ws.autoFilter={from:'A1',to:'J1'};const buf=await wb.xlsx.writeBuffer();showFile(new Blob([buf],{type:'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'}),safeName(current.title)+'.xlsx','application/vnd.openxmlformats-officedocument.spreadsheetml.sheet')}catch(e){console.error(e);flash('Excel dosyası oluşturulamadı.')}finally{setBusy(false)}}
 const print=()=>exportPdf();
 const updateBoxSizes=nextSizes=>{patch({boxSizes:nextSizes})};
 const updatePreviewValue=(field,value)=>{
   setReadyFile(null);
   setRecords(records=>records.map(r=>{
     if(r.id!==active)return r;
     const next=applyPreviewValue(r,field,value);
     return next===r?r:{...next,modified:Date.now()};
   }));
 };
 const resetBoxSizes=()=>{patch({boxSizes:{}});flash('Kutu boyutları varsayılan ayarlara döndürüldü.')};
 const hasCustomBoxSizes=!!(current?.boxSizes && Object.keys(current.boxSizes).length>0);
 const device=current?.devices[Math.min(tab,(current?.devices.length||1)-1)];
 return <div className="app" data-screen={screen} data-view={view} data-keyboard={keyboardOpen?'open':'closed'}>{splash&&!reducedMotion&&<div className="startup-logo" aria-hidden="true"><div className="startup-logo-inner"><img src="/icons/foymatik-192.png" width="92" height="92" alt=""/><b>Föymatik</b></div></div>}<aside className="sidebar"><button type="button" className="brand brand-button" onClick={()=>{setBoxEditMode(false);setValueEditMode(false);setScreen('home')}} title="Yeni föy sayfasına git"><div className="brand-icon own-brand"><img src="/icons/foymatik-192.png" alt="" width="43" height="43"/></div><div><b>Föymatik</b><small>KALİBRASYON FÖY SİSTEMİ</small></div></button><nav aria-label="Ana menü"><button aria-current={screen==='home'?'page':undefined} className={screen==='home'?'selected':''} onClick={()=>setScreen('home')}><Home size={19}/> Ana ekran</button><button aria-current={screen==='records'||screen==='editor'||screen==='backup'?'page':undefined} className={screen==='records'||screen==='editor'||screen==='backup'?'selected':''} onClick={()=>setScreen('records')}><FolderOpen size={19}/> Kayıtlı föyler <span className="count">{records.length}</span></button><button aria-current={screen==='certificates'?'page':undefined} className={screen==='certificates'?'selected':''} onClick={()=>openCertificates()} title="Sertifika (Beta)" aria-label="Sertifika (Beta)"><FileCheck size={19}/> Sertifika (Beta)</button><button aria-current={screen==='pdf-editor'?'page':undefined} className={screen==='pdf-editor'?'selected':''} onClick={openPdfEditor} title="PDF Düzenleme" aria-label="PDF Düzenleme"><FilePenLine size={19}/><span className="pdf-nav-wide">PDF Düzenleme</span><span className="pdf-nav-short">PDF Düzenle</span></button></nav><div className="sidebar-bottom"><CheckCircle2 size={16}/> Veriler bu cihazda saklanır</div></aside>
 <main className="main"><div className="topbar"><span>Föymatik <ChevronRight size={14}/> <span className="breadcrumb-current">{screen==='home'?'Ana ekran':screen==='records'?'Kayıtlı föyler':screen==='backup'?'Yedekleme':screen==='info'?'Bilgi':screen==='certificates'?'Sertifika (Beta)':screen==='pdf-editor'?'PDF Düzenleme':current?.title||'Föy'}</span></span><div className="topbar-right"><span className="save-pill"><CheckCircle2 size={15}/> {screen==='pdf-editor'?'PDF cihazda işlenir':'Otomatik kayıt açık'}</span><span className="version-pill">{APP_VERSION}</span><button type="button" className={`info-btn ${screen==='info'?'is-active':''}`} onClick={()=>{setBoxEditMode(false);setValueEditMode(false);setScreen(screen==='info'?'home':'info')}} title="Uygulama hakkında bilgi" aria-label="Bilgi sayfası"><Info size={16}/></button></div></div>
 {screen==='home'&&<Dashboard records={records} types={TYPES} onCreate={create} onOpen={open} onRecords={()=>setScreen('records')} onCertificates={()=>openCertificates()} onBackup={openBackup}/>}
 {screen==='records'&&<RecordsPanel records={records} types={TYPES} onOpen={open} onCreate={()=>setScreen('home')} onBackup={openBackup} onDelete={r=>{if(confirm('Föy kalıcı olarak silinsin mi?'))setRecords(v=>v.filter(x=>x.id!==r.id))}}/>}
 {screen==='backup'&&<BackupPanel records={records} onRestore={restoreBackup} onExport={exportBackup} makeId={uid} onBack={()=>setScreen('records')}/>}
 {screen==='certificates'&&<Certificates key={certRecordId||'all'} records={records} initialRecordId={certRecordId} onBack={()=>setScreen('records')} onFile={showFile}/>}
 {pdfVisited&&<div hidden={screen!=='pdf-editor'}><React.Suspense fallback={<section className="content">PDF düzenleyici yükleniyor…</section>}><PdfEditor onBack={()=>setScreen('home')} onFile={showFile} onClearFile={()=>setReadyFile(null)}/></React.Suspense></div>}
 {screen==='info'&&<section className="content info-page"><motion.div className="section-heading" {...enter()}><div><span className="eyebrow">UYGULAMA REHBERİ · {APP_VERSION}</span><h1>Föymatik Hakkında</h1><p>Saha kalibrasyon ve doğrulama ölçümlerini hızlıca kayıt altına alıp A4 baskı formatında dışa aktarman için tasarlandı.</p></div><button className="primary" onClick={()=>setScreen('home')}><Plus size={17}/> Yeni föy</button></motion.div>
 <div className="info-grid">
 <div className="info-card"><div className="info-card-head"><FilePenLine size={19}/><h3>PDF Düzenleme</h3></div><ul><li>Sol menüden PDF Düzenleme bölümünü aç; bir veya birden fazla PDF yükle. Sayfalar alt alta görünür.</li><li>Metne çift tıkla (mobilde dokun), doğrudan sayfada değiştir. Enter ile uygula, Esc ile iptal et. Biçim ayarından boyut ve renkleri değiştir. Uyguladığın metni altın çerçevesinden sürükleyerek taşı; ok tuşlarıyla ince ayar yap.</li><li>Sayfa başlığındaki tutamacı sürükleyerek sırala; sayfaları döndür veya sil. Böl, Sıkıştır, Dönüştür ve OCR araçlarıyla ayrı PDF, PNG, JPG ve Excel çıktısı hazırla. Arama ile metinleri bul. Taranmış PDF’de OCR veya Alan seç aracını kullan. Geri al son belge değişikliğini geri getirir.</li><li>PDF kaydet ile yeni dosyanı indir. Orijinal dosya değişmez; düzenlenen ve sıkıştırılan sayfalar görüntü olarak kaydedilir. OCR okumaları ve Excel tablo dönüşümünü kontrol et; dijital imzalar ve form alanları korunmayabilir.</li></ul><button className="secondary" onClick={openPdfEditor}><FilePenLine size={16}/> PDF düzenleyiciyi aç</button></div>
  <div className="info-card">
   <div className="info-card-head"><FileCheck size={19}/><h3>Sertifika (Beta) · Başlangıç ve MT / DT / AOE</h3></div>
   <ul>
    <li><b>Föyü hazırla:</b> 2’li, 3’lü veya Lazer Termometre föyünde cihaz kodlarını, referans ve gösterge değerlerini, tarihi ve ölçümü yapan kişiyi gir. Föy otomatik kaydedilir.</li>
    <li><b>Sertifika ekranını aç:</b> Sol menüdeki <b>Sertifika (Beta)</b> bölümüne git ve kayıtlı föyü seç. Alternatif olarak açık föydeki <b>Sertifika oluştur</b> düğmesini kullan.</li>
    <li><b>Otomatik şablon:</b> Varlık kodunda AOE geçen cihazlar terazi doğrulama (AOE), lazer sonucu bulunan cihazlar DT (Dual Temp), diğerleri MT olur. AOE için 2’li föyü kullan; referans ve gösterge değerlerini gram olarak gir.</li>
    <li><b>Firma ve cihaz seçimi:</b> Kerman veya Metroloji'yi seç, istediğin cihazları işaretle ya da <b>Tümünü seç</b> ile topluca hazırla. MT, DT ve AOE doğrulama sertifikaları toplu olarak desteklenir; kalibrasyon için kullanılan özel terazi föyü ayrı çalışmaya devam eder.</li>
   </ul>
  </div>
  <div className="info-card">
   <div className="info-card-head"><Settings2 size={19}/><h3>Sertifika · Özel JSON Ayarları</h3></div>
   <ul>
    <li><b>İlk kurulum:</b> <b>Özel sertifika ayarları / imza ve kaşe</b> kısmından güncel <code>Foymatik-imza-kase-ozel-ayar.json</code> dosyasını seç. Dosyayı bir kez yüklemen yeterli; yeni sürümü geldiğinde tekrar içe aktar.</li>
    <li><b>Hazır şablonlar:</b> JSON dosyası müşteri ve adres, bilinen cihaz kodlarına göre bulunduğu yer, imalatçı/model, ölçüm aralığı, çözünürlük, prosedür, doğrulama metodu ve referans cihaz bilgilerini içerir. Firma ve cihaz türüne göre önerilen bilgiler otomatik gelir. AOE için önce varlık kodundan, ardından girilen referans noktalarından cihaz bilgileri otomatik eşleştirilir. Geçmiş doğrulama belgelerindeki firma ve yük ile uyumlu toleranslar önerilir. Belirsiz alanlar boş kalır; cihaz bilgilerini ve toleransları kontrol edip elle düzenleyebilirsin.</li>
    <li><b>Özel bilgiler:</b> İmza ve kaşe profilleri ile şablon bilgileri yalnızca kullandığın tarayıcıda saklanır; sunucuya veya GitHub'a yüklenmez. Başka tarayıcıya geçersen dosyayı tekrar içe aktar.</li>
    <li><b>Gizlilik:</b> Özel JSON dosyanı paylaşma. <b>Özel ayarları sil</b> düğmesi bu tarayıcıdaki özel bilgileri kaldırır; föy kayıtlarını silmez.</li>
   </ul>
  </div>
  <div className="info-card">
   <div className="info-card-head"><ClipboardList size={19}/><h3>Sertifika · Toplu Bilgiler ve Kontrol</h3></div>
   <ul>
    <li><b>Toplu düzenleme:</b> Firma ve cihaz türüne ait şablon bilgilerini <b>Toplu sertifika bilgileri</b> bölümünden kontrol edip değiştirebilirsin. Kayıtlı cihaz bilgileri, grup için açıkça değişiklik yapılmadığında önerilere önceliklidir.</li>
    <li><b>Bulunduğu yer:</b> SAW2, ESB, IST, ADB, AYT ve ML kodları için kayıtlı adres otomatik gelir. Ortak veya cihaza özel konum alanından listeden seçim yapabilir, kendin yazabilir ya da Koddan al ile otomatik konuma dönebilirsin. Konum kodu PDF’ye eklenmez. Ortak konum boş bırakıldığında her cihaz kendi konumunu kullanır; konum alanı imza yetkisini engellemez.</li>
    <li><b>Tek cihazda değişiklik:</b> Cihaz listesindeki <b>Cihaza özel bilgileri düzenle</b> bölümünden model, ölçüm aralığı, çözünürlük, yer ve referans cihaz gibi alanları ayrı ayarlayabilirsin. Seri numarası bütün sertifikalarda boş bırakılır; tanım numarası cihaz kodudur.</li>
    <li><b>Çevre şartları:</b> Güncel JSON ile Excel şablonlarındaki sıcaklık başlangıç/bitiş <code>21,3 / 21,6 °C</code>, nem <code>%47,4 / %49,6</code> ve belirsizlikler gelir. Ortalamalar otomatik hesaplanır. Yeni ölçüm için bu değerleri kontrol et, gerekiyorsa değiştir.</li>
    <li><b>PDF düzeni:</b> Kerman üç sayfa, Metroloji iki sayfa; örnek A4 yerleşimi ve vektörel metin/çizgiler kullanılır.</li>
    <li><b>Ölçüm sonuçları:</b> Sapma gösterge eksi referans olarak hesaplanır. MT ve DT için varsayılan tolerans <code>±2 °C</code> olup değiştirilebilir. AOE için iki ölçümün toleransı ayrı ayrı gram cinsinden girilir; eksik değer otomatik varsayılmaz. Toleransı pozitif veya negatif yönde aşan sapma hücreleri PDF’de kırmızı işaretlenir; sınır değerindeki sapmalar işaretlenmez. Eksik veya geçersiz ölçümlerin uyarılarını kontrol et.</li>
   </ul>
  </div>
  <div className="info-card">
   <div className="info-card-head"><Download size={19}/><h3>Sertifika · İmza, Önizleme ve PDF</h3></div>
   <ul>
    <li><b>İmza ve kaşe:</b> İmza ve onay bölümünden her cihaz türü için yetkili imza profilini ve yayımlandığı tarihi seç. Ölçüm, çevre, referans ve cihaz bilgilerini kontrol edip kullanım yetkini onayla. Görsel imzalar elektronik imza değildir.</li>
    <li><b>Taslak:</b> İmza profili seçilmemiş veya onaylanmamış belgeler onaysız taslak olarak oluşturulur. Eksik teknik bilgi varsa önce tamamla veya imzasız önizlemeyi kullan.</li>
    <li><b>PDF önizleme:</b> <b>Sertifikaları önizle</b> ile seçili cihazların çıktısını kontrol et. Kerman şablonu 3, Metroloji şablonu 2 sayfalık standart düzendedir; uzun bilgiler ek sayfa gerektirebilir.</li>
    <li><b>PDF / ZIP:</b> Tek cihaz için ayrı PDF, birden çok cihaz için birleşik PDF veya <b>Ayrı PDF’ler (ZIP)</b> alabilirsin. Ayrı belgeler cihaz koduyla adlandırılır (ör. <code>IST-MT222.pdf</code>); tolerans dışındaki cihazlara <code>-TD</code> eklenir (ör. <code>IST-MT222-TD.pdf</code>). ZIP içindeki aynı adlı dosyaların birbirinin üzerine yazılması engellenir.</li>
   </ul>
  </div>
  <div className="info-card">
   <div className="info-card-head"><ClipboardList size={19}/><h3>Föy Türleri ve Alanları</h3></div>
   <ul>
    <li><b>2’li Föy:</b> 3 sütun düzeninde cihaz başı 2 ölçüm satırlı standart föy.</li>
    <li><b>3’lü Föy:</b> 3 sütun düzeninde cihaz başı 3 ölçüm satırlı çoklu ölçüm föyü.</li>
    <li><b>Lazer Termometre:</b> 2 normal ölçüm + <b>LAZER</b> ara başlığı altında 2 lazer ölçüm satırı.</li>
    <li><b>Terazi Kalibrasyon:</b> Örnek terazi kalibrasyon formuna göre tam sayfa A4: etiket kontrolü, gösterge hatası (Min, %25, %50, %75, %100), tekrarlanabilirlik ve beş konumlu merkez dışı yükleme testleri. Çok uzun açıklamalar gerektiğinde devam sayfasına taşınır.</li>
    <li><b>Kal. Yapan / Val. Yapan Değişimi:</b> Genel föy bilgilerindeki satır etiketi tek tuşla <b>Kal. Yapan</b> ve <b>Val. Yapan</b> arasında değiştirilebilir.</li>
    <li><b>Cihaza Özel Alanlar:</b> Her cihaz için ayrı varlık no, referans, ölçümü yapan kişi, tarih ve not/açıklama girilebilir (boş bırakılırsa ortak föy bilgileri kullanılır).</li>
   </ul>
  </div>
  <div className="info-card">
   <div className="info-card-head"><Scale size={19}/><h3>Terazi Otomatik Yük Hesabı</h3></div>
   <ul>
    <li><b>Kapasite ile Otomatik Doldurma:</b> Terazi föyünde <b>Çalışma aralığı</b> alanına birimle kapasite girildiğinde (ör. <code>15 kg</code>, <code>6/15 kg</code>, <code>15000 g</code>) profildeki <b>Min</b>, <b>%25, %50, %75, %100</b>, <b>tekrarlanabilirlik</b> ve <b>merkez dışı (köşe)</b> test yükleri otomatik gelir.</li>
    <li><b>Çözünürlük Eşleştirme:</b> Aynı kapasitede farklı çözünürlük seçenekleri varsa <b>Çözünürlük</b> alanı da dikkate alınarak uygun profil seçilir.</li>
    <li><b>Manuel Müdahale Koruması:</b> Otomatik gelen yükleri istediğin gibi değiştirebilir veya silebilirsin; elle düzenlediğin alanlar korunur.</li>
    <li><b>Etiket Alanı:</b> Terazi çıktısında fiziksel kalibrasyon etiketini sonradan yapıştırabilmen için etiket alanı boş bırakılır.</li>
   </ul>
  </div>
  <div className="info-card">
   <div className="info-card-head"><Sparkles size={19}/><h3>Animasyonlar</h3></div>
   <ul>
    <li><b>Animasyonlar:</b> Açılışta kısa bir logo animasyonu, kart ve bölüm başlıklarında hafif geçişler vardır. Cihazın hareketi azaltma ayarı açıksa geçişler azaltılır. Föy ve PDF çıktılarının renkleri değişmez.</li>
   </ul>
  </div>
  <div className="info-card">
   <div className="info-card-head"><Settings2 size={19}/><h3>Hızlı Veri Girişi ve Klavye Yardımcıları</h3></div>
   <ul>
    <li><b>Seri Cihaz Ekleme:</b> Ön ek, başlangıç ve bitiş numarası girerek tek seferde seri numaralı cihazlar oluşturabilirsin (mevcut cihazlar korunur, aynı kodlar tekrar eklenmez).</li>
    <li><b>Telefonda hızlı giriş:</b> Genel föy bilgileri, toplu giriş ve cihaza özel bilgiler açılıp kapatılabilir. Cihaz bilgileri üzerinde sağa/sola kaydır veya alttaki Önceki/Sonraki düğmelerini kullan. Ana menü alttadır.</li>
    <li><b>Tablo:</b> Veri girişi, Tablo ve Föy önizleme arasında geçiş yap. Excel’den hücreleri yapıştır, Shift + tıklamayla aralık seç ve ortak değer uygula. Enter aşağı, Tab sonraki hücreye geçer. Geri al düğmesi veya Ctrl+Z tablo değişikliklerini geri alır.</li>
    <li><b>Toplu Ölçüm Girişi:</b> Terazi dışındaki föylerde her satıra <code>CİHAZ_KODU ref1 okuma1 ref2 okuma2...</code> formatında yapıştırarak tüm cihazları ve ölçümleri tek seferde aktarabilirsin.</li>
    <li><b>Önceki Referansı Kopyala:</b> Yeni cihazda tek tıkla bir önceki cihazın referans ve uygulanan yük değerlerini kopyalayıp gösterge değerlerini koruyabilirsin.</li>
    <li><b>Eksi (−) Tuşu ve Hazır Referanslar:</b> Mobil/sayısal klavyelerde <b>−</b> düğmesiyle değer işaretini çevirebilir, seçili ölçüm satırına hazır referans değerlerini (<code>-18,00</code>, <code>90,00</code>, <code>15,00</code>, <code>1,00</code>, <code>5,00</code>) tek dokunuşla ekleyebilirsin.</li>
    <li><b>Föy Kopyalama ve Silme:</b> Mevcut föyü <b>Kopyala</b> ile çoğaltabilir veya cihaz/föy bazında silebilirsin.</li>
   </ul>
  </div>
  <div className="info-card">
   <div className="info-card-head"><Move size={19}/><h3>Önizleme, Kutu Düzenleme ve Dışa Aktarma</h3></div>
   <ul>
    <li><b>Değerleri Düzenle:</b> Föy önizlemesinde bu modu aç, ölçüm veya bilgi alanına çift tıkla (telefonda dokun), yeni değeri gir. Enter ile kaydet, Esc ile iptal et; notlarda Ctrl + Enter ile kaydet. Değişiklikler asıl föy kayıtlarına ve çıktılara yansır.</li>
    <li><b>Kutuları Düzenle:</b> Föy önizleme ekranında kutuları seçip sol/sağ kenardan genişliğini, alt kenardan yüksekliğini veya köşeden boyutlandırabilirsin; <b>Shift + Tıkla</b> ile çoklu seçim yapabilirsin.</li>
    <li><b>Yalnızca Açıklama Genişler:</b> Boyutlandırmada <b>Tarih, Varlık No, Referans, Kal./Val. Yapan</b> satırları ve alt ölçüm tablosu orijinal ölçüsünde kalır; değişim yalnızca <b>açıklama kutusuna</b> yansır. Gerektiğinde <b>Varsayılana Dön</b> ile sıfırlayabilirsin.</li>
    <li><b>Otomatik Kayıt ve Arşiv:</b> Tüm kayıtlar tarayıcı hafızasında (<code>localStorage</code>) otomatik saklanır; <b>Kayıtlı föyler</b> ekranından kaldığın yerden devam edebilir veya sol üstteki <b>Föymatik</b> logosuna tıklayarak <b>Yeni föy</b> sayfasına dönebilirsin.</li>
    <li><b>Premium ana ekran ve arama:</b> Son kullanılan föyleri aç, cihaz kodu, müşteri, föy türü veya ölçüm tarihine göre filtrele.</li>
    <li><b>Canlı sapma:</b> Gösterge − referans farkı klasik giriş ve tabloda hesaplanır. İsteğe bağlı sınırı aşan değerler işaretlenir; bu resmi uygunluk kararı değildir.</li>
    <li><b>Akıllı toplu giriş:</b> Excel, boşluk veya noktalı virgülle ayrılmış satırları önizle. Çiftleri veya ortak referansla yalnızca gösterge değerlerini gir; mevcut cihazları atla ya da boş alanlarını doldur.</li>
    <li><b>JSON yedeği:</b> Ana ekran veya Kayıtlı föyler üzerinden yedek al ve başka cihazda geri yükle. Mevcut kayıtlar üzerine yazılmaz.</li>
    <li><b>Çok sayfalı PNG:</b> Tek sayfa PNG olarak, birden fazla sayfa ayrı PNG dosyalarını içeren ZIP olarak indirilir.</li>
    <li><b>PDF, PNG ve Excel (.xlsx):</b> Hazırladığın föyleri tek tıkla çok sayfalı <b>PDF</b>, <b>PNG</b> görsel veya filtreli <b>Excel (.xlsx)</b> tablosu olarak dışa aktarabilirsin.</li>
   </ul>
  </div>
 </div></section>}
 {screen==='editor'&&current&&<section className="workspace"><motion.div className="editor-heading" {...enter()}><button className="back" onClick={()=>setScreen('records')}><ArrowLeft size={17}/> Föylerim</button><div className="heading-line"><div><span className="eyebrow">{TYPES[current.type].label.toLocaleUpperCase('tr-TR')}</span><h1>{current.title}</h1><span className="muted">{current.devices.length} cihaz · otomatik kaydediliyor</span></div><div className="cert-editor-actions">{current.type!=='scale'&&<button className="secondary" title="Sertifika oluştur" aria-label="Sertifika oluştur" onClick={()=>openCertificates(current.id)}><FileCheck size={16}/><span>Sertifika oluştur</span></button>}<button className="secondary" title="Föyü kopyala" aria-label="Kopyala" onClick={duplicate}><Copy size={16}/><span>Kopyala</span></button></div></div></motion.div><div className="editor-tabs"><button className={view==='edit'?'active':''} onClick={()=>{setView('edit');setBoxEditMode(false)}}><Pencil size={16}/> Veri girişi</button><button className={view==='table'?'active':''} onClick={()=>{setView('table');setBoxEditMode(false)}}><Table2 size={16}/> Tablo</button><button className={view==='preview'?'active':''} onClick={()=>setView('preview')}><FileText size={16}/> Föy önizleme</button></div>
 {view==='edit'?<div className="editor-layout"><div className="entry-panel"><Fold className="general-fold" open={generalOpen} onToggle={setGeneralOpen} label="Genel föy bilgileri" icon={Settings2}><div className="fields two-col"><Input label="Föy başlığı" value={current.title} onChange={v=>patch({title:v})}/><Input type="date" label="Kalibrasyon tarihi" value={current.date} onChange={v=>patch({date:v})}/><div className="operator-field"><Input label="Ölçümü yapan" value={current.operator} onChange={v=>patch({operator:v})} placeholder="Ad soyad"/>{current.type!== 'scale'&&<button type="button" className="secondary small operator-toggle" onClick={()=>patch({operatorLabel:(current.operatorLabel||'Kal. Yapan')==='Kal. Yapan'?'Val. Yapan':'Kal. Yapan'})}>{(current.operatorLabel||'Kal. Yapan')==='Kal. Yapan'?'Kal. Yapan':'Val. Yapan'} · Değiştir</button>}</div><Input label="Ortak referans" value={current.reference} onChange={v=>patch({reference:v})} placeholder="Örn. KER 15/1"/><Input label="Müşteri / birim" value={current.customer} onChange={v=>patch({customer:v})} placeholder="Opsiyonel"/><Input label={current.type==='scale'?'Sıcaklık / nem':'Genel not'} value={current.notes} onChange={v=>patch({notes:v})} placeholder="Opsiyonel"/></div></Fold><div className="panel-divider"/><div className="device-head"><div><h2>Cihazlar <span className="mini-count">{current.devices.length}</span></h2><p>Her cihazın ölçümleri ayrı saklanır.</p></div><button className="secondary small" onClick={add}><Plus size={16}/> Cihaz ekle</button></div><div className={'device-quick-tools'+(current.type!=='scale'&&!seriesEnabled&&!bulkOpen?' compact':'')}><div className="series-toolbar"><button type="button" className={`series-toggle ${seriesEnabled?'is-on':''}`} aria-expanded={seriesEnabled} onClick={toggleSeries}><Settings2 size={16}/> Seri cihaz ekleme<span className="series-state">: {seriesEnabled?'Açık':'Kapalı'}</span></button><span>Numaralı cihazları tek işlemde ekle.</span></div>{seriesEnabled&&<div className="series-panel"><div className="series-fields"><Input label="Cihaz adı ön eki" value={seriesPrefix} onChange={setSeriesPrefix} placeholder="Örn. ist-mt"/><Input label="Başlangıç no" value={seriesStart} onChange={setSeriesStart} placeholder="11"/><Input label="Bitiş no (dahil)" value={seriesEnd} onChange={setSeriesEnd} placeholder="25"/></div><p>Örnek: {seriesPrefix||'ist-mt'}{seriesStart||'11'}, {seriesPrefix||'ist-mt'}{String((Number(seriesStart)||11)+1)} … {seriesPrefix||'ist-mt'}{seriesEnd||'25'}. Mevcut cihazlar ve ölçümleri silinmez; aynı adlar tekrar eklenmez.</p><button type="button" className="primary small" onClick={generateSeries}><Plus size={16}/> Aralıktaki cihazları oluştur</button></div>}{current.type!=='scale'&&<Fold className="bulk-fold" open={bulkOpen} onToggle={setBulkOpen} label="Toplu ölçüm girişi" icon={ClipboardList}><SmartBulk key={current.id} record={current} createDevice={blankDevice} onApply={applySmartBulk} draft={bulkDraft} onDraft={setBulkDraft}/></Fold>}</div><div className="device-tabs" ref={deviceTabsRef}>{current.devices.map((d,i)=><button key={d.id} className={tab===i?'active':''} onClick={()=>goDevice(i)}>{d.asset||`Cihaz ${i+1}`}</button>)}</div>
 <div ref={deviceAreaRef} className="device-swipe-area" onTouchStart={beginSwipe} onTouchEnd={endSwipe} onTouchCancel={()=>{swipeStart.current=null}}><div className="device-title"><div><h3>Cihaz {tab+1} bilgileri</h3>{current.devices.length>1&&<span className="mobile-swipe-hint">Sağa veya sola kaydır</span>}</div><button className="text-danger" onClick={remove}><Trash2 size={15}/> Cihazı sil</button></div>
 <div className={"reference-copy-bar"+(tab===0?" first-device":"")}><button type="button" className="secondary small" disabled={tab===0} onClick={copyPreviousReferences}><Copy size={15}/> Önceki cihazın referanslarını kopyala</button><span>{tab===0?'Önce bir cihaz daha ekle.':'Sadece referans ve uygulanan yükler kopyalanır; ölçüm sonuçları korunur.'}</span></div><div className="fields two-col device-fields"><Input label="Varlık no *" value={device.asset} onChange={v=>devPatch(tab,{asset:v})} placeholder="Örn. IST-MT 649"/>
 {current.type==='scale'&&<><Input label="Çalışma aralığı" value={device.range} onChange={changeRange} placeholder="Örn. 15 kg veya 6/15 kg"/><Input label="Çözünürlük" value={device.resolution} onChange={changeResolution}/></>}
 <button type="button" className="device-details-toggle" aria-expanded={deviceDetailsOpen} onClick={()=>setDeviceDetailsOpen(v=>!v)}><span> Cihaza özel bilgiler ve not</span><ChevronDown size={16}/></button>
 <div className={'device-optional'+(deviceDetailsOpen?' is-open':'')}>
 <Input label="Referans (cihaza özel)" value={device.reference} onChange={v=>devPatch(tab,{reference:v})} placeholder="Ortak referansı kullanır"/><Input label="Ölçümü yapan (cihaza özel)" value={device.operator} onChange={v=>devPatch(tab,{operator:v})} placeholder="Genel alanı kullanır"/><Input type="date" label="Tarih (cihaza özel)" value={device.date} onChange={v=>devPatch(tab,{date:v})}/>{current.type==='scale'&&<><Input label="Marka / Model" value={device.brand} onChange={v=>devPatch(tab,{brand:v})}/><Input label="Seri no" value={device.serial} onChange={v=>devPatch(tab,{serial:v})}/><Input label="Kullanım yeri" value={device.location} onChange={v=>devPatch(tab,{location:v})}/></>}
 <label className="field device-note"><span>Not / açıklama</span><textarea value={device.notes||''} rows={2} placeholder="Yapılan işlem, cihaz açıklaması..." onInput={e=>{e.currentTarget.style.height="auto";e.currentTarget.style.height=e.currentTarget.scrollHeight+"px"}} ref={el=>{if(el&&el.scrollHeight){el.style.height="auto";el.style.height=el.scrollHeight+"px"}}} onChange={e=>devPatch(tab,{notes:e.target.value})}/></label>
 </div></div>
 {current.type!=='scale'?<><div className="measurement-heading"><h3>Ölçüm değerleri</h3><span>Ondalık ayırıcı olarak , veya . kullanabilirsin.</span></div><div className="entry-table"><div className="entry-table-header"><span>Ölçüm</span><span>Referans değer</span><span>Gösterge değeri</span></div>{device.measurements.map((r,i)=><React.Fragment key={i}>{current.type==='laser'&&i===2&&<div className="entry-section">LAZER ÖLÇÜMLERİ</div>}<div className="entry-table-row"><span>{i+1}. ölçüm</span><div className="signed-input"><input type="text" inputMode="decimal" placeholder="Örn. 90,04" value={r.ref} onFocus={()=>setSelectedRow(i)} onChange={e=>measure(tab,i,'ref',e.target.value)}/><button type="button" className="minus-key" aria-label="Referans değerinin işaretini değiştir" onClick={()=>{setSelectedRow(i);toggleMinus(tab,i,'ref')}}>−</button></div><div className="signed-input"><input type="text" inputMode="decimal" placeholder="Örn. 90,5" value={r.reading} onChange={e=>measure(tab,i,'reading',e.target.value)}/><button type="button" className="minus-key" aria-label="Gösterge değerinin işaretini değiştir" onClick={()=>toggleMinus(tab,i,'reading')}>−</button></div><div className="row-deviation"><DeviationBadge reference={r.ref} reading={r.reading} tolerance={current.tolerance}/></div></div></React.Fragment>)}</div><ToleranceControl value={current.tolerance} onChange={v=>patch({tolerance:v})} type={current.type}/><div className="quick-ref"><div className="quick-ref-title">Hazır referans değerleri <small>Hedef: {selectedRow+1}. ölçümün referansı</small></div><div className="quick-ref-buttons">{['-18,00','90,00','15,00','1,00','5,00'].map(v=><button type="button" key={v} onClick={()=>measure(tab,Math.min(selectedRow,device.measurements.length-1),'ref',v)}>{v}</button>)}</div><small className="quick-ref-help">Başka satıra yazmak için önce o satırdaki referans alanına dokun. − düğmesi değerin işaretini değiştirir.</small></div></>:<><div className="measurement-heading"><h3>Gösterge hatası testi</h3></div>
 <div className="scale-auto-hint">{scaleProfile(device.range,device.resolution)?`Tablo profili: ${scaleProfile(device.range,device.resolution).resolution} · Minimum ${scaleProfile(device.range,device.resolution).min} g. Minimum, %25, %50, %75, %100, tekrarlanabilirlik ve köşe testi yükleri otomatik doldurulur. Değerleri istediğin gibi değiştirebilir veya silebilirsin.`:'Tablodaki kapasiteyi birimle gir: 5 kg, 6/15 kg veya 15000 g. Aynı kapasitede farklı çözünürlük varsa çözünürlük alanını da doldur.'}</div>
 <div className="entry-table scale-entry"><div className="entry-table-header"><span>Yük</span><span>Uygulanan (g)</span><span>Gösterge (g)</span><span>Ayar sonrası (g)</span></div>{['Min','25%','50%','75%','100%'].map((name,i)=><div className="entry-table-row" key={i}><span>{name}</span><input inputMode="decimal" value={device.loads?.[i]||''} onChange={e=>devArray(tab,'loads',i,e.target.value)}/><input inputMode="decimal" value={device.measurements?.[i]?.reading||''} onChange={e=>measure(tab,i,'reading',e.target.value)}/><input inputMode="decimal" value={device.adjusted?.[i]||''} onChange={e=>devArray(tab,'adjusted',i,e.target.value)}/><div className="row-deviation scale-deviation"><DeviationBadge reference={device.loads?.[i]} reading={device.measurements?.[i]?.reading} tolerance={current.tolerance}/><DeviationBadge prefix="Ayar sonrası" reference={device.loads?.[i]} reading={device.adjusted?.[i]} tolerance={current.tolerance}/></div></div>)}</div><ToleranceControl value={current.tolerance} onChange={v=>patch({tolerance:v})} type={current.type}/><div className="measurement-heading"><h3>Tekrarlanabilirlik testi</h3></div><Input label="Uygulanan yük (g)" value={device.repeatLoad} onChange={changeRepeatLoad}/><div className="five-inputs">{device.repeat.map((v,i)=><Input key={i} label={`${i+1}. ölçüm`} value={v} onChange={x=>devArray(tab,'repeat',i,x)}/>)}</div><div className="measurement-heading"><h3>Merkez dışı yükleme testi</h3></div><Input label="Uygulanan yük (g)" value={device.eccentricLoad} onChange={changeEccentricLoad}/><div className="five-inputs">{device.eccentric.map((v,i)=><Input key={i} label={`Konum ${i+1}`} value={v} onChange={x=>devArray(tab,'eccentric',i,x)}/>)}</div></>}
 </div><div className="entry-bottom"><button className="secondary" onClick={add}><Plus size={17}/> Başka cihaz ekle</button><button className="primary" onClick={()=>setView('preview')}>Föyü görüntüle <ArrowRight size={17}/></button></div></div><div className="help-panel"><div className="help-icon"><Save size={20}/></div><h3>Ölçümlerin güvende</h3><p>Yazdığın her değer bu tarayıcının cihaz hafızasına anında kaydedilir.</p><div className="tip"><CheckCircle2 size={16}/> Ekran kilitlense de geri dönebilirsin.</div><div className="tip"><AlertCircle size={16}/> Tarayıcı verilerini silersen kayıtlar silinebilir. İş bitince JSON yedeğini al.</div></div></div>:view==='table'?<MeasurementTable key={current.id} record={current} initialDevice={tab} onSelectDevice={setTab} onTolerance={v=>patch({tolerance:v})} onDevices={devices=>{patch({devices});setTab(i=>Math.min(i,devices.length-1))}} createDevice={blankDevice} onOpenDevice={i=>{setTab(i);setView('edit')}}/>:<div className="preview-area"><div className="preview-message"><FileText size={18}/> Yazdırılabilir föy önizlemesi <span>{current.devices.length} cihaz</span></div>
 <div className="box-edit-toolbar">
  <button type="button" className={`box-edit-toggle ${valueEditMode?'is-active':''}`} aria-pressed={valueEditMode} onClick={()=>{setBoxEditMode(false);setValueEditMode(v=>!v)}}>
   <Pencil size={16}/> {valueEditMode?'Değer Düzenlemeyi Bitir':'Değerleri Düzenle'}
  </button>
  {current.type!=='scale'&&<button type="button" className={`box-edit-toggle ${boxEditMode?'is-active':''}`} aria-pressed={boxEditMode} onClick={()=>{setValueEditMode(false);setBoxEditMode(v=>!v)}}>
   <Move size={16}/> {boxEditMode?'Kutuları Düzenlemeyi Bitir':'Kutuları Düzenle'}
  </button>}
  {current.type!=='scale'&&hasCustomBoxSizes&&<button type="button" className="secondary small" onClick={resetBoxSizes}>
   <RotateCcw size={15}/> Varsayılana Dön
  </button>}
  {valueEditMode&&<span className="box-edit-hint">Değiştirmek istediğin alana çift tıkla (telefonda dokun). Enter ile kaydet, Esc ile iptal et. Değerler kayıtlı föye ve çıktılara yansır.</span>}
  {boxEditMode&&<span className="box-edit-hint">Kutuyu seç, sağ/sol kenardan genişliği, alt kenardan yüksekliği veya köşeden boyutlandır. Çoklu seçim için Shift + Tıkla.</span>}
 </div>
 <Sheet key={current.id} record={current} previewRef={sheetRef} editBoxes={boxEditMode && current.type!=='scale'} editValues={valueEditMode} onUpdateBoxSizes={updateBoxSizes} onUpdateValue={updatePreviewValue}/></div>}
 <div className={'action-bar'+(view==='edit'?' has-device-nav':'')}>{view==='edit'&&<div className="mobile-device-nav" aria-label="Cihaz geçişleri"><button type="button" className="secondary" disabled={tab===0} onClick={()=>goDevice(tab-1,true)}><ChevronLeft size={17}/> Önceki</button><div className="device-position"><strong>{tab+1} / {current.devices.length}</strong><small>{device.asset||'Cihaz '+(tab+1)}</small></div><button type="button" className="secondary" disabled={tab>=current.devices.length-1} onClick={()=>goDevice(tab+1,true)}>Sonraki <ChevronRight size={17}/></button></div>}<div className="status"><CheckCircle2 size={16}/> Tüm değişiklikler kaydedildi</div><div className="export-actions"><button disabled={busy} className="secondary" onClick={exportExcel}><FileSpreadsheet size={17}/> Excel</button><button disabled={busy} className="secondary" title="Birden fazla sayfa varsa tüm PNG dosyaları ZIP olarak indirilir." onClick={exportPng}><ImageIcon size={17}/> PNG fotoğraf</button><button disabled={busy} className="primary" onClick={print}><Printer size={17}/> PDF oluştur</button></div></div></section>}
 {readyFile&&<div className="file-download-bar" role="status"><span>✓ {readyFile.name} hazır</span><a href={readyFile.url} download={readyFile.name} target="_blank" rel="noopener">Dosyayı Aç / Kaydet</a><button type="button" onClick={()=>{URL.revokeObjectURL(readyFile.url);setReadyFile(null);setNotice('')}}>Kapat</button><small>iPhone'da açılırsa Paylaş → Dosyalara Kaydet seç.</small></div>}
 </main>{notice&&<div className="toast">{notice}</div>}</div>}
createRoot(document.getElementById('root')).render(<MotionConfig reducedMotion="user"><LazyMotion features={domAnimation} strict><App/></LazyMotion></MotionConfig>);
