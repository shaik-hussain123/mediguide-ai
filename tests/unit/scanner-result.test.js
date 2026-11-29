import { describe, expect, it } from 'vitest';
import { cleanOcrText, cleanScanResult, parseScanResult } from '../../js/utils/scannerResult.js';

describe('scanner result parsing', () => {
  it('parses fenced JSON even when the model adds a preamble', () => {
    const { result } = parseScanResult('**&#x20;Result**\n```json\n{"medicineName":"Dolo 650","confidence":88}\n```');
    expect(result).toMatchObject({ medicineName: 'Dolo 650', confidence: 88 });
  });

  it('recovers JSON surrounded by extra model text', () => {
    const { result } = parseScanResult('Result: {"medicineName":"Crocin","confidence":75} Thank you.');
    expect(result.medicineName).toBe('Crocin');
  });

  it('retries parsing raw model text returned by the API wrapper', () => {
    const { result } = parseScanResult({ medicineName: 'Unknown', rawAnalysis: '```json\n{"medicineName":"Brufen 400"}\n```' });
    expect(result.medicineName).toBe('Brufen 400');
  });

  it('turns unclear fields into an explicit low-confidence result', () => {
    const result = cleanScanResult({ medicineName: 'unclear', genericName: 'unclear', confidence: 0, uses: ['unclear'] });
    expect(result.medicineName).toBe('Medicine not identified');
    expect(result.genericName).toBe('');
    expect(result.uses).toEqual([]);
    expect(result.confidence).toBe(0);
  });
});

describe('scanner OCR safety', () => {
  it('rejects narrative and oversized hallucinated transcriptions', () => {
    expect(cleanOcrText('The image appears to be a photograph of a prescription label. Here is the transcribed text: ``` DD 1297 DOG PRESCRIPTION ```')).toBe('');
    expect(cleanOcrText('DOG '.repeat(150))).toBe('');
  });

  it('keeps short plain label text', () => {
    expect(cleanOcrText('Paracetamol 500 mg\nStore below 25°C')).toBe('Paracetamol 500 mg\nStore below 25°C');
  });

  it('extracts OCR lines from fenced model output without exposing its preamble', () => {
    const raw = 'The image contains a medicine package with the following visible text:\n```\nDOLO 650\nPARACETAMOL 650 mg\nManufacturer: MICRO LABS LTD\n```\nPlease verify with a pharmacist.';
    expect(cleanOcrText(raw)).toBe('DOLO 650\nPARACETAMOL 650 mg\nManufacturer: MICRO LABS LTD');
  });

  it('extracts bullet medicine lines from a short OCR introduction', () => {
    expect(cleanOcrText('The image shows a handwritten prescription with the following visible medicine lines:\n\n- Paracetamol 500 mg\n- Ibuprofen 200 mg'))
      .toBe('Paracetamol 500 mg\nIbuprofen 200 mg');
  });

  it('rejects low-quality OCR narratives instead of presenting them as transcription', () => {
    expect(cleanOcrText('The image is not clear enough to transcribe the visible medicine lines accurately.')).toBe('');
  });

  it('treats placeholder-only OCR as unreadable instead of displaying it as extracted text', () => {
    expect(cleanOcrText('[unclear]')).toBe('');
    expect(cleanOcrText('[unclear]\nAmoxicillin 500 mg')).toBe('Amoxicillin 500 mg');
  });
});
