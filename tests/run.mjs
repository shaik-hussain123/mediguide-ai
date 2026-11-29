// Run: npm test  (pure-logic checks: dataset integrity, search, prescription parser, rich-text escaping)
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import * as db from '../js/data/medicineDB.js';
import { parsePrescription } from '../js/utils/rxParser.js';
import { verifyTotp, generateSecret } from '../js/utils/totp.js';
import { missingKeys } from '../js/i18n.js';
import { normaliseAbhaNumber, normaliseAbhaAddress } from '../js/utils/abha.js';
import { timesForFrequency, parseFrequency } from '../js/utils/rxParser.js';
import { canJoin } from '../js/components/appointments.js';
import { renderMedicine, renderDosageCharts } from '../js/components/medicineDetail.js';

const required = ['id', 'name', 'mfg', 'dose', 'mg', 'description', 'stores', 'category', 'ageGroup'];   // SRS §7.1
for (const m of db.getAll()) {
  for (const f of required) assert.ok(m[f] !== undefined && m[f] !== '', `${m.name} missing ${f}`);
  assert.ok(m.byAge.child && m.byAge.adult && m.byAge.senior, `${m.name} needs byAge`);
  for (const a of m.alternatives) assert.ok(a.pros.length && a.cons.length, `${m.name} alt ${a.name} needs pros and cons`);   // FR-4.2
}
assert.equal(new Set(db.getAll().map((m) => m.id)).size, db.getAll().length, 'unique ids');
assert.equal(db.search('PARA')[0].name, 'Dolo 650', 'case-insensitive partial (FR-1.6)');
assert.equal(db.search('fever')[0].name, 'Dolo 650', 'symptom search ranks name/symptom hits');
assert.equal(db.search('zzzz').length, 0, 'no results');
assert.ok(db.search('', { company: 'Cipla' }).every((m) => m.mfg === 'Cipla'), 'company filter (FR-6.2)');
const rows = parsePrescription('Dolo 650 mg twice daily for 5 days; Azithromycin 250mg once daily x3 days', db.getAll());
assert.equal(rows[0].frequency, 'Twice a day'); assert.equal(rows[0].duration, '5 days');
assert.equal(rows[1].strengthMatches, false, 'flags strength mismatch');
// RFC 6238 test vector: secret "12345678901234567890" (base32 GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ), T=59s -> 94287082 (last 6 = 287082)
assert.equal(await verifyTotp('GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ', '287082', 59000), true, 'TOTP');
// advanced features
assert.deepEqual(missingKeys(), [], 'every UI string has en/hi/ta/bn');
assert.match(generateSecret(), /^[A-Z2-7]{32}$/, '160-bit base32 secret');
assert.equal(normaliseAbhaNumber('12 3456 7890 1234'), '12-3456-7890-1234'); assert.throws(() => normaliseAbhaNumber('123'));
assert.equal(normaliseAbhaAddress(' Asha.K@ABDM '), 'asha.k@abdm'); assert.throws(() => normaliseAbhaAddress('asha@gmail.com'));
assert.deepEqual(timesForFrequency('Twice a day'), ['08:00', '20:00']); assert.deepEqual(timesForFrequency('Every 6 hours'), ['02:00', '08:00', '14:00', '20:00']);
assert.deepEqual(timesForFrequency('Only if needed'), [], 'as-needed has no schedule'); assert.equal(parseFrequency('1-0-1 after food'), 'Twice a day');
const start = new Date('2026-12-01T10:00:00+05:30').getTime();
assert.equal(canJoin('2026-12-01T10:00:00+05:30', start - 16 * 60e3), false, 'too early'); assert.equal(canJoin('2026-12-01T10:00:00+05:30', start - 10 * 60e3), true, '10 min before');
assert.equal(canJoin('2026-12-01T10:00:00+05:30', start + 100 * 60e3), false, 'too late');
// "Commonly used for" (admin-editable causes)
for (const m of db.getAll()) assert.ok(m.uses.length >= 2, `${m.name} needs a uses list`);
assert.equal(db.search('urinary')[0]?.name, 'Novamox 500', 'uses are searchable');
assert.equal(db.getById(2).rx, true, 'Schedule H ibuprofen is marked prescription');
assert.equal(db.getById(5).rx, true, 'Schedule H cetirizine is marked prescription');
assert.equal(db.getById(2).tier, 'prescription');
assert.equal(db.getById(5).tier, 'prescription');
const metforminDetails = renderMedicine(db.getById(8));
assert.match(metforminDetails, /Schedule G entry — metformin/, 'distinguishes Schedule G from Schedule H');
assert.match(metforminDetails, /medical-supervision caution on the label/, 'shows the Schedule G label requirement');
assert.doesNotMatch(metforminDetails, /Schedule H · Rx/, 'does not apply the Schedule H sale label to Schedule G');
const ibuprofenDetails = renderMedicine(db.getById(2));
assert.match(ibuprofenDetails, /Schedule H entry — ibuprofen/, 'shows supported Indian schedule entry');
assert.match(ibuprofenDetails, /Schedule H · Rx/, 'reserves legal Rx label for Schedule H');
assert.match(ibuprofenDetails, /Official CDSCO Drugs and Cosmetics Rules/, 'links the official rules source');
const paracetamolDetails = renderMedicine(db.getById(1));
assert.match(paracetamolDetails, /Schedule K entry — paracetamol tablets/, 'shows the limited Schedule K entry');
assert.match(paracetamolDetails, /Check pack label/, 'does not treat a Schedule K entry as automatic OTC status');
assert.doesNotMatch(paracetamolDetails, /CDSCO Approved|>OTC</, 'does not claim approval or blanket OTC status');
assert.match(paracetamolDetails, /Times shown are examples only, not a fixed schedule/, 'labels PRN timeline slots as examples');
assert.match(paracetamolDetails, /fa-clock slot-mark/, 'uses clock markers for as-needed dose times');
assert.doesNotMatch(paracetamolDetails, /fa-check slot-mark/, 'does not imply scheduled doses for PRN medicine');
const scheduledDetails = renderMedicine(db.getById(8));
assert.match(scheduledDetails, /fa-check slot-mark/, 'keeps check markers for scheduled medicine');
const unverifiedDetails = renderMedicine({ ...db.getById(1), indianRegulatory: null });
assert.match(unverifiedDetails, /Schedule status not verified/, 'unknown products get an explicit status warning');
assert.match(unverifiedDetails, /missing data does not mean a medicine is over the counter/);
const dosageChart = renderDosageCharts(db.getById(1));
assert.match(dosageChart, /Product strength:<\/strong> 650 mg per tablet/, 'shows known product strength without presenting it as a safe range');
assert.match(dosageChart, /No verified adult dosage range is available/, 'missing dosage range is explicit');
assert.match(dosageChart, /No sourced pediatric range is available/, 'missing pediatric range has an explicit explanation');
assert.match(dosageChart, /No matching dose-and-frequency assessment is available/, 'missing exposure estimate has an explicit explanation');
assert.match(dosageChart, /Product strength is the amount in one tablet/, 'explains product strength versus dose');
assert.doesNotMatch(dosageChart, /Evidence Source|Not provided|Not assessed|Not assigned|No linked dosage source/, 'hides empty evidence attribution');
assert.doesNotMatch(dosageChart, /Min: 0 mg|Max: 0 mg|0%|Tier 0/, 'does not render zero placeholders as medical data');
const sourcedDosageChart = renderDosageCharts({
  ...db.getById(1), safe_min: 500, safe_max: 4000, pediatric_max: 200, sourceName: 'Product label',
  sourceUrl: 'https://example.com/label', confidenceScore: 80, evidenceTier: 2,
});
assert.match(sourcedDosageChart, /Min: 500 mg/, 'renders a range only when source metadata is present');
assert.match(sourcedDosageChart, /Max: 200 mg/, 'renders a sourced pediatric range');
assert.doesNotMatch(sourcedDosageChart, /No sourced pediatric range is available/, 'does not show unavailable status when pediatric range exists');
assert.match(sourcedDosageChart, /href="https:\/\/example\.com\/label"/, 'links the dosage evidence source');
const estimatedDosageChart = renderDosageCharts(db.getById(1), {
  medication: 'Dolo 650', dailyExposure: 1300, riskLevel: 'LOW',
});
assert.match(estimatedDosageChart, /1,300 mg\/day/, 'reads the server daily-exposure response');
const footer = readFileSync(new URL('../index.html', import.meta.url), 'utf8');
assert.match(footer, /Check the product\./, 'footer explains how to verify product details');
assert.match(footer, /Images are sent to the configured local AI only after you choose Analyze/, 'footer explains when local image analysis runs');
assert.match(estimatedDosageChart, /No rule triggered/, 'does not label a rule result as safe');
const unrelatedAssessmentChart = renderDosageCharts(db.getById(1), {
  medication: 'Crocin 500', dailyExposure: 1300, riskLevel: 'LOW',
});
assert.match(unrelatedAssessmentChart, /No matching dose-and-frequency assessment/, 'explains why another medicine estimate is hidden');
assert.doesNotMatch(unrelatedAssessmentChart, /1,300 mg\/day/, 'does not attach another medicine assessment to this chart');
console.log(`OK: ${db.getAll().length} medicines, all checks passed`);
