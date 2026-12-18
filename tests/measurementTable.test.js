import {test} from 'node:test';
import assert from 'node:assert/strict';
import {measurementColumns, cellValue, writeCell, parseGrid, pasteGrid, validCell} from '../src/measurementTable.js';
import {REQUIRED_ROWS} from '../src/deviceHelpers.js';

function createDevice(type){
  const device={asset:'',notes:'Korunacak not',measurements:Array.from({length:REQUIRED_ROWS[type]},()=>({ref:'',reading:''}))};
  return type==='scale'?{...device,range:'',resolution:'',loads:Array(5).fill(''),adjusted:Array(5).fill(''),repeatLoad:'',eccentricLoad:'',repeat:Array(5).fill(''),eccentric:Array(5).fill('')}:device;
}
test('Table columns match all four sheet types',()=>{
  assert.equal(measurementColumns('two').length,5);
  assert.equal(measurementColumns('three').length,7);
  const laser=measurementColumns('laser');
  assert.equal(laser.length,9);
  assert.match(laser[5].label,/Lazer 1/);
  assert.equal(measurementColumns('scale').length,30);
});
test('Excel TSV preserves blank columns, decimal commas and escaped quotes',()=>{
  assert.deepEqual(parseGrid('mt-1\t-18,00\t\t90\r\n"MT-2"\t"1,5"\t"2"\t\r\n'),[['mt-1','-18,00','','90'],['MT-2','1,5','2','']]);
  assert.deepEqual(parseGrid('"A""B"\t5'),[['A"B','5']]);
  assert.throws(()=>parseGrid('"unfinished'));
});
test('Paste fills rows, creates new devices and preserves unrelated fields',()=>{
  const columns=measurementColumns('two');
  const devices=[createDevice('two')];
  const next=pasteGrid({devices,columns,grid:parseGrid('ist-mt222\t-18\t-17,9\t90\t89,8\nIST-MT223\t-18\t\t90\t90'),row:0,col:0,type:'two',createDevice});
  assert.equal(next.length,2);
  assert.equal(next[0].asset,'IST-MT222');
  assert.equal(next[0].notes,'Korunacak not');
  assert.equal(cellValue(next[0],columns[2]),'-17,9');
  assert.equal(cellValue(next[1],columns[2]),'');
  assert.equal(devices[0].asset,'');
});
test('Failed paste is atomic: invalid data, duplicate assets, overflow',()=>{
  const columns=measurementColumns('two');
  const devices=[{...createDevice('two'),asset:'MT-1'},createDevice('two')];
  const original=JSON.stringify(devices);
  const paste=(grid,row=0,col=0)=>pasteGrid({devices,columns,grid,row,col,type:'two',createDevice});
  assert.throws(()=>paste([['MT-2','-18','bad']]),/geçersiz/);
  assert.throws(()=>paste([['MT-1']],1),/birden fazla/);
  assert.throws(()=>paste([['2','3']],0,4),/dışına/);
  assert.throws(()=>paste([['2'],['3']],1,1),/Önce cihaz ekle/);
  assert.equal(JSON.stringify(devices),original);
  assert.equal(validCell(columns[1],'-0,25'),true);
  assert.equal(validCell(columns[1],'90 abc'),false);
});
test('Scale table preserves manually edited and erased loads across resolution changes',()=>{
  const columns=measurementColumns('scale');
  const range=columns.find(c=>c.key==='range'),resolution=columns.find(c=>c.key==='resolution');
  const load=columns.find(c=>c.key==='loads'&&c.index===1), repeatLoad=columns.find(c=>c.key==='repeatLoad');
  let device=writeCell(createDevice('scale'),range,'5 kg','scale');
  assert.equal(device.loads[0],'10');
  assert.equal(device.loads[1],'1250');
  device=writeCell(device,load,'','scale');
  device=writeCell(device,repeatLoad,'2200','scale');
  device=writeCell(device,resolution,'1 g','scale');
  assert.equal(device.loads[0],'20');
  assert.equal(device.loads[1],'');
  assert.equal(device.repeatLoad,'2200');
  assert.equal(device.eccentricLoad,'2000');
});
