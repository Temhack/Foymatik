import test from 'node:test';
import assert from 'node:assert/strict';
import {normalizeRotation,rotatedSize,movePage,parseSplitRanges,foldPdfText,effectiveRegions,matchRegions,regionsToGrid} from '../src/pdfWorkspace.js';
test('page moves preserve stable identities and existing metadata',()=>{
 const pages=[{id:'a',rotation:90},{id:'b',rotation:0},{id:'c',rotation:0}];
 assert.deepEqual(movePage(pages,'c','a').map(p=>p.id),['c','a','b']);
 assert.equal(movePage(pages,'a','c')[2],pages[0]);
 assert.equal(movePage(pages,'missing','a'),pages);
});
test('rotated dimensions and normalized rotation',()=>{
 assert.equal(normalizeRotation(-90),270);assert.equal(normalizeRotation(450),90);
 assert.deepEqual(rotatedSize(400,600,90),{width:600,height:400});
 assert.deepEqual(rotatedSize(400,600,180),{width:400,height:600});
});
test('split accepts inclusive page ranges and defaults to one page per PDF',()=>{
 assert.deepEqual(parseSplitRanges('1-2, 3, 4-5',5),[[0,1],[2],[3,4]]);
 assert.deepEqual(parseSplitRanges('',3),[[0],[1],[2]]);
 assert.deepEqual(parseSplitRanges('2-3',4),[[1,2]]);
 for(const s of ['0-2','3-1','1-6','one','1-2,2','1.2','1-2-3'])assert.throws(()=>parseSplitRanges(s,5));
});
const a={id:'a',x:10,y:20,w:30,h:12,text:'İST MT'};
const b={id:'b',x:70,y:20,w:30,h:12,text:'90,00'};
test('edited text replaces native text and overlapping OCR does not duplicate it',()=>{
 const output=effectiveRegions([a,b],[{...a,id:'ocr-1',text:'OCR duplicate'},{...b,x:120,id:'ocr-2',text:'new'}],[{...a,text:'changed'}]);
 assert.deepEqual(output.map(x=>x.text),['changed','90,00','new']);
});
test('search is Turkish case/diacritic insensitive and supports a phrase across runs',()=>{
 assert.equal(foldPdfText('İST ÇÖZÜNÜRLÜK'),'ist cozunurluk');
 assert.deepEqual(matchRegions([a,b],'ist mt 90').map(x=>x.id),['a','b']);
 assert.deepEqual(matchRegions([a,b],'90,00').map(x=>x.id),['b']);
});
test('Excel layout groups rows and columns without converting number-like text',()=>{
 const rows=regionsToGrid([a,b,{...a,id:'c',y:45,text:'IST-MT002'},{...b,id:'d',x:71,y:45,text:'-18,00'}]);
 assert.deepEqual(rows,[['İST MT','90,00'],['IST-MT002','-18,00']]);
 assert.deepEqual(regionsToGrid([]),[]);
});
