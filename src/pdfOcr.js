import {renderPdfPage} from './pdfEngine.js';
export async function recognizePdfPages(sources,pages,{onProgress=()=>{},onPage=()=>{},onWorker=()=>{}}={}){
  const {createWorker}=await import('tesseract.js');
  const root=new URL(import.meta.env.BASE_URL+'pdf-engine/ocr/',document.baseURI).href;
  let index=0;
  const worker=await createWorker(['tur','eng'],1,{workerPath:root+'worker.min.js',corePath:root,langPath:root,workerBlobURL:false,errorHandler:()=>{},
    logger:message=>onProgress(index+1,pages.length,message.status,message.progress)});
  onWorker(worker);
  try{
    for(index=0;index<pages.length;index++){
      const entry=pages[index];
      onProgress(index+1,pages.length,'rendering',0);
      const source=await renderPdfPage(sources[entry.sourceId].doc,entry.n,2.8,false);
      try{
        const {data}=await worker.recognize(source.canvas,{}, {blocks:true,text:true});
        const words=(data.blocks||[]).flatMap(b=>b.paragraphs||[]).flatMap(p=>p.lines||[]).flatMap(l=>l.words||[]);
        const items=words.flatMap((w,i)=>{
          if(!w.text?.trim()||!w.bbox)return [];
          const x=w.bbox.x0/source.scale,y=w.bbox.y0/source.scale,width=(w.bbox.x1-w.bbox.x0)/source.scale,height=(w.bbox.y1-w.bbox.y0)/source.scale;
          if(width<=0||height<=0||![x,y,width,height].every(Number.isFinite))return [];
          return [{id:'ocr-'+i,kind:'ocr',original:w.text,text:w.text,x,y,w:width,h:height,angle:0,ascent:.8,fontSize:height,
            family:'sans',bold:false,italic:false,color:'#000000',background:'#ffffff',align:'left',confidence:w.confidence}];
        });
        onPage(entry.id,items);
      }finally{source.canvas.width=source.canvas.height=0;}
    }
  }finally{await worker.terminate();onWorker(null);}
}
