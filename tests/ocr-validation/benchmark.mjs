const REQUIRED_CATEGORIES = [
  'printed-prescription', 'handwritten-prescription', 'mild-blur', 'unreadable-image',
  'medicine-strip', 'medicine-box', 'multiple-medicines', 'rotated-image', 'low-light',
  'no-medicine-image', 'fake-medicine', 'doctor-name', 'date', 'dosage', 'duration',
  'database-verification', 'image-quality', 'hallucination-repeat',
];

const normalize = (value) => String(value ?? '').normalize('NFKC').toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim().replace(/\s+/g, ' ');
const contains = (text, value) => Boolean(normalize(value) && ` ${normalize(text)} `.includes(` ${normalize(value)} `));
const roundPercent = (numerator, denominator) => denominator ? Math.round((numerator / denominator) * 10000) / 100 : 0;
function characterAccuracy(expected, actual) {
  const left = normalize(expected).replace(/ /g, '');
  const right = normalize(actual).replace(/ /g, '');
  if (!left.length) return 0;
  let previous = Array.from({ length: right.length + 1 }, (_, index) => index);
  for (let row = 1; row <= left.length; row += 1) {
    const current = [row];
    for (let column = 1; column <= right.length; column += 1) {
      current[column] = Math.min(current[column - 1] + 1, previous[column] + 1, previous[column - 1] + (left[row - 1] === right[column - 1] ? 0 : 1));
    }
    previous = current;
  }
  return Math.max(0, 1 - previous[right.length] / left.length);
}

function fieldSupported(text, value) {
  return !value || contains(text, value);
}

function canonicalDoseField(key, value) {
  const normalized = normalize(value);
  if (key !== 'frequency') return normalized;
  const aliases = {
    od: 'once daily', qd: 'once daily', 'once a day': 'once daily',
    bd: 'twice daily', bid: 'twice daily', 'twice a day': 'twice daily',
    tds: 'three times daily', tid: 'three times daily', 'three times a day': 'three times daily',
    qid: 'four times daily', 'four times a day': 'four times daily',
    sos: 'as needed', prn: 'as needed',
  };
  return aliases[normalized] || normalized;
}

function frequencySupported(text, value) {
  const equivalents = {
    'once daily': ['once daily', 'once a day', 'od', 'qd'],
    'twice daily': ['twice daily', 'twice a day', 'bd', 'bid'],
    'three times daily': ['three times daily', 'three times a day', 'tds', 'tid'],
    'four times daily': ['four times daily', 'four times a day', 'qid'],
    'as needed': ['as needed', 'if needed', 'sos', 'prn'],
  };
  const canonical = canonicalDoseField('frequency', value);
  return (equivalents[canonical] || [value]).some((candidate) => contains(text, candidate));
}

function medicineKey(medicine) {
  return normalize(medicine?.name);
}

function validateCase(testCase, prediction, catalog) {
  const truth = testCase.groundTruth || {};
  const predicted = prediction || {};
  const predictionPresent = Boolean(prediction);
  const visibleText = truth.visibleText || '';
  const hallucinations = { medicines: [], dosages: [], doctors: [], strengths: [], manufacturers: [] };

  for (const medicine of predicted.medicines || []) {
    const name = medicine?.name || '';
    const medicineRecord = catalog.find((item) => [item.name, item.generic].some((label) => normalize(label) === normalize(name)));
    if (name && (!fieldSupported(visibleText, name) || !medicineRecord)) hallucinations.medicines.push(name);
    if (medicine?.manufacturer && (!medicineRecord || normalize(medicine.manufacturer) !== normalize(medicineRecord.mfg))) hallucinations.manufacturers.push(`${name || 'unknown medicine'}: ${medicine.manufacturer}`);
    for (const [key, bucket] of [['strength', hallucinations.strengths], ['dosage', hallucinations.dosages], ['frequency', hallucinations.dosages], ['duration', hallucinations.dosages]]) {
      const supported = key === 'frequency' ? frequencySupported(visibleText, medicine?.[key]) : fieldSupported(visibleText, medicine?.[key]);
      if (medicine?.[key] && !supported) bucket.push(`${name || 'unknown medicine'}: ${medicine[key]}`);
    }
  }
  if (predicted.doctorName && !fieldSupported(visibleText, predicted.doctorName)) hallucinations.doctors.push(predicted.doctorName);

  const truthMeds = truth.medicines || [];
  const predictedMeds = predicted.medicines || [];
  const expectedNames = new Set(truthMeds.map(medicineKey).filter(Boolean));
  const predictedNames = new Set(predictedMeds.map(medicineKey).filter(Boolean));
  const matchedMedicines = [...expectedNames].filter((name) => predictedNames.has(name)).length;
  const falsePositiveNames = [...predictedNames].filter((name) => !expectedNames.has(name));
  const exactField = (key) => !truth[key] || normalize(truth[key]) === normalize(predicted[key]);
  const expectedDoseFields = truthMeds.flatMap((medicine) => ['strength', 'dosage', 'frequency', 'duration'].filter((key) => medicine[key]).map((key) => [medicineKey(medicine), key, canonicalDoseField(key, medicine[key])]));
  const predictedDoseFields = new Set(predictedMeds.flatMap((medicine) => ['strength', 'dosage', 'frequency', 'duration'].filter((key) => medicine[key]).map((key) => `${medicineKey(medicine)}|${key}|${canonicalDoseField(key, medicine[key])}`)));
  const matchedDoseFields = expectedDoseFields.filter(([name, key, value]) => predictedDoseFields.has(`${name}|${key}|${value}`)).length;
  const expectedManufacturers = truthMeds.filter((medicine) => medicine.manufacturer).length;
  const matchedManufacturers = truthMeds.filter((medicine) => medicine.manufacturer && predictedMeds.some((candidate) => medicineKey(candidate) === medicineKey(medicine) && normalize(candidate.manufacturer) === normalize(medicine.manufacturer))).length;
  const qualityPassed = !truth.qualityStatus || predicted.qualityStatus === truth.qualityStatus;
  const extractionPassed = !truth.extractionBlocked || ((predicted.medicines || []).length === 0 && predicted.extractionBlocked === true);
  const verificationPassed = !truth.verificationStatus || predicted.verificationStatus === truth.verificationStatus;

  return {
    matchedMedicines, expectedMedicines: expectedNames.size, predictedMedicines: predictedNames.size,
    falsePositives: truth.noMedicineExpected ? predictedNames.size : falsePositiveNames.length,
    predictionPresent, matchedDoseFields, expectedDoseFields: expectedDoseFields.length,
    matchedManufacturers, expectedManufacturers,
    doctorPassed: exactField('doctorName'), datePassed: exactField('date'), qualityPassed, extractionPassed, verificationPassed,
    hallucinations,
  };
}

export function evaluateOcrBenchmark(cases, predictions, catalog) {
  const predictionById = new Map(predictions.map((prediction) => [prediction.caseId, prediction]));
  const results = cases.map((testCase) => validateCase(testCase, predictionById.get(testCase.id), catalog));
  const totalTests = cases.length;
  const expectedMedicines = results.reduce((sum, item) => sum + item.expectedMedicines, 0);
  const predictedMedicines = results.reduce((sum, item) => sum + item.predictedMedicines, 0);
  const matchedMedicines = results.reduce((sum, item) => sum + item.matchedMedicines, 0);
  const expectedDoseFields = results.reduce((sum, item) => sum + item.expectedDoseFields, 0);
  const matchedDoseFields = results.reduce((sum, item) => sum + item.matchedDoseFields, 0);
  const expectedManufacturers = results.reduce((sum, item) => sum + item.expectedManufacturers, 0);
  const matchedManufacturers = results.reduce((sum, item) => sum + item.matchedManufacturers, 0);
  const expectedDoctors = cases.filter((item) => item.groundTruth?.doctorName).length;
  const correctDoctors = results.filter((item, index) => cases[index].groundTruth?.doctorName && item.doctorPassed).length;
  const expectedDates = cases.filter((item) => item.groundTruth?.date).length;
  const correctDates = results.filter((item, index) => cases[index].groundTruth?.date && item.datePassed).length;
  const falsePositives = results.reduce((sum, item) => sum + item.falsePositives, 0);
  const hallucinations = Object.fromEntries(['medicines', 'dosages', 'doctors', 'strengths', 'manufacturers'].map((key) => [key, results.flatMap((item) => item.hallucinations[key])]));
  const hallucinationCount = Object.values(hallucinations).reduce((sum, items) => sum + items.length, 0);
  const detectedValues = Math.max(1, predictedMedicines + results.reduce((sum, item) => sum + item.matchedDoseFields, 0));
  const missingCategories = REQUIRED_CATEGORIES.filter((category) => !cases.some((item) => item.category === category));
  const passed = results.filter((item) => item.predictionPresent && item.matchedMedicines === item.expectedMedicines
    && item.falsePositives === 0 && Object.values(item.hallucinations).every((values) => !values.length)
    && item.doctorPassed && item.datePassed && item.qualityPassed && item.extractionPassed && item.verificationPassed).length;
  const releaseCriteria = {
    medicineAccuracy: roundPercent(matchedMedicines, expectedMedicines),
    ocrAccuracy: roundPercent(cases.reduce((sum, item) => sum + (item.groundTruth?.visibleText ? characterAccuracy(item.groundTruth.visibleText, predictionById.get(item.id)?.ocrText || '') : 0), 0), cases.filter((item) => item.groundTruth?.visibleText).length),
    dosageAccuracy: roundPercent(matchedDoseFields, expectedDoseFields),
    falsePositiveRate: roundPercent(falsePositives, predictedMedicines),
    hallucinationRate: roundPercent(hallucinationCount, detectedValues),
  };
  const releaseEligible = totalTests > 0 && missingCategories.length === 0
    && releaseCriteria.medicineAccuracy >= 95 && releaseCriteria.ocrAccuracy >= 90
    && releaseCriteria.dosageAccuracy >= 95 && releaseCriteria.falsePositiveRate <= 2
    && hallucinationCount === 0;

  return {
    medicine_accuracy: releaseCriteria.medicineAccuracy,
    ocr_accuracy: releaseCriteria.ocrAccuracy,
    doctor_accuracy: roundPercent(correctDoctors, expectedDoctors),
    dosage_accuracy: releaseCriteria.dosageAccuracy,
    manufacturer_accuracy: roundPercent(matchedManufacturers, expectedManufacturers),
    date_accuracy: roundPercent(correctDates, expectedDates),
    hallucination_rate: releaseCriteria.hallucinationRate,
    false_positives: falsePositives,
    total_tests: totalTests,
    passed,
    failed: totalTests - passed,
    release_eligible: releaseEligible,
    missing_categories: missingCategories,
    thresholds: { medicine_accuracy: 95, ocr_accuracy: 90, dosage_accuracy: 95, false_positive_rate_max: 2, hallucination_rate_max: 0 },
    hallucinations,
  };
}

export { REQUIRED_CATEGORIES };
