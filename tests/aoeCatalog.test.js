import test from 'node:test';
import assert from 'node:assert/strict';
import {AOE_CATALOG,AOE_REFERENCE_SETS,catalogDevice,aoeAssetKey} from '../src/aoeCatalog.js';
import {suggestAoe} from '../src/certificateAoe.js';
import {certificateFor} from '../src/certificateData.js';
const device=(asset,a,b)=>({id:asset,asset,measurements:[{ref:String(a),reading:String(a)},{ref:String(b),reading:String(b)}]});
const record={type:'two',date:'2026-12-19',title:'Test'};
const field=(c,k)=>c.fields.find(v=>v[0]===k)[1];
test('catalog deduplicates leading-zero variants without confusing airports',()=>{
 assert.equal(AOE_CATALOG.length,22);
 assert.equal(new Set(AOE_CATALOG.map(e=>aoeAssetKey(e.asset))).size,22);
 assert.equal(catalogDevice('ist-aoe0004').asset,'IST-AOE04');
 assert.equal(catalogDevice('SAW2-AOE50').firm,'Metroloji');
 assert.equal(catalogDevice('IST-AOE050').firm,'Kerman');
 assert.equal(catalogDevice('SAW-AOE50'),null);
 assert.equal(catalogDevice('AOE50'),null);
});
test('every historical entry reproduces maker, model, range, resolution and original point tolerances',()=>{
 for(const e of AOE_CATALOG){
  const d=device(e.asset,e.points[0][0],e.points[1][0]);
  const actual=certificateFor(record,d,{firm:e.firm});
  assert.equal(field(actual,'Marka'),e.manufacturer,e.asset);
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
