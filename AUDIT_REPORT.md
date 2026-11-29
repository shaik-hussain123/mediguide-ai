# MediGuide AI — Engineering Audit

**Audit date:** 27 November 2026  
**Scope:** Node and FastAPI services, prescription/image scanning, authentication, emergency QR access, Docker/Nginx configuration, and available automated checks.

## Executive summary

Several correctness, security, and deployment defects were corrected and covered with regression tests. The automated Python, Node server, and JavaScript unit suites pass, and Docker Compose configuration parses.

**Production readiness is not verified.** The configured JavaScript coverage threshold is not met (latest retrievable result: 21.49% against 90% configured); live Ollama and MongoDB were unavailable; Docker could not build or run; dependency vulnerability lookup failed because the registry was unreachable; and the browser runner did not provide a clean final summary. These gaps prevent production sign-off. The repository contains two distinct backend implementations (Node/SQLite and FastAPI/Mongo); complete route/schema parity has not been established.

## Findings and changes

### High severity

1. **Ollama image request incompatibility — Fixed; mocked route tests pass.** The Python image route used a chat payload not accepted by the local image-analysis endpoint, and model choice was configurable. Image analysis now sends native Ollama `/api/generate` `images` data and pins vision to `llava:latest` (text to `llama3.2:latest`). Browser-compatible `/api/medicine/analyze` and `/api/medicine/ocr` routes are registered. Input type/base64, 5 MB size, timeouts, unavailable model, and empty responses are handled. **Real Ollama output was not verified** because Ollama was unreachable.

2. **Weak passwords could pass registration — Fixed.** A compound strength check could never reject a weak password of sufficient length. Registration now rejects weak passwords and validates email. Full Python regression suite passes.

3. **Emergency QR lookup exposed email-based access — Fixed; mocked DB tests pass.** Public lookup now uses a random opaque token. Only a hash is stored; tokens expire, rotate on regeneration, and are revoked when profile data is updated. Responses disable caching and referrer leakage. Live Mongo indexes/deployment remain unverified.

4. **JWT revocation was process-local and refresh did not rotate credentials — Fixed; mocked DB tests pass.** Tokens now have a unique JWT ID; revocations persist by ID in MongoDB with expiry indexing; refresh revokes the old token and issues another. Raw JWTs are not stored. Live Mongo behavior remains unverified.

### Medium severity

5. **Docker/Nginx proxy and deployment configuration defects — Corrected; Compose config passes.** Fixed Nginx header inheritance and request sizing/timeouts; staged the frontend image with an explicit static-file allowlist; removed weak default Mongo credentials and public Mongo/Python ports; fixed the backend health check and required deployment settings. Scanner routes now align with the frontend contract. `docker compose config --no-interpolate` succeeds. Docker build/container smoke tests were impossible because Docker Engine was unavailable.

6. **Python image request body limits — Corrected and tested.** Limits cover scanner paths and chunked requests without `Content-Length`. Node multipart upload was not exhaustively tested with real uploads.

7. **Prescription file retention — Unresolved privacy risk.** Python can write prescription files under its upload directory. Nginx no longer publishes that directory, but retention/deletion and persistent-volume policy have not been demonstrated. Verify deletion policy before processing real patient documents.

8. **Backend parity — Unresolved.** The two backend implementations have not received a complete route-by-route compatibility test for authentication, reminders, profile, prescriptions, and scanner workflows.

### Evidence and quality gaps

9. **Coverage target not met.** The latest retrievable JS coverage result was **21.49%** against a configured **90%** threshold. The coverage command therefore fails its threshold. That result predates the final small changes; the latest run process was no longer available to retrieve a refreshed report.

10. **Dependency vulnerabilities unknown.** `npm audit --omit=dev --audit-level=high` failed to reach `registry.npmjs.org` (`ENOTFOUND`). No claim is made that dependencies are vulnerability-free.

11. **Browser/accessibility sign-off incomplete.** All 36 desktop/mobile-emulation cases emitted pass results, but the runner did not provide a clean final summary/exit. No physical devices, screen readers, complete WCAG 2.2 AA audit, or full contrast audit were available.

12. **Performance not measured.** No reliable Lighthouse, production API latency, scanner timing, or DB query benchmark was collected; Ollama and MongoDB were offline.

## Prescription scanner confidence and display logic

- **HIGH:** name and strength match.
- **MEDIUM:** name matches; strength is unclear.
- **LOW:** only partial OCR/text supports a possible match.
- Missing, unreadable, or mismatched directions are warnings and do not invalidate a medicine name/strength match.
- OCR-only fallback shows extracted text and confidence when no row is safely confirmable. Results include name, strength, confidence, verification status, OCR when available, and warnings.
- A low-confidence result asks the user to verify manually. A vision model can still hallucinate; uncertainty must remain visible and extracted directions must never be presented as a prescribing instruction.

## Verification evidence

- `python -m pytest -q`: **195 passed, 9 skipped**, 8 warnings.
- `npm test`: **12 medicine data checks and 221 server assertions passed**.
- `npm run test:unit`: **60 passed**; `npm run lint`: passed.
- Python compile check, relevant Node syntax checks, and `git diff --check`: passed.
- `docker compose -f docker-compose.yml config --no-interpolate`: passed.
- Browser automation: 36 desktop/mobile-emulation cases emitted pass results; clean final runner status unavailable, so treated as incomplete.
- Live Ollama (`localhost:11434`), MongoDB, and Docker Engine were unavailable; npm registry DNS failed.
- Latest retrievable JS coverage: 21.49%, below threshold.

## Release gate

Before production use: raise JS coverage to threshold; run dependency audit with registry access; verify actual scanner/OCR and auth/emergency flows with live Ollama and MongoDB; build and smoke-test Docker; confirm prescription upload deletion/retention; obtain a clean E2E exit; and check representative workflows against both backend implementations.

## Final live scanner validation (27 November 2026)

The earlier “Ollama unavailable” statements above are superseded for this validation run. The local daemon was reachable and reported `llava:latest` and `llama3.2:latest`; MediGuide was started at `http://localhost:5600` for the browser run. Both scanner endpoints returned HTTP 200 during the live browser scan.

- **Live end-to-end positive control:** a temporary, explicitly synthetic label with the literal text “Dolo 650 / 650 mg / Micro Labs Limited” went through browser upload, document classification, OCR, package analysis, catalog matching, verification, confidence calculation, and rendering. The UI showed VERIFIED at 95%, with OCR text, exact name match, database match, strength match, and the verification reason. The temporary image was removed. This validates the pipeline plumbing and rules, not real-world medicine recognition accuracy.
- **Important scanner defect found and fixed:** a second read of the same browser `File` failed with “Could not read the file” on the package-analysis pass. The scanner now caches the original file bytes in a `WeakMap` across passes. A regression test confirms one file read is reused. After the fix, the live synthetic-label run completed successfully.
- **Model unreliability observed:** LLaVA produced inconsistent classifications and fabricated generic names, directions, and other product facts on the synthetic label; an independent OCR pass also sometimes returned unreadable/repetitive text. Because the final decision is based on OCR plus catalog evidence rather than AI confidence, these model outputs did not promote unsupported details. AI-generated product facts remain explicitly separated and labeled unverified.
- **Real supplied images:** the available `Images/medicine.jpg`, `Images/prescription.jpg`, and `Images/download.jpg` are prescription or low-quality document images, not a verified medicine-package photo. Live runs yielded inconsistent/hallucinated medicine candidates and unreadable or irrelevant OCR. The UI kept candidates UNVERIFIED and did not display them as confirmed. A clean positive scan of a real medicine package, realistic multiple-medicine image, and an independently labeled unknown package could not be demonstrated from the supplied image set.
- **Verification caps:** automated tests cover VERIFIED ≤100%, LIKELY ≤75%, POSSIBLE ≤50%, and UNVERIFIED ≤25%. The live positive control exercised VERIFIED 95%; the live blurry/ambiguous document cases exercised the unverified path. No positive live LIKELY or POSSIBLE classification was demonstrated.
- **UI evidence:** live browser output showed OCR transcript, AI raw-response disclosure, OCR-confidence heuristic disclaimer, database/name/strength match fields, final status, confidence calculation, and the unverified AI-product-details disclosure.
- **Regression:** all **80 JavaScript unit tests** pass across 8 files; `npm test` passes 12 medicine-data checks and 221 server assertions; `npm run lint` passes. The scanner-focused group passes **51 tests**. These test results supplement but do not replace the live image checks.

**Readiness assessment: not certified for medical identification or production reliance.** False-positive promotion is blocked by the current evidence gates in the tested paths, but LLaVA remains materially unreliable, OCR confidence is only a name-match heuristic, and the supplied real images do not provide a verified package-photo benchmark. Users must manually check the original package; AI-generated clinical facts must not guide dosing or treatment. A representative set of known real packages and prescription types is still needed to assess accuracy and multi-medicine recall.

## Follow-up repository audit (27 November 2026)

### Findings and fixes

| Priority | Finding | Resolution / status |
|---|---|---|
| High | Server-side `Frequency` validation capped legitimate catalog text (`Every 6 to 8 hours, only if needed`) at 30 characters, causing repeated 400 responses during app startup. | Increased the bounded limit to 120 characters and added a server regression assertion. |
| High | Medicine-search analytics and export audit endpoints could throw HTTP 500 when MongoDB was offline, even though telemetry is optional. | Both endpoints now log the full failure and return `{ ok: true, recorded: false }`; core user actions remain available. |
| Medium | Logged-out tracker startup called protected `GET /api/schedules`, generating expected 401s and an error panel. Re-entering the tracker also rebound event handlers. | Guest view now has a login prompt and disabled action; schedule loading waits for login and tracker handlers are idempotent. |
| High | Scanner browser logs included full OCR/AI transcripts, which can contain patient or medicine details. | Removed transcript contents from console logs; retain only non-sensitive response-presence and evidence-status diagnostics. |
| Medium | The service-worker shell omitted five static JavaScript modules (including `medicineDB.js` and analytics) and browser libraries used by the initial page. Its cache key was v12. | Added the missing imports/data/chart/map/icon assets, advanced to v13, and added a dependency-graph cache test. |
| High | Dashboard collections can be empty or absent even when MongoDB itself is reachable. | Counts/aggregations degrade to empty values; the dashboard route returns a successful `available: true` response for an empty database. |

### Environment and live MongoDB verification

- The Node process loads dotenv settings from its working directory. When started from the repository root, it loads root `.env`; `backend/.env` is not automatically loaded. Existing process environment variables take precedence over dotenv values.
- Runtime selection in this workspace resolves root `.env` `MONGODB_URI` to local `127.0.0.1:27017`, database `mediguide_db`. Development ignores the legacy `MONGO_URI` Atlas value. `MONGODB_URI` has priority over `MONGODB_URL`; production-only legacy `MONGO_URI` is a fallback when neither modern variable is set.
- A host-level ping succeeded. The restricted runner itself cannot reach host localhost, so its initial timeout was not evidence that MongoDB was down.
- The final check found `analysis_logs`, `medicine_scans`, `scan_history`, `recent_searches`, `user_activity`, and `analytics` were missing (not empty). The analytics service now creates these collections idempotently. A subsequent live listing confirmed all six exist. They contain zero records; the database has 3 medication logs and populated audit activity. Analytics page views are written to the audit collection, so its count changes as routes are exercised.
- Live `/api/analytics?event=refresh`, `/api/admin/analytics`, and all four specialized analytics GET handlers returned successful responses against local `mediguide_db`. Current data yields 0 scans, 0 top searches, empty ADR groups, 3 adherence records, and 10 aggregate activity groups. The dashboard uses zero/empty states for empty sources; it does not seed fabricated health data.
- Ollama `/api/tags` returned HTTP 200 and listed `llama3.2:latest` and `llava:latest`.

### Validation and remaining release gates

- JavaScript unit tests: **94 passed across 10 files** on the latest full run.
- Node server tests: **12 medicine checks and 222 server assertions passed** after the frequency and telemetry fixes.
- Python suite: **195 passed, 9 skipped, 8 warnings**.
- ESLint passed on the latest diff.
- Final Playwright browser run reached all **38/38** desktop/mobile cases without an observed failed assertion; the new guest-tracker check passed in both projects. The runner did not emit a final summary or exit cleanly. Treat E2E as incomplete until the runner exits normally.
- Coverage: **26.48% statements/lines, 22.89% functions, 66.73% branches** against the configured 90% threshold. The requested 95% target is not met; changing exclusions would conceal rather than solve the coverage gap.
- `npm audit --offline --omit=dev --audit-level=high`: **0 vulnerabilities found in the available local advisory cache**; the cache may not include current registry advisories.
- `docker compose -f docker-compose.yml config --no-interpolate --quiet`: passed. Docker image builds and container smoke tests remain unavailable because the Docker Desktop engine pipe is not running.
- Full production sign-off remains open: obtain a clean E2E exit, raise meaningful test coverage, run dependency vulnerability checks with registry access, perform clean Docker build/smoke tests, verify both backend implementations, and validate scanner accuracy against labeled real packages. The current inference model list and synthetic controls do not certify medical identification accuracy.

**Production readiness score: 5/10.** Local Mongo connectivity, route fallbacks, core tests, and scanner evidence gates have strong automated or live evidence. Coverage, clean browser-runner completion, dependency/Docker checks, backend parity, and real-world scanner accuracy remain release blockers.

## Final production verification (27 November 2026)

### Result

**Not production-ready for medicine identification.** The scanner now fails closed when its evidence is incomplete, which prevents the observed false-positive promotion. The final live run also found a high false-negative rate and an OCR endpoint failure on a clearly readable synthetic package. The product can be demonstrated as an informational prototype with manual verification, but it should not be released as a reliable medicine identification service.

### Live evidence

The local app health check returned `ok: true, ai: true`. Ollama reported both `llava:latest` and `llama3.2:latest`. A live browser run against `llava:latest` produced these responses for a temporary synthetic Dolo 650 package fixture (the image was deleted after the run):

- **Classification AI:** `{"documentType":"other","confidence":100,"medicines":[{"name":"Dolo 650","strength":"650","frequency":"1 tablet every 6 to 8 hours needed"}]}`
- **Classification OCR:** `Dolo 650 650 mg`
- **Package AI:** `{"medicineName":"Dolo 650","genericName":"Paracetamol","dosage":"650 mg","manufacturer":"Synthetic QA","directions":["Take 1 tablet every 6 to 8 hours as needed"],"confidence":90}`
- **Package OCR:** HTTP 502. The scanner retained the earlier literal OCR fallback.
- **Final UI result:** `Possible Medicine: Dolo 650`, **LIKELY**, **75%**. The evidence panel showed database/name/strength matches, `Directions match: NO`, and `Final verification: LIKELY`.

This is the intended safe result: even though the AI reported 90%, the medicine was not promoted to VERIFIED because OCR did not independently preserve the directions.

The live matrix additionally reached three fixtures before a later long vision request stalled: a known synthetic package, a blurred synthetic package, and an unknown synthetic package. All three analysis and OCR calls that completed returned HTTP 200. The OCR responses were narrative, repetitive, and sometimes invented layout details. The unknown fixture was not in the database. These observations confirm why OCR cleanup and evidence gates are required; they do not demonstrate medical accuracy.

### Verification rules

The package scanner now returns VERIFIED only when all of these are true:

1. OCR contains the database medicine name.
2. A complete curated database record exists.
3. OCR and AI strengths match the curated strength, with no conflicting visible strength.
4. Visible OCR directions match both the AI extraction and the curated directions.
5. AI confidence is at least 90.

Otherwise, a database-supported exact name is LIKELY (maximum 75%); a partial prescription OCR/database match is POSSIBLE (maximum 50%); an AI-only or unsupported candidate is UNVERIFIED (maximum 25%). The package evidence view now reports directions as YES or NO; it no longer says a result is VERIFIED while directions are unassessed.

### Regression evidence

- `npm test`: **12 medicine-data checks and 222 server assertions passed**.
- `npm run test:unit`: **87 tests passed** across eight test files, including scanner false-positive, confidence-cap, analytics, and accessibility checks.
- `npm run test:e2e`: **36/36 browser tests passed** on desktop and mobile Chrome.
- `npm run lint`: passed.
- Browser action smoke test: scanner history saved successfully; JSON and PDF exports both generated downloads.
- The PDF export CSP defect was fixed: `https://cdn.jsdelivr.net` is now permitted by both the server header and the document policy. The live browser test generated `medicine-scan-…json` and `medicine-scan-….pdf`.

### Remaining findings

| Area | Finding | Release impact |
|---|---|---|
| False negatives | A readable synthetic package became LIKELY because one OCR call failed (HTTP 502) and the other omitted directions. | High: reliable packages may not be identified. |
| Vision performance | A sequential live matrix stalled on a later LLaVA call. The server applies a 120-second vision timeout and retry, which makes a blocked request slow to recover. | High: scanner responsiveness is not production-grade. |
| Real-image coverage | The supplied files are low-quality prescription/document images, not a labelled medicine-package benchmark. The full live matrix did not complete after the stalled request. | High: accuracy for valid packages, crops, multiple medicines, and empty photos remains unproven. |
| Security | `npm audit --omit=dev --audit-level=high` reports one high-severity Zod vulnerability (GHSA-mrhx-c7xc-m3w5). The available automatic update requires a breaking major version. | High: resolve and regression-test before deployment. |
| Export supply chain | PDF export loads jsPDF from a CDN at runtime. It now works under CSP, but availability and third-party dependency risk remain. | Medium. Bundle and pin the library locally for a production release. |
| Analytics | Unit coverage passes. The live anonymous analytics route correctly rejected access with `Please log in`; no authenticated Mongo-backed production telemetry run was performed. | Medium: authenticated analytics remains unverified. |
| Accessibility/UI | Automated ARIA and keyboard browser checks passed. No screen-reader session, manual contrast audit, or assistive-technology testing was performed. | Medium. |

### Readiness estimate

**55% for a supervised prototype; 0% for autonomous medicine identification.** The safety gate and automated regression baseline are sound, but live model reliability, real labelled-image validation, authenticated analytics, dependency remediation, and deployment-grade performance evidence are still required for a production release.

## Final analytics verification (27 November 2026)

- Root cause: the application selected the local URI from the root environment configuration (`mongodb://127.0.0.1:27017/mediguide_db`); under the restricted command runner, host localhost was unreachable. The earlier generic unavailable UI hid the distinction between that connection failure and an empty database. Once connected from the host, the requested analytics collections were found to be absent.
- `server/lib/mongo.js` now logs the sanitized selected Mongo target and database, reports connection status, preserves the full driver error in server logs, and tries the local database after configured Atlas connection failures. `server/lib/config.js` prefers `MONGODB_URI`, then `MONGODB_URL`, then production-only legacy `MONGO_URI`, and otherwise uses local Mongo.
- `server/lib/analytics.js` creates the six required analytics collections idempotently, logs/contains count and aggregation errors, and returns successful empty analytics data rather than treating empty collections as Mongo outages. API routes log analytics hits and collection counts. The UI says `No scans recorded yet.` for chart panels with no data.
- Live host verification confirmed Mongo is connected to `mediguide_db`, all six collections now exist, and the dashboard/specialized analytics route handlers return successful data. The database has 0 scan/ADR/search records; no fake medical records were seeded. Existing adherence records and activity logs render as populated widgets.
- `tests/unit/analytics-pipeline.test.js`: **16 passed**, including idempotent missing-collection initialization, disconnected Mongo fallback behavior, aggregation, and chart rendering. `npm run lint`: passed.
- The previous full regression results remain applicable to the broader codebase: npm tests 12 medicine checks + 222 server assertions; Vitest 94 tests; Python 195 passed/9 skipped. Coverage remains below its configured threshold (26.48% statements/lines in the latest recorded run); the browser run reached 38/38 checks but did not terminate with a clean summary. These are still release verification gaps.

## Prescription scanner false-positive correction (27 November 2026)

A follow-up audit found and closed the remaining promotion paths in both scanner tabs. Prescription results now require an OCR name match and a complete catalog record; VERIFIED additionally requires OCR/catalog strength agreement, directions match, and AI confidence at least 90%. LIKELY and POSSIBLE are capped at 75%; AI-only or unmatched candidates are UNVERIFIED and capped at 25%. Their UI label is “Possible Medicine Suggestion,” with a per-row evidence disclosure. The medicine-package scanner now requests a separate OCR transcription even when the vision model reports high confidence, and only renders an identified medicine after OCR, database, strength, and confidence gates pass. Unverified results show suggestions and evidence instead of the identified-medicine card.

Regression evidence after this correction: **60 JavaScript unit tests passed**, including 20 scanner prescription assertions and a high-confidence-AI/independent-OCR test; **221 Node server assertions passed**; ESLint and JavaScript syntax checks passed. The browser suite reached test 36/36 but remained hung during shutdown and was interrupted, so no clean E2E summary is claimed. Live Ollama timed out during this pass, so real-image model behavior remains unverified.

## Scanner diagnostics and stale-client follow-up (27 November 2026)

An earlier diagnostics change wrote full `RAW AI` and `RAW OCR` transcripts to the browser console. The follow-up privacy audit removed transcript values from logs; only response presence, evidence booleans, status, and bounded confidence values remain. OCR confidence is a name-match heuristic because Ollama does not return calibrated OCR confidence. The service-worker cache is now v13 and includes the complete app import graph and required browser libraries. The historical 62-test/221-assertion run is superseded by the follow-up results below.
