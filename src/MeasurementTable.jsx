import React,{useEffect,useMemo,useRef,useState} from 'react';
import {ArrowRight, Check, Copy, Plus, RotateCcw, Table2} from 'lucide-react';
import {ToleranceControl,DeviationBadge} from './PremiumPanels.jsx';
import {measurementColumns,cellValue,writeCell,parseGrid,pasteGrid,validCell} from './measurementTable.js';

const bounds=(a,b)=>({r0:Math.min(a.r,b.r),r1:Math.max(a.r,b.r),c0:Math.min(a.c,b.c),c1:Math.max(a.c,b.c)});

export default function MeasurementTable({record,onDevices,createDevice,onOpenDevice,initialDevice=0,onSelectDevice,onTolerance}){
  const {devices,type}=record;
  const cols=useMemo(()=>measurementColumns(type),[type]);
  const [selection,setSelection]=useState({a:{r:initialDevice,c:0},b:{r:initialDevice,c:0}});
  const [fill,setFill]=useState('');
  const [message,setMessage]=useState(null);
  const [undoCount,setUndoCount]=useState(0);
  const history=useRef([]);
  const table=useRef(null);
  const focusIntent=useRef(null);
  const pendingFocus=useRef(null);
  const active={r:Math.min(selection.b.r,devices.length-1),c:Math.min(selection.b.c,cols.length-1)};
  const area=bounds({r:Math.min(selection.a.r,devices.length-1),c:Math.min(selection.a.c,cols.length-1)},active);
  const selectedCount=(area.r1-area.r0+1)*(area.c1-area.c0+1);
  const announce=(text,error=false)=>setMessage({text,error});
  function commit(next){
    if(next.length===devices.length&&next.every((d,i)=>d===devices[i]))return;
    history.current.push(devices);if(history.current.length>40)history.current.shift();
    setUndoCount(history.current.length);onDevices(next);
  }
  function undo(){
    const old=history.current.pop();if(!old)return;
    onDevices(old);setUndoCount(history.current.length);setSelection(s=>({a:{r:Math.min(s.a.r,old.length-1),c:s.a.c},b:{r:Math.min(s.b.r,old.length-1),c:s.b.c}}));announce('Son tablo işlemi geri alındı.');
  }
  function select(r,c,extend=false){
    setSelection(s=>({a:extend?s.a:{r,c},b:{r,c}}));onSelectDevice?.(r);
  }
  function focusCell(r,c,extend=false){
    r=Math.max(0,Math.min(devices.length-1,r));c=Math.max(0,Math.min(cols.length-1,c));
    select(r,c,extend);
    const el=table.current?.querySelector(`[data-cell="${r}-${c}"]`);
    if(el){focusIntent.current={r,c};el.focus({preventScroll:true});el.select();el.scrollIntoView({block:'nearest',inline:'nearest'});focusIntent.current=null;}
  }
  useEffect(()=>{
    const next=pendingFocus.current;
    if(next&&next.r<devices.length){pendingFocus.current=null;focusCell(next.r,next.c);}
  },[devices.length]);
  function change(r,c,v){
    const next=devices.slice();next[r]=writeCell(next[r],cols[c],v,type);commit(next);setMessage(null);
  }
  function applySelected(value){
    for(let c=area.c0;c<=area.c1;c++)if(!validCell(cols[c],value)){announce(cols[c].label+' için sayı gir.',true);return;}
    if(area.c0===0&&area.r1>area.r0&&value.trim()){announce('Birden fazla cihazda aynı varlık numarası kullanılamaz.',true);return;}
    const next=[...devices];
    for(let r=area.r0;r<=area.r1;r++)for(let c=area.c0;c<=area.c1;c++)next[r]=writeCell(next[r],cols[c],value,type);
    commit(next);announce(selectedCount+' hücre güncellendi.');
  }
  function toggleSigns(){
    const next=[...devices];let count=0;
    for(let r=area.r0;r<=area.r1;r++)for(let c=area.c0;c<=area.c1;c++)if(cols[c].numeric){
      const value=cellValue(next[r],cols[c]);next[r]=writeCell(next[r],cols[c],value.startsWith('-')?value.slice(1):'-'+value,type);count++;
    }
    if(!count){announce('Önce bir ölçüm hücresi seç.',true);return;}
    commit(next);announce(count+' hücrenin işareti değiştirildi.');
  }
  function distributeReferences(){
    const source=devices[active.r];
    const refs=source.measurements.map(x=>String(x.ref||''));
    if(!refs.some(x=>x.trim())){announce('Önce kaynak cihazın referans ölçümlerini gir.',true);return;}
    if(refs.some(v=>v.trim()&&!validCell({numeric:true},v))){announce('Kaynak cihazda geçersiz referans değeri var.',true);return;}
    const overwrites=devices.some((d,i)=>i!==active.r&&d.measurements.some((m,j)=>refs[j]?.trim()&&String(m.ref||'').trim()&&String(m.ref)!==refs[j]));
    if(overwrites&&!window.confirm('Diğer cihazlardaki dolu referans ölçümleri değişecek. Gösterge sonuçları korunacak. Devam edilsin mi?'))return;
    commit(devices.map((d,i)=>i===active.r?d:{...d,measurements:d.measurements.map((m,j)=>refs[j]?.trim()?{...m,ref:refs[j]}:m)}));
    announce((source.asset||'Cihaz '+(active.r+1))+' referansları diğer cihazlara uygulandı.');
  }
  function keyDown(e,r,c){
    if((e.ctrlKey||e.metaKey)&&!e.shiftKey&&e.key.toLowerCase()==='z'){e.preventDefault();undo();return;}
    let dr=0,dc=0;
    if(e.key==='Enter')dr=e.shiftKey?-1:1;
    else if(e.key==='Tab'){
      const n=r*cols.length+c+(e.shiftKey?-1:1);
      if(n<0||n>=devices.length*cols.length)return;
      e.preventDefault();focusCell(Math.floor(n/cols.length),n%cols.length);return;
    }else if(e.key==='ArrowUp')dr=-1;
    else if(e.key==='ArrowDown')dr=1;
    else if(e.key==='ArrowLeft'&&(e.shiftKey||e.currentTarget.selectionStart===0&&e.currentTarget.selectionEnd===0))dc=-1;
    else if(e.key==='ArrowRight'&&(e.shiftKey||e.currentTarget.selectionStart===e.currentTarget.value.length&&e.currentTarget.selectionEnd===e.currentTarget.value.length))dc=1;
    else return;
    e.preventDefault();focusCell(r+dr,c+dc,e.shiftKey&&e.key.startsWith('Arrow'));
  }
  function paste(e,r,c){
    const text=e.clipboardData.getData('text/plain');
    if(!text.includes('\t')&&!/[\r\n]/.test(text)&&selectedCount===1)return;
    e.preventDefault();
    try{
      const grid=parseGrid(text);
      if(grid.length===1&&grid[0].length===1&&selectedCount>1){applySelected(grid[0][0]);return;}
      const from=selectedCount>1?{r:area.r0,c:area.c0}:{r,c};
      const next=pasteGrid({devices,columns:cols,grid,row:from.r,col:from.c,type,createDevice});
      commit(next);
      setSelection({a:from,b:{r:from.r+grid.length-1,c:from.c+Math.max(...grid.map(row=>row.length))-1}});
      announce(grid.length+' satır tablodaki hücrelere aktarıldı.');
    }catch(err){announce(err.message,true);}
  }
  function copy(e){
    if(selectedCount<=1)return;
    const grid=[];
    for(let r=area.r0;r<=area.r1;r++){
      const row=[];for(let c=area.c0;c<=area.c1;c++)row.push(cellValue(devices[r],cols[c]));
      grid.push(row.join('\t'));
    }
    e.preventDefault();e.clipboardData.setData('text/plain',grid.join('\n'));
  }
  const invalidCount=devices.reduce((n,d)=>n+cols.filter(col=>!validCell(col,cellValue(d,col))).length,0);
  return <section className="entry-panel measurement-grid-panel">
    <div className="measurement-grid-heading"><div><h2><Table2 size={19}/> Ölçüm tablosu</h2><span>{devices.length} cihaz{invalidCount?' · '+invalidCount+' geçersiz hücre':''}</span></div>
      <div className="grid-heading-actions"><button className="secondary small" type="button" disabled={!undoCount} onClick={undo}><RotateCcw size={15}/> Geri al</button><button className="primary small" type="button" onClick={()=>{pendingFocus.current={r:devices.length,c:0};commit([...devices,createDevice(type)])}}><Plus size={16}/> Cihaz ekle</button></div>
    </div>
    <div className="grid-tools">
      <div className="grid-fill"><label htmlFor="grid-fill-value">{selectedCount} hücre seçili</label><input id="grid-fill-value" value={fill} placeholder="Ortak değer" onChange={e=>setFill(e.target.value)}/><button type="button" className="secondary small" onClick={()=>applySelected(fill)}><Check size={15}/> Uygula</button></div>
      <div className="grid-extra-tools"><button type="button" className="secondary small" onClick={toggleSigns}>± İşareti değiştir</button>{type!=='scale'&&<button type="button" className="secondary small" disabled={devices.length<2} onClick={distributeReferences}><Copy size={15}/> Seçili cihazın referanslarını dağıt</button>}</div>
    </div>
    <ToleranceControl value={record.tolerance} onChange={onTolerance} type={type}/>
    <p className="grid-help">Excel’den yapıştır · Shift + tıkla ile aralık seç · Enter ile aşağı, Tab ile sonraki hücreye geç.</p>
    {message&&<div role="status" className={'grid-message'+(message.error?' error':'')}>{message.text}</div>}
    <div className="measurement-grid-scroll" tabIndex={0} aria-label="Ölçüm tablosu, yatay kaydırılabilir">
      <table ref={table} className="measurement-grid">
        <thead><tr><th scope="col" className="grid-row-no">#</th>{cols.map((col,i)=><th scope="col" key={col.id} className={i===0?'grid-asset':''}>{col.label}</th>)}</tr></thead>
        <tbody>{devices.map((d,r)=><tr key={d.id}><th scope="row" className="grid-row-no"><button type="button" title="Cihaz bilgilerine git" aria-label={(d.asset||'Cihaz '+(r+1))+' bilgilerini aç'} onClick={()=>onOpenDevice(r)}>{r+1}<ArrowRight size={12}/></button></th>{cols.map((col,c)=>{
          const compare=col.key==='measurements'&&col.part==='reading'||type==='scale'&&col.key==='adjusted';
          const reference=type==='scale'?d.loads?.[col.index]:d.measurements?.[col.index]?.ref;
          const v=cellValue(d,col),selected=r>=area.r0&&r<=area.r1&&c>=area.c0&&c<=area.c1,invalid=!validCell(col,v);
          return <td key={col.id} className={(c===0?'grid-asset ':'')+(selected?'grid-selected ':'')+(invalid?'grid-invalid':'')}><input data-cell={r+'-'+c} aria-label={(d.asset||'Cihaz '+(r+1))+' · '+col.label} aria-invalid={invalid||undefined} inputMode={col.numeric?'decimal':'text'} type="text" size={1} autoComplete="off" spellCheck={false} value={v} onChange={e=>change(r,c,e.target.value)}
            onPointerDown={e=>{focusIntent.current={r,c};select(r,c,e.shiftKey);}} onPointerCancel={()=>{focusIntent.current=null;}}
            onClick={()=>{focusIntent.current=null;}}
            onFocus={()=>{if(focusIntent.current?.r===r&&focusIntent.current?.c===c){focusIntent.current=null;return;}select(r,c);}}
            onKeyDown={e=>keyDown(e,r,c)} onPaste={e=>paste(e,r,c)} onCopy={copy}/>{compare&&<DeviationBadge reference={reference} reading={v} tolerance={record.tolerance}/>}</td>;
        })}</tr>)}</tbody>
      </table>
    </div>
  </section>;
}
