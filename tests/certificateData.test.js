import {test} from 'node:test';
import assert from 'node:assert/strict';
import {certificateFor,categoryFor,supportsCertificate,deviation,validDevices,certificateFilename,certificateZipFilenames,toleranceText,environmentFor,dateNextYear,locationFor} from '../src/certificateData.js';
import {validateCertificateDefaults} from '../src/certificateArtwork.js';
const record={type:'two',title:'Deneme',date:'2026-12-18',operator:'Genel',devices:[]};
const d={id:'a',asset:'IST-MT001',serial:'MUST NOT PRINT',measurements:[{ref:'-18,00',reading:'-17,9'},{ref:'90.00',reading:'90.20'}]};
const defs=validateCertificateDefaults({customer:'Test müşteri',locations:{IST:'Test yer'},templates:{'Kerman-MT':{manufacturer:'TFA',model:'-',range:'-50 / 150 °C',resolution:'0,1 °C',method:'Test yöntem',procedure:'Test prosedür',reference:'Test referans'},'Kerman-DT':{manufacturer:'TFA',model:'31.1119',range:'-55 / 250 °C',resolution:'0,2 / 1 °C',method:'Test yöntem',procedure:'Test prosedür',reference:'Test ref',emissivity:'0,95',distance:'1 cm'}},environment:{tempStart:'21,3',tempEnd:'21,6',humidityStart:'47,4',humidityEnd:'49,6',tempUncertainty:'0,5',humidityUncertainty:'2'}});
const options={firm:'Kerman',defaults:defs,environment:defs.environment};
const val=(c,k)=>c.fields.find(f=>f[0]===k)[1];
test('MT/DT determined by actual laser reading; no other certificate types',()=>{
 assert.equal(categoryFor(record,d),'MT');
 const laser={...record,type:'laser'},refs=[...d.measurements,{ref:'-18',reading:''},{ref:'90',reading:''}];
 assert.equal(categoryFor(laser,{...d,measurements:refs}),'MT');
 assert.equal(categoryFor(laser,{...d,measurements:[...d.measurements,{ref:'-18',reading:'-17'},{ref:'90',reading:'89'}]}),'DT');
 assert.equal(supportsCertificate({type:'scale'}),false);
 assert.throws(()=>certificateFor({type:'scale'},d,options));
});
test('common defaults + series number always blank, actual values take priority',()=>{
 const c=certificateFor(record,d,options);
 assert.equal(val(c,'Müşteri / birim'),'Test müşteri');
 assert.equal(val(c,'Seri no'),'');
 assert.equal(val(c,'Kullanım yeri'),'Test yer');
 assert.equal(val(c,'Model'),'-');
 assert.equal(val(c,'Çalışma aralığı'),'-50 / 150 °C');
 assert.equal(c.method,'Test yöntem');assert.equal(c.metadataComplete,true);
 assert.equal(c.sections[0].rows[0][4],'±2');
 const override=certificateFor(record,{...d,brand:'TFA 30.1047',range:'-40 / 250 °C'},options);
 assert.equal(val(override,'Model'),'30.1047');assert.equal(val(override,'Çalışma aralığı'),'-40 / 250 °C');
 const explicit=certificateFor(record,d,{...options,deviceOverride:{location:'Özel',model:'ABC'}});
 assert.equal(val(explicit,'Model'),'ABC');assert.equal(val(explicit,'Kullanım yeri'),'Özel');
});
test('the Excel environmental data yields exact shown rounded averages',()=>{
 const env=environmentFor(defs.environment);
 assert.equal(env[0].average,'21,5');assert.equal(env[1].average,'48,5');
 assert.equal(env[0].uncertainty,'0,5');assert.equal(env[1].uncertainty,'2');
 assert.equal(environmentFor({humidityStart:'-1',humidityEnd:'25'})[1].valid,false);
 assert.equal(certificateFor(record,d,{...options,environment:{}}).metadataComplete,false);
});
test('mixed laser sheet may contain both MT and DT; incomplete DT is marked',()=>{
 const r={...record,type:'laser'};
 const c=certificateFor(r,{...d,measurements:[...d.measurements,{ref:'-18',reading:'-17'},{ref:'90',reading:''}]},options);
 assert.equal(c.category,'DT');assert.equal(c.sections[0].rows.length,4);assert.equal(c.missing,1);assert.equal(c.emissivity,'0,95');
 assert.equal(certificateFor(r,d,options).sections[0].rows.length,2);
});
test('numeric deviation and date; do not add a next date unless selected',()=>{
 assert.equal(deviation('-18,00','-17,9'),'0,10');
 assert.equal(deviation('','0'),'');
 assert.equal(toleranceText('-2'),null);
 assert.equal(dateNextYear('2024-02-29'),'28.02.2025');
 assert.equal(certificateFor(record,d,{...options,nextYear:true}).nextDate,'18.12.2027');
 assert.equal(certificateFor(record,d,options).nextDate,'');
 assert.equal(locationFor('UNKNOWN',defs.locations),'');
 assert.equal(certificateFilename(certificateFor(record,d,options)),'IST-MT001.pdf');
 assert.deepEqual(validDevices({devices:[d,{asset:''}]}),[d]);
});

test('PDF names contain only the device code; prevent ZIP overwrite',()=>{
 assert.equal(certificateFilename({asset:'IST-MT222',firm:'Kerman',artwork:{}}),'IST-MT222.pdf');
 assert.equal(certificateFilename({asset:'SAW-MT12',firm:'Metroloji'}),'SAW-MT12.pdf');
 assert.deepEqual(certificateZipFilenames([{asset:'IST-MT222'},{asset:'SAW-MT12'}]),['IST-MT222.pdf','SAW-MT12.pdf']);
 assert.throws(()=>certificateZipFilenames([{asset:'IST-MT222'},{asset:'ist-mt222'}]),/Aynı PDF adı/);
});
