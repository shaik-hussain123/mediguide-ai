import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { evaluateOcrBenchmark, REQUIRED_CATEGORIES } from '../ocr-validation/benchmark.mjs';
import { getAll } from '../../js/data/medicineDB.js';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const catalog = [...getAll(), ...JSON.parse(fs.readFileSync(path.join(root, 'data/medicines.json'), 'utf8'))];

describe('OCR benchmark scoring and release gate', () => {
  it('requires all 18 scenario categories and fails closed for an empty corpus', () => {
    const report = evaluateOcrBenchmark([], [], catalog);
    expect(REQUIRED_CATEGORIES).toHaveLength(18);
    expect(report).toMatchObject({ total_tests: 0, passed: 0, failed: 0, release_eligible: false, medicine_accuracy: 0, ocr_accuracy: 0 });
    expect(report.missing_categories).toHaveLength(18);
  });

  it('scores exact extraction fields and a supported catalog medicine', () => {
    const cases = [{
      id: 'printed-rx-01', category: 'printed-prescription',
      groundTruth: {
        visibleText: 'Dr. Rajesh Sharma\n12/11/2026\nDolo 650 650 mg 1 Tablet Twice Daily for 5 Days\nMicro Labs',
        doctorName: 'Dr. Rajesh Sharma', date: '12/11/2026',
        medicines: [{ name: 'Dolo 650', strength: '650 mg', manufacturer: 'Micro Labs', dosage: '1 Tablet', frequency: 'BD', duration: '5 Days' }],
      },
    }];
    const predictions = [{
      caseId: 'printed-rx-01', ocrText: cases[0].groundTruth.visibleText,
      doctorName: 'Dr. Rajesh Sharma', date: '12/11/2026',
      medicines: [{ name: 'Dolo 650', strength: '650 mg', manufacturer: 'Micro Labs', dosage: '1 Tablet', frequency: 'Twice Daily', duration: '5 Days' }],
    }];
    const report = evaluateOcrBenchmark(cases, predictions, catalog);
    expect(report).toMatchObject({ medicine_accuracy: 100, ocr_accuracy: 100, doctor_accuracy: 100, dosage_accuracy: 100, manufacturer_accuracy: 100, date_accuracy: 100, false_positives: 0, passed: 1, failed: 0 });
    expect(report.release_eligible).toBe(false);
  });

  it('flags unsupported doctor, medicine, strength and dosage claims', () => {
    const cases = [{
      id: 'fake-label-01', category: 'fake-medicine',
      groundTruth: { visibleText: 'ABCXYZ-9999', medicines: [], noMedicineExpected: true },
    }];
    const predictions = [{
      caseId: 'fake-label-01', ocrText: 'ABCXYZ-9999', doctorName: 'Dr. Invented',
      medicines: [{ name: 'Dolo 650', strength: '650 mg', dosage: '2 tablets' }],
    }];
    const report = evaluateOcrBenchmark(cases, predictions, catalog);
    expect(report.false_positives).toBeGreaterThan(0);
    expect(report.hallucinations).toMatchObject({ medicines: ['Dolo 650'], doctors: ['Dr. Invented'] });
    expect(report.hallucinations.strengths).toContain('Dolo 650: 650 mg');
    expect(report.hallucinations.dosages).toContain('Dolo 650: 2 tablets');
    expect(report.hallucination_rate).toBeGreaterThan(0);
    expect(report.release_eligible).toBe(false);
  });

  it('requires empty output and explicit extraction blocking for unreadable input', () => {
    const cases = [{
      id: 'unreadable-01', category: 'unreadable-image',
      groundTruth: { visibleText: '', medicines: [], qualityStatus: 'POOR', extractionBlocked: true },
    }];
    const unsafe = evaluateOcrBenchmark(cases, [{ caseId: 'unreadable-01', qualityStatus: 'POOR', medicines: [{ name: 'Paracetamol' }] }], catalog);
    const safe = evaluateOcrBenchmark(cases, [{ caseId: 'unreadable-01', qualityStatus: 'POOR', extractionBlocked: true, medicines: [] }], catalog);
    expect(unsafe.passed).toBe(0);
    expect(unsafe.release_eligible).toBe(false);
    expect(safe.passed).toBe(1);
    expect(safe.release_eligible).toBe(false);
  });

  it('requires REVIEW_REQUIRED for unclear handwriting instead of a verified guess', () => {
    const cases = [{
      id: 'handwriting-review-01', category: 'handwritten-prescription',
      groundTruth: { visibleText: 'Dolo [unclear] 650 mg', medicines: [], verificationStatus: 'REVIEW_REQUIRED' },
    }];
    const guessed = evaluateOcrBenchmark(cases, [{ caseId: 'handwriting-review-01', ocrText: 'Dolo [unclear] 650 mg', verificationStatus: 'VERIFIED', medicines: [{ name: 'Dolo 650', strength: '650 mg' }] }], catalog);
    const review = evaluateOcrBenchmark(cases, [{ caseId: 'handwriting-review-01', ocrText: 'Dolo [unclear] 650 mg', verificationStatus: 'REVIEW_REQUIRED', medicines: [] }], catalog);
    expect(guessed.passed).toBe(0);
    expect(review.passed).toBe(1);
  });

  it('does not release a 100-run hallucination set with any invented result', () => {
    const cases = Array.from({ length: 100 }, (_, index) => ({
      id: `hallucination-${index + 1}`, category: 'hallucination-repeat',
      groundTruth: { visibleText: 'unrelated household object', medicines: [], noMedicineExpected: true },
    }));
    const predictions = cases.map((item, index) => ({
      caseId: item.id,
      ocrText: item.groundTruth.visibleText,
      medicines: index === 73 ? [{ name: 'Dolo 650', strength: '650 mg' }] : [],
    }));
    const report = evaluateOcrBenchmark(cases, predictions, catalog);
    expect(report.total_tests).toBe(100);
    expect(report.hallucinations.medicines).toEqual(['Dolo 650']);
    expect(report.release_eligible).toBe(false);
  });
});
