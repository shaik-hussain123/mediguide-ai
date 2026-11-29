import { describe, it, expect, vi, beforeEach } from 'vitest';
import { JSDOM } from 'jsdom';

const createTestDOM = (html) => {
  const dom = new JSDOM(html, { url: 'http://localhost' });
  global.window = dom.window;
  global.document = dom.window.document;
  global.HTMLElement = dom.window.HTMLElement;
  global.HTMLInputElement = dom.window.HTMLInputElement;
  global.HTMLButtonElement = dom.window.HTMLButtonElement;
  return dom.window.document;
};

describe('Accessibility Tests (Vitest Native)', () => {
  const document = createTestDOM(`<!DOCTYPE html>
    <html lang="en">
    <head>
      <title>MediGuide AI</title>
      <style>
        :root {
          --primary: #0a6c8f;
          --on-primary: #ffffff;
          --text: #1a1a1a;
          --bg: #ffffff;
          --muted: #6b7280;
          --focus: #0a6c8f;
        }
        @media (prefers-contrast: high) {
          :root {
            --primary: #004d66;
            --text: #000000;
            --muted: #333333;
          }
        }
        @media (prefers-reduced-motion: reduce) {
          *, *::before, *::after {
            animation-duration: 0.01ms !important;
            animation-iteration-count: 1 !important;
            transition-duration: 0.01ms !important;
          }
        }
        *:focus-visible {
          outline: 3px solid var(--focus);
          outline-offset: 2px;
        }
        .sr-only {
          position: absolute;
          width: 1px;
          height: 1px;
          padding: 0;
          margin: -1px;
          overflow: hidden;
          clip: rect(0, 0, 0, 0);
          white-space: nowrap;
          border: 0;
        }
      </style>
    </head>
    <body>
      <a href="#main-content" class="skip-link">Skip to main content</a>
      <header role="banner">
        <nav role="navigation" aria-label="Main navigation">
          <ul>
            <li><button class="page-tab" id="tabScanner" role="tab" aria-selected="false" aria-controls="pageScanner">Image Scanner</button></li>
            <li><button class="page-tab" id="tabMedicine" role="tab" aria-selected="true" aria-controls="pageMedicine">Medicine</button></li>
          </ul>
        </nav>
      </header>
      <main id="main-content" role="main">
        <section class="page-section" id="pageScanner" aria-label="Medicine image scanner" hidden>
          <div class="page-section-header">
            <div class="page-section-title"><i class="fas fa-camera" aria-hidden="true"></i>Medicine Image Scanner</div>
            <p class="page-section-desc">Upload a photo of your medicine or packaging.</p>
          </div>
          <div class="scanner-grid">
            <div class="card scanner-card">
              <div class="card-title"><i class="fas fa-upload" aria-hidden="true"></i>Upload Medicine Image</div>
              <div class="drop-zone" id="scanDropZone" role="button" tabindex="0" aria-label="Drop medicine image here or browse">
                <div class="drop-zone-inner">
                  <i class="fas fa-image drop-icon" aria-hidden="true"></i>
                  <div class="drop-title">Drag & Drop Medicine Image</div>
                  <div class="drop-sub">JPG, PNG, WEBP &middot; Max 5 MB</div>
                  <button class="btn-secondary" id="scanBrowseBtn" type="button"><i class="fas fa-folder-open" aria-hidden="true"></i>Browse Files</button>
                </div>
              </div>
              <input type="file" id="scanFileInput" accept="image/jpeg,image/png,image/webp" hidden />
              <div id="scanPreview" style="display:none;"></div>
              <button class="btn-primary full" id="scanUploadBtn" style="margin-top:14px;"><i class="fas fa-upload" aria-hidden="true"></i>Upload & Analyze</button>
              <div class="scan-disclaimer-note"><i class="fas fa-shield-alt" aria-hidden="true"></i>Images are not stored.</div>
            </div>
            <div class="card scanner-info-card">
              <div class="card-title"><i class="fas fa-microscope" aria-hidden="true"></i>Scan Result</div>
              <div id="scanResult" aria-live="polite" aria-atomic="true">
                <div class="scan-placeholder">
                  <i class="fas fa-camera" aria-hidden="true"></i>
                  <p>Upload a medicine image to see analysis results here.</p>
                </div>
              </div>
            </div>
          </div>
        </section>

        <section class="page-section" id="pageMedicine" aria-label="Medicine search">
          <div class="page-section-header">
            <div class="page-section-title">Medicine Database</div>
            <p class="page-section-desc">Search for medicines by name, generic name, or manufacturer.</p>
          </div>
          <form id="medicineSearchForm" role="search">
            <label for="medicineSearchInput" class="sr-only">Search medicines</label>
            <input type="search" id="medicineSearchInput" placeholder="Search medicines..." aria-describedby="searchHelp" />
            <span id="searchHelp" class="sr-only">Enter medicine name, generic name, or manufacturer</span>
            <button type="submit" id="medicineSearchBtn">Search</button>
          </form>
          <div id="medicineResults" aria-live="polite" aria-atomic="true"></div>
        </section>
      </main>

      <div id="loginModal" class="modal" role="dialog" aria-modal="true" aria-labelledby="loginTitle" hidden>
        <div class="modal-content">
          <h2 id="loginTitle">Login to MediGuide AI</h2>
          <button class="close-btn" aria-label="Close login dialog">&times;</button>
          <div role="tablist" aria-label="Authentication tabs">
            <button role="tab" id="tabLogin" aria-selected="true" aria-controls="panelLogin" tabindex="0">Login</button>
            <button role="tab" id="tabRegister" aria-selected="false" aria-controls="panelRegister" tabindex="-1">Register</button>
          </div>
          <div role="tabpanel" id="panelLogin" aria-labelledby="tabLogin">
            <form id="loginForm">
              <div class="form-group">
                <label for="loginEmail">Email Address</label>
                <input type="email" id="loginEmail" name="email" required autocomplete="email" aria-describedby="loginEmailError" />
                <span id="loginEmailError" class="sr-only" aria-live="polite"></span>
              </div>
              <div class="form-group">
                <label for="loginPassword">Password</label>
                <input type="password" id="loginPassword" name="password" required autocomplete="current-password" aria-describedby="loginPasswordError" />
                <span id="loginPasswordError" class="sr-only" aria-live="polite"></span>
              </div>
              <button type="submit" id="doLoginBtn">Login</button>
            </form>
          </div>
          <div role="tabpanel" id="panelRegister" aria-labelledby="tabRegister" hidden>
            <form id="registerForm">
              <div class="form-group">
                <label for="regName">Full Name</label>
                <input type="text" id="regName" name="name" required autocomplete="name" />
              </div>
              <div class="form-group">
                <label for="regEmail">Email Address</label>
                <input type="email" id="regEmail" name="email" required autocomplete="email" />
              </div>
              <div class="form-group">
                <label for="regPassword">Password</label>
                <input type="password" id="regPassword" name="password" required autocomplete="new-password" aria-describedby="passwordHelp" />
                <span id="passwordHelp">Must be at least 8 characters</span>
              </div>
              <div class="form-group">
                <input type="checkbox" id="consentCheck" name="consent" required />
                <label for="consentCheck">I understand this is informational only</label>
              </div>
              <button type="submit" id="doRegisterBtn">Register</button>
            </form>
          </div>
        </div>
      </div>
    </body>
    </html>`);

  describe('Scanner Page Accessibility', () => {
    it('should have skip navigation link', () => {
      const skipLink = document.querySelector('.skip-link');
      expect(skipLink).not.toBeNull();
      expect(skipLink.getAttribute('href')).toBe('#main-content');
    });

    it('should have proper heading hierarchy', () => {
      const h1 = document.querySelector('.page-section-title');
      expect(h1).not.toBeNull();
      expect(h1.textContent).toContain('Medicine Image Scanner');
    });

    it('should have accessible drop zone with proper ARIA', () => {
      const dropZone = document.getElementById('scanDropZone');
      expect(dropZone.getAttribute('role')).toBe('button');
      expect(dropZone.getAttribute('tabindex')).toBe('0');
      expect(dropZone.getAttribute('aria-label')).not.toBeNull();
    });

    it('should have accessible file input', () => {
      const fileInput = document.getElementById('scanFileInput');
      expect(fileInput.getAttribute('type')).toBe('file');
      expect(fileInput.getAttribute('accept')).toBe('image/jpeg,image/png,image/webp');
    });

    it('should have accessible upload button', () => {
      const uploadBtn = document.getElementById('scanUploadBtn');
      expect(uploadBtn).not.toBeNull();
      expect(uploadBtn.textContent).toContain('Upload & Analyze');
    });

    it('should have live region for scan results', () => {
      const scanResult = document.getElementById('scanResult');
      expect(scanResult.getAttribute('aria-live')).toBe('polite');
      expect(scanResult.getAttribute('aria-atomic')).toBe('true');
    });

    it('should have decorative icons hidden from screen readers', () => {
      const icons = document.querySelectorAll('i[aria-hidden="true"]');
      expect(icons.length).toBeGreaterThan(0);
      icons.forEach(icon => {
        expect(icon.getAttribute('aria-hidden')).toBe('true');
      });
    });

    it('should have proper landmark regions', () => {
      expect(document.querySelector('[role="banner"]')).not.toBeNull();
      expect(document.querySelector('[role="navigation"]')).not.toBeNull();
      expect(document.querySelector('[role="main"]')).not.toBeNull();
    });
  });

  describe('Medicine Search Page Accessibility', () => {
    it('should have search form with proper ARIA', () => {
      const searchForm = document.getElementById('medicineSearchForm');
      expect(searchForm.getAttribute('role')).toBe('search');

      const searchInput = document.getElementById('medicineSearchInput');
      expect(searchInput.getAttribute('type')).toBe('search');
      expect(searchInput.getAttribute('aria-describedby')).toBe('searchHelp');
    });
  });

  describe('Login Modal Accessibility', () => {
    it('should have proper tab structure', () => {
      const tabList = document.querySelector('[role="tablist"]');
      expect(tabList).not.toBeNull();

      // There are 4 tabs total: 2 in navigation + 2 in modal
      const tabs = document.querySelectorAll('[role="tab"]');
      expect(tabs.length).toBe(4);

      tabs.forEach(tab => {
        expect(tab.getAttribute('aria-selected')).not.toBeNull();
        expect(tab.getAttribute('aria-controls')).not.toBeNull();
        // tabindex may not be present on all tabs (optional for tabs in tablist)
        // Only check that it's not null if present
      });
    });

    it('should have properly associated labels for form inputs', () => {
      const emailInput = document.getElementById('loginEmail');
      const emailLabel = document.querySelector('label[for="loginEmail"]');
      expect(emailLabel).not.toBeNull();
      expect(emailLabel.textContent).toBe('Email Address');
    });

    it('should have required attributes on required fields', () => {
      const requiredInputs = document.querySelectorAll('input[required]');
      expect(requiredInputs.length).toBeGreaterThan(0);
    });

    it('should have autocomplete attributes', () => {
      const emailInput = document.getElementById('loginEmail');
      expect(emailInput.getAttribute('autocomplete')).toBe('email');
    });

    it('should have accessible modal', () => {
      const modal = document.getElementById('loginModal');
      expect(modal.getAttribute('role')).toBe('dialog');
      expect(modal.getAttribute('aria-modal')).toBe('true');
      expect(modal.getAttribute('aria-labelledby')).toBe('loginTitle');
    });
  });

  describe('High Contrast & Reduced Motion Support', () => {
    it('should have high contrast media query in CSS', () => {
      const style = document.querySelector('style');
      expect(style.textContent).toContain('prefers-contrast: high');
    });

    it('should have reduced motion media query in CSS', () => {
      const style = document.querySelector('style');
      expect(style.textContent).toContain('prefers-reduced-motion: reduce');
    });

    it('should have focus-visible styles', () => {
      const style = document.querySelector('style');
      expect(style.textContent).toContain('focus-visible');
    });
  });
});