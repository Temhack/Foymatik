import {test} from 'node:test';
import assert from 'node:assert/strict';
import {planScaleNotes,drawScaleForm,drawScaleNotesContinuation} from '../src/scaleForm.js';
import {computeFoyLayout} from '../src/foyExport.js';

function canvasProbe(){
  const texts=[],rects=[];
  const c={texts,rects,font:'24px Arial',measureText(v){return {width:String(v).length*(Number(this.font.match(/([\d.]+)px/)?.[1])||24)*.48}},
    save(){},restore(){},scale(){},beginPath(){},moveTo(){},lineTo(){},stroke(){},fill(){},arc(){},ellipse(){},
    strokeRect(x,y,w,h){rects.push([x,y,w,h])},fillRect(){},fillText(s,x,y){texts.push({s:String(s),x,y})}
  };return c;
}
const d={id:'a',asset:'TEST-01',notes:'Servis tamamlandı.\n\nİkinci kontrol.',loads:['40','3750','7500','11250','15000'],
  measurements:[{reading:'40,1'},{reading:'3750,1'},{reading:'7500,1'},{reading:'11250,1'},{reading:'15000,1'}],
  adjusted:['40,2','3750,2','7500,2','11250,2','15000,2'],repeatLoad:'10000',repeat:['10001','10002','10003','10004','10005'],eccentricLoad:'5000',eccentric:['5001','5002','5003','5004','5005']};
const record={type:'scale',date:'2026-12-19',operator:'TEST',reference:'TEST-REF',devices:[d]};
test('reference scale layout keeps all input values and note lines within one A4',()=>{
  const c=canvasProbe(),plan=planScaleNotes(c,d.notes);assert.equal(plan.extra,0);assert.deepEqual(plan.lines,['Servis tamamlandı.','','İkinci kontrol.']);
  drawScaleForm(c,d,record,plan,1131,1600);
  assert.deepEqual(c.rects[0],[66,14,1001,1459]);
  assert.equal(c.texts.some(t=>t.s==='TEST-01'),true);
  for(const s of [...d.loads,...d.measurements.map(m=>m.reading),...d.adjusted,d.repeatLoad,...d.repeat,d.eccentricLoad,...d.eccentric,'TEST-REF','19.12.2026'])assert.ok(c.texts.some(t=>t.s===s),s);
  assert.ok(c.texts.every(t=>t.x>=66&&t.x<=1067&&t.y>14&&t.y<1473));
  assert.ok(!c.texts.some(t=>t.x>282&&t.x<648&&t.y>290&&t.y<451),'physical label cell must stay empty');
});
test('long notes expand only within A4; all overflow text gets a continuation',()=>{
  const c=canvasProbe(),notes=Array.from({length:120},(_,i)=>'Açıklama '+(i+1)).join('\n'),plan=planScaleNotes(c,notes);
  assert.ok(plan.extra<=96);assert.ok(plan.continuations.length>0);
  assert.deepEqual([...plan.lines,...plan.continuations.flat()],notes.split('\n'));
  drawScaleForm(c,{...d,notes},record,plan,1131,1600);assert.ok(c.rects[0][1]+c.rects[0][3]<=1569);
  plan.continuations.forEach((lines,i)=>{
    const p=canvasProbe();drawScaleNotesContinuation(p,d,record,lines,i+1,1131,1600);
    assert.ok(p.texts.every(t=>t.y<1510));
  });
});
test('two devices normally have two pages; only extreme notes add continuation pages',()=>{
  const old=globalThis.document;
  globalThis.document={createElement(){return {getContext:()=>canvasProbe()}}};
  try{
    const devices=[d,{...d,id:'b',asset:'TEST-02'}];
    const normal=computeFoyLayout({...record,devices});
    assert.equal(normal.pages.length,2);assert.deepEqual(normal.pages.map(p=>p.devices[0].id),['a','b']);
    const long=computeFoyLayout({...record,devices:[{...d,notes:Array.from({length:60},(_,i)=>'Not '+i).join('\n')},devices[1]]});
    assert.equal(long.pages[0].devices[0].id,'a');
    assert.equal(long.pages.at(-1).devices[0].id,'b');
    assert.ok(long.pages.slice(1,-1).every(p=>p.continuation&&p.devices[0].id==='a'));
  }finally{globalThis.document=old;}
});
