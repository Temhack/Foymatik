import {getDocument,GlobalWorkerOptions,Util} from 'pdfjs-dist/legacy/build/pdf.mjs';
import workerUrl from 'pdfjs-dist/legacy/build/pdf.worker.min.mjs?url';
import {paintEdit,renderScale,textRegion} from './pdfEditing.js';
GlobalWorkerOptions.workerSrc=workerUrl;
const assetRoot=new URL(import.meta.env.BASE_URL+'pdf-engine/',document.baseURI).href;
export function openPdf(bytes) {
  return getDocument({data:bytes.slice(),isEvalSupported:false,enableXfa:false,
    cMapUrl:assetRoot+'cmaps/',cMapPacked:true,standardFontDataUrl:assetRoot+'standard_fonts/',
    wasmUrl:assetRoot+'wasm/',iccUrl:assetRoot+'iccs/'});
}
export async function renderPdfPage(doc,n,preferred=2,readText=true,onTask=()=>{},maxPixels=15000000) {
  const page=await doc.getPage(n);
  const viewport=page.getViewport({scale:1});
  const scale=renderScale(viewport,preferred,maxPixels);
  const renderViewport=page.getViewport({scale});
  const canvas=document.createElement('canvas');
  canvas.width=Math.ceil(renderViewport.width);canvas.height=Math.ceil(renderViewport.height);
  const ctx=canvas.getContext('2d',{alpha:false,willReadFrequently:true});
  const task=page.render({canvas,canvasContext:ctx,viewport:renderViewport,background:'rgb(255,255,255)'});
  onTask(task);
  try {
    await task.promise;
    const content=readText?await page.getTextContent():null;
    const items=content?content.items.map((item,i)=>textRegion(item,content.styles,viewport,Util.transform,i)).filter(Boolean):[];
    return {canvas,viewport,items,scale};
  } catch(error) {
    canvas.width=0;canvas.height=0;throw error;
  } finally {page.cleanup();}
}
export function drawPreview(target,source,edits) {
  if(!target||!source)return;
  target.width=source.canvas.width;target.height=source.canvas.height;
  const ctx=target.getContext('2d',{alpha:false});
  ctx.drawImage(source.canvas,0,0);
  ctx.scale(source.scale,source.scale);
  edits.forEach(edit=>paintEdit(ctx,edit));
}
const toBlob=canvas=>new Promise((resolve,reject)=>canvas.toBlob(b=>b?resolve(b):reject(new Error('Sayfa görseli oluşturulamadı.')),'image/png'));
export async function exportEditedPDF(doc,bytes,edits,onProgress=()=>{}) {
  const {PDFDocument}=await import('pdf-lib');
  const original=await PDFDocument.load(bytes,{updateMetadata:false});
  const result=await PDFDocument.create();
  for(let i=0;i<doc.numPages;i++) {
    onProgress(i+1,doc.numPages);
    const changes=edits.filter(e=>e.page===i+1);
    if(!changes.length) {
      const [page]=await result.copyPages(original,[i]);result.addPage(page);
      continue;
    }
    const rendered=await renderPdfPage(doc,i+1,3,false);
    try {
      const ctx=rendered.canvas.getContext('2d');
      ctx.scale(rendered.scale,rendered.scale);
      changes.forEach(e=>paintEdit(ctx,e));
      const blob=await toBlob(rendered.canvas);
      const image=await result.embedPng(new Uint8Array(await blob.arrayBuffer()));
      const {width,height}=rendered.viewport;
      const page=result.addPage([width,height]);
      page.drawImage(image,{x:0,y:0,width,height});
    } finally {rendered.canvas.width=0;rendered.canvas.height=0;}
  }
  return new Blob([await result.save()],{type:'application/pdf'});
}

export async function extractPdfRegions(doc,n) {
  const page=await doc.getPage(n);
  const viewport=page.getViewport({scale:1});
  const content=await page.getTextContent();
  return content.items.map((item,i)=>textRegion(item,content.styles,viewport,Util.transform,i)).filter(Boolean);
}
