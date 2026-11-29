import { test, expect } from '@playwright/test';

async function openApp(page) {
  await page.goto('/', { waitUntil: 'domcontentloaded' });
  await page.waitForFunction(() => document.documentElement.dataset.appReady === 'true');
}

// Accept the first-use privacy dialog for each isolated browser context so tests can exercise pages.
test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => {
    localStorage.setItem('mg_consent', JSON.stringify({ accepted: true, shareProfile: false, date: new Date().toISOString() }));
  });
});

test.describe('Medicine Scanner E2E', () => {
  test.beforeEach(async ({ page }) => {
    await openApp(page);
    // Wait for app to load
    await page.waitForSelector('#tabScanner', { timeout: 10000 });
    await page.click('#tabScanner');
    await page.waitForSelector('#pageScanner:not([hidden])');
  });

  test('should display scanner page with upload zone', async ({ page }) => {
    await expect(page.locator('#pageScanner')).toBeVisible();
    await expect(page.locator('#scanDropZone')).toBeVisible();
    await expect(page.locator('#scanBrowseBtn')).toBeVisible();
    await expect(page.locator('#scanFileInput')).toBeHidden();
    await expect(page.locator('#scanUploadBtn')).toBeVisible();
    await expect(page.locator('#scanPreview')).toBeHidden();
    await expect(page.locator('#scanResult')).toBeVisible();
  });

  test('should handle drag and drop', async ({ page }) => {
    const dropZone = page.locator('#scanDropZone');

    // Test drag enter
    await dropZone.dispatchEvent('dragenter');
    await expect(dropZone).toHaveClass(/drag/);

    // Test drag over
    await dropZone.dispatchEvent('dragover');
    await expect(dropZone).toHaveClass(/drag/);

    // Test drag leave
    await dropZone.dispatchEvent('dragleave');
    await expect(dropZone).not.toHaveClass(/drag/);
  });

  test('should show image preview after file selection', async ({ page }) => {
    // Create a test file
    const fileInput = page.locator('#scanFileInput');

    // Since we can't easily upload a real file in this test environment,
    // we'll test the preview logic by simulating the change event
    await page.evaluate(() => {
      const input = document.getElementById('scanFileInput');
      const file = new File(['test'], 'medicine.jpg', { type: 'image/jpeg' });
      Object.defineProperty(input, 'files', { value: [file] });
      input.dispatchEvent(new Event('change'));
    });

    await expect(page.locator('#scanPreview')).toBeVisible();
    await expect(page.locator('#scanPreview img')).toBeVisible();
    await expect(page.locator('#scanPreview img')).toHaveAttribute('alt', /medicine\.jpg/);
  });

  test('should validate file type', async ({ page }) => {
    await page.evaluate(() => {
      const input = document.getElementById('scanFileInput');
      const file = new File(['test'], 'document.pdf', { type: 'application/pdf' });
      Object.defineProperty(input, 'files', { value: [file] });
      input.dispatchEvent(new Event('change'));
    });

    // Should show toast error
    await expect(page.locator('.toast-error')).toBeVisible({ timeout: 5000 });
  });

  test('should validate file size', async ({ page }) => {
    await page.evaluate(() => {
      const input = document.getElementById('scanFileInput');
      const largeFile = new File([new ArrayBuffer(6 * 1024 * 1024)], 'large.jpg', { type: 'image/jpeg' });
      Object.defineProperty(input, 'files', { value: [largeFile] });
      input.dispatchEvent(new Event('change'));
    });

    await expect(page.locator('.toast-error')).toBeVisible({ timeout: 5000 });
  });

  test('should show error when clicking upload without file', async ({ page }) => {
    await page.click('#scanUploadBtn');
    await expect(page.locator('.toast-warn')).toBeVisible({ timeout: 5000 });
    await expect(page.locator('.toast-warn')).toContainText('Choose a medicine image first');
  });

  test('should display scan placeholder initially', async ({ page }) => {
    await expect(page.locator('#scanResult .scan-placeholder')).toBeVisible();
    await expect(page.locator('#scanResult .scan-placeholder')).toContainText('Upload a medicine image');
    await expect(page.locator('#scanResult .scan-steps')).toBeVisible();
  });
});

test.describe('Authentication Flow E2E', () => {
  test.beforeEach(async ({ page }) => {
    await openApp(page);
    await page.waitForSelector('#loginBtn', { timeout: 10000 });
  });

  test('should open login modal', async ({ page }) => {
    await page.click('#loginBtn');
    await expect(page.locator('#loginModal')).toBeVisible();
    await expect(page.locator('#panelLogin')).toBeVisible();
    await expect(page.locator('#panelRegister')).toBeHidden();
  });

  test('should switch to register tab', async ({ page }) => {
    await page.click('#loginBtn');
    await page.click('#tabRegister');
    await expect(page.locator('#tabRegister')).toHaveClass(/active/);
    await expect(page.locator('#panelRegister')).toBeVisible();
    await expect(page.locator('#panelLogin')).toBeHidden();
  });

  test('should validate registration form', async ({ page }) => {
    await page.click('#loginBtn');
    await page.click('#tabRegister');
    await page.click('#doRegisterBtn');

    // Should show validation errors
    await expect(page.locator('.toast-error')).toBeVisible({ timeout: 5000 });
  });

  test('should validate login form', async ({ page }) => {
    await page.click('#loginBtn');
    await page.click('#doLoginBtn');

    await expect(page.locator('.toast-error')).toBeVisible({ timeout: 5000 });
  });
});

test.describe('Search Functionality E2E', () => {
  test.beforeEach(async ({ page }) => {
    await openApp(page);
    await page.waitForSelector('#tabMedicine', { timeout: 10000 });
    await page.click('#tabMedicine');
    await page.waitForSelector('#pageMedicine:not([hidden])');
  });

  test('should display medicine search', async ({ page }) => {
    await expect(page.locator('#medicineSearch')).toBeVisible();
    await expect(page.locator('#searchBtn')).toBeVisible();
  });

  test('should search for medicine', async ({ page }) => {
    await page.fill('#medicineSearch', 'paracetamol');
    await page.click('#searchBtn');

    // Wait for results
    await page.waitForSelector('.result-list, .no-results', { timeout: 10000 });
  });

  test('should handle empty search', async ({ page }) => {
    await page.click('#searchBtn');
    await expect(page.locator('#medDetail .result-list')).toBeVisible({ timeout: 5000 });
  });
});

test.describe('Dashboard E2E', () => {
  test.beforeEach(async ({ page }) => {
    await openApp(page);
    await page.waitForSelector('#tabHealth', { timeout: 10000 });
    await page.click('#tabHealth');
    await page.waitForSelector('#pageHealth:not([hidden])');
  });

  test('should display health dashboard', async ({ page }) => {
    await expect(page.locator('#pageHealth')).toBeVisible();
    await expect(page.locator('#healthPageTitle')).toBeVisible();
    await expect(page.locator('#healthGate')).toBeVisible();
    await expect(page.locator('#healthGate')).toContainText('Log in');
  });
});

test.describe('Medication tracker access', () => {
  test('shows a login gate without requesting protected schedules for guests', async ({ page }) => {
    await openApp(page);
    const scheduleResponses = [];
    page.on('response', (response) => {
      if (new URL(response.url()).pathname === '/api/schedules') scheduleResponses.push(response.status());
    });
    await page.click('#tabTracker');
    await expect(page.locator('#scheduleList')).toContainText('Log in to view and manage medication schedules.');
    await expect(page.locator('#addScheduleBtn')).toBeDisabled();
    expect(scheduleResponses).toEqual([]);
    await page.screenshot({ path: 'test-results/tracker-guest.png', fullPage: true });
  });
});

test.describe('Navigation E2E', () => {
  test('should navigate between all tabs', async ({ page }) => {
    await openApp(page);
    await page.waitForSelector('.page-tab', { timeout: 10000 });

    const tabs = [
      { id: '#tabMedicine', page: '#pageMedicine' },
      { id: '#tabScanner', page: '#pageScanner' },
      { id: '#tabPrescription', page: '#pagePrescription' },
      { id: '#tabCare', page: '#pageCare' },
      { id: '#tabReminders', page: '#pageReminders' },
      { id: '#tabClinic', page: '#pageClinic' },
      { id: '#tabTracker', page: '#pageTracker' },
      { id: '#tabHealth', page: '#pageHealth' }
    ];

    for (const tab of tabs) {
      await page.click(tab.id);
      await expect(page.locator(tab.page)).toBeVisible({ timeout: 5000 });
      await expect(page.locator(tab.page)).not.toHaveAttribute('hidden');
    }
  });
});

test.describe('Accessibility E2E', () => {
  test('should have proper ARIA attributes', async ({ page }) => {
    await openApp(page);
    await page.click('#tabScanner');
    await page.waitForSelector('#scanDropZone');

    await expect(page.locator('#scanDropZone')).toHaveAttribute('role', 'button');
    await expect(page.locator('#scanDropZone')).toHaveAttribute('tabindex', '0');
    await expect(page.locator('#scanDropZone')).toHaveAttribute('aria-label');
  });

  test('should be keyboard navigable', async ({ page }) => {
    await openApp(page);
    await page.waitForSelector('.page-tab');

    // Tab through navigation
    await page.keyboard.press('Tab');
    await expect(page.locator(':focus')).toBeVisible();
  });
});
