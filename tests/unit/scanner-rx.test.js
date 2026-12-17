import { describe, expect, it } from 'vitest';
import {
  renderImagePrescriptionResult,
  hasPrescriptionMarkers,
  rowsFromAiJson,
  shouldShowPrescriptionResult,
  verifyMedicineImageResult,
  verifyPrescriptionRows,
} from '../../js/components/scanner.js';

const makeRows = (medicines, confidence = 82) => rowsFromAiJson({
  documentType: 'prescription', confidence,
  medicines: medicines.map((medicine) => ({ confidence, ...medicine })),
});

describe('prescription image response parsing', () => {
  it('accepts a structured route response and carries confidence', () => {
    const rows = rowsFromAiJson({ medicines: [{ name: 'Brufen 400', strength: '400 mg' }] });
    expect(rows).toHaveLength(1);
    expect(rows[0].raw).toContain('Brufen 400');
  });
  it('recovers fenced JSON with a preamble', () => {
    expect(rowsFromAiJson('Prescription read:\n```json\n{"medicines":[{"name":"Rifampin","strength":"150 mg"}]}\n```')[0].aiName).toBe('Rifampin');
  });
  it('ignores blank/unreadable entries and package documents', () => {
    expect(rowsFromAiJson({ medicines: [{ name: '', strength: '', frequency: '' }] })).toBeNull();
    expect(rowsFromAiJson({ documentType: 'medicine_package', medicines: [{ name: 'Dolo 650' }] })).toBeNull();
  });
  it('recognizes prescription markers and retains OCR fallback for uncertain documents', () => {
    expect(hasPrescriptionMarkers('DD 1289 · DOD PRESCRIPTION · Rx No. 102')).toBe(true);
    expect(hasPrescriptionMarkers('Paracetamol tablets · store below 25 C')).toBe(false);
    expect(shouldShowPrescriptionResult('other', null, 'Amphogel 120 ml', 22)).toBe(true);
    expect(shouldShowPrescriptionResult('other', null, 'Amphogel 120 ml', null)).toBe(true);
    expect(shouldShowPrescriptionResult('medicine_package', null, 'Paracetamol 650 mg', 20)).toBe(false);
  });
});

describe('prescription evidence and safety verification', () => {
  it('VERIFIED requires exact OCR name, complete database record, and matching OCR/database strength', () => {
    const [r] = verifyPrescriptionRows(makeRows([{ name: 'Dolo 650', strength: '650 mg', frequency: 'twice daily' }], 96), 'Dolo 650 mg twice daily');
    expect(r).toMatchObject({ verificationStatus: 'VERIFIED', confidenceScore: 95, ocrNameConfirmed: true, databaseMatch: true, strengthMatch: true, directionsMatch: true, ocrConfidenceScore: 95 });
  });
  it('LIKELY allows a confirmed name/catalog match when the OCR strength is absent, capped at 75%', () => {
    const [r] = verifyPrescriptionRows(makeRows([{ name: 'Dolo 650', strength: '650 mg' }]), 'Dolo tablet');
    expect(r).toMatchObject({ verificationStatus: 'LIKELY', confidenceScore: 75, ocrNameConfirmed: true, databaseMatch: true, strengthMatch: false });
    expect(r.warnings).toContain('Strength could not be verified from the image.');
  });
  it('does not identify a medicine as VERIFIED when directions are absent', () => {
    const [r] = verifyPrescriptionRows(makeRows([{ name: 'Brufen 400', strength: '400 mg' }]), 'Brufen 400 mg');
    expect(r).toMatchObject({ verificationStatus: 'LIKELY', confidenceScore: 75, directionsMatch: false, directionsUnverified: true });
    expect(r.warnings).toContain('Directions could not be verified from the image.');
  });
  it('requires at least 90% AI reading confidence before prescription verification', () => {
    const [r] = verifyPrescriptionRows(makeRows([{ name: 'Dolo 650', strength: '650 mg', frequency: 'twice daily' }], 89), 'Dolo 650 mg twice daily');
    expect(r).toMatchObject({ verificationStatus: 'LIKELY', confidenceScore: 75, ocrNameConfirmed: true, strengthMatch: true, directionsMatch: true });
    expect(r.warnings).toContain('AI reading confidence is below 90%; the medicine cannot be marked verified.');
  });
  it('caps an AI guess with no OCR/database confirmation at 25% and labels it UNVERIFIED', () => {
    const [r] = verifyPrescriptionRows(makeRows([{ name: 'Rifampin', strength: '150 mg', confidence: 100 }], 100), 'Patient details only');
    expect(r).toMatchObject({ verificationStatus: 'UNVERIFIED', databaseMatch: false, ocrNameConfirmed: false, confidenceScore: 25 });
  });
  it('keeps exact OCR text without a catalog entry UNVERIFIED and caps it at 75%', () => {
    const [r] = verifyPrescriptionRows(makeRows([{ name: 'Imaginarycin 944', strength: '944 mg', confidence: 100 }], 100), 'Imaginarycin 944 944 mg');
    expect(r).toMatchObject({ verificationStatus: 'UNVERIFIED', ocrNameConfirmed: true, databaseMatch: false, confidenceScore: 25, ocrConfidenceScore: 95 });
  });
  it('handles OCR name mismatch as an unverified suggestion, not a detected medicine', () => {
    const [r] = verifyPrescriptionRows(makeRows([{ name: 'Brufen 400', strength: '400 mg' }]), 'Dolo 650 mg');
    expect(r).toMatchObject({ verificationStatus: 'UNVERIFIED', confidenceScore: 25, ocrNameConfirmed: false });
  });
  it('handles a hallucinated database-known name without OCR confirmation as UNVERIFIED', () => {
    const [r] = verifyPrescriptionRows(makeRows([{ name: 'Brufen 400', strength: '400 mg', confidence: 99 }], 99), 'Unrelated handwritten text');
    expect(r).toMatchObject({ verificationStatus: 'UNVERIFIED', databaseMatch: true, confidenceScore: 25 });
  });
  it('marks partial OCR as POSSIBLE only when a database match exists and caps at 75%', () => {
    const [r] = verifyPrescriptionRows(makeRows([{ name: 'Brufen 400', strength: '400 mg' }]), 'Brufenn 400 mg');
    expect(r).toMatchObject({ verificationStatus: 'POSSIBLE', databaseMatch: true, ocrNameConfirmed: false, confidenceScore: 50, ocrConfidenceScore: 55 });
  });
  it('requires OCR/database strength to agree before VERIFIED', () => {
    const [r] = verifyPrescriptionRows(makeRows([{ name: 'Dolo 650', strength: '500 mg' }]), 'Dolo 650 mg');
    expect(r).toMatchObject({ verificationStatus: 'LIKELY', strengthMatch: false, confidenceScore: 75 });
    expect(r.warnings).toContain('The AI-read strength differs from the visible OCR text.');
  });
  it('preserves multiple medicines and verifies each independently', () => {
    const rows = makeRows([{ name: 'Dolo 650', strength: '650 mg', frequency: 'once daily' }, { name: 'Brufen 400', strength: '400 mg', frequency: 'twice daily' }], 96);
    const result = verifyPrescriptionRows(rows, 'Dolo 650 mg once daily\nBrufen 400 mg twice daily');
    expect(result.map((r) => r.verificationStatus)).toEqual(['VERIFIED', 'VERIFIED']);
  });
  it('keeps OCR-only text without inventing a medicine result', () => {
    expect(renderImagePrescriptionResult(null, 'Unrecognized handwritten text', 100)).toContain('Unable to safely identify medicine');
    const html = renderImagePrescriptionResult(null, 'Unrecognized handwritten text', 100);
    expect(html).toContain('Unrecognized handwritten text');
    expect(html).toContain('UNVERIFIED');
    expect(html).toContain('25% (capped; unverified)');
  });
  it('surfaces exact OCR catalog-name matches as unconfirmed suggestions when AI rejects the document', () => {
    const html = renderImagePrescriptionResult(null, 'AMOXICILLIN 500MG 1 CAP 6X A DAY FOR 10 DAYS', 0, '{"documentType":"other","confidence":0,"medicines":[]}');
    expect(html).toContain('OCR confidence</dt><dd>75% (exact catalog-name text match; heuristic, not calibrated)');
    expect(html).toContain('Possible OCR name matches — verify manually:');
    expect(html).toContain('Amoxicillin');
    expect(html).toContain('Not confirmed');
    expect(html).toContain('UNVERIFIED');
    expect(html).not.toContain('0% (no readable name evidence)');
    expect(html).toContain('These are text matches only. The medicine and directions are not confirmed.');
  });
  it('surfaces a strength-matched near-spelling as a possible OCR match, never as confirmed', () => {
    const html = renderImagePrescriptionResult(null, 'AMOXILIN 500MG 1 CAP 6X A DAY FOR 10 DAYS', null, '');
    expect(html).toContain('OCR confidence</dt><dd>55% (near catalog-name text match; heuristic, not calibrated)');
    expect(html).toContain('Possible spelling match: Amoxicillin');
    expect(html).toContain('UNVERIFIED');
    expect(html).toContain('No confirmed match');
    expect(html).toContain('medicine and directions are not confirmed');
  });
  it('shows an actionable unreadable-image state when OCR only returns an unclear placeholder', () => {
    const html = renderImagePrescriptionResult(null, '', null, '');
    expect(html).toContain('OCR confidence</dt><dd>0% (no readable name evidence)');
    expect(html).toContain('No readable medicine text was returned.');
    expect(html).toContain('Retake the photo with the medicine lines in focus');
    expect(html).toContain('enter the text manually in the Prescription tab');
    expect(html).toContain('No medicine has been identified. Verify the original prescription with a pharmacist.');
    expect(html).not.toContain('[unclear]');
  });
  it('shows evidence, database status, all verification comparisons, and warnings for AI candidates', () => {
    const rows = verifyPrescriptionRows(makeRows([{ name: 'Rifampin', strength: '150 mg', confidence: 100 }], 100), 'Some OCR text');
    const html = renderImagePrescriptionResult(rows, 'Some OCR text', 100, '{"name":"Rifampin"}');
    expect(html).toContain('Possible Medicine Suggestion');
    expect(html).not.toContain('>Medicine Name</th>');
    expect(html).toContain('UNVERIFIED');
    expect(html).toContain('25%');
    expect(html).toContain('Database match</dt><dd>NO');
    expect(html).toContain('Name match</dt><dd>NO');
    expect(html).toContain('Strength match</dt><dd>NO');
    expect(html).toContain('Directions match</dt><dd>NO');
    expect(html).toContain('OCR extracted text');
    expect(html).toContain('Raw AI response (unverified)');
    expect(html).toContain('{&quot;name&quot;:&quot;Rifampin&quot;}');
  });
  it('does not attach a database strength mismatch to a medicine whose OCR name was not confirmed', () => {
    const rows = verifyPrescriptionRows(makeRows([{ name: 'Paracetamol', strength: '500 mg', confidence: 100 }], 100), '[unclear]');
    const html = renderImagePrescriptionResult(rows, '[unclear]', 100);
    expect(rows[0]).toMatchObject({ verificationStatus: 'UNVERIFIED', databaseMatch: true, ocrNameConfirmed: false });
    expect(html).not.toContain('differs from the matched catalogue entry');
    expect(html).toContain('Strength could not be verified');
  });
  it('fails safely when OCR is empty or image is unreadable', () => {
    const rows = verifyPrescriptionRows(makeRows([{ name: 'Rifampin', strength: '150 mg' }]), '');
    expect(rows[0].verificationStatus).toBe('UNVERIFIED');
    const html = renderImagePrescriptionResult(null, '', null);
    expect(html).toContain('Unable to safely identify medicine');
    expect(html).toContain('No readable medicine text was returned');
  });
});

describe('medicine package image verification gate', () => {
  it('does not promote a database-known AI guess without matching OCR', () => {
    expect(verifyMedicineImageResult({ medicineName: 'Dolo 650', dosage: '650 mg', confidence: 100 }, 'Unrelated text'))
      .toMatchObject({ verificationStatus: 'UNVERIFIED', databaseMatch: true, nameMatch: false, confidenceScore: 25 });
  });
  it('requires OCR name, catalog manufacturer/strength, directions, and >=90 confidence for VERIFIED', () => {
    expect(verifyMedicineImageResult({ medicineName: 'Dolo 650', genericName: 'Paracetamol', dosage: '650 mg', directions: ['1 tablet every 6 to 8 hours if needed'], confidence: 95 }, 'Dolo 650 650 mg. Take 1 tablet every 6 to 8 hours if needed.'))
      .toMatchObject({ verificationStatus: 'VERIFIED', databaseMatch: true, nameMatch: true, strengthMatch: true, directionsMatch: true, confidenceScore: 95, ocrConfidenceScore: 95 });
  });
  it('does not verify a package when directions are absent or AI confidence is below 90', () => {
    expect(verifyMedicineImageResult({ medicineName: 'Dolo 650', dosage: '650 mg', confidence: 99 }, 'Dolo 650 650 mg. Take 1 tablet every 6 to 8 hours if needed.'))
      .toMatchObject({ verificationStatus: 'LIKELY', directionsMatch: false, confidenceScore: 75 });
    expect(verifyMedicineImageResult({ medicineName: 'Dolo 650', dosage: '650 mg', directions: ['every 6 to 8 hours if needed'], confidence: 89 }, 'Dolo 650 650 mg. Take 1 tablet every 6 to 8 hours if needed.'))
      .toMatchObject({ verificationStatus: 'LIKELY', directionsMatch: true, confidenceScore: 75 });
  });
  it('rejects conflicting OCR strengths for the same catalog medicine', () => {
    expect(verifyMedicineImageResult({ medicineName: 'Dolo 650', genericName: 'Paracetamol', dosage: '650 mg', confidence: 99 }, 'Dolo 650 mg\nParacetamol 500 mg'))
      .toMatchObject({ verificationStatus: 'UNVERIFIED', databaseMatch: true, nameMatch: true, strengthMatch: false, strengthConflict: true, confidenceScore: 25 });
  });
  it('caps OCR name matches with missing strength at LIKELY confidence', () => {
    expect(verifyMedicineImageResult({ medicineName: 'Dolo 650', dosage: '650 mg', confidence: 100 }, 'Dolo 650 · Paracetamol'))
      .toMatchObject({ verificationStatus: 'LIKELY', nameMatch: true, strengthMatch: false, confidenceScore: 75 });
  });
  it('keeps hallucinated medicine names unverified when no database record exists', () => {
    expect(verifyMedicineImageResult({ medicineName: 'Imaginarycin 999', dosage: '999 mg', confidence: 100 }, 'Other text'))
      .toMatchObject({ verificationStatus: 'UNVERIFIED', databaseMatch: false, nameMatch: false, confidenceScore: 25 });
  });
  it('keeps OCR-confirmed but unlisted medicine as a suggestion, capped at 75%', () => {
    expect(verifyMedicineImageResult({ medicineName: 'Imaginarycin 999', dosage: '999 mg', confidence: 99 }, 'Imaginarycin 999 mg'))
      .toMatchObject({ verificationStatus: 'UNVERIFIED', databaseMatch: false, nameMatch: true, confidenceScore: 25 });
  });
  it('treats weak/partial OCR evidence as unconfirmed and never identifies a suggestion', () => {
    const result = verifyMedicineImageResult({ medicineName: 'Brufen 400', dosage: '400 mg', confidence: 100 }, 'Brufenn 400 mg');
    expect(result).toMatchObject({ verificationStatus: 'UNVERIFIED', nameMatch: false, confidenceScore: 25 });
  });
});

