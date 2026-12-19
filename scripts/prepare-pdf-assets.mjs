import { cp, mkdir } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
const require = createRequire(import.meta.url);
const root = dirname(require.resolve('pdfjs-dist/package.json'));
const dest = fileURLToPath(new URL('../public/pdf-engine/', import.meta.url));
await mkdir(dest, { recursive: true });
for (const dir of ['cmaps', 'standard_fonts', 'wasm', 'iccs']) {
  await cp(join(root, dir), join(dest, dir), { recursive: true });
}
await cp(join(root, 'LICENSE'), join(dest, 'LICENSE'));

// OCR is served locally and loaded only when the user starts recognition.
const ocr=join(dest,'ocr');
await mkdir(ocr,{recursive:true});
const tess=dirname(require.resolve('tesseract.js/package.json'));
const core=dirname(require.resolve('tesseract.js-core/package.json'));
await cp(join(tess,'dist','worker.min.js'),join(ocr,'worker.min.js'));
await cp(join(tess,'LICENSE.md'),join(ocr,'TESSERACT-LICENSE.md'));
await cp(join(tess,'dist','worker.min.js.LICENSE.txt'),join(ocr,'worker.min.js.LICENSE.txt'));
await cp(join(core,'LICENSE'),join(ocr,'CORE-LICENSE'));
for(const variant of ['lstm','simd-lstm','relaxedsimd-lstm']){
  for(const suffix of ['wasm.js','wasm']){
    const name='tesseract-core-'+variant+'.'+suffix;
    await cp(join(core,name),join(ocr,name));
  }
}
for(const lang of ['tur','eng']){
  const dir=dirname(require.resolve('@tesseract.js-data/'+lang+'/package.json'));
  await cp(join(dir,'4.0.0_best_int',lang+'.traineddata.gz'),join(ocr,lang+'.traineddata.gz'));
}
