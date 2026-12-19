import {test} from 'node:test';
import assert from 'node:assert/strict';
import {certificateFor,categoryFor,supportsCertificate,deviation,validDevices,certificateFilename,certificateZipFilenames,toleranceText,environmentFor,locationFor,isDeviationOutOfTolerance,certificateHasTD} from '../src/certificateData.js';
import {CERTIFICATE_LOCATIONS,resolveCertificateLocation} from '../src/certificateLocations.js';
import {templateFor,matchAoePackage,AOE_SCALE_PACKAGES} from '../src/certificateAoe.js';
import {validateCertificateDefaults,matchingArtwork,preferredArtwork} from '../src/certificateArtwork.js';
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
 assert.equal(val(c,'Kullanım yeri'),CERTIFICATE_LOCATIONS.find(x=>x.code==='IST').address);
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
test('numeric deviation and no next verification date, including old options',()=>{
 assert.equal(deviation('-18,00','-17,9'),'0,10');
 assert.equal(deviation('','0'),'');
 assert.equal(toleranceText('-2'),null);
 assert.equal(certificateFor(record,d,{...options,firm:'Metroloji',nextYear:true}).nextDate,undefined);
 assert.equal(certificateFor(record,d,options).nextDate,undefined);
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

test('strict bidirectional limit: only values beyond tolerance are TD',()=>{
 for(const value of ['3,00','-3,00','2,01','-2.01'])assert.equal(isDeviationOutOfTolerance(value,'±2'),true,value);
 for(const value of ['2,00','-2,00','1,99','-1,99','0','—','','abc'])assert.equal(isDeviationOutOfTolerance(value,'±2'),false,value);
 assert.equal(isDeviationOutOfTolerance('3','—'),false);
 assert.equal(isDeviationOutOfTolerance('3','-2'),false);
 assert.equal(isDeviationOutOfTolerance('3','±3'),false);
 assert.equal(isDeviationOutOfTolerance('-3,01','±3'),true);
 assert.equal(isDeviationOutOfTolerance('0,1','±0'),true);
});
test('TD suffix for all layouts (including DT laser and third MT row), ZIP names isolated by device',()=>{
 for(const firm of ['Kerman','Metroloji']){
  const a=certificateFor(record,{...d,measurements:[{ref:'-18,00',reading:'-15,00'},{ref:'90,00',reading:'88,00'}]},{...options,firm});
  const b=certificateFor(record,{...d,asset:'IST-MT002',measurements:[{ref:'-18,00',reading:'-20,00'},{ref:'90,00',reading:'92,00'}]},{...options,firm});
  const laser=certificateFor({...record,type:'laser'},{...d,asset:'IST-DT003',measurements:[...d.measurements,{ref:'-18,00',reading:'-18,00'},{ref:'90,00',reading:'87,00'}]},{...options,firm});
  const three=certificateFor({...record,type:'three'},{...d,asset:'IST-MT004',measurements:[...d.measurements,{ref:'25,00',reading:'28,00'}]},{...options,firm});
  assert.equal(certificateHasTD(a),true);assert.equal(certificateHasTD(b),false);
  assert.equal(certificateHasTD(laser),true);assert.equal(certificateHasTD(three),true);
  assert.deepEqual(certificateZipFilenames([a,b,laser,three]),['IST-MT001-TD.pdf','IST-MT002.pdf','IST-DT003-TD.pdf','IST-MT004-TD.pdf']);
  assert.throws(()=>certificateZipFilenames([a,{...b,asset:a.asset}]),/Aynı PDF adı/);
  assert.throws(()=>certificateZipFilenames([a,{...b,asset:a.asset+'-TD'}]),/Aynı PDF adı/);
  const custom=certificateFor(record,{...d,measurements:[{ref:'90',reading:'93'},{ref:'0',reading:'-3'}]},{...options,firm,tolerance:'3'});
  assert.equal(certificateFilename(custom),'IST-MT001.pdf');
 }
});

test('location dropdown options are independent of JSON, prefix matching and free text',()=>{
 assert.equal(CERTIFICATE_LOCATIONS.length,7);
 for(const entry of CERTIFICATE_LOCATIONS.filter(v=>v.code)){
  assert.equal(locationFor(entry.code.toLowerCase()+'-MT222'),entry.address);
  assert.equal(locationFor(entry.code+'-AOE01'),entry.address);
 }
 assert.equal(locationFor('İST-MT222'),CERTIFICATE_LOCATIONS.find(v=>v.code==='IST').address);
 assert.equal(locationFor('SAW20-MT1'),'');assert.equal(locationFor('SAW-MT1'),'');
 assert.equal(locationFor('UNKNOWN-AOE1'),'');assert.equal(locationFor('AOE049'),'');
 assert.equal(locationFor('DLM-MT1',{DLM:'Existing local location'}),'Existing local location');
 const c=certificateFor(record,d,{...options,batch:{location:'(ESB) '+CERTIFICATE_LOCATIONS[1].address}});
 assert.equal(val(c,'Kullanım yeri'),CERTIFICATE_LOCATIONS[1].address);
 assert.equal(val(certificateFor(record,d,{...options,batch:{location:'Custom'},deviceOverride:{location:''}}),'Kullanım yeri'),'');
 assert.equal(val(certificateFor(record,d,{...options,deviceOverride:{location:'Özel depo'}}),'Kullanım yeri'),'Özel depo');
 assert.equal(val(certificateFor(record,{...d,asset:'UNKNOWN-MT1'},{...options}),'Kullanım yeri'),'');
 assert.equal(resolveCertificateLocation(d,{batch:{location:''}}),CERTIFICATE_LOCATIONS.find(v=>v.code==='IST').address);
});
test('AOE automatically uses first two gram measurements, independent point tolerances and TD',()=>{
 const scale={...d,asset:'adb-aoe29',measurements:[{ref:'100',reading:'101'},{ref:'3000',reading:'2995'}]};
 const group={manufacturer:'CAS',model:'SWII',range:'6000',resolution:'1/2',tolerance1:'1',tolerance2:'2',reference:'Test M1 set'};
 assert.equal(categoryFor(record,scale),'AOE');assert.equal(categoryFor(record,{...scale,asset:'AOE99'}),'AOE');
 for(const firm of ['Kerman','Metroloji']){
  const a=certificateFor(record,scale,{...options,firm,tolerance:'99',groups:{AOE:group}});
  assert.equal(a.category,'AOE');assert.equal(a.unit,'g');assert.equal(val(a,'Cihaz'),'Terazi');
  assert.equal(val(a,'Çalışma aralığı'),'6000 g');assert.equal(val(a,'Çözünürlük'),'1/2 g');assert.equal(val(a,'Seri no'),'');
  assert.deepEqual(a.sections[0].rows,[['100 g Ölçümü','100','101','1','±1'],['3000 g Ölçümü','3000','2995','-5','±2']]);
  assert.equal(a.metadataComplete,true);assert.ok(certificateHasTD(a));assert.equal(certificateFilename(a),'adb-aoe29-TD.pdf');
  const b=certificateFor(record,scale,{...options,firm,groups:{AOE:group},deviceOverride:{tolerance2:'5'}});
  assert.equal(certificateHasTD(b),false);
  const missing=certificateFor(record,scale,{...options,firm});
  assert.equal(missing.toleranceMissing,0);assert.equal(missing.metadataComplete,true);
  assert.equal(missing.sections[0].rows[1][4],firm==='Kerman'?'±2':'±3');
  assert.ok(missing.procedureText.includes('M1'));assert.equal(missing.method,firm==='Kerman'?'T-16 Terazi Doğrulama Talimatı':'DT.04 Doğrulama Talimatı');
  assert.equal(certificateFor(record,scale,{...options,firm,groups:{AOE:group},deviceOverride:{tolerance2:'-1'}}).invalidTolerance,1);
  assert.equal(certificateFor(record,scale,{...options,firm,groups:{AOE:group},deviceOverride:{tolerance2:''}}).toleranceMissing,1);
  const mt=certificateFor(record,d,{...options,firm,groups:{AOE:group},tolerance:'2'});
  assert.equal(mt.category,'MT');assert.equal(mt.unit,'°C');assert.equal(mt.sections[0].rows[0][4],'±2');
 }
 const extra=certificateFor({...record,type:'three'},{...scale,measurements:[...scale.measurements,{ref:'10',reading:'10'}]},options);
 assert.equal(extra.aoeExtra,true);assert.ok(extra.invalid>0);assert.equal(extra.sections[0].rows.length,2);
});
test('AOE private profiles and saved template settings work without changing MT/DT matching',()=>{
 const profiles=[{firm:'Kerman',category:'MT',id:'mt'},{firm:'Kerman',category:'DT',id:'dt'},{firm:'Kerman',category:'AOE',id:'aoe'},{firm:'Metroloji',category:'Terazi',id:'metro'}];
 assert.deepEqual(matchingArtwork(profiles,'Kerman','AOE').map(x=>x.id),['aoe']);
 assert.equal(preferredArtwork(matchingArtwork(profiles,'Kerman','MT'),'Kerman','MT'),'mt');
 assert.equal(preferredArtwork(matchingArtwork(profiles,'Kerman','DT'),'Kerman','DT'),'dt');
 assert.equal(preferredArtwork(matchingArtwork(profiles,'Metroloji','AOE'),'Metroloji','AOE'),'metro');
 assert.equal(matchingArtwork(profiles,'Metroloji','MT')[0].id,'metro');
 const custom=validateCertificateDefaults({templates:{'Kerman-AOE':{model:'Custom',tolerance1:'1',tolerance2:'4'}}});
 assert.equal(templateFor('Kerman','AOE',custom).model,'Custom');assert.equal(templateFor('Kerman','AOE',custom).tolerance2,'4');
});

test('mixed device locations need no shared address for signing metadata',()=>{
 const group={manufacturer:'CAS',model:'SWII',range:'6000',resolution:'1/2',tolerance1:'1',tolerance2:'2',reference:'Test M1 set'};
 const measures=[{ref:'100',reading:'100'},{ref:'3000',reading:'3000'}];
 for(const firm of ['Kerman','Metroloji']){
  const opts={...options,firm,batch:{location:'   '},groups:{AOE:group}};
  const certs=['AOE060','SAW2-AOE128','IST-AOE49'].map(asset=>certificateFor(record,{...d,asset,measurements:measures},opts));
  assert.deepEqual(certs.map(c=>val(c,'Kullanım yeri')),['',CERTIFICATE_LOCATIONS[0].address,CERTIFICATE_LOCATIONS[2].address]);
  assert.ok(certs.every(c=>c.metadataComplete&&!c.invalid&&!c.missing&&!c.toleranceMissing));
  assert.deepEqual(certs.map(c=>c.locationMissing),[true,false,false]);
  const own=certificateFor(record,{...d,asset:'AOE060',measurements:measures},{...opts,deviceOverride:{location:'Atatürk Havalimanı'}});
  assert.equal(val(own,'Kullanım yeri'),'Atatürk Havalimanı');assert.equal(own.metadataComplete,true);
  const incomplete=certificateFor(record,{...d,asset:'AOE060',measurements:measures},{...opts,deviceOverride:{manufacturer:''}});
  assert.equal(incomplete.metadataComplete,false);assert.ok(incomplete.metadataMissing.includes('İmalatçı'));
  assert.ok(!incomplete.metadataMissing.includes('Bulunduğu yer'));
 }
});

test('AOE uses all table packages; only a unique pair of reference points auto-fills',()=>{
 assert.equal(AOE_SCALE_PACKAGES.length,17);
 const m=(a,b)=>[{ref:a,reading:'99999'},{ref:b,reading:'99998'}];
 const get=(a,b,options)=>matchAoePackage(m(a,b),options);
 const p=get('20,00','3000.0');
 assert.equal(p.state,'matched');
 assert.equal(AOE_SCALE_PACKAGES.find(x=>x.id===p.autoId).range,'6000 g');
 assert.equal(AOE_SCALE_PACKAGES.find(x=>x.id===p.autoId).resolution,'1 g / 2 g');
 assert.equal(get('3000','20').autoId,p.autoId);
 assert.equal(get('20','2500').state,'ambiguous');assert.equal(get('20','2500').autoId,'');
 assert.equal(get('100','2500').state,'unmatched');assert.equal(get('100','2500').autoId,'');
 assert.equal(get('20','20').state,'incomplete');
 assert.equal(get('20','').state,'incomplete');assert.equal(get('20','-3000').state,'incomplete');
 assert.equal(get('20','2500',{range:'5 kg'}).state,'matched');
 assert.equal(get('20','3000',{resolution:'1/2 g'}).autoId,p.autoId);
 assert.equal(get('20','3000',{range:'4000 g'}).autoId,'');
 assert.equal(get('0,02','500').state,'matched');
});
test('AOE auto fields are independent for each device, respect explicit edits and never change measurements/tolerances',()=>{
 const aoe={...d,asset:'IST-AOE123',measurements:[{ref:'3000',reading:'2999'},{ref:'20',reading:'20'}]};
 const opts={...options,groups:{AOE:{manufacturer:'TEST',model:'TEST',reference:'TEST SET',tolerance1:'1',tolerance2:'2'}}};
 const c=certificateFor(record,aoe,opts);
 assert.equal(val(c,'Çalışma aralığı'),'6000 g');assert.equal(val(c,'Çözünürlük'),'1 g / 2 g');
 assert.equal(c.metadataComplete,true);
 assert.equal(c.sections[0].rows[0][2],'2999');assert.equal(c.sections[0].rows[0][4],'±1');
 assert.equal(c.sections[0].rows[1][4],'±2');
 const different=certificateFor(record,{...aoe,asset:'IST-AOE124',measurements:[{ref:'40',reading:'40'},{ref:'3750',reading:'3750'}]},opts);
 assert.equal(val(different,'Çalışma aralığı'),'15000 g');assert.equal(val(different,'Çözünürlük'),'2 g');
 const erased=certificateFor(record,aoe,{...opts,deviceOverride:{range:'',resolution:''}});
 assert.equal(val(erased,'Çalışma aralığı'),'—');assert.equal(val(erased,'Çözünürlük'),'—');
 assert.equal(erased.metadataComplete,false);
 const manual=certificateFor(record,aoe,{...opts,deviceOverride:{range:'5000',resolution:'1'}});
 assert.equal(val(manual,'Çalışma aralığı'),'5000 g');assert.equal(val(manual,'Çözünürlük'),'1 g');
 const unknown=certificateFor(record,{...aoe,measurements:[{ref:'100',reading:'100'},{ref:'2500',reading:'2500'}]},opts);
 assert.equal(val(unknown,'Çalışma aralığı'),'5000 g');assert.equal(val(unknown,'Çözünürlük'),'1 g');
 const noFirmMetadata=certificateFor(record,aoe,{firm:'Metroloji'});
 assert.equal(val(noFirmMetadata,'Çalışma aralığı'),'6000 g');assert.equal(val(noFirmMetadata,'Çözünürlük'),'1 g / 2 g');
 assert.equal(val(noFirmMetadata,'Marka'),'Cas');assert.equal(val(noFirmMetadata,'Model'),'SWII');
 assert.match(val(noFirmMetadata,'Referans'),/24-15209/);assert.equal(noFirmMetadata.toleranceMissing,1);assert.equal(noFirmMetadata.sections[0].rows[0][4],'±3');assert.equal(noFirmMetadata.sections[0].rows[1][4],'—');
 const temp=certificateFor(record,{...aoe,asset:'IST-MT123'},options);
 assert.equal(temp.aoePackage,null);assert.equal(val(temp,'Çalışma aralığı'),'-50 / 150 °C');
});
