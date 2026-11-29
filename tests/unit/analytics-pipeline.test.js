import { afterEach, describe, expect, it, vi } from 'vitest';

vi.mock('mongodb', () => ({ MongoClient: vi.fn() }));
vi.mock('../../server/lib/config.js', async (importOriginal) => ({
  ...(await importOriginal()),
  config: { mongodbUrl: 'mongodb://unit-test', databaseName: 'analytics_test' },
}));
vi.mock('../../server/lib/db.js', () => ({
  get: vi.fn((sql) => sql.includes('FROM users WHERE id = ?') ? { id: 'admin-id', role: 'admin' } : undefined),
  all: vi.fn(() => []), run: vi.fn(), transaction: vi.fn(), now: vi.fn(() => new Date().toISOString()),
  audit: vi.fn(), getSetting: vi.fn(), setSetting: vi.fn(), delSetting: vi.fn(), openDb: vi.fn(),
}));
vi.mock('../../server/lib/security.js', async (importOriginal) => ({
  ...(await importOriginal()),
  verifyJwt: vi.fn((token) => token === 'unit-admin-token' ? { sub: 'admin-id' } : null),
}));

describe('Mongo analytics connection', () => {
  afterEach(async () => {
    const { config } = await import('../../server/lib/config.js');
    config.mongodbUrl = 'mongodb://unit-test';
    config.databaseName = 'analytics_test';
    vi.resetModules();
    vi.clearAllMocks();
  });

  it('reports connected after Mongo accepts the connection', async () => {
    const { MongoClient } = await import('mongodb');
    const db = { command: vi.fn().mockResolvedValue({ ok: 1 }) };
    const connectedDb = { ...db, command: vi.fn().mockResolvedValue({ ok: 1 }) };
    MongoClient.mockImplementation(() => ({ db: () => connectedDb, connect: vi.fn().mockResolvedValue(undefined) }));
    const mongo = await import('../../server/lib/mongo.js');
    await expect(mongo.getMongoDatabase()).resolves.toBe(connectedDb);
    expect(mongo.isMongoConnected()).toBe(true);
  });

  it('preserves the real TLS/network failure reason and resets connection state', async () => {
    const { MongoClient } = await import('mongodb');
    MongoClient.mockImplementation(() => ({ connect: vi.fn().mockRejectedValue(new Error('tlsv1 alert internal error')) }));
    const mongo = await import('../../server/lib/mongo.js');
    await expect(mongo.getMongoDatabase()).rejects.toThrow('tlsv1 alert internal error');
    expect(mongo.isMongoConnected()).toBe(false);
  });

  it('automatically falls back to the requested local database after an Atlas TLS failure', async () => {
    const { config } = await import('../../server/lib/config.js');
    config.mongodbUrl = 'mongodb+srv://cluster.example.mongodb.net/analytics';
    const db = { command: vi.fn().mockResolvedValue({ ok: 1 }) };
    const { MongoClient } = await import('mongodb');
    MongoClient.mockImplementation((uri) => uri.startsWith('mongodb+srv:')
      ? { connect: vi.fn().mockRejectedValue(new Error('tlsv1 alert internal error')), close: vi.fn() }
      : { connect: vi.fn().mockResolvedValue(undefined), db: () => db, close: vi.fn() });

    const mongo = await import('../../server/lib/mongo.js');
    await expect(mongo.getMongoDatabase()).resolves.toBe(db);
    expect(MongoClient.mock.calls.map(([uri]) => uri)).toEqual([
      'mongodb+srv://cluster.example.mongodb.net/analytics',
      'mongodb://localhost:27017/mediguide_db',
    ]);
    expect(mongo.isMongoConnected()).toBe(true);
  });
});

describe('Mongo URI selection', () => {
  it('uses the local database by default and ignores legacy Atlas MONGO_URI during local development', async () => {
    const { resolveMongoSettings } = await import('../../server/lib/config.js');
    expect(resolveMongoSettings({ MONGO_URI: 'mongodb+srv://atlas.example/db' })).toEqual({
      mongodbUrl: 'mongodb://localhost:27017/mediguide_db', databaseName: 'mediguide_db',
    });
  });

  it('uses an explicit Atlas URI, and permits legacy MONGO_URI in production', async () => {
    const { resolveMongoSettings } = await import('../../server/lib/config.js');
    expect(resolveMongoSettings({ MONGODB_URI: 'mongodb+srv://atlas.example/db' }).mongodbUrl).toBe('mongodb+srv://atlas.example/db');
    expect(resolveMongoSettings({ NODE_ENV: 'production', MONGO_URI: 'mongodb+srv://atlas.example/db' }).mongodbUrl).toBe('mongodb+srv://atlas.example/db');
  });
});

describe('analytics aggregation and charts', () => {
  it('creates missing analytics collections once and tolerates concurrent initialization', async () => {
    const { ensureAnalyticsCollections } = await import('../../server/lib/analytics.js');
    const names = new Set();
    const db = {
      listCollections: () => ({ toArray: async () => [...names].map((name) => ({ name })) }),
      createCollection: vi.fn(async (name) => { names.add(name); return { collectionName: name }; }),
    };
    const [first, second] = await Promise.all([ensureAnalyticsCollections(db), ensureAnalyticsCollections(db)]);
    expect(first).toMatchObject({ analysis_logs: true, medicine_scans: true, scan_history: true, recent_searches: true, user_activity: true, analytics: true });
    expect(second).toEqual(first);
    expect([...names].sort()).toEqual(['analysis_logs', 'analytics', 'medicine_scans', 'recent_searches', 'scan_history', 'user_activity']);
    expect(db.createCollection).toHaveBeenCalledTimes(6);
  });

  it('returns zero totals and reports requested analytics collections as absent for an empty database', async () => {
    const { getAnalyticsCollectionStatus, getAnalyticsCollectionCounts, getDashboardAnalytics } = await import('../../server/lib/analytics.js');
    const db = {
      listCollections: () => ({ toArray: async () => [] }),
      collection: () => ({ countDocuments: async () => 0, aggregate: () => ({ toArray: async () => [] }) }),
    };
    expect(await getAnalyticsCollectionStatus(db)).toMatchObject({ analysis_logs: false, medicine_scans: false, scan_history: false, recent_searches: false, user_activity: false, analytics: false });
    expect(await getAnalyticsCollectionCounts(db)).toMatchObject({ analytics: 0, analysis_logs: 0, medicine_scans: 0, scan_history: 0, recent_searches: 0, user_activity: 0 });
    expect(await getDashboardAnalytics(db)).toMatchObject({ available: true, totalScans: 0, adr: [], adherence: [], topMedicines: [], topUsers: [], total_users: 0, total_searches: 0, total_safety_checks: 0, total_prescription_analyses: 0, adherence_rate: 0 });
  });

  it('returns empty analytics instead of failing when collections or aggregations are unavailable', async () => {
    const { getDashboardAnalytics, getADRAnalytics, getAdherenceAnalytics, getSearchAnalytics, getActiveUsers } = await import('../../server/lib/analytics.js');
    const db = { collection: () => ({
      countDocuments: async () => { throw new Error('missing collection'); },
      aggregate: () => ({ toArray: async () => { throw new Error('aggregation denied'); } }),
      find: () => ({ toArray: async () => { throw new Error('lookup denied'); } }),
    }) };
    expect(await getDashboardAnalytics(db)).toMatchObject({ available: true, totalScans: 0, total_searches: 0, adherence_rate: 0 });
    expect(await getADRAnalytics(db)).toEqual({ mild: 0, moderate: 0, severe: 0, critical: 0 });
    expect(await getAdherenceAnalytics(db)).toMatchObject({ taken: 0, missed: 0, skipped: 0 });
    expect(await getSearchAnalytics(db)).toEqual([]);
    expect(await getActiveUsers(db)).toEqual([]);
  });

  it('aggregates existing event counts and renders charts only when a chart has data', async () => {
    const { getDashboardAnalytics, getADRAnalytics, getAdherenceAnalytics, getSearchAnalytics } = await import('../../server/lib/analytics.js');
    const db = { collection: (name) => ({
      countDocuments: async (filter) => name === 'audit_logs' && filter.action?.test?.('MEDICINE_SEARCH') ? 3 : 0,
      aggregate: () => ({ toArray: async () => [] }),
    }) };
    expect(await getDashboardAnalytics(db)).toMatchObject({ total_searches: 3, total_users: 0 });

    const groupedDb = { collection: (name) => ({ aggregate: () => ({ toArray: async () => (
      name === 'adverse_events' ? [{ _id: 'moderate', count: 2 }] : name === 'medication_logs'
        ? [{ _id: 'taken', count: 3 }, { _id: 'missed', count: 1 }] : [{ _id: 'dolo', count: 4 }]
    ) }) }) };
    expect(await getADRAnalytics(groupedDb)).toMatchObject({ moderate: 2, severe: 0 });
    expect(await getAdherenceAnalytics(groupedDb)).toMatchObject({ taken: 3, missed: 1, skipped: 0, adherence_rate: 75 });
    expect(await getSearchAnalytics(groupedDb)).toEqual([{ medicine: 'dolo', count: 4 }]);

    document.body.innerHTML = ['adminAdrEmpty', 'adminUsageEmpty', 'adminAdherenceEmpty'].map((id) => `<p id="${id}"></p>`).join('')
      + ['adminAdrChart', 'adminUsageChart', 'adminAdherenceChart'].map((id) => `<div><canvas id="${id}"></canvas></div>`).join('');
    const created = [];
    globalThis.Chart = class { constructor(canvas, config) { created.push({ canvas, config }); } destroy() {} };
    const { updateAnalyticsCharts } = await import('../../js/components/admin.js');
    updateAnalyticsCharts({ adr: { mild: 0, moderate: 0, severe: 0, critical: 0 }, adherence: { taken: 0, missed: 0, skipped: 0 }, data: { total_searches: 3, total_safety_checks: 0, total_prescription_analyses: 0 } });
    expect(created).toHaveLength(1);
    expect(created[0].config.type).toBe('bar');
    expect(document.querySelector('#adminUsageChart').parentElement.hidden).toBe(false);
    expect(document.querySelector('#adminAdrChart').parentElement.hidden).toBe(true);
    expect(document.querySelector('#adminAdrEmpty').hidden).toBe(false);
    delete globalThis.Chart;
  });

  it('renders dashboard totals, lists, and all three charts from a complete API response', async () => {
    document.body.innerHTML = '<div id="adminStatsContent"></div><p id="adminAnalyticsError"></p><div id="adminTopSearches"></div><div id="adminActiveUsers"></div>'
      + ['adminAdrEmpty', 'adminUsageEmpty', 'adminAdherenceEmpty'].map((id) => `<p id="${id}"></p>`).join('')
      + ['adminAdrChart', 'adminUsageChart', 'adminAdherenceChart'].map((id) => `<div><canvas id="${id}"></canvas></div>`).join('');
    const renderedTypes = [];
    globalThis.Chart = class { constructor(_canvas, config) { renderedTypes.push(config.type); } destroy() {} };
    const { renderAnalytics } = await import('../../js/components/admin.js');
    renderAnalytics(
      { total_users: 2, total_medicines: 8, total_adr_reports: 1, total_reminders: 0, total_schedules: 0, total_searches: 4, total_safety_checks: 3, total_prescription_analyses: 1, total_emergency_profiles: 0, adherence_rate: 75 },
      { mild: 1, moderate: 0, severe: 0, critical: 0 },
      { taken: 3, missed: 1, skipped: 0 },
      { medicines: [{ medicine: 'Paracetamol', count: 4 }] },
      { users: [{ name: 'Test Admin', email: 'admin@example.test', activity_count: 5 }] },
    );
    expect(document.querySelector('#adminStatsContent .stat-grid')).not.toBeNull();
    expect(document.querySelector('#adminTopSearches').textContent).toContain('Paracetamol');
    expect(document.querySelector('#adminActiveUsers').textContent).toContain('Test Admin');
    expect(renderedTypes).toEqual(['pie', 'bar', 'doughnut']);
    expect(['adminAdrChart', 'adminUsageChart', 'adminAdherenceChart'].every((id) => !document.querySelector(`#${id}`).parentElement.hidden)).toBe(true);
    delete globalThis.Chart;
  });
});

describe('analytics endpoint connection diagnostics', () => {
  afterEach(() => { vi.resetModules(); vi.clearAllMocks(); });

  it('returns a complete, successful empty dashboard response when Mongo is connected but collections are missing', async () => {
    const emptyDb = {
      command: async () => ({ ok: 1 }),
      listCollections: () => ({ toArray: async () => [] }),
      collection: () => ({ countDocuments: async () => 0, aggregate: () => ({ toArray: async () => [] }), find: () => ({ toArray: async () => [] }), insertOne: vi.fn() }),
    };
    const { MongoClient } = await import('mongodb');
    MongoClient.mockImplementation(() => ({ connect: vi.fn().mockResolvedValue(undefined), db: () => emptyDb }));
    const { apiRoutes } = await import('../../server/routes/api.js');
    const route = apiRoutes.find(([method, path]) => method === 'GET' && path === '/api/admin/analytics');
    const result = await route[2]({ user: { email: 'admin@example.test' }, query: { event: 'refresh' } });
    expect(result.body).toMatchObject({
      available: true, totalScans: 0, topMedicines: [], activeUsers: [], topUsers: [], adr: [], adherence: [],
      total_searches: 0, total_safety_checks: 0, total_prescription_analyses: 0,
    });
  });

  it('logs request and response diagnostics when analytics returns available=false with HTTP 200', async () => {
    const { MongoClient } = await import('mongodb');
    MongoClient.mockImplementation(() => ({ connect: vi.fn().mockRejectedValue(new Error('TLS alert 80: internal error')) }));
    const http = await import('node:http');
    const { createApp } = await import('../../server/app.js');
    const server = createApp();
    const log = vi.spyOn(console, 'error').mockImplementation(() => {});
    await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
    try {
      const response = await new Promise((resolve, reject) => {
        http.get(`http://127.0.0.1:${server.address().port}/api/analytics?event=refresh`, {
          headers: { Authorization: 'Bearer unit-admin-token' },
        }, (res) => {
          const chunks = [];
          res.on('data', (chunk) => chunks.push(chunk));
          res.on('end', () => resolve({ status: res.statusCode, headers: res.headers, json: JSON.parse(Buffer.concat(chunks).toString()) }));
        }).on('error', reject);
      });
      expect(response.status).toBe(200);
      expect(response.json).toMatchObject({ available: false, reason: expect.stringContaining('TLS alert 80') });
      const entry = log.mock.calls.find(([label]) => label === '[Request failure]')?.[1];
      expect(entry).toMatchObject({
        url: '/api/analytics?event=refresh', method: 'GET', status: 200,
        responseBody: { available: false, reason: expect.stringContaining('TLS alert 80') },
        responseHeaders: { 'Content-Type': 'application/json; charset=utf-8' },
        validationError: { name: 'ServiceUnavailable', message: expect.stringContaining('TLS alert 80') },
      });
      expect(entry.responseHeaders['Content-Length']).toBe(String(Buffer.byteLength(JSON.stringify(response.json))));
    } finally {
      log.mockRestore();
      await new Promise((resolve, reject) => server.close((error) => error ? reject(error) : resolve()));
    }
  });

  it('returns diagnostic JSON instead of 503-shaped failures for every requested analytics endpoint', async () => {
    const { MongoClient } = await import('mongodb');
    MongoClient.mockImplementation(() => ({ connect: vi.fn().mockRejectedValue(new Error('TLS alert 80: internal error')) }));
    const { apiRoutes } = await import('../../server/routes/api.js');
    const endpoints = [
      ['/api/analytics', { event: 'refresh' }],
      ['/api/analytics/adr', {}],
      ['/api/analytics/adherence', {}],
      ['/api/analytics/searches', {}],
      ['/api/analytics/users', {}],
    ];

    for (const [path, query] of endpoints) {
      const route = apiRoutes.find(([method, routePath]) => method === 'GET' && routePath === path);
      expect(route, path).toBeTruthy();
      const result = await route[2]({ user: { email: 'admin@example.test' }, query });
      expect(result.body).toMatchObject({ available: false, reason: expect.stringContaining('TLS alert 80') });
    }
  });

  it('keeps optional search and export logging from failing user-facing requests when Mongo is offline', async () => {
    const { MongoClient } = await import('mongodb');
    MongoClient.mockImplementation(() => ({ connect: vi.fn().mockRejectedValue(new Error('Mongo offline')) }));
    const { apiRoutes } = await import('../../server/routes/api.js');
    for (const [method, path, context] of [
      ['POST', '/api/analytics/medicine-search', { req: { socket: { remoteAddress: 'unit-test' } }, body: { medicine: 'Paracetamol' } }],
      ['POST', '/api/admin/analytics/export', { user: { email: 'admin@example.test' } }],
    ]) {
      const route = apiRoutes.find(([routeMethod, routePath]) => routeMethod === method && routePath === path);
      const result = await route[2](context);
      expect(result.body).toEqual({ ok: true, recorded: false });
    }
  });

  it('logs the failing URL, method, sanitized body, response, and validation details', async () => {
    const http = await import('node:http');
    const { createApp } = await import('../../server/app.js');
    const server = createApp();
    const log = vi.spyOn(console, 'error').mockImplementation(() => {});
    await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
    try {
      const response = await new Promise((resolve, reject) => {
        http.get(`http://127.0.0.1:${server.address().port}/api/medicine/search?limit=0`, (res) => {
          const chunks = [];
          res.on('data', (chunk) => chunks.push(chunk));
          res.on('end', () => resolve({ status: res.statusCode, json: JSON.parse(Buffer.concat(chunks).toString()) }));
        }).on('error', reject);
      });
      expect(response.status).toBe(400);
      expect(response.json).toMatchObject({ error: expect.stringContaining('Limit') });
      const entry = log.mock.calls.find(([label]) => label === '[Request failure]')?.[1];
      expect(entry).toMatchObject({
        url: '/api/medicine/search?limit=0', method: 'GET', status: 400,
        responseBody: { error: expect.stringContaining('Limit') },
        responseHeaders: { 'Content-Type': 'application/json; charset=utf-8' },
        validationError: { message: expect.stringContaining('Limit') },
      });
    } finally {
      log.mockRestore();
      await new Promise((resolve, reject) => server.close((error) => error ? reject(error) : resolve()));
    }
  });

  it('records malformed request bodies by byte count without logging raw content', async () => {
    const http = await import('node:http');
    const { createApp } = await import('../../server/app.js');
    const server = createApp();
    const log = vi.spyOn(console, 'error').mockImplementation(() => {});
    await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
    try {
      const response = await new Promise((resolve, reject) => {
        const request = http.request(`http://127.0.0.1:${server.address().port}/api/auth/register`, {
          method: 'POST', headers: { 'Content-Type': 'application/json' },
        }, (res) => {
          const chunks = [];
          res.on('data', (chunk) => chunks.push(chunk));
          res.on('end', () => resolve({ status: res.statusCode, headers: res.headers, json: JSON.parse(Buffer.concat(chunks).toString()) }));
        });
        request.on('error', reject);
        request.end('{bad json');
      });
      expect(response.status).toBe(400);
      expect(response.headers['content-length']).toBe(String(Buffer.byteLength(JSON.stringify(response.json))));
      const entry = log.mock.calls.find(([label]) => label === '[Request failure]')?.[1];
      expect(entry).toMatchObject({
        url: '/api/auth/register', method: 'POST', requestBody: '[unparsed request body: 9 bytes]',
        validationError: { message: 'Body must be valid JSON.' },
      });
      expect(JSON.stringify(entry)).not.toContain('{bad json');
    } finally {
      log.mockRestore();
      await new Promise((resolve, reject) => server.close((error) => error ? reject(error) : resolve()));
    }
  });
});
