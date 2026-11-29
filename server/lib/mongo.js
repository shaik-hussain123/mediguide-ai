import { MongoClient } from 'mongodb';
import { config } from './config.js';

let databasePromise = null;
let connected = false;

export function isMongoConnected() { return connected; }

function safeMongoTarget(uri) {
  try {
    const parsed = new URL(uri);
    return `${parsed.protocol}//${parsed.host}${parsed.pathname}`;
  } catch {
    return uri ? '[invalid MongoDB URI]' : '[not configured]';
  }
}

function connectionTargets() {
  const targets = [{ label: 'configured', uri: config.mongodbUrl }];
  let configuredIsAtlas = false;
  try {
    const parsed = new URL(config.mongodbUrl);
    configuredIsAtlas = parsed.protocol === 'mongodb+srv:' || parsed.hostname.endsWith('.mongodb.net');
  } catch { /* The configured URI will produce the useful driver error below. */ }
  if (configuredIsAtlas) {
    targets.push({ label: 'local fallback', uri: 'mongodb://localhost:27017/mediguide_db' });
  }
  return targets.filter((target, index, all) => target.uri && all.findIndex((item) => item.uri === target.uri) === index);
}

async function seedMongoDemoData(db) {
  if (config.production || process.env.NODE_ENV === 'test') return;
  const daysAgo = (days) => new Date(Date.now() - days * 86400e3).toISOString();
  const users = [
    { _id: 'demo-priya', name: 'Priya Sharma', email: 'priya.sharma@example.com', role: 'user' },
    { _id: 'demo-rahul', name: 'Rahul Menon', email: 'rahul.menon@example.com', role: 'user' },
    { _id: 'demo-ananya', name: 'Ananya Desai', email: 'ananya.desai@example.com', role: 'user' },
  ];
  const seedIfEmpty = async (name, documents) => {
    try {
      const collection = db.collection(name);
      if (await collection.estimatedDocumentCount() === 0 && documents.length) {
        await collection.insertMany(documents, { ordered: false });
        console.log(`Loaded ${documents.length} development demo records into MongoDB.${name}`);
      }
    } catch (error) { console.error(`MongoDB development demo seed skipped (${name}):`, error.message); }
  };
  await Promise.all([
    seedIfEmpty('users', users),
    seedIfEmpty('medications', [
      { _id: 'demo-med-1', name: 'Paracetamol', category: 'Pain relief' },
      { _id: 'demo-med-2', name: 'Metformin', category: 'Diabetes care' },
      { _id: 'demo-med-3', name: 'Vitamin D', category: 'Supplement' },
    ]),
    seedIfEmpty('medicine_scans', [1, 2, 3, 4].map((n) => ({ _id: `demo-scan-${n}`, userId: users[n % 3].email, medicine: ['Paracetamol', 'Metformin', 'Vitamin D'][n % 3], createdAt: daysAgo(n) }))),
    seedIfEmpty('scan_history', [1, 2, 3].map((n) => ({ _id: `demo-history-${n}`, userId: users[n % 3].email, createdAt: daysAgo(n) }))),
    seedIfEmpty('recent_searches', [
      { _id: 'demo-search-1', medicine: 'Paracetamol', count: 8 },
      { _id: 'demo-search-2', medicine: 'Metformin', count: 5 },
      { _id: 'demo-search-3', medicine: 'Cetirizine', count: 3 },
    ]),
    seedIfEmpty('user_activity', users.map((u, i) => ({ _id: `demo-activity-${i}`, user: u.email, email: u.email, activity_count: 6 - i }))),
    seedIfEmpty('analysis_logs', [
      { _id: 'demo-analysis-1', severity: 'mild', medicine: 'Paracetamol', createdAt: daysAgo(2) },
      { _id: 'demo-analysis-2', severity: 'moderate', medicine: 'Ibuprofen', createdAt: daysAgo(4) },
    ]),
    seedIfEmpty('adverse_events', [
      { _id: 'demo-adr-1', userId: users[0].email, medication: 'Paracetamol', reaction: 'Mild nausea', severity: 'mild', status: 'open', createdAt: daysAgo(2) },
      { _id: 'demo-adr-2', userId: users[1].email, medication: 'Ibuprofen', reaction: 'Stomach discomfort', severity: 'moderate', status: 'open', createdAt: daysAgo(4) },
      { _id: 'demo-adr-3', userId: users[2].email, medication: 'Cetirizine', reaction: 'Drowsiness', severity: 'mild', status: 'resolved', createdAt: daysAgo(7) },
    ]),
    seedIfEmpty('medication_logs', [
      { _id: 'demo-log-1', userId: users[0].email, status: 'taken', scheduled_time: daysAgo(1) },
      { _id: 'demo-log-2', userId: users[0].email, status: 'taken', scheduled_time: daysAgo(2) },
      { _id: 'demo-log-3', userId: users[1].email, status: 'missed', scheduled_time: daysAgo(1) },
      { _id: 'demo-log-4', userId: users[2].email, status: 'skipped', scheduled_time: daysAgo(2) },
    ]),
    seedIfEmpty('audit_logs', [
      { _id: 'demo-audit-1', action: 'MEDICINE_SEARCH', user: users[0].email, resource: 'Paracetamol', timestamp: daysAgo(1) },
      { _id: 'demo-audit-2', action: 'MEDICINE_SEARCH', user: users[0].email, resource: 'Metformin', timestamp: daysAgo(2) },
      { _id: 'demo-audit-3', action: 'MEDICINE_SEARCH', user: users[1].email, resource: 'Paracetamol', timestamp: daysAgo(3) },
      { _id: 'demo-audit-4', action: 'SAFETY_SCORE', user: users[2].email, resource: 'interaction-check', timestamp: daysAgo(4) },
    ]),
    seedIfEmpty('reminders', users.map((u, i) => ({ _id: `demo-reminder-${i}`, userId: u._id, medicine: ['Paracetamol', 'Metformin', 'Vitamin D'][i], active: true }))),
    seedIfEmpty('medication_schedules', users.map((u, i) => ({ _id: `demo-schedule-${i}`, userId: u._id, med_name: ['Paracetamol', 'Metformin', 'Vitamin D'][i], active: true }))),
    seedIfEmpty('emergency_profiles', [{ _id: 'demo-emergency-1', userId: users[0]._id, bloodGroup: 'O+' }]),
    seedIfEmpty('analytics', [
      { _id: 'demo-adherence-1', status: 'taken' }, { _id: 'demo-adherence-2', status: 'taken' },
      { _id: 'demo-adherence-3', status: 'missed' }, { _id: 'demo-adherence-4', status: 'skipped' },
    ]),
  ]);
}

async function connectTarget({ label, uri }) {
  const client = new MongoClient(uri, { serverSelectionTimeoutMS: 5000, connectTimeoutMS: 5000 });
  try {
    await client.connect();
    const db = client.db(config.databaseName);
    await db.command({ ping: 1 });
    await seedMongoDemoData(db);
    connected = true;
    console.log('Mongo connected:', connected, 'Target:', label, safeMongoTarget(uri));
    return db;
  } catch (error) {
    try { await client.close?.(); } catch { /* Preserve the original connection error. */ }
    throw error;
  }
}

export function getMongoDatabase() {
  console.log('Mongo URL:', safeMongoTarget(config.mongodbUrl));
  console.log('Database Name:', config.databaseName);
  if (!config.mongodbUrl) throw new Error('MongoDB URI is not configured.');
  if (!databasePromise) {
    databasePromise = (async () => {
      const failures = [];
      for (const target of connectionTargets()) {
        try { return await connectTarget(target); }
        catch (error) {
          connected = false;
          console.error('FULL MONGO ERROR:', { target: target.label, uri: safeMongoTarget(target.uri), error });
          failures.push(`${target.label} (${safeMongoTarget(target.uri)}): ${error?.message || String(error)}`);
        }
      }
      databasePromise = null;
      const detail = failures.join(' | ') || 'No MongoDB connection target is configured.';
      throw new Error(`MongoDB analytics connection failed: ${detail}`);
    })().catch((error) => {
        connected = false;
        databasePromise = null;
        throw error;
      });
  }
  return databasePromise;
}
