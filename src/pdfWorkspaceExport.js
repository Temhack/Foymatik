import {renderPdfPage} from './pdfEngine.js';
import {paintEdit} from './pdfEditing.js';
import {normalizeRotation,rotatedSize,fileStem,regionsToGrid} from './pdfWorkspace.js';
export function canvasBlob(canvas,mime='image/png',quality){
  return new Promise((resolve,reject)=>canvas.toBlob(b=>b?resolve(b):reject(Error('Sayfa görseli oluşturulamadı.')),mime,quality));
}
export async function exportPageCanvas(sources,entry,edits,scale=3){
  const source=sources[entry.sourceId];
  if(!source)throw Error('PDF kaynağı bulunamadı.');
  const rendered=await renderPdfPage(source.doc,entry.n,scale,false);
  const original=rendered.canvas;
  try{
    const ctx=original.getContext('2d');ctx.save();ctx.scale(rendered.scale,rendered.scale);
    edits.forEach(e=>paintEdit(ctx,e));ctx.restore();
    const angle=normalizeRotation(entry.rotation);
    const size=rotatedSize(rendered.viewport.width,rendered.viewport.height,angle);
    if(!angle)return {canvas:original,...size};
    const canvas=document.createElement('canvas'),pixels=rotatedSize(original.width,original.height,angle);
    canvas.width=pixels.width;canvas.height=pixels.height;
    const rc=canvas.getContext('2d',{alpha:false});rc.fillStyle='#fff';rc.fillRect(0,0,canvas.width,canvas.height);
    rc.translate(canvas.width/2,canvas.height/2);rc.rotate(angle*Math.PI/180);rc.drawImage(original,-original.width/2,-original.height/2);
    original.width=original.height=0;return {canvas,...size};
  }catch(e){original.width=original.height=0;throw e;}
}
export async function exportWorkspacePDF(sources,pages,edits,{compression=null,onProgress=()=>{},originals=new Map()}={}){
  if(!pages.length)throw Error('PDF’de en az bir sayfa olmalı.');
  const {PDFDocument,degrees}=await import('pdf-lib');
  const result=await PDFDocument.create();
  // Copy same-source pages together so fonts and image resources are shared.
  const copiedPages=new Map(),groups=new Map();
  if(!compression){
    for(const entry of pages){
      if(edits[entry.id]?.length)continue;
      if(!groups.has(entry.sourceId))groups.set(entry.sourceId,[]);
      groups.get(entry.sourceId).push(entry);
    }
    for(const [sourceId,entries] of groups){
      if(!originals.has(sourceId))originals.set(sourceId,await PDFDocument.load(sources[sourceId].bytes,{updateMetadata:false}));
      const copied=await result.copyPages(originals.get(sourceId),entries.map(e=>e.n-1));
      entries.forEach((e,i)=>copiedPages.set(e.id,copied[i]));
    }
  }
  for(let i=0;i<pages.length;i++){
    const entry=pages[i],changes=edits[entry.id]||[];
    onProgress(i+1,pages.length);
    if(!compression&&!changes.length){
      const copied=copiedPages.get(entry.id);
      if(entry.rotation)copied.setRotation(degrees(normalizeRotation(copied.getRotation().angle+entry.rotation)));
      result.addPage(copied);continue;
    }
    const {canvas,width,height}=await exportPageCanvas(sources,entry,changes,compression?.scale||3);
    try{
      const blob=await canvasBlob(canvas,compression?'image/jpeg':'image/png',compression?.quality);
      const bytes=new Uint8Array(await blob.arrayBuffer());
      const image=await (compression?result.embedJpg(bytes):result.embedPng(bytes));
      const dest=result.addPage([width,height]);dest.drawImage(image,{x:0,y:0,width,height});
    }finally{canvas.width=canvas.height=0;}
  }
  return new Blob([await result.save()],{type:'application/pdf'});
}
export async function splitWorkspace(sources,pages,edits,groups,name,onProgress=()=>{}){
  const {default:JSZip}=await import('jszip');const zip=new JSZip(),originals=new Map();
  let n=0,total=groups.reduce((sum,g)=>sum+g.length,0);
  for(const group of groups){
    const start=group[0]+1,end=group.at(-1)+1;
    const blob=await exportWorkspacePDF(sources,group.map(i=>pages[i]),edits,{originals,onProgress:()=>onProgress(++n,total)});
    zip.file(fileStem(name)+'-sayfa-'+start+(end===start?'':'-'+end)+'.pdf',await blob.arrayBuffer());
  }
  return zip.generateAsync({type:'blob'});
}
export async function exportWorkspaceImages(sources,pages,edits,format,name,onProgress=()=>{}){
  const mime=format==='jpg'?'image/jpeg':'image/png';
  const {default:JSZip}=pages.length>1?await import('jszip'):{default:null};const zip=JSZip?new JSZip():null;
  for(let i=0;i<pages.length;i++){
    onProgress(i+1,pages.length);
    const {canvas}=await exportPageCanvas(sources,pages[i],edits[pages[i].id]||[],2.4);
    try{
      const blob=await canvasBlob(canvas,mime,.9);
      if(!zip)return {blob,name:fileStem(name)+'.'+format,mime};
      zip.file(fileStem(name)+'-sayfa-'+String(i+1).padStart(3,'0')+'.'+format,await blob.arrayBuffer());
    }finally{canvas.width=canvas.height=0;}
  }
  return {blob:await zip.generateAsync({type:'blob'}),name:fileStem(name)+'-'+format+'.zip',mime:'application/zip'};
}
export async function exportWorkspaceExcel(pages,getItems,onProgress=()=>{}){
  const {default:ExcelJS}=await import('exceljs');
  const workbook=new ExcelJS.Workbook();workbook.creator='Föymatik';
  let noText=0;
  for(let i=0;i<pages.length;i++){
    onProgress(i+1,pages.length);const sheet=workbook.addWorksheet('Sayfa '+(i+1));
    const rows=regionsToGrid(await getItems(pages[i]));
    if(!rows.length){noText++;sheet.addRow(['Seçilebilir metin yok. OCR ile tanıdıktan sonra yeniden aktar.']);}
    else rows.forEach(row=>sheet.addRow(row));
    sheet.columns.forEach(column=>{let len=12;column.eachCell({includeEmpty:false},cell=>{len=Math.max(len,Math.min(50,String(cell.value??'').length+2));});column.width=len;});
  }
  const mime='application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';
  return {blob:new Blob([await workbook.xlsx.writeBuffer()],{type:mime}),mime,noText};
}
