import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { evaluateOcrBenchmark } from '../tests/ocr-validation/benchmark.mjs';
import { getAll } from '../js/data/medicineDB.js';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const inputPath = path.resolve(process.argv[2] || path.join(root, 'tests/ocr-validation/benchmark-input.json'));
const reportPath = path.join(root, 'test-results/ocr-accuracy-report.json');
const [inputText, catalogText] = await Promise.all([
  fs.readFile(inputPath, 'utf8'),
  fs.readFile(path.join(root, 'data/medicines.json'), 'utf8'),
]);
const input = JSON.parse(inputText);
const catalog = input.catalog || [...getAll(), ...JSON.parse(catalogText)];
const report = evaluateOcrBenchmark(input.cases || [], input.predictions || [], catalog);
await fs.mkdir(path.dirname(reportPath), { recursive: true });
await fs.writeFile(reportPath, `${JSON.stringify(report, null, 2)}\n`);
console.log(JSON.stringify(report, null, 2));
console.log(`Report saved to ${path.relative(root, reportPath)}`);
