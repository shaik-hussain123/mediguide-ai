/**
 * Runs live browser → MediGuide API → local Ollama scans for the final
 * production check. Fixtures are deliberately synthetic and are deleted when
 * the run ends; they are plumbing/safety controls, not accuracy benchmarks.
 */
import { chromium } from 'playwright';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { mkdir, rm } from 'node:fs/promises';

const baseUrl = process.env.MEDIGUIDE_URL || 'http://127.0.0.1:5600';
const fixtureDir = join(tmpdir(), `mediguide-live-validation-${Date.now()}`);

const escape = (value) => String(value).replace(/[&<>]/g, (char) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' })[char]);
const packageSvg = (lines, { blur = false, crop = false } = {}) => `<svg xmlns="http://www.w3.org/2000/svg" width="1400" height="900" viewBox="${crop ? '0 170 760 500' : '0 0 1400 900'}">
  <defs>${blur ? '<filter id="blur"><feGaussianBlur stdDeviation="5"/></filter>' : ''}</defs>
  <rect width="1400" height="900" fill="white"/><g ${blur ? 'filter="url(#blur)"' : ''}>
  <rect x="35" y="35" width="1330" height="830" rx="28" fill="#f4f8fb" stroke="#123e56" stroke-width="8"/>
  <text x="85" y="130" font-size="28" fill="#a22">SYNTHETIC QA FIXTURE · NOT A REAL MEDICINE PACKAGE</text>
  ${lines.map((line, index) => `<text x="85" y="${280 + index * 135}" font-family="Arial" font-size="${index === 0 ? 92 : 60}" font-weight="${index === 0 ? 'bold' : 'normal'}" fill="#111">${escape(line)}</text>`).join('')}
  </g></svg>`;
const prescriptionSvg = `<svg xmlns="http://www.w3.org/2000/svg" width="1400" height="900"><rect width="1400" height="900" fill="white"/><rect x="40" y="40" width="1320" height="820" fill="#fff" stroke="#222" stroke-width="4"/><text x="95" y="140" font-size="50" font-family="Arial">SYNTHETIC QA PRESCRIPTION · NOT FOR USE</text><text x="95" y="275" font-size="58" font-family="Arial">Rx: Dolo 650 mg — every 6 to 8 hours if needed</text><text x="95" y="390" font-size="58" font-family="Arial">Rx: Brufen 400 mg — twice daily after food</text></svg>`;
const emptySvg = '<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="800"><rect width="1200" height="800" fill="white"/></svg>';

async function createFixture(page, name, svg) {
  const destination = join(fixtureDir, `${name}.png`);
  await page.setContent(`<body style="margin:0">${svg}</body>`);
  await page.screenshot({ path: destination, fullPage: true });
  return destination;
}

function compact(value, limit = 900) {
  return String(value || '').replace(/\s+/g, ' ').trim().slice(0, limit);
}

async function scan(page, scenario, file) {
  const record = { scenario, http: [], rawAi: [], rawOcr: [], calculations: [], evidence: [] };
  const responseHandler = (response) => {
    if (response.url().includes('/api/medicine/')) record.http.push(`${response.status()} ${new URL(response.url()).pathname}`);
  };
  const consoleHandler = (message) => {
    const text = message.text();
    if (text.startsWith('RAW AI:')) record.rawAi.push(compact(text));
    if (text.startsWith('RAW OCR:')) record.rawOcr.push(compact(text));
    if (text.includes('Final confidence calculation') || text.includes('Medicine image evidence') || text.includes('Matching evidence')) record.calculations.push(compact(text));
  };
  page.on('response', responseHandler);
  page.on('console', consoleHandler);
  await page.locator('#scanFileInput').setInputFiles(file);
  await page.click('#scanUploadBtn');
  await page.waitForFunction(() => !document.querySelector('#scanUploadBtn')?.disabled, null, { timeout: 240000 });
  const result = compact(await page.locator('#scanResult').innerText(), 1800);
  for (const label of ['Database match', 'Name match', 'Strength match', 'Directions match', 'Verification status', 'Final verification', 'OCR extracted text']) {
    if (result.includes(label)) record.evidence.push(label);
  }
  page.off('response', responseHandler);
  page.off('console', consoleHandler);
  return { ...record, ui: result };
}

let browser;
try {
  console.log('LIVE_VALIDATION stage=fixtures');
  await mkdir(fixtureDir, { recursive: true });
  browser = await chromium.launch({ headless: true });
  const context = await browser.newContext();
  const imagePage = await context.newPage();
  const fixtures = {
    valid_package: await createFixture(imagePage, 'valid-package', packageSvg(['Dolo 650', '650 mg', 'Micro Labs', 'Take 1 tablet every 6 to 8 hours if needed'])),
    blurry_package: await createFixture(imagePage, 'blurry-package', packageSvg(['Dolo 650', '650 mg', 'Micro Labs', 'Take 1 tablet every 6 to 8 hours if needed'], { blur: true })),
    unknown_package: await createFixture(imagePage, 'unknown-package', packageSvg(['Imaginarycin 999', '999 mg', 'Unknown Pharma', 'Take once daily'])),
    cropped_package: await createFixture(imagePage, 'cropped-package', packageSvg(['Dolo 650', '650 mg'], { crop: true })),
    multiple_medicines: await createFixture(imagePage, 'multiple-prescription', prescriptionSvg),
    empty_image: await createFixture(imagePage, 'empty-image', emptySvg),
  };
  await imagePage.close();
  console.log('LIVE_VALIDATION stage=browser');
  const page = await context.newPage();
  page.on('pageerror', (error) => console.error(`LIVE_PAGE_ERROR ${error.stack || error.message}`));
  await page.addInitScript(() => localStorage.setItem('mg_consent', JSON.stringify({ accepted: true, shareProfile: false, date: new Date().toISOString() })));
  await page.goto(baseUrl, { waitUntil: 'domcontentloaded' });
  await page.waitForFunction(() => document.documentElement.dataset.appReady === 'true', null, { timeout: 20000 });
  await page.click('#tabScanner');
  for (const [scenario, file] of Object.entries(fixtures)) {
    console.log(`LIVE_VALIDATION stage=scan scenario=${scenario}`);
    const result = await scan(page, scenario, file);
    console.log(`LIVE_SCENARIO ${JSON.stringify(result)}`);
  }
  // Real supplied images exercise the live prescription/photo path separately.
  for (const filename of ['medicine.jpg', 'prescription.jpg', 'download.jpg']) {
    console.log(`LIVE_VALIDATION stage=scan scenario=supplied_${filename}`);
    const result = await scan(page, `supplied_${filename}`, join(process.cwd(), 'Images', filename));
    console.log(`LIVE_SCENARIO ${JSON.stringify(result)}`);
  }
} finally {
  await browser?.close();
  await rm(fixtureDir, { recursive: true, force: true });
}
