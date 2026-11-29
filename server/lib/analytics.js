const zeroSeverity = () => ({ mild: 0, moderate: 0, severe: 0, critical: 0 });
const zeroAdherence = () => ({ taken: 0, missed: 0, skipped: 0 });
export const ANALYTICS_COLLECTIONS = ['analysis_logs', 'medicine_scans', 'scan_history', 'recent_searches', 'user_activity'];
const DIAGNOSTIC_COLLECTIONS = [...ANALYTICS_COLLECTIONS, 'analytics', 'audit_logs', 'adverse_events', 'medication_logs', 'users', 'chat_history', 'chat_analytics'];
const REQUIRED_ANALYTICS_COLLECTIONS = [...ANALYTICS_COLLECTIONS, 'analytics'];
const collectionInitialization = new WeakMap();

async function aggregateRows(collection, pipeline, label) {
  try { return await collection.aggregate(pipeline).toArray(); }
  catch (error) {
    console.error(`Analytics aggregation failed (${label}):`, error);
    return [];
  }
}

async function safeCount(collection, label, filter = {}) {
  try { return await collection.countDocuments(filter); }
  catch (error) {
    console.error(`Analytics count failed (${label}):`, error);
    return 0;
  }
}

export async function getAnalyticsCollectionStatus(db) {
  try {
    const names = new Set((await db.listCollections({}, { nameOnly: true }).toArray()).map(({ name }) => name));
    return Object.fromEntries(DIAGNOSTIC_COLLECTIONS.map((name) => [name, names.has(name)]));
  } catch (error) {
    console.error('Analytics collection inspection failed:', error);
    return Object.fromEntries(DIAGNOSTIC_COLLECTIONS.map((name) => [name, null]));
  }
}

export async function ensureAnalyticsCollections(db) {
  if (collectionInitialization.has(db)) return collectionInitialization.get(db);
  const initialization = (async () => {
    const status = await getAnalyticsCollectionStatus(db);
    if (typeof db.createCollection !== 'function') return status;
    for (const name of REQUIRED_ANALYTICS_COLLECTIONS) {
      if (status[name] !== false) continue;
      try {
        await db.createCollection(name);
        status[name] = true;
      } catch (error) {
        if (error.code === 48 || error.codeName === 'NamespaceExists') status[name] = true;
        else {
          status[name] = null;
          console.error(`Analytics collection creation failed (${name}):`, error);
        }
      }
    }
    return status;
  })();
  collectionInitialization.set(db, initialization);
  return initialization;
}

export async function getAnalyticsCollectionCounts(db) {
  const status = await ensureAnalyticsCollections(db);
  const counts = {};
  await Promise.all(DIAGNOSTIC_COLLECTIONS.map(async (name) => {
    counts[name] = status[name] === false ? 0 : await safeCount(db.collection(name), name);
  }));
  return counts;
}

async function countBySeverity(collection) {
  const counts = zeroSeverity();
  const rows = await aggregateRows(collection, [
    { $group: { _id: { $toLower: { $ifNull: ['$severity', ''] } }, count: { $sum: 1 } } },
  ], 'ADR severity');
  for (const row of rows) if (Object.hasOwn(counts, row._id)) counts[row._id] = row.count;
  return counts;
}

async function adherenceCounts(collection) {
  const counts = zeroAdherence();
  const rows = await aggregateRows(collection, [
    { $group: { _id: { $toLower: { $ifNull: ['$status', ''] } }, count: { $sum: 1 } } },
  ], 'medication adherence');
  for (const row of rows) if (Object.hasOwn(counts, row._id)) counts[row._id] = row.count;
  const total = counts.taken + counts.missed + counts.skipped;
  return { ...counts, adherence_rate: total ? Math.round((counts.taken / total) * 1000) / 10 : 0 };
}

export async function getDashboardAnalytics(db) {
  await ensureAnalyticsCollections(db);
  const audit = db.collection('audit_logs');
  const [total_users, total_medicines, total_adr_reports, total_reminders, total_schedules,
    total_searches, total_safety_checks, total_prescription_analyses, total_emergency_profiles, adherence] = await Promise.all([
    safeCount(db.collection('users'), 'users'),
    safeCount(db.collection('medications'), 'medications'),
    safeCount(db.collection('adverse_events'), 'adverse_events'),
    safeCount(db.collection('reminders'), 'reminders'),
    safeCount(db.collection('medication_schedules'), 'medication_schedules'),
    safeCount(audit, 'medicine searches', { action: /^MEDICINE_SEARCH$/i }),
    safeCount(audit, 'safety checks', { action: /^(SAFETY_SCORE|INTERACTION_CHECK|DOSAGE_ASSESSMENT|SYMPTOM_CHECK)$/i }),
    safeCount(audit, 'prescription analyses', { action: /^PRESCRIPTION_ANALYZE/i }),
    safeCount(db.collection('emergency_profiles'), 'emergency_profiles'),
    getAdherenceAnalytics(db),
  ]);
  const [scanCount, historyCount, recentSearchCount] = await Promise.all([
    safeCount(db.collection('medicine_scans'), 'medicine_scans'),
    safeCount(db.collection('scan_history'), 'scan_history'),
    safeCount(db.collection('recent_searches'), 'recent_searches'),
  ]);
  const totalScans = scanCount || historyCount;
  const searchesCount = total_searches || recentSearchCount;
  const count = totalScans + searchesCount + total_safety_checks;
  console.log('Documents found:', count);
  return {
    available: true,
    totalScans,
    topMedicines: [],
    topUsers: [],
    activeUsers: [],
    adr: [],
    adherence: [],
    total_users, total_medicines, total_adr_reports, total_reminders, total_schedules,
    total_searches: searchesCount, total_safety_checks, total_prescription_analyses, total_emergency_profiles,
    adherence_rate: adherence.adherence_rate,
  };
}

export function unavailableAnalytics(reason) {
  return {
    available: false,
    reason: reason || 'MongoDB analytics is unavailable.',
    totalScans: 0,
    topMedicines: [],
    topUsers: [],
    activeUsers: [],
    adr: [],
    adherence: [],
    total_users: 0,
    total_medicines: 0,
    total_adr_reports: 0,
    total_reminders: 0,
    total_schedules: 0,
    total_searches: 0,
    total_safety_checks: 0,
    total_prescription_analyses: 0,
    total_emergency_profiles: 0,
    adherence_rate: 0,
  };
}

export async function getActiveUsers(db) {
  await ensureAnalyticsCollections(db);
  let activity = await aggregateRows(db.collection('audit_logs'), [
    { $match: { user: { $nin: ['', 'anonymous', 'aggregate', null] }, action: { $not: /^analytics_/i } } },
    { $group: { _id: '$user', activity_count: { $sum: 1 } } },
    { $sort: { activity_count: -1, _id: 1 } },
    { $limit: 10 },
  ], 'active users');
  if (!activity.length) activity = await aggregateRows(db.collection('user_activity'), [
    { $group: { _id: { $ifNull: ['$email', { $ifNull: ['$user', '$userId'] }] }, activity_count: { $sum: 1 } } },
    { $match: { _id: { $nin: ['', null] } } },
    { $sort: { activity_count: -1, _id: 1 } },
    { $limit: 10 },
  ], 'active users fallback');
  const emails = activity.map((row) => row._id);
  let users = [];
  try { users = await db.collection('users').find({ email: { $in: emails } }, { projection: { email: 1, name: 1 } }).toArray(); }
  catch (error) { console.error('Analytics user lookup failed:', error); }
  const byEmail = new Map(users.map((user) => [user.email, user]));
  return activity.map(({ _id, activity_count }) => ({
    email: _id,
    name: byEmail.get(_id)?.name || _id,
    activity_count,
  }));
}

export async function getADRAnalytics(db) {
  await ensureAnalyticsCollections(db);
  const rows = await aggregateRows(db.collection('adverse_events'), [
    { $group: { _id: { $toLower: { $ifNull: ['$severity', ''] } }, count: { $sum: 1 } } },
  ], 'ADR severity');
  if (rows.length) {
    const counts = zeroSeverity();
    for (const row of rows) if (Object.hasOwn(counts, row._id)) counts[row._id] = row.count;
    return counts;
  }
  return countBySeverity(db.collection('analysis_logs'));
}

export async function getAdherenceAnalytics(db) {
  await ensureAnalyticsCollections(db);
  let result = await adherenceCounts(db.collection('medication_logs'));
  if (result.taken + result.missed + result.skipped === 0) {
    const fallback = await adherenceCounts(db.collection('analytics'));
    if (fallback.taken + fallback.missed + fallback.skipped > 0) result = fallback;
  }
  return result;
}

export async function getSearchAnalytics(db) {
  await ensureAnalyticsCollections(db);
  let rows = await aggregateRows(db.collection('audit_logs'), [
    { $match: { action: /^MEDICINE_SEARCH$/i, resource: { $type: 'string', $ne: '' } } },
    { $group: { _id: '$resource', count: { $sum: 1 } } },
    { $sort: { count: -1, _id: 1 } },
    { $limit: 10 },
  ], 'top medicine searches');
  if (!rows.length) rows = await aggregateRows(db.collection('recent_searches'), [
    { $group: { _id: { $ifNull: ['$medicine', { $ifNull: ['$searchTerm', '$query'] }] }, count: { $sum: 1 } } },
    { $match: { _id: { $type: 'string', $ne: '' } } },
    { $sort: { count: -1, _id: 1 } },
    { $limit: 10 },
  ], 'top medicine searches fallback');
  return rows.map(({ _id, count }) => ({ medicine: _id, count }));
}

export async function getChatAnalytics(db) {
  const defaults = { totalQuestions: 0, voiceSearches: 0, languages: [], sources: [], topMedicines: [], topSymptoms: [] };
  try {
    const [result] = await db.collection('chat_analytics').aggregate([{
      $facet: {
        totals: [{ $group: { _id: null, totalQuestions: { $sum: 1 }, voiceSearches: { $sum: { $cond: ['$voiceInput', 1, 0] } } } }],
        languages: [{ $group: { _id: '$language', count: { $sum: 1 } } }, { $sort: { count: -1 } }],
        sources: [{ $unwind: '$sourceNames' }, { $group: { _id: '$sourceNames', count: { $sum: 1 } } }, { $sort: { count: -1 } }],
        topMedicines: [{ $match: { medicine: { $type: 'string', $ne: '' } } }, { $group: { _id: '$medicine', count: { $sum: 1 } } }, { $sort: { count: -1 } }, { $limit: 5 }],
        topSymptoms: [{ $match: { symptom: { $type: 'string', $ne: '' } } }, { $group: { _id: '$symptom', count: { $sum: 1 } } }, { $sort: { count: -1 } }, { $limit: 5 }],
      },
    }]).toArray();
    return { ...defaults, ...result, ...(result?.totals?.[0] || {}), languages: (result?.languages || []).map(({ _id, count }) => ({ language: _id, count })),
      sources: (result?.sources || []).map(({ _id, count }) => ({ name: _id, count })),
      topMedicines: (result?.topMedicines || []).map(({ _id, count }) => ({ name: _id, count })),
      topSymptoms: (result?.topSymptoms || []).map(({ _id, count }) => ({ name: _id, count })) };
  } catch (error) {
    console.error('Chat analytics aggregation failed:', error);
    return defaults;
  }
}

export async function logAnalyticsEvent(db, action, user, resource = '') {
  try {
    await db.collection('audit_logs').insertOne({ action, user, resource, timestamp: new Date().toISOString() });
  } catch (error) {
    console.error('Analytics event logging failed:', error);
  }
}
