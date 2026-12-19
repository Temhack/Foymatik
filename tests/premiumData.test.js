import {test} from 'node:test';
import assert from 'node:assert/strict';
import {planBulk,applyBulkPlan,queryRecords,matchingDevice,recordStats,liveDeviation,readBackup,makeBackup,mergeBackup} from '../src/premiumData.js';
import {REQUIRED_ROWS} from '../src/deviceHelpers.js';
let counter=0;
const id=()=>String(++counter);
const dev=(type='two',asset='')=>({id:id(),asset,reference:'',operator:'',notes:'',measurements:Array.from({length:REQUIRED_ROWS[type]},()=>({ref:'',reading:''})),loads:Array(5).fill(''),adjusted:Array(5).fill(''),repeat:Array(5).fill(''),eccentric:Array(5).fill('')});
const record=(type='two',devices=[dev(type)])=>({id:id(),type,title:'İstanbul ölçüm',date:'2026-12-19',modified:10,devices,customer:'Ölçüm şirketi'});
test('Live deviation handles negative references, decimal comma, boundary and invalid cells',()=>{
 assert.deepEqual(liveDeviation('-18','-17,9','2'),{text:'0,1',status:'within'});
 assert.equal(liveDeviation('90','87.99','2').status,'over');
 assert.equal(liveDeviation('90','88','2').status,'within');
 assert.equal(liveDeviation('90','91','').status,'neutral');
 assert.equal(liveDeviation('90','91','-2').status,'neutral');
 assert.equal(liveDeviation('','91','2').status,'empty');
 assert.equal(liveDeviation('bad','91','2').status,'invalid');
});
test('Smart paste preview preserves blank TSV slots, device-only rows and headers',()=>{
 const r=record();const plan=planBulk('Varlık no\tRef\tGösterge\nmt-1\t-18\t\t90\t89,9\nmt-2\nmt-3;1;2;3',r);
 assert.equal(plan.rows.length,3);
 assert.deepEqual(plan.rows[0].measurements,[{ref:'-18',reading:''},{ref:'90',reading:'89,9'}]);
 assert.equal(plan.rows[1].measurements[0].ref,'');
 const out=applyBulkPlan(r,plan,dev);
 assert.equal(out.devices.length,3);assert.equal(out.devices[0].id,r.devices[0].id);
 assert.equal(out.devices[2].asset,'MT-3');assert.equal(r.devices[0].asset,'');
});
test('Readings-only mode uses explicitly entered references and fills only missing values',()=>{
 const d=dev('two','IST-MT1');d.measurements[0]={ref:'-18.00',reading:''};
 const r=record('two',[d]);
 const plan=planBulk('ist-mt1 -17,9 89,8\nist-mt2 -18,1 90,1',r,{mode:'readings',references:['-18','90'],existing:'fill'});
 assert.deepEqual(plan.rows.map(x=>x.status),['fill','new']);
 const out=applyBulkPlan(r,plan,dev);
 assert.deepEqual(out.devices[0].measurements,[{ref:'-18.00',reading:'-17,9'},{ref:'90',reading:'89,8'}]);
 assert.deepEqual(out.devices[1].measurements,[{ref:'-18',reading:'-18,1'},{ref:'90',reading:'90,1'}]);
});
test('Bulk invalid rows block all writes, duplicates skipped or flagged',()=>{
 const r=record('two',[dev('two','MT-1')]);
 const plan=planBulk('mt-1 1 2\nMT-2 BAD\nMT-3 4 5\nmt-3 6 7',r);
 assert.deepEqual(plan.rows.map(x=>x.status),['skip','error','new','error']);
 assert.throws(()=>applyBulkPlan(r,plan,dev));
 assert.equal(r.devices.length,1);
});
test('Archive search matches Turkish case, assets, date, type and sort',()=>{
 const a=record('two',[dev('two','IST-MT 222')]);const b=record('three');b.title='Ankara';b.lastOpened=50;b.date='2026-11-01';
 assert.deepEqual(queryRecords([a,b],{query:'istanbul şirketi'}),[a]);
 assert.equal(matchingDevice(a,'ist-mt222'),0);
 assert.deepEqual(queryRecords([a,b],{query:'ist-mt222',type:'two',from:'2026-12-01'}),[a]);
 assert.deepEqual(queryRecords([a,b],{sort:'recent'}),[b,a]);
 assert.equal(recordStats([a,b]).devices,2);
});
test('Backup round trips records and manual scale loads; merge never overwrites',()=>{
 const d=dev('scale','TERAZI');d.loads[0]='10';d._scaleManual={loads:[true,false,false,false,false]};
 const r=record('scale',[d]);r.boxSizes={[d.id]:{w:150,h:250}};r.tolerance='2';
 const restored=readBackup(makeBackup([r]));
 assert.equal(restored[0].devices[0].loads[0],'10');
 assert.equal(restored[0].devices[0]._scaleManual.loads[0],true);
 const current={...r,title:'Güncel'};
 assert.equal(mergeBackup([current],restored,'skip',id).records[0].title,'Güncel');
 const merged=mergeBackup([current],restored,'copy',id);
 assert.equal(merged.added,1);assert.equal(merged.records[0].title,'Güncel');
 const copy=merged.records[1];assert.notEqual(copy.id,r.id);assert.notEqual(copy.devices[0].id,d.id);assert.deepEqual(copy.boxSizes[copy.devices[0].id],{w:150,h:250});
});
test('Backup rejects corrupted structure and dangerous keys before any restore',()=>{
 assert.throws(()=>readBackup('not-json'));
 assert.throws(()=>readBackup(JSON.stringify({format:'other',version:1,records:[]})));
 assert.throws(()=>readBackup('[{"__proto__":{"x":1}}]'));
 const r=record();r.devices=[];assert.throws(()=>readBackup(makeBackup([r])));
 const r2=record();assert.throws(()=>readBackup(makeBackup([r2,r2])));
});

test('Bulk fill rejects conflicting reference/reading pairs rather than mixing measurements',()=>{
 const d=dev('two','MT-1');d.measurements[0]={ref:'-19',reading:''};
 const r=record('two',[d]);
 const plan=planBulk('MT-1 -18 -17,9',r,{existing:'fill'});
 assert.equal(plan.rows[0].status,'error');assert.throws(()=>applyBulkPlan(r,plan,dev));
 assert.equal(r.devices[0].measurements[0].reading,'');
});
