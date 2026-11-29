import { chromium } from 'playwright';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { unlink } from 'node:fs/promises';

const file = join(tmpdir(), 'mediguide-final-one-fixture.png');
const browser = await chromium.launch({ headless: true });
const context = await browser.newContext();
try {
  const source = await context.newPage();
  await source.setContent('<svg xmlns="http://www.w3.org/2000/svg" width="1400" height="900"><rect width="1400" height="900" fill="white"/><text x="80" y="130" font-size="30">SYNTHETIC QA FIXTURE NOT REAL MEDICINE PACKAGE</text><text x="80" y="320" font-size="90">Dolo 650</text><text x="80" y="480" font-size="70">650 mg</text><text x="80" y="610" font-size="55">Micro Labs</text><text x="80" y="740" font-size="52">Take 1 tablet every 6 to 8 hours if needed</text></svg>');
  await source.screenshot({ path: file, fullPage: true });
  await source.close();
  const page = await context.newPage();
  await page.addInitScript(() => localStorage.setItem('mg_consent', JSON.stringify({ accepted: true, shareProfile: false, date: new Date().toISOString() })));
  page.on('response', (response) => { if (response.url().includes('/api/medicine/')) console.log('HTTP', response.status(), new URL(response.url()).pathname); });
  page.on('console', (message) => { if (/RAW AI:|RAW OCR:|Final confidence/.test(message.text())) console.log('BROWSER', message.text().slice(0, 1600)); });
  page.on('pageerror', (error) => console.error('PAGE_ERROR', error.stack || error.message));
  await page.goto('http://127.0.0.1:5600/', { waitUntil: 'domcontentloaded' });
  await page.waitForFunction(() => document.documentElement.dataset.appReady === 'true', null, { timeout: 20000 });
  await page.click('#tabScanner');
  await page.locator('#scanFileInput').setInputFiles(file);
  await page.click('#scanUploadBtn');
  await page.waitForFunction(() => !document.querySelector('#scanUploadBtn')?.disabled, null, { timeout: 240000 });
  console.log('LIVE_UI', (await page.locator('#scanResult').innerText()).replace(/\s+/g, ' ').slice(0, 2600));
} finally {
  await browser.close();
  await unlink(file).catch(() => {});
}
