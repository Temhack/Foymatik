import test from 'node:test';
import assert from 'node:assert/strict';
import {applyPreviewValue} from '../src/foyPreviewFields.js';
import {renderFoyPreview} from '../src/foyExport.js';

function probe(){
 const c={font:'12px Arial',measureText(s){return {width:String(s).length*(Number(this.font.match(/([\d.]+)px/)?.[1])||12)*.5}},
 save(){},restore(){},scale(){},beginPath(){},moveTo(){},lineTo(){},stroke(){},fill(){},arc(){},ellipse(){},strokeRect(){},fillRect(){},fillText(){}};
 return {width:0,height:0,getContext:()=>c};
}
const device=(id,type='two')=>({id,asset:'IST-'+id,reference:'',operator:'',date:'',notes:'',brand:'',location:'',serial:'',range:'',resolution:'',measurements:Array.from({length:{two:2,three:3,laser:4,scale:5}[type]},(_,i)=>({ref:String(i+1),reading:'9,'+i})),loads:['','','','',''],repeat:['','','','',''],eccentric:['','','','',''],adjusted:['','','','','']});
const record=type=>({id:'r',type,title:'Test',customer:'Test müşteri',date:'2026-12-19',operator:'Ortak',reference:'REF',notes:'21 °C',devices:[device('A',type),device('B',type)]});
function preview(r){const old=globalThis.document;globalThis.document={createElement:()=>probe()};try{return renderFoyPreview(r);}finally{globalThis.document=old;}}
test('two, three and laser preview register distinct exact value cells for every measurement',()=>{
 for(const type of ['two','three','laser']){
  const r=record(type),p=preview(r),fields=p.pages.flatMap(p=>p.fields);
  for(const d of r.devices)for(let i=0;i<d.measurements.length;i++)for(const k of ['ref','reading']){
   const f=fields.find(f=>f.deviceId===d.id&&f.key==='measurement'&&f.index===i&&f.column===k);
   assert.ok(f);assert.equal(f.value,d.measurements[i][k]);assert.ok(f.w>0&&f.h>0&&f.x>=0&&f.y>=0&&f.x+f.w<=p.layout.W+1e-6&&f.y+f.h<=p.layout.H+1e-6);
  }
  assert.ok(fields.some(f=>f.scope==='record'&&f.key==='header'));
 }
});
test('editing one preview measurement updates only its identified device and column',()=>{
 const r=record('two');const p=preview(r).pages[0].fields;
 const f=p.find(f=>f.deviceId==='B'&&f.key==='measurement'&&f.index===1&&f.column==='reading');
 const changed=applyPreviewValue(r,f,'-12,35');
 assert.equal(changed.devices[1].measurements[1].reading,'-12,35');
 assert.equal(changed.devices[1].measurements[1].ref,r.devices[1].measurements[1].ref);
 assert.equal(changed.devices[0],r.devices[0]);assert.notEqual(changed.devices[1],r.devices[1]);
 assert.equal(r.devices[1].measurements[1].reading,'9,1');
 assert.equal(applyPreviewValue(changed,f,'').devices[1].measurements[1].reading,'');
});
test('editing a device ID normalizes uppercase, inherited fields override only that device and headers update common record data',()=>{
 const r=record('three'),fields=preview(r).pages[0].fields;
 let changed=applyPreviewValue(r,fields.find(f=>f.deviceId==='B'&&f.key==='asset'),'ist-mt222');
 assert.equal(changed.devices[1].asset,'IST-MT222');
 const ref=fields.find(f=>f.deviceId==='B'&&f.key==='reference');assert.equal(ref.value,'REF');
 changed=applyPreviewValue(changed,ref,'LOCAL');
 assert.equal(changed.reference,'REF');assert.equal(changed.devices[1].reference,'LOCAL');assert.equal(changed.devices[0].reference,'');
 const header=fields.find(f=>f.key==='header');
 changed=applyPreviewValue(changed,header,{date:'2026-12-20',customer:'Yeni müşteri'});
 assert.equal(changed.date,'2026-12-20');assert.equal(changed.customer,'Yeni müşteri');
});
test('scale preview includes all loads, indicator, repeat and corner measurements, preserving auto profile behavior and manual deletions',()=>{
 const r=record('scale'),p=preview(r);const f=p.pages[0].fields;
 for(const key of ['loads','adjusted','repeat','eccentric','measurement'])assert.equal(f.filter(x=>x.deviceId==='A'&&x.key===key).length,5);
 let updated=applyPreviewValue(r,f.find(x=>x.key==='range'),'5 kg');
 assert.equal(updated.devices[0].loads[4],'5000');
 updated=applyPreviewValue(updated,f.find(x=>x.key==='loads'&&x.index===0),'');
 updated=applyPreviewValue(updated,f.find(x=>x.key==='repeatLoad'),'1234');
 updated=applyPreviewValue(updated,f.find(x=>x.key==='range'),'15 kg');
 assert.equal(updated.devices[0].loads[0],'');assert.equal(updated.devices[0].loads[4],'15000');
 assert.equal(updated.devices[0].repeatLoad,'1234');assert.equal(updated.devices[1],r.devices[1]);
});
test('scale continuation notes edit the complete note and reflow on next render',()=>{
 const r=record('scale');r.devices[0].notes=Array.from({length:65},(_,i)=>'Not '+i).join('\n');
 const p=preview(r);assert.ok(p.pages.length>2);
 const f=p.pages[1].fields.find(x=>x.key==='notes');assert.equal(f.value,r.devices[0].notes);
 const changed=applyPreviewValue(r,f,'Kısa not');
 assert.equal(preview(changed).pages.length,2);
});
test('field groups remain attached to stable IDs after custom dimensions and pagination',()=>{
 const r=record('two');r.devices=Array.from({length:15},(_,i)=>device(String(i)));
 r.boxSizes={'0':{w:290,h:270}};
 const p=preview(r);
 assert.ok(p.pages.length>1);
 const last=p.pages.at(-1).fields.find(f=>f.deviceId==='14'&&f.key==='measurement'&&f.column==='reading');
 assert.ok(last);assert.equal(applyPreviewValue(r,last,'123').devices[14].measurements[0].reading,'123');
});
