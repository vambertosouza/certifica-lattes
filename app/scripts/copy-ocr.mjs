// Copia o motor de OCR e o modelo de português para public/ocr, para o app não depender de CDN.
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const out = path.resolve(import.meta.dirname, '../public/ocr');
fs.mkdirSync(out, { recursive: true });
const dir = p => path.dirname(require.resolve(p));
const tjs = path.join(dir('tesseract.js/package.json'), 'dist');
const core = dir('tesseract.js-core/package.json');
const lang = path.join(dir('@tesseract.js-data/por/package.json'), '4.0.0_best_int');
const files = [
  [path.join(tjs, 'worker.min.js'), 'worker.min.js'],
  [path.join(core, 'tesseract-core-lstm.wasm.js'), 'tesseract-core-lstm.wasm.js'],
  [path.join(core, 'tesseract-core-simd-lstm.wasm.js'), 'tesseract-core-simd-lstm.wasm.js'],
  [path.join(lang, 'por.traineddata.gz'), 'por.traineddata.gz'],
];
for (const [src, name] of files) fs.copyFileSync(src, path.join(out, name));
console.log('OCR copiado para public/ocr');
