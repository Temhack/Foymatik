import test from 'node:test';
import assert from 'node:assert/strict';
import {AOE_CATALOG,AOE_CALIBRATION_SPECS,AOE_REFERENCE_SETS,catalogDevice,aoeAssetKey} from '../src/aoeCatalog.js';
import {suggestAoe} from '../src/certificateAoe.js';
import {certificateFor} from '../src/certificateData.js';
const device=(asset,a,b)=>({id:asset,asset,measurements:[{ref:String(a),reading:String(a)},{ref:String(b),reading:String(b)}]});
const record={type:'two',date:'2026-12-19',title:'Test'};
const field=(c,k)=>c.fields.find(v=>v[0]===k)[1];
test('catalog deduplicates leading-zero variants without confusing airports',()=>{
 assert.equal(AOE_CATALOG.length,73);
 assert.equal(AOE_CALIBRATION_SPECS.length,25);
 assert.equal(new Set([...AOE_CATALOG,...AOE_CALIBRATION_SPECS].map(e=>aoeAssetKey(e.asset))).size,98);
 assert.equal(catalogDevice('ist-aoe0004').asset,'IST-AOE04');
 assert.equal(catalogDevice('SAW2-AOE50').firm,'Metroloji');
 assert.equal(catalogDevice('IST-AOE050').firm,'Kerman');
 assert.equal(catalogDevice('SAW-AOE50'),null);
 assert.equal(catalogDevice('AOE50'),null);
});
test('every historical entry reproduces maker, model, range, resolution and original point tolerances',()=>{
 for(const e of AOE_CATALOG.filter(e=>e.points.length===2)){
  const d=device(e.asset,e.points[0][0],e.points[1][0]);
  const actual=certificateFor(record,d,{firm:e.firm});
  assert.equal(field(actual,'Marka'),e.manufacturer||'—',e.asset);
  assert.equal(field(actual,'Model'),e.model||'—',e.asset);
  assert.equal(field(actual,'Çalışma aralığı'),e.capacity+' g',e.asset);
  assert.equal(field(actual,'Çözünürlük'),e.resolution,e.asset);
  assert.equal(field(actual,'Referans'),AOE_REFERENCE_SETS[e.firm],e.asset);
  assert.deepEqual(actual.sections[0].rows.map(r=>r[4]),e.points.map(p=>'±'+p[1]),e.asset);
  assert.equal(field(actual,'Seri no'),'');
 }
});
test('historical exact pair and photo lookup, including reverse measurement order',()=>{
 const a=suggestAoe(device('UNKNOWN-AOE1',20,3000),'Kerman');
 assert.equal(a.range,'6000 g');assert.equal(a.resolution,'1 g / 2 g');assert.equal(a.tolerance1,'');assert.equal(a.tolerance2,'2');
 const reversed=suggestAoe(device('UNKNOWN-AOE1',3000,20),'Metroloji');
 assert.equal(reversed.tolerance1,'3');assert.equal(reversed.tolerance2,'');
 const b=suggestAoe(device('UNKNOWN-AOE2',100,2500),'Kerman');assert.equal(b.range,'5000 g');assert.equal(b.tolerance1,'1');assert.equal(b.tolerance2,'2');
 const c=suggestAoe(device('UNKNOWN-AOE3',10,1500),'Kerman');assert.equal(c.range,'3000 g');assert.equal(c.resolution,'0,5 / 1 g');
 const conflict=suggestAoe(device('IST-AOE04',4000,5000),'Kerman',{range:'10000 g',resolution:'2 g'});
 assert.equal(conflict.conflict,true);assert.equal(conflict.tolerance1,'');assert.equal(conflict.tolerance2,'4');
 const unknown=suggestAoe(device('UNKNOWN-AOE4',21,1234),'Kerman');assert.equal(unknown.range,'');assert.equal(unknown.tolerance1,'');assert.equal(unknown.tolerance2,'');
});
test('same load but different firm and device capacities cannot borrow wrong tolerances',()=>{
 for(const [firm,limit] of [['Kerman','2'],['Metroloji','3']]){
  const b=suggestAoe(device('IST-AOE04',100,3000),firm);
  assert.equal(b.tolerance2,limit);
 }
 const a=suggestAoe(device('IST-AOE25',7500,500),'Metroloji');assert.equal(a.tolerance1,'10');assert.equal(a.tolerance2,'2');
 const b=suggestAoe(device('IST-AOE26',100,2500),'Metroloji');assert.equal(b.tolerance1,'');assert.equal(b.tolerance2,'');
});
test('manual overrides and deliberate clears still win; actual measurements are untouched',()=>{
 const d=device('IST-AOE04',100,3000);
 const c=certificateFor(record,d,{firm:'Kerman',deviceOverride:{manufacturer:'Özel',model:'',reference:'Gerçek set',tolerance1:'',tolerance2:'7',range:'6000',resolution:'1 / 2'}});
 assert.equal(field(c,'Marka'),'Özel');assert.equal(field(c,'Model'),'—');assert.equal(field(c,'Referans'),'Gerçek set');assert.equal(c.toleranceMissing,1);assert.equal(c.sections[0].rows[1][4],'±7');assert.equal(c.sections[0].rows[1][2],'3000');
});

test('new archive identities and calibration-only device metadata are used without importing calibration results',()=>{
 const a=suggestAoe(device('ESB-AOE29',1000,15000),'Metroloji');
 assert.equal(a.range,'30000 g');assert.equal(a.resolution,'5 / 10 g');assert.equal(a.model,'SWII');assert.equal(a.tolerance1,'5');assert.equal(a.tolerance2,'15');
 const b=suggestAoe(device('SAW2-AOE62',1500,10),'Metroloji');assert.equal(b.range,'3000 g');assert.equal(b.tolerance1,'2');assert.equal(b.tolerance2,'1');
 const c=suggestAoe(device('AYT-AOE39',20,3000),'Kerman');assert.equal(c.manufacturer,'DİKOMSAN');assert.equal(c.model,'');assert.equal(c.range,'6000 g');assert.equal(c.resolution,'1 g');assert.equal(c.tolerance1,'');assert.equal(c.tolerance2,'');
 const d=suggestAoe(device('ESB-AOE10',10,2500),'Kerman');assert.equal(d.range,'5000 g');assert.equal(d.resolution,'0,5 g');assert.equal(d.model,'AD');assert.equal(d.tolerance2,'');
 for(const e of AOE_CALIBRATION_SPECS){assert.equal(e.firm,'');assert.deepEqual(e.points,[]);assert.equal(e.reference,'');assert.ok(e.capacity>0);assert.ok(e.resolution);}
 const conflicting=suggestAoe(device('IST-AOE02',100000,700000),'Metroloji');assert.equal(conflicting.manufacturer,'');assert.equal(conflicting.model,'CWS');assert.equal(conflicting.tolerance2,'');
});
test('archive contradictions do not create unverified measurement/tolerance pairs',()=>{
 assert.deepEqual(catalogDevice('AOE150').points,[[100000,'500']]);
 assert.deepEqual(catalogDevice('ADB-AOE24').points,[[15000,'15']]);
 assert.deepEqual(catalogDevice('ADB-AOE21').points,[]);
 assert.deepEqual(catalogDevice('ADB-AOE20').points,[]);
 const a=suggestAoe(device('ADB-AOE20',1000,15000),'Kerman');assert.equal(a.tolerance1,'5');assert.equal(a.tolerance2,'15');
 const b=suggestAoe(device('AOE150',100000,500000),'Kerman');assert.equal(b.tolerance1,'500');assert.equal(b.tolerance2,'');
 const c=suggestAoe(device('ADB-AOE21',10000,40000),'Kerman');assert.equal(c.tolerance1,'50');assert.equal(c.tolerance2,'');
});
