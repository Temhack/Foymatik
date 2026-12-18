import {test} from 'node:test';
import assert from 'node:assert/strict';
import {certificateFor,deviation,validDevices,certificateFilename,toleranceText} from '../src/certificateData.js';
const temp={type:'two',title:'Deneme',customer:'Örnek',date:'2026-12-18',operator:'Genel',reference:'R1',devices:[]};
const device={id:'1',asset:'IST-MT001',date:'2026-12-17',operator:'Özel',reference:'R2',notes:'İlk\n\nSon',measurements:[{ref:'-18,00',reading:'-17,9'},{ref:'90.00',reading:'90.20'}]};
const options={firm:'Kerman',category:'MT'};
test('decimal and negative readings keep precision; missing is not zero',()=>{
 assert.equal(deviation('-18,00','-17,9'),'0,10');
 assert.equal(deviation('0','0'),'0');
 assert.equal(deviation('90.00','90.20'),'0,20');
 assert.equal(deviation('','0'),'');
 assert.equal(deviation('abc','0'),'');
 assert.equal(toleranceText('2.5'),'±2,5');
 assert.equal(toleranceText('-2'),null);
});
test('device-specific fields override shared values; record is unchanged',()=>{
 const before=JSON.stringify([temp,device]);
 const c=certificateFor(temp,device,{...options,tolerance:'2'});
 assert.equal(c.fields.find(f=>f[0]==='Ölçüm tarihi')[1],'17.12.2026');
 assert.equal(c.fields.find(f=>f[0]==='Ölçümü yapan')[1],'Özel');
 assert.equal(c.fields.find(f=>f[0]==='Referans')[1],'R2');
 assert.equal(c.sections[0].rows[0][3],'0,10');
 assert.equal(c.sections[0].rows[0][4],'±2');
 assert.equal(c.notes[0][1],'İlk\n\nSon');
 assert.equal(JSON.stringify([temp,device]),before);
});
test('only two entered indicator readings from scale; ignore calibration tests and automatic loads',()=>{
 const d={asset:'AOE1',loads:['10','1250','2500','3750','5000'],measurements:[{reading:'0'},{reading:''},{reading:''},{reading:'3749'}],adjusted:['11'],repeatLoad:'2500',repeat:['2499'],eccentricLoad:'2000',eccentric:['2001']};
 const c=certificateFor({...temp,type:'scale'},d,{firm:'Metroloji',category:'AOE',tolerances:['1','2']});
 assert.equal(c.sections.length,1);
 assert.deepEqual(c.sections[0].rows,[['10 g ölçümü','10','0','-10','±1'],['3750 g ölçümü','3750','3749','-1','±2']]);
 assert.equal(c.missing,0);
 assert.equal(c.needsRows,false);
 assert.equal(c.procedure,'Doğrulama');
 assert.throws(()=>certificateFor({...temp,type:'scale'},d,{firm:'Metroloji',category:'AOE',procedure:'Kalibrasyon'}));
 d.measurements[2].reading='2500';
 assert.equal(certificateFor({...temp,type:'scale'},d,{firm:'Kerman',category:'Terazi'}).needsRows,true);
 const manual=certificateFor({...temp,type:'scale'},d,{firm:'Kerman',category:'Terazi',scaleRows:[0,2]});
 assert.equal(manual.needsRows,false);
 assert.equal(manual.sections[0].rows[1][1],'2500');
 assert.equal(certificateFor({...temp,type:'scale'},d,{firm:'Kerman',category:'Terazi',scaleRows:[0,0]}).needsRows,true);
});
test('two-point sheet can create AOE in grams, blank tolerance stays blank',()=>{
 const c=certificateFor(temp,{...device,measurements:[{ref:'500,0',reading:'500'},{ref:'7500',reading:'7498'}]},{firm:'Metroloji',category:'AOE'});
 assert.equal(c.unit,'g');assert.equal(c.sections[0].rows[1][3],'-2');assert.equal(c.sections[0].rows[1][4],'—');
});
test('DT includes two probe and two infrared measurements; MT uses probe only',()=>{
 const r={...temp,type:'laser'},d={...device,measurements:[...device.measurements,{ref:'1',reading:'2'},{ref:'3',reading:'4'}]};
 const c=certificateFor(r,d,{...options,category:'DT'});
 assert.equal(c.sections[0].rows.length,4);
 assert.equal(c.sections[0].rows[2][0],'Infrared (lazer) ölçümü');
 assert.equal(c.sections[0].rows[2][3],'1');
 assert.equal(certificateFor(r,d,options).sections[0].rows.length,2);
 assert.throws(()=>certificateFor(temp,device,{...options,firm:''}));
 assert.deepEqual(validDevices({devices:[device,{asset:' '},{asset:''}]}),[device]);
 assert.match(certificateFilename(c,2),/^003-IST-MT001-Kerman-taslak.pdf$/);
});
test('verified template tolerances default to ±2 with user override; blank remains blank',()=>{
 const c=certificateFor(temp,device,options);
 assert.equal(c.sections[0].rows[0][4],'±2');
 assert.equal(certificateFor(temp,device,{...options,tolerance:'3'}).sections[0].rows[1][4],'±3');
 assert.equal(certificateFor(temp,device,{...options,tolerance:''}).toleranceMissing,2);
 const oven=certificateFor(temp,device,{...options,category:'Fırın'});
 assert.deepEqual(oven.sections[0].rows.map(r=>[r[0],r[4]]),[['Fırın göstergesi','±10'],['Saplama probu','±2']]);
});
test('weight preset matches actual reference values; never copies tolerances onto different loads',()=>{
 const d={...device,measurements:[{ref:'1000',reading:'995'},{ref:'15000',reading:'14990'}]};
 const c=certificateFor(temp,d,{firm:'Kerman',category:'AOE',weightPreset:'ker-1000-15000'});
 assert.deepEqual(c.sections[0].rows.map(r=>r[4]),['±5','±15']);
 assert.equal(c.presetMismatch,false);
 const bad=certificateFor(temp,{...d,measurements:[{ref:'500',reading:'500'},d.measurements[1]]},{firm:'Kerman',category:'AOE',weightPreset:'ker-1000-15000'});
 assert.equal(bad.presetMismatch,true);
 assert.equal(bad.sections[0].rows[0][4],'—');
});
