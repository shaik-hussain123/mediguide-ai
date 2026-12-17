# OCR accuracy benchmark

This benchmark separates **test harness correctness** from **real OCR accuracy**. The checked-in input is intentionally empty: the repository does not contain a fully labeled real-image corpus or a calibrated quality/rotation detector, so reporting synthetic expected text as measured accuracy would be misleading. An empty run reports zero tests and `release_eligible: false`.

## Run

```sh
npm run test:ocr
```

The command runs the evaluator tests and writes `test-results/ocr-accuracy-report.json`. To score actual OCR runs, pass a JSON file containing labeled `cases` and corresponding `predictions`:

```sh
node scripts/ocr-validation-report.mjs path/to/ocr-run.json
```

Each case needs a unique `id`, a `category`, and `groundTruth`. Each prediction needs the matching `caseId`, literal `ocrText`, `medicines` (name, strength, dosage, frequency, and duration when present), optional `doctorName` and `date`, and quality/extraction fields when that case tests them. Use original source images and independently reviewed transcriptions; do not use model outputs as ground truth. Store patient images only in an approved private test location and keep them out of source control.

The required categories are printed prescription, readable handwriting, mild blur, unreadable image, medicine strip, medicine box, multiple medicines, rotated image, low light, no-medicine image, fake medicine, doctor name, date, dosage, duration, database verification, image quality, and hallucination repeat. Represent each of the 100 real repeat scans as its own case and prediction with a unique ID.

The evaluator checks exact labeled medicine and dose fields, character-level OCR accuracy, exact date/provider text, manufacturer/catalog matches, false positives, unsupported details, review-required status, required category coverage, and release thresholds. Catalog matching uses the app seed plus `data/medicines.json`; an exported live MongoDB catalog can be provided as `catalog` in the benchmark input. It does not itself run an OCR engine, inspect image pixels, or calibrate confidence. `qualityStatus`, `extractionBlocked`, and repeated-run predictions must come from the real scanner under test.

`REVIEW_REQUIRED`, image quality scoring, blur/brightness/rotation correction, and blocking extraction for unreadable images are release assertions, not claimed capabilities of this evaluator. Add real labeled fixtures and scanner integration results before treating its report as an accuracy certificate.
