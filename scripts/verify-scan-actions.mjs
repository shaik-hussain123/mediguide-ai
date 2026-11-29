/** Browser smoke test for scan history and JSON export actions. */
import { chromium } from 'playwright';

const browser = await chromium.launch({ headless: true });
try {
  const context = await browser.newContext({ acceptDownloads: true });
  const page = await context.newPage();
  await page.addInitScript(() => localStorage.setItem('mg_consent', JSON.stringify({ accepted: true, shareProfile: false, date: new Date().toISOString() })));
  await page.goto('http://127.0.0.1:5600/', { waitUntil: 'domcontentloaded' });
  await page.waitForFunction(() => document.documentElement.dataset.appReady === 'true', null, { timeout: 20000 });
  await page.click('#tabScanner');
  await page.evaluate(() => {
    window.lastScanResult = {
      result: { medicineName: 'Dolo 650', genericName: 'Paracetamol', dosage: '650 mg', manufacturer: 'Micro Labs', category: 'Analgesic', confidence: 95 },
      file: { name: 'verified-fixture.jpg', size: 1234, type: 'image/jpeg' },
      timestamp: '2026-11-27T00:00:00.000Z',
    };
    document.querySelector('#scanResult').innerHTML = '<button type="button" data-save-scan>Save</button><button type="button" data-export-json>Export JSON</button><button type="button" data-export-pdf>Export PDF</button>';
  });
  await page.click('[data-save-scan]');
  await page.waitForFunction(() => JSON.parse(localStorage.getItem('mediguide_scan_history') || '[]').length === 1, null, { timeout: 5000 });
  const history = await page.evaluate(() => JSON.parse(localStorage.getItem('mediguide_scan_history') || '[]'));
  const [download] = await Promise.all([page.waitForEvent('download'), page.click('[data-export-json]')]);
  const [pdf] = await Promise.all([page.waitForEvent('download', { timeout: 30000 }), page.click('[data-export-pdf]')]);
  console.log(JSON.stringify({ saved: history.length === 1 && history[0].medicineName === 'Dolo 650', jsonDownload: download.suggestedFilename(), pdfDownload: pdf.suggestedFilename() }));
} finally {
  await browser.close();
}
