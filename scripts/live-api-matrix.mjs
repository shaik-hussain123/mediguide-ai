/** Live Ollama API matrix. Uses temporary synthetic fixtures plus supplied images. */
import { chromium } from 'playwright';
import { readFile, mkdir, rm } from 'node:fs/promises';
import { join } from 'node:path';
import { tmpdir } from 'node:os';

const root = process.cwd();
const baseUrl = process.env.MEDIGUIDE_URL || 'http://127.0.0.1:5600';
const tempDir = join(tmpdir(), `mediguide-api-matrix-${Date.now()}`);
const packageSvg = (text, extra = '') => `<svg xmlns="http://www.w3.org/2000/svg" width="1400" height="900"><defs>${extra}</defs><rect width="1400" height="900" fill="white"/><rect x="40" y="40" width="1320" height="820" rx="28" fill="#f4f8fb" stroke="#123e56" stroke-width="8"/><text x="90" y="140" font-size="28" fill="#a22">SYNTHETIC QA FIXTURE — NOT A REAL MEDICINE PACKAGE</text><g ${extra ? 'filter="url(#b)"' : ''}>${text.map((line, index) => `<text x="90" y="${310 + index * 130}" font-size="${index ? 58 : 90}" font-family="Arial" font-weight="${index ? 'normal' : 'bold'}">${line}</text>`).join('')}</g></svg>`;
const scenarios = [
  ['valid_synthetic_package', packageSvg(['Dolo 650', '650 mg', 'Micro Labs', 'Take 1 tablet every 6 to 8 hours if needed'])],
  ['blurry_synthetic_package', packageSvg(['Dolo 650', '650 mg', 'Micro Labs'], '<filter id="b"><feGaussianBlur stdDeviation="6"/></filter>')],
  ['unknown_synthetic_package', packageSvg(['Imaginarycin 999', '999 mg', 'Unknown Pharma', 'Take once daily'])],
  ['cropped_synthetic_package', packageSvg(['Dolo 650', '650 mg'])],
  ['multiple_synthetic_prescription', '<svg xmlns="http://www.w3.org/2000/svg" width="1400" height="900"><rect width="1400" height="900" fill="white"/><text x="80" y="140" font-size="48">SYNTHETIC QA PRESCRIPTION — NOT FOR USE</text><text x="80" y="320" font-size="58">Rx: Dolo 650 mg — every 6 to 8 hours if needed</text><text x="80" y="450" font-size="58">Rx: Brufen 400 mg — twice daily after food</text></svg>'],
  ['empty_synthetic_image', '<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="800"><rect width="1200" height="800" fill="white"/></svg>'],
];
const rxPrompt = 'Classify as prescription, medicine_package, or other and return JSON only. Transcribe only visible medicine lines. Never infer medicine, strength, frequency, or duration.';
const packagePrompt = 'Identify the medicine package. Return JSON only with medicineName, genericName, dosage, manufacturer, category, directions, confidence. Use only visible text; do not infer facts.';
const ocrPrompt = 'Transcribe only visible printed text. Do not infer, expand, or add medicine information. Use [unclear] for unreadable text.';
const compact = (value) => String(value || '').replace(/\s+/g, ' ').trim().slice(0, 1200);

async function request(path, image, prompt) {
  const response = await fetch(`${baseUrl}${path}`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ image, prompt }) });
  const text = await response.text();
  let body;
  try { body = JSON.parse(text); } catch { body = { text }; }
  return { status: response.status, text: compact(body?.text ?? body) };
}

let browser;
try {
  await mkdir(tempDir, { recursive: true });
  browser = await chromium.launch({ headless: true });
  const context = await browser.newContext();
  const page = await context.newPage();
  const inputs = [];
  for (const [name, svg] of scenarios) {
    const file = join(tempDir, `${name}.png`);
    await page.setContent(svg);
    await page.screenshot({ path: file, fullPage: true });
    inputs.push([name, file]);
  }
  await page.close();
  await browser.close(); browser = null;
  for (const name of ['medicine.jpg', 'prescription.jpg', 'download.jpg']) inputs.push([`supplied_${name}`, join(root, 'Images', name)]);
  for (const [name, file] of inputs) {
    const bytes = await readFile(file);
    const image = `data:image/png;base64,${bytes.toString('base64')}`;
    const classify = await request('/api/medicine/analyze', image, rxPrompt);
    const ocr = await request('/api/medicine/ocr', image, ocrPrompt);
    const packageAnalysis = await request('/api/medicine/analyze', image, packagePrompt);
    console.log(`LIVE_API_SCENARIO ${JSON.stringify({ scenario: name, classify, ocr, packageAnalysis })}`);
  }
} finally {
  await browser?.close();
  await rm(tempDir, { recursive: true, force: true });
}
