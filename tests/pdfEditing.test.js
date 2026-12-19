import test from 'node:test';
import assert from 'node:assert/strict';
import {textRegion,regionBetween,renderScale,outputName,pageEdits,paintEdit} from '../src/pdfEditing.js';
test('text box geometry respects the viewport baseline and scaled width',()=>{
  const r=textRegion({str:'Test',fontName:'a',width:40,transform:[1],height:12},{a:{ascent:.8,fontFamily:'serif'}},{transform:[],scale:1},()=>[12,0,0,-12,50,100],0);
  assert.equal(r.x,50);assert.equal(r.y,90.4);assert.equal(r.w,40);assert.equal(r.h,12);assert.equal(r.family,'serif');
  assert.equal(textRegion({str:' '},{},{},()=>[],1),null);
});
test('rotated text regions keep their angle and local ascent',()=>{
  const r=textRegion({str:'R',fontName:'a',width:12,transform:[1],height:10},{a:{ascent:.8}},{transform:[],scale:1},()=>[0,10,10,0,10,20],2);
  assert.equal(r.angle,Math.PI/2);assert.equal(r.x,18);assert.equal(r.y,20);
});
test('manual selection always lies within page bounds, even backwards',()=>{
  assert.deepEqual(regionBetween({x:130,y:90},{x:-25,y:10},{width:100,height:80}),{x:0,y:10,w:100,h:70});
});
test('rendering scale caps memory for large pages and keeps ordinary A4 at 3x',()=>{
  assert.equal(renderScale({width:595,height:842}),3);
  const s=renderScale({width:14000,height:14000});
  assert.ok(s*s*14000*14000<=15000001);
});
test('output gets a new filename and page changes are isolated',()=>{
  assert.equal(outputName('IST-MT222.PDF'),'IST-MT222-duzenlendi.pdf');
  assert.deepEqual(pageEdits([{page:2,id:'a'},{page:1,id:'b'}],2),[{page:2,id:'a'}]);
});
test('paintEdit clears the prior glyphs, clips replacement and shrinks long text',()=>{
  const calls=[];const ctx={save(){},restore(){},translate(){},rotate(){},beginPath(){},clip(){},rect(...a){calls.push(['clip',...a])},fillRect(...a){calls.push(['cover',...a])},measureText(){return {width:120}},fillText(...a){calls.push(['text',...a])}};
  paintEdit(ctx,{kind:'text',x:2,y:3,w:40,h:12,text:'Longer replacement',fontSize:12,ascent:.8});
  assert.equal(calls[0][0],'cover');assert.equal(calls[1][0],'clip');assert.equal(calls[2][0],'text');
  assert.match(ctx.font,/4px/);
});
