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
