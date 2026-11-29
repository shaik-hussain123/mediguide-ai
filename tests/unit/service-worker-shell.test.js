import { readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';

const root = process.cwd();
const serviceWorker = readFileSync(path.join(root, 'sw.js'), 'utf8');

describe('service worker application shell', () => {
  it('invalidates old caches when application assets change', () => {
    expect(serviceWorker).toContain("const CACHE = 'mediguide-v16'");
  });

  it('pre-caches every recently missing browser module needed for offline app startup', () => {
    for (const asset of [
      'js/components/clinicalFindings.js',
      'js/components/healthDashboard.js',
      'js/components/healthReport.js',
      'js/data/medicineDB.js',
      'js/services/analytics.js',
      'data/medicines.json',
      'node_modules/chart.js/dist/chart.umd.js',
      'node_modules/leaflet/dist/leaflet.js',
      'node_modules/@fortawesome/fontawesome-free/css/all.min.css',
    ]) expect(serviceWorker).toContain(`'${asset}'`);
  });

  it('includes every static JavaScript dependency reachable from the app entry point', () => {
    const shellBody = serviceWorker.match(/const SHELL = \[([\s\S]*?)\n\];/)?.[1] || '';
    const cached = new Set([...shellBody.matchAll(/'([^']+)'/g)].map((match) => match[1]));
    const pending = ['js/app.js'];
    const visited = new Set();
    const missing = new Set();
    while (pending.length) {
      const file = pending.pop();
      if (visited.has(file)) continue;
      visited.add(file);
      const source = readFileSync(path.join(root, file), 'utf8');
      for (const match of source.matchAll(/(?:import\s+(?:[^'";]+?\s+from\s+)?|export\s+[^'";]+?\s+from\s+)['"]([^'"]+)['"]/g)) {
        if (!match[1].startsWith('.')) continue;
        const dependency = path.posix.normalize(path.posix.join(path.posix.dirname(file), match[1]));
        if (!cached.has(dependency)) missing.add(dependency);
        pending.push(dependency);
      }
    }
    expect([...missing]).toEqual([]);
  });
});
