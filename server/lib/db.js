/** SQLite access via node:sqlite (built in to Node 22). Thin helpers keep SQL portable to PostgreSQL. */
import { DatabaseSync } from 'node:sqlite';
import fs from 'node:fs';
import path from 'node:path';
import { config, ROOT } from './config.js';
import { uuid } from './security.js';

let db;
export function openDb(file = config.dbFile) {
  db = new DatabaseSync(file);
  db.exec('PRAGMA journal_mode = WAL; PRAGMA foreign_keys = ON;');
  db.exec(fs.readFileSync(path.join(ROOT, 'server', 'schema.sql'), 'utf8'));
  const doctorColumns = db.prepare('PRAGMA table_info(doctors)').all();
  if (!doctorColumns.some((column) => column.name === 'user_id')) {
    db.exec('ALTER TABLE doctors ADD COLUMN user_id TEXT REFERENCES users(id)');
  }
  const userColumns = db.prepare('PRAGMA table_info(users)').all();
  if (!userColumns.some((column) => column.name === 'photo')) db.exec("ALTER TABLE users ADD COLUMN photo TEXT NOT NULL DEFAULT ''");
  if (!doctorColumns.some((column) => column.name === 'photo')) db.exec("ALTER TABLE doctors ADD COLUMN photo TEXT NOT NULL DEFAULT ''");
  if (!doctorColumns.some((column) => column.name === 'experience_years')) db.exec('ALTER TABLE doctors ADD COLUMN experience_years INTEGER NOT NULL DEFAULT 0');
  if (!doctorColumns.some((column) => column.name === 'consultation_fee')) db.exec('ALTER TABLE doctors ADD COLUMN consultation_fee INTEGER NOT NULL DEFAULT 0');
  if (!doctorColumns.some((column) => column.name === 'city')) db.exec("ALTER TABLE doctors ADD COLUMN city TEXT NOT NULL DEFAULT ''");
  db.exec('CREATE UNIQUE INDEX IF NOT EXISTS ux_doctor_user ON doctors(user_id) WHERE user_id IS NOT NULL');
  seedDoctors();
  seedDemoData();
  return db;
}
export const get = (sql, ...p) => db.prepare(sql).get(...p) ?? null;
export const all = (sql, ...p) => db.prepare(sql).all(...p);
export const run = (sql, ...p) => db.prepare(sql).run(...p);
export function transaction(fn) {
  db.exec('BEGIN IMMEDIATE');
  try {
    const result = fn();
    db.exec('COMMIT');
    return result;
  } catch (error) {
    db.exec('ROLLBACK');
    throw error;
  }
}
export const now = () => new Date().toISOString();

export function audit(userId, event, detail = '') {
  run('INSERT INTO audit (at, user_id, event, detail) VALUES (?,?,?,?)', now(), userId || null, event, String(detail).slice(0, 200));
}
export const getSetting = (k) => get('SELECT value FROM settings WHERE key = ?', k)?.value ?? null;
export const setSetting = (k, v) => run('INSERT INTO settings (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value', k, v);
export const delSetting = (k) => run('DELETE FROM settings WHERE key = ?', k);

/** Fictional directory profiles with generated portraits, clearly identified in the care-page note. */
function seedDoctors() {
  if (['production', 'test'].includes(process.env.NODE_ENV)) return;
  if (get("SELECT COUNT(*) AS n FROM doctors WHERE name NOT LIKE '% (sample)'").n) return;
  const doctors = [
    ['Dr. Asha Rao', 'General Physician', ['English', 'Hindi', 'Kannada'], ['video', 'clinic'], 'General health consultations and medicine reviews.', 'doctor-sprite:asha', 12, 450, 'Bengaluru'],
    ['Dr. Vikram Nair', 'Cardiologist', ['English', 'Hindi', 'Malayalam', 'Kannada'], ['video', 'clinic'], 'Heart health, blood pressure and cholesterol care.', 'doctor-sprite:vikram', 15, 750, 'Bengaluru'],
    ['Dr. Meera Iyer', 'Pediatrician', ['English', 'Tamil', 'Kannada'], ['video', 'clinic'], 'Child health, prevention and family guidance.', 'doctor-sprite:meera', 10, 500, 'Mysuru'],
    ['Dr. Arjun Kulkarni', 'Diabetologist', ['English', 'Hindi', 'Kannada', 'Marathi'], ['video'], 'Diabetes care, lifestyle support and medicine reviews.', 'doctor-sprite:arjun', 11, 600, 'Bengaluru'],
  ];
  for (const [name, speciality, languages, modes, bio, photo, experience, fee, city] of doctors) {
    run('INSERT INTO doctors (id, name, speciality, languages, modes, bio, photo, experience_years, consultation_fee, city) VALUES (?,?,?,?,?,?,?,?,?,?)',
      uuid(), name, speciality, JSON.stringify(languages), JSON.stringify(modes), bio, photo, experience, fee, city);
  }
}

function seedDemoData() {
  if (['production', 'test'].includes(process.env.NODE_ENV)) return;
  const patients = [
    ['Priya Sharma', 'priya.sharma@example.com', 'patient-sprite:priya'],
    ['Rahul Menon', 'rahul.menon@example.com', 'patient-sprite:rahul'],
    ['Ananya Desai', 'ananya.desai@example.com', 'patient-sprite:ananya'],
  ].map(([name, email, photo]) => {
    let patient = get('SELECT id FROM users WHERE email=?', email);
    if (!patient) {
      const id = uuid();
      run('INSERT INTO users (id,email,name,role,created_at,photo) VALUES (?,?,?,?,?,?)', id, email, name, 'user', now(), photo);
      patient = { id };
    } else run("UPDATE users SET photo=? WHERE id=? AND COALESCE(photo,'')=''", photo, patient.id);
    return patient.id;
  });
  if (get("SELECT value FROM settings WHERE key='demo_data_v1'")) return;
  const doctors = ['Dr. Asha Rao', 'Dr. Vikram Nair', 'Dr. Meera Iyer', 'Dr. Arjun Kulkarni']
    .map((name) => get('SELECT id FROM doctors WHERE name=?', name)?.id).filter(Boolean);

  const dateAtOffset = (offset) => {
    const date = new Date();
    date.setUTCDate(date.getUTCDate() + offset);
    while (date.getUTCDay() === 0) date.setUTCDate(date.getUTCDate() + 1);
    return `${date.toISOString().slice(0, 10)}T10:00:00+05:30`;
  };
  const appointments = [
    [patients[0], doctors[0], 2, 'video', 'General health consultation'],
    [patients[1], doctors[1], 3, 'clinic', 'Blood pressure follow-up'],
    [patients[2], doctors[2], 5, 'video', 'Child wellness consultation'],
  ];
  for (const [userId, doctorId, daysAhead, mode, reason] of appointments) {
    if (!userId || !doctorId) continue;
    const start = dateAtOffset(daysAhead);
    if (!get('SELECT id FROM appointments WHERE user_id=? AND doctor_id=? AND start_at=?', userId, doctorId, start)) {
      run('INSERT INTO appointments (id,user_id,doctor_id,start_at,mode,reason,status,room,created_at) VALUES (?,?,?,?,?,?,?,?,?)',
        uuid(), userId, doctorId, start, mode, reason, 'booked', mode === 'video' ? `https://meet.jit.si/MediGuide-${uuid()}` : null, now());
    }
  }

  const scheduleIds = [];
  for (const [index, userId] of patients.entries()) {
    const medicine = ['Paracetamol', 'Metformin', 'Vitamin D'][index];
    const scheduleId = uuid();
    run('INSERT INTO medication_schedules (id,user_id,med_id,med_name,dosage,times,days,start_date,end_date,notes,active,created_at) VALUES (?,?,?,?,?,?,?,?,?,?,?,?)',
      scheduleId, userId, index + 1, medicine, index === 1 ? '500 mg' : '1 tablet', JSON.stringify(['08:00', '20:00']), JSON.stringify(['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun']), new Date().toISOString().slice(0, 10), null, 'Demo record — follow your own clinician’s instructions.', 1, now());
    scheduleIds.push({ scheduleId, userId, medicine });
    run('INSERT INTO reminders (id,user_id,medicine,dose,times,start_date,days,notes,active,created_at) VALUES (?,?,?,?,?,?,?,?,?,?)',
      uuid(), userId, medicine, index === 1 ? '500 mg' : '1 tablet', JSON.stringify(['08:00', '20:00']), new Date().toISOString().slice(0, 10), 14, 'Illustrative reminder data.', 1, now());
  }
  for (const { scheduleId, userId, medicine } of scheduleIds) {
    for (const status of ['taken', 'taken', 'skipped']) {
      run('INSERT INTO medication_logs (id,user_id,schedule_id,scheduled_time,status,notes,logged_at) VALUES (?,?,?,?,?,?,?)',
        uuid(), userId, scheduleId, now(), status, '', now());
    }
    run('INSERT INTO adverse_events (id,user_id,medication,reaction,severity,start_date,end_date,description,outcome,notes,status,created_at,updated_at) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?)',
      uuid(), userId, medicine, 'Mild nausea', 'Mild', new Date().toISOString().slice(0, 10), null, 'Synthetic demonstration record.', '', '', 'open', now(), now());
  }
  run('INSERT INTO settings (key,value) VALUES (?,?)', 'demo_data_v1', 'seeded');
}

