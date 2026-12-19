// All edit coordinates are in PDF.js viewport units at scale 1, including rotation.
export const FONTS = [
  {id:'sans',label:'Arial / Sans serif',css:'Arial, Helvetica, sans-serif'},
  {id:'serif',label:'Times / Serif',css:'"Times New Roman", Times, serif'},
  {id:'mono',label:'Courier / Mono',css:'"Courier New", Courier, monospace'},
];
export const clamp = (v,min,max)=>Math.min(max,Math.max(min,v));
export function textRegion(item, styles, viewport, transform, index) {
  if (!item.str?.trim() || !item.transform || !item.width) return null;
  const style=styles[item.fontName]||{};
  const m=transform(viewport.transform,item.transform);
  const angle=Math.atan2(m[1],m[0])+(style.vertical?Math.PI/2:0);
  const height=Math.hypot(m[2],m[3]);
  const ascent=Number.isFinite(style.ascent)?clamp(style.ascent,.45,1.2):Number.isFinite(style.descent)?clamp(1+style.descent,.45,1.2):.8;
  const width=(style.vertical?item.height:item.width)*viewport.scale;
  if(![height,width,angle,m[4],m[5]].every(Number.isFinite)||height<.2||width<.2) return null;
  const family=style.fontFamily||'';
  const name=item.fontName||'';
  const descriptor=family+' '+name;
  return {id:'text-'+index,kind:'text',original:item.str,text:item.str,
    x:m[4]+height*ascent*Math.sin(angle),y:m[5]-height*ascent*Math.cos(angle),
    w:width,h:height,angle,ascent,fontSize:height,
    family:/mono|courier/i.test(descriptor)?'mono':/serif|times/i.test(descriptor)&&!/sans/i.test(descriptor)?'serif':'sans',
    bold:/bold/i.test(descriptor),italic:/italic|oblique/i.test(descriptor),
    color:'#000000',background:'#ffffff',align:'left'};
}
export function regionBetween(start,end,viewport) {
  const x=clamp(Math.min(start.x,end.x),0,viewport.width);
  const y=clamp(Math.min(start.y,end.y),0,viewport.height);
  return {x,y,w:clamp(Math.max(start.x,end.x),0,viewport.width)-x,h:clamp(Math.max(start.y,end.y),0,viewport.height)-y};
}
export function renderScale(viewport,preferred=3,maxPixels=15000000) {
  return Math.min(preferred,Math.sqrt(maxPixels/(viewport.width*viewport.height)),16000/viewport.width,16000/viewport.height);
}
export function outputName(name) {
  return (name||'Belge').replace(/\.pdf$/i,'')+'-duzenlendi.pdf';
}
export function sampleBackground(ctx,box,scale) {
  try {
    const {width,height}=ctx.canvas;
    const cos=Math.cos(box.angle||0),sin=Math.sin(box.angle||0);
    const points=[[-2,-2],[box.w+2,-2],[-2,box.h+2],[box.w+2,box.h+2]];
    const pixels=points.map(([x,y])=>Array.from(ctx.getImageData(clamp(Math.round((box.x+x*cos-y*sin)*scale),0,width-1),clamp(Math.round((box.y+x*sin+y*cos)*scale),0,height-1),1,1).data));
    // Median is less sensitive to a neighboring dark glyph or ruling line.
    const channels=[0,1,2].map(i=>pixels.map(p=>p[i]).sort((a,b)=>a-b).slice(1,3).reduce((a,b)=>a+b,0)/2);
    return '#'+channels.map(v=>Math.round(v).toString(16).padStart(2,'0')).join('');
  } catch { return '#ffffff'; }
}
export function paintEdit(ctx,edit) {
  const {x,y,w,h,angle=0}=edit;
  const pad=edit.kind==='text'?.45:0;
  ctx.save();
  ctx.translate(x,y);ctx.rotate(angle);
  ctx.fillStyle=edit.background||'#ffffff';
  ctx.fillRect(-pad,-pad,w+2*pad,h+2*pad);
  const lines=String(edit.text??'').split(/\r?\n/);
  const fontSize=clamp(Number(edit.fontSize)||10,1,Math.max(1,h*3));
  const family=FONTS.find(f=>f.id===edit.family)?.css||FONTS[0].css;
  const font=(size)=>[edit.italic?'italic':'',edit.bold?'bold':'',size+'px',family].filter(Boolean).join(' ');
  let size=Math.min(fontSize,lines.length>1?h/(lines.length*1.15):h*1.15);
  ctx.font=font(size);
  const maxWidth=Math.max(0,...lines.map(line=>ctx.measureText(line).width));
  if(maxWidth>w)size*=w/maxWidth;
  ctx.font=font(Math.max(.5,size));
  ctx.fillStyle=edit.color||'#000000';
  ctx.textBaseline='alphabetic';
  ctx.textAlign=edit.align||'left';
  const tx=edit.align==='center'?w/2:edit.align==='right'?w:0;
  const baseline=edit.kind==='text'&&lines.length===1?Math.min(h,edit.ascent*h):Math.min(h,(h-lines.length*size*1.15)/2+size);
  ctx.beginPath();ctx.rect(-pad,-pad,w+pad*2,h+pad*2);ctx.clip();
  lines.forEach((line,i)=>ctx.fillText(line,tx,baseline+i*size*1.15));
  ctx.restore();
}
export const pageEdits = (edits,page)=>edits.filter(e=>e.page===page);
