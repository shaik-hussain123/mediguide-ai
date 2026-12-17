# MediGuide AI — Software Project Report

**Smart Healthcare Assistant Platform**  
**Repository snapshot reviewed:** 2 December 2026  
**Author / Institute / Academic year:** complete before submission

> Evidence note: This report documents source-code and test evidence. It does not claim clinical validation, real-world OCR accuracy, regulatory approval, or production deployment success. The project contains separate Node/SQLite and FastAPI/Mongo operating modes.

## Certificate

This is to certify that the project report entitled “MediGuide AI: Smart Healthcare Assistant Platform” documents a source-code-based study of the MediGuide AI repository. The report was prepared for academic and technical review from the available source, configuration, and test artifacts. The author, institute, supervisor, and submission details are intentionally left for the student and institution to complete.

Student: ______________________________
Institute: _____________________________
Supervisor: ____________________________
Academic year: ________________________
Date: _________________________________

This certificate is a template and is not an institutional attestation.

## Acknowledgement

I express my sincere gratitude to the project guide, faculty members, institute, peers, and family for their guidance and support during the development and documentation of MediGuide AI. I also acknowledge the maintainers of the open-source technologies and public technical references used by the project. The report distinguishes implemented features from assumptions and unverified clinical claims so that reviewers can assess the work on its evidence.

## Abstract

MediGuide AI is a multilingual healthcare software prototype designed to support medicine-information retrieval and medication management. It gives users access to available medicine references, tools for organizing medication routines, and safety information for review. This report presents an academic and technical analysis of the project as represented in its source repository. It examines the browser application, backend services, persistence layers, medicine and interaction data, safety rules, image and prescription scanning, AI integration, reminders, adherence tracking, analytics, emergency profiles, administration, security controls, deployment modes, and available verification evidence. The report distinguishes implemented behavior from design intent and outcomes not yet validated.

The repository contains a browser-facing Node.js application server and a separate FastAPI service, with distinct operating modes rather than one combined runtime. In the documented Node.js mode, SQLite is the primary application database and MongoDB serves optional analytics; the FastAPI mode uses MongoDB-oriented persistence. The modes overlap in purpose but differ in routes, schemas, and configuration. The frontend includes medicine search and details, medication tracking, reminders, safety review, doctor and clinic information, emergency profiles, and administration views. Deterministic rules produce structured medication findings, and local Ollama integration supports assistant and image-analysis workflows. OCR and vision outputs are treated as unverified evidence requiring confirmation; they are not independently validated medicine identification or clinical advice.

The report’s assessment draws on repository files, routes, models, schemas, configuration, dependencies, tests, and project documentation. Recorded checks on 2 December 2026 reported 197 Python tests passing, nine skipped, and eight warnings; one JavaScript run reported 102 passing and six failing tests. A later focused scanner run passed 43 tests across three files. The scanner evaluator has no labeled image corpus, so these software tests do not measure real-world OCR accuracy. The repository does not establish clinical validation, production performance, regulatory approval, or verified production MongoDB/TLS connectivity.

MediGuide AI is therefore characterized as an engineering prototype with broad implemented functionality and distinct runtime paths. The evidence supports a software and architecture review, but does not establish clinical safety or a measured image-recognition accuracy threshold. Findings are presented with the boundary between implementation evidence, test coverage, and validated outcomes clearly stated.
## Table of Contents

1. Project context and motivation
2. Research question and objectives
3. Scope and system boundary
4. Method and evidence hierarchy
5. System overview
6. Architectural style and component boundaries
7. Frontend runtime and application shell
8. Medicine search and reference data
9. Medicine detail and education interface
10. Dosage safety assessment
11. Clinical rules engine
12. Pediatric and weight-based logic
13. Elderly, renal, hepatic, and pregnancy logic
14. Drug interactions and source conflicts
15. Patient safety score
16. AI assistant and model boundary
17. Image scanning and prescription analysis
18. Medication tracker and adherence
19. Reminders and notification behavior
20. Voice interaction and accessibility
21. Localization and language support
22. Authentication and account lifecycle
23. Authorization and administrative functions
24. Privacy and informed consent
25. Emergency profile and QR access
26. Appointments and clinician workflow
27. Clinic finder and external geospatial services
28. Adverse drug reaction reporting
29. Health reports and sharing
30. Analytics and audit logging
31. Data model and persistence
32. API contracts and validation
33. Input validation and request boundaries
34. Web security and transport protections
35. Progressive web application and offline behavior
36. Deployment configurations and operating modes
37. Testing strategy and available evidence
38. Reliability, observability, and failure handling
39. Usability and human factors
40. Ethical and regulatory considerations
41. Threat model and abuse cases
42. Key findings
43. Recommendations and implementation sequence
44. Conclusion

## Evidence method and repository scope
Analyzed 318 tracked paths, relevant runtime configuration, route declarations, database schemas, documentation and automated tests. Secrets and `.env` values are excluded. Current checks are dated 2 December 2026.

## 1. Project context and motivation

MediGuide AI is a software project for medicine information and medication-safety support, aimed particularly at users in India and at older adults and caregivers. Its stated purpose is to make medicine information, dose context, reminders, and access to related services available through one interface. The source repository includes a browser application, a Node.js server, a FastAPI service, data files, and a broad set of automated tests. This combination makes the project a useful case study in integrating consumer health software capabilities while preserving clear limits on clinical authority.

### Implementation analysis

The central design tension is that convenience features can look authoritative even when the underlying medicine data are incomplete or unverified. The project therefore includes evidence attribution, severity labels, disclaimers, user consent, and explicit warnings in its documentation. This paper treats these mechanisms as design intentions whose adequacy must be evaluated against validation evidence, not as proof of clinical safety. The assessment is based on repository artifacts available on 27 November 2026.

## 2. Research question and objectives

The study asks how MediGuide AI combines user-facing medicine information, deterministic safety logic, AI services, and account-based health workflows, and what evidence supports the maturity of those components. The objectives are to describe the architecture; trace representative user journeys; examine the safety and privacy controls visible in code and documentation; summarize the automated evidence; and identify work required before clinical or production use.

### Implementation analysis

The paper uses a software case-study method. It inspects README, project status and audit documents, API specifications, deployment configuration, application modules, backend rules, database schemas, and test names. Claims are classified as implemented, documented but unverified, or unresolved. No patient study, usability study, clinical validation, production telemetry, or live provider integration was available in the repository. Consequently, conclusions concern engineering structure and verification status rather than clinical effectiveness.

## 3. Scope and system boundary

The project boundary includes the browser-based interface, the Node server and its SQLite persistence path, the FastAPI service and MongoDB-oriented data path, Ollama integration, static medicine data, test suites, container and reverse-proxy configuration, and project documentation. It also includes third-party services referenced in user journeys, such as OpenStreetMap-based place search and external video meeting links, insofar as they affect system behavior.

### Implementation analysis

The boundary does not include a verified national medicine registry, a live hospital information system, a validated clinical knowledge base, a production identity provider, a confirmed ABDM connection, or a deployed clinician workflow. The README notes that PostgreSQL is schema-only in one path and that ABHA support performs format validation and storage rather than government-network verification. The distinction prevents planned integrations from being misrepresented as operational interoperability.

## 4. Method and evidence hierarchy

Evidence was gathered from first-party repository files. The strongest available evidence is executable code and focused tests; next are API specifications and deployment files; then project summaries and feature-status statements. Test presence demonstrates that a behavior has an automated check, while passing results are taken only from the dated audit report. A test against mocks is not treated as evidence of a live database, model, browser, or external-service integration.

### Implementation analysis

The analysis records file-level provenance so that readers can inspect implementation claims. Where documents conflict, implementation and the most recent audit are treated as more reliable than older status summaries, but conflicts remain visible. No external clinical source was independently checked in this paper. Medicines, thresholds, interaction content, and evidence-tier values are discussed as project data structures, not endorsed medical facts.

## 5. System overview

MediGuide AI has a modular frontend built from browser JavaScript modules, a Node.js server that serves the application and API in the documented primary run mode, and a separate FastAPI codebase containing medicine, safety, tracker, reminder, prescription, emergency, and related routes. AI requests can involve Ollama, while persistent data may be stored through SQLite in the Node path or MongoDB in the Python path.

### Implementation analysis

The architecture is therefore best understood as a product with overlapping service paths rather than a single fully unified backend. The README describes the Node server as the supported full-stack app, while the Python service retains a broad API surface. The audit explicitly says complete route and schema parity has not been established. Operational clarity depends on identifying which service is authoritative for each deployment and data domain.

## 6. Architectural style and component boundaries

The frontend separates application orchestration, data access, services, utilities, and visible components. Modules such as `js/app.js`, `js/services/backend.js`, `js/services/voice.js`, and `js/components/medicationTracker.js` indicate a feature-oriented organization without a mandatory bundler. The backend likewise separates routes, libraries, validation, data access, and clinical rules. This decomposition supports local reasoning and isolated tests.

### Implementation analysis

The main architectural risk is not a lack of modules but the presence of parallel implementations. A feature may be represented in both Node and Python layers with different persistence, authentication, response, and migration assumptions. A route inventory and contract test suite should establish ownership and compatibility. The `openapi.json` and `docs/API_SPEC.md` are useful contract artifacts, but should be generated or checked against the deployed service to prevent drift.

## 7. Frontend runtime and application shell

The browser client uses ES modules and CSS, with `index.html` as the application shell and `js/app.js` as its orchestration point. The README describes a responsive tabbed interface and a local mode that can operate as a static demo with browser-local state. The project also includes a service worker, manifest, settings, authentication modal, and component modules for medicine details, scanning, chat, and trackers.

### Implementation analysis

A static-first structure reduces build complexity and makes the application easy to serve, but it moves responsibility for state, compatibility, and offline behavior into browser modules. Feature availability can differ between local and server modes. The interface should make that difference legible because account-backed scheduling and server workflows cannot be assumed in a static deployment. The documentation already distinguishes modes; consistent UI signaling is a key usability requirement.

## 8. Medicine search and reference data

Medicine lookup is supported by frontend data in `js/data/medicineDB.js` and server-side medicine data files. Search and detail components expose names, categories, manufacturers, dosage context, effects, alternatives, and related links. Repository documentation describes bundled data for offline search and larger supplemental datasets for backend use.

### Implementation analysis

The data footprint is not equivalent to a clinically governed formulary. The README explicitly calls for pharmacist verification of every medicine, dose, and alternative against authoritative labeling. Data provenance, update dates, jurisdiction, brand-to-generic mapping, and curation workflow should be recorded for each field. A robust future record would separate product identity, ingredient, formulation, strength, indication, dose rule, contraindication, and source citation so that one value cannot be mistaken for universal advice.

## 9. Medicine detail and education interface

The detail component presents a selected medicine in a richer context than a search result, with dosing visuals, side effects, alternatives, and pharmacy links described in project documentation. The interface can reduce lookup friction by keeping related information together, and the medicine dataset can support offline read-only use.

### Implementation analysis

The interface must distinguish label information, general education, and patient-specific advice. An alternative product is not automatically interchangeable: strength, formulation, route, indication, allergies, and local availability matter. Any dose display should show population assumptions and source provenance adjacent to the number. The present project documentation correctly identifies pharmacist review as a precondition for real users, so clinical content should remain clearly labeled as unverified until that review is complete.

## 10. Dosage safety assessment

The Python safety engine calculates daily exposure from dose and frequency, compares it with configured reference bounds, and returns a risk classification and evidence fields. API routes expose dosage checks and safety scores, while the frontend can render findings. Request models constrain ranges and accepted frequency values. This design creates a deterministic layer for repeatable arithmetic and explicit output.

### Implementation analysis

A correct calculation does not establish that the reference threshold is clinically suitable for a particular patient. Exposure depends on formulation, route, indication, age, renal function, duration, and dosing instructions. The code should preserve units, reject ambiguous input, and explain the calculation in the response. The audit and README emphasize the need to verify data against labels and qualified review. Validation should include boundary cases, unit conversions, and independently adjudicated clinical examples.

## 11. Clinical rules engine

The `backend/clinical_rules/` package defines context, a base rule, a rule engine, and specialized rules for pediatric, weight-based, elderly, pregnancy, renal, hepatic, interaction, and source-conflict conditions. Findings include severity, narrative, recommendation, evidence metadata, and a triggered flag. This structure encourages explicit rules rather than opaque model-only decisions.

### Implementation analysis

Rule quality depends on the definitions and evidence behind each threshold. A generic trigger such as age above a cutoff may be a useful prompt for review but should not be presented as a diagnosis or universal contraindication. Rule precedence, combination behavior, missing data, and conflicting findings need explicit semantics. Tests named for clinical rules and safety are present; the paper does not infer that every clinical edge case has been validated.

## 12. Pediatric and weight-based logic

The pediatric rule considers age below adulthood and a configured pediatric maximum; the weight rule considers dose per kilogram and low body weight. These rules make patient context a first-class input and can reveal risks hidden by adult fixed-dose assumptions. The safety context model is the natural place to normalize age, mass, conditions, and current medicines.

### Implementation analysis

Pediatric dosing varies by medicine, indication, formulation, age band, maximum absolute dose, and sometimes body surface area. A single default mg/kg maximum is not a substitute for product-specific dosing references. Weight units and decimal precision must be controlled. The application should require clinician review when age or weight is missing or the patient is a child, and it should avoid generating an apparently precise recommendation from incomplete context.

## 13. Elderly, renal, hepatic, and pregnancy logic

The engine includes separate triggers for older age, renal and hepatic conditions, and pregnancy categories. Such organization acknowledges that a dose can require more context than age and frequency alone. It also creates a place to attach evidence and recommendations to a finding rather than burying warnings in generic prose.

### Implementation analysis

These domains are clinically nuanced and require maintained sources. Pregnancy categorization schemes and product labeling evolve; organ impairment requires lab measures and severity, not merely a condition flag. Older age is a prompt for context, not a dose rule by itself. The project should encode source dates, jurisdiction, and applicability, and should escalate uncertainty instead of asserting a personalized regimen. No clinical validation study is present in the repository.

## 14. Drug interactions and source conflicts

Interaction checking considers concurrent medicines and known interaction records. A source-conflict rule addresses disagreement among evidence sources and the project describes conservative handling. This is an important architectural acknowledgment: knowledge bases can disagree, and a safety system should not silently collapse disagreement into a single confident answer.

### Implementation analysis

Interaction systems need ingredient-level matching, route and dose context, severity, evidence quality, and management guidance. Brand aliases and combination products complicate matching. Conflict handling should expose the disagreement and identify which source is more authoritative and why. The project has focused tests for interactions and source conflicts, but data completeness and clinical coverage remain open questions. A user-facing warning should direct urgent symptoms to emergency care and routine medication changes to a qualified professional.

## 15. Patient safety score

A multi-medication safety score aggregates findings and exposes a visual gauge and severity breakdown, according to project documentation and the health dashboard components. Aggregation can help users identify that several moderate issues deserve attention together. A ranked list of top concerns can make a dense assessment more navigable.

### Implementation analysis

A scalar score can imply more precision than the underlying rules support. The score should be explainable, should not combine incomparable severities without a documented method, and should not imply that a high score guarantees safety. The API should expose component findings, missing inputs, data coverage, and evidence confidence. Testing should ensure stable behavior when no risks, multiple overlapping risks, or unavailable interaction data are present. The score is a prioritization aid, not a clinical outcome measure.

## 16. AI assistant and model boundary

The project integrates an Ollama-backed conversational assistant and image analysis, with model configuration and request handling in frontend and backend modules. Local inference is presented as a privacy-oriented option. Documentation describes disclaimers and controls around API key handling. The audit records a corrected image request path and notes that real Ollama output was not verified because the service was unavailable.

### Implementation analysis

A language model is probabilistic and may produce fluent but unsupported medical claims. Deterministic rules and curated references should bound answers, while the user interface should label generated text and preserve a clear route to professional care. Prompt instructions alone are not a clinical safety control. Model identity, version, parameters, timeout behavior, input handling, and response validation should be logged without storing sensitive content unnecessarily. Live evaluation against a medically reviewed test set is a critical missing evidence layer.

## 17. Image scanning and prescription analysis

Scanner components accept medicine images and prescription documents; parsing utilities extract medication, dosage, and frequency candidates, and a backend path can send image content to a vision model. The audit describes limits on type, size, timeout, and empty responses. The user journey can convert a paper artifact into structured candidates for review.

### Implementation analysis

Optical recognition and vision models can misread drug names, decimal points, units, or handwritten directions. A one-tap conversion into reminders is convenient but creates risk if uncertain extraction is treated as confirmed. The user should verify every field against the original document, and no extracted regimen should override prescriber instructions. The audit says handwriting performance has not been benchmarked on real examples. A labeled evaluation set with error analysis is required before relying on this feature.

## 18. Medication tracker and adherence

The tracker supports schedule management and dose logging, with status values such as taken, skipped, or missed and dashboard summaries. Repository tests cover tracker behavior. The application can help users maintain a timeline and discuss adherence patterns with caregivers or clinicians, subject to consent and access controls.

### Implementation analysis

Adherence percentages are descriptive, not measures of treatment success. The API specification notes that a value can be null when no doses are logged. The application should preserve that distinction and explain the observation window. Time-zone changes, daylight-saving transitions, delayed entries, duplicate logging, and schedule edits can affect calculations. The system should retain auditability and allow correction without disguising historical changes. It should avoid punitive language that could discourage honest reporting.

## 19. Reminders and notification behavior

Reminder modules combine schedules, browser notifications, in-app actions, snoozing, and synchronization. Voice mode can read reminders aloud. These features target day-to-day usability and can reduce the burden of remembering a schedule when the application is active and permissions are available.

### Implementation analysis

The project README cautions that reminders fire while the app is open, and states that there is no Web Push in the supported implementation. This is a consequential limitation: browser notifications and background sync do not guarantee delivery when the browser is closed or the device is offline. The interface must not imply a dependable alarm service. Missed delivery, permission denial, device sleep, and synchronization conflict should be communicated plainly.

## 20. Voice interaction and accessibility

Voice services cover speech recognition, dictated input, read-aloud, and a voice-oriented interaction mode. The project also describes larger text, high contrast, screen-reader support, keyboard navigation, and responsive layout. These choices are relevant for older adults and people who benefit from hands-free or lower-friction interaction.

### Implementation analysis

Speech support varies across browsers, devices, languages, accents, and network conditions. A transcript preview and editable confirmation are important, particularly for medicine names and numeric doses. Accessibility should be measured against actual assistive technology and representative users, not inferred from ARIA attributes alone. The repository includes accessibility tests, but the audit says Lighthouse and real-device testing have not been measured. Research should assess task completion, error recovery, and comprehension.

## 21. Localization and language support

The interface contains translations for English, Hindi, Tamil, and Bengali, and the project describes AI replies in multiple languages. This broadens potential reach in India and recognizes that language affects both access and comprehension. The localization module centralizes strings and gives the application a basis for consistent interface translation.

### Implementation analysis

The README explicitly states that medicine facts remain in English and that translations need native and clinical review. This distinction should be visible in the product: a translated interface does not mean that safety-critical content has been validated in that language. Numeric units, medicine names, frequency abbreviations, and emergency instructions require special review. A translation workflow should include version tracking, native-speaker review, back-translation where appropriate, and regression checks for truncation and accessibility.

## 22. Authentication and account lifecycle

The Node implementation documents password hashing, access tokens, rotating refresh cookies, reuse detection, OAuth authorization code flow with PKCE, and TOTP enrollment. Python routes also implement account-oriented API behavior. The audit reports fixes to weak password validation and persistent token revocation in the Python path, with regression tests against mocked storage.

### Implementation analysis

Security properties differ across the two backends, so a single statement about system-wide authentication is unsafe without deployment mapping. Refresh rotation, cookie flags, token expiry, revocation persistence, account recovery, and multi-factor reset all need integration testing. OAuth was tested only against a simulated provider according to README. Production secrets must be independently generated and never committed. Authentication protects data access but does not by itself establish consent or appropriate clinical governance.

## 23. Authorization and administrative functions

Administrative modules provide user, system, analytics, and model configuration functions. The API documentation distinguishes admin-protected endpoints and doctor-specific appointment actions. Role checks help separate patient access from administrative tasks and support operational oversight.

### Implementation analysis

Least privilege requires testing every route and object boundary, including horizontal access between patients and role transitions. Admin analytics can reveal sensitive aggregate or individual-level behavior if query scope is not controlled. Doctor access is documented as constrained for status updates to assigned appointments. A route-by-route authorization matrix should be maintained and exercised with negative tests. Administrative actions should be auditable while keeping message bodies and unnecessary health details out of logs.

## 24. Privacy and informed consent

The project includes a consent component and states that consent precedes data processing. Local inference and limited analytics collection are described as privacy-conscious design choices. Audit logging is intended to capture actions without message content. Emergency summaries use opaque tokens in the corrected Python path, with hashes stored and expiry/rotation described by the audit.

### Implementation analysis

Privacy claims should be tied to data flows, retention, access, and deletion. Prescription files may be retained in the Python upload directory; the audit identifies retention/deletion policy as unresolved. Sharing through bearer links carries the risk that anyone with the link can access the snapshot until expiry or revocation, as documented in the API specification. Data inventories, retention schedules, user export/delete flows, and incident procedures should be completed before real patient documents are processed.

## 25. Emergency profile and QR access

Emergency profile features store selected health facts and create a QR-accessible summary intended to be useful when the account holder cannot communicate. The audit reports a move away from email-based public lookup toward random opaque tokens, token hashing, expiration, rotation, and revocation when profile data changes.

### Implementation analysis

Emergency access deliberately trades authentication friction for availability. The QR content should be minimal, current, and clearly dated; the user must understand who can scan it. Public endpoints require strict cache controls and careful response shaping. The audit reports mocked database tests, while live Mongo indexes and deployment remain unverified. The project should test token entropy, expiration boundaries, revocation, leakage through referrers, and behavior after account deletion.

## 26. Appointments and clinician workflow

The application includes appointment booking, rescheduling, cancellation, sample doctor profiles, and video links through an external meeting provider. The API describes doctor accounts and assignment-limited status updates. These features extend the product from information retrieval toward care coordination.

### Implementation analysis

The README warns that doctors are fictional samples, there is no doctor portal in the initial capability description, and video uses a third-party link. Users must not mistake a sample listing for a verified practitioner or booked clinical service. A deployable workflow needs credential verification, schedule ownership, consent, privacy terms, cancellation policy, record handling, and escalation paths. Appointment availability and meeting links require end-to-end tests with real configured identities before public use.

## 27. Clinic finder and external geospatial services

The clinic finder uses browser geolocation and OpenStreetMap-based services, with a backend proxy for nearby facility discovery and a map interface. API documentation notes rate limiting, brief caching, India-limited manual search, and possible transmission of a selected location to public Overpass instances.

### Implementation analysis

Location is sensitive context. The user should actively initiate location sharing, see the service destination, and have a manual alternative. Public geographic datasets can be incomplete, stale, or misclassified; a result is not a guarantee of emergency availability. The application should show source attribution and retrieval time, and should avoid implying that ranked proximity equals clinical suitability. Provider outage and rate limiting should degrade gracefully with an actionable message.

## 28. Adverse drug reaction reporting

ADR modules allow users to create, list, update, delete, and review reports, with severity totals and reaction summaries. Such a log can support conversation with a clinician and may help users recall temporal relationships between medicines and symptoms. Admin analytics can summarize counts for system oversight.

### Implementation analysis

An ADR record is not a causal determination. The interface should distinguish reported events from confirmed reactions and provide urgent-care guidance for severe symptoms. De-identification and reporting obligations depend on jurisdiction and institutional context; the repository does not establish a pharmacovigilance submission pathway. Fields should capture timing, medicine exposure, outcome, and reporter certainty without collecting unnecessary information. Data export and deletion semantics should be clear to patients.

## 29. Health reports and sharing

The project supports health summaries and report sharing, with local browser print-to-PDF described in the API specification. Shared links are bearer URLs that expire after 24 hours and can be revoked, with only hashes and encrypted snapshots stored according to documentation. This offers a controlled handoff mechanism for selected information.

### Implementation analysis

A report should show its generation time, selected sections, source status, and disclaimer. The bearer-link model means possession confers access; links can be copied or forwarded. Users need a clear preview, expiration, revocation control, and understanding of what fields will be included. A report should not represent missing data as normal findings. The API states that snapshots are encrypted, but deployment key handling and restore behavior should be demonstrated.

## 30. Analytics and audit logging

Node analytics aggregate activity, adherence, ADR severity, medicine searches, and user activity from established and optional collections. The API specification states that search terms are stored in aggregate audit records without user ID or IP, while admin views, refreshes, and exports are audited. This supports operational visibility while limiting some direct identifiers.

### Implementation analysis

Analytics depend on collection availability, definitions, and data quality. Missing collections return defaults, and the API exposes availability diagnostics, as documented. A dashboard should distinguish zero from unavailable. Search terms can still be sensitive even without direct identifiers, so access and retention need review. Audit logs should be append-only or tamper-evident where practical, with export permissions and documented retention. Metrics should not be presented as clinical outcomes.

## 31. Data model and persistence

The codebase includes a SQLite schema and a PostgreSQL schema for the Node service, plus a Mongo-oriented FastAPI database layer and schema/seed scripts. Data domains include users, medicines, logs, trackers, reminders, prescriptions, appointments, emergency profiles, and related records. Startup migrations and validation are described in the status materials.

### Implementation analysis

The README clarifies that PostgreSQL schema is provided but not run in the documented Node server, which uses SQLite. The separate Mongo implementation further complicates consistency. Each deployment should declare its active store, schema version, backup method, and migration path. Cross-store identifiers and timestamps require stable contracts. Database tests and seed tests are available, but live store behavior and complete parity have not been proven according to the audit.

## 32. API contracts and validation

The repository provides `openapi.json`, `docs/API_SPEC.md`, route modules, validators, standard response models, and request limits. API domains span authentication, safety, medicine lookup, tracker, reminders, prescriptions, ADRs, emergency access, analytics, clinics, and appointments. This breadth supports a contract-oriented view of the system.

### Implementation analysis

Contract drift is a major risk when two backends expose similar routes. The API specification should identify implementation ownership, versioning, authentication, request/response examples, error semantics, rate limits, and data retention. Validation should reject malformed and out-of-range values before they reach rules or model providers. Automated schema conformance can provide stronger evidence than manually maintained route tables.

## 33. Input validation and request boundaries

The project includes validation utilities and documented restrictions on age, weight, medication identifiers, frequency, array sizes, image size, and content types. Node and Python paths include rate limiting and upload controls. These controls constrain the shape and volume of inputs entering sensitive workflows.

### Implementation analysis

Limits must be consistently enforced across JSON, multipart, chunked requests, and proxy layers. The audit reports a body-limit correction for chunked Python scanner requests and notes that Node multipart uploads were not exhaustively tested with real uploads. Input validation should also address Unicode normalization, filename handling, path traversal, decompression, and parser timeouts. Client-side checks improve usability but server-side validation remains authoritative.

## 34. Web security and transport protections

Project materials describe strict content security policy, security headers, static path traversal protections, no caching for sensitive API routes in the service worker, and encryption of stored API keys. Nginx configuration and a Docker frontend allowlist are included. The audit reports corrections to header inheritance, request sizing, and timeouts.

### Implementation analysis

A configuration file is evidence of intended controls, not proof of a deployed posture. HTTPS, cookie security, CORS origins, secret rotation, dependency health, and reverse-proxy behavior must be checked in the target environment. The audit reports that Docker builds could not be run because the engine was unavailable and dependency vulnerability lookup was blocked by network conditions. Production security status is therefore not verified.

## 35. Progressive web application and offline behavior

The service worker, manifest, install prompt, cache strategy, and bundled medicine data support an installable progressive web application. Documentation describes offline medicine search as read-only and background synchronization for selected data. This can improve availability in low-connectivity settings.

### Implementation analysis

Offline mode should present a clear freshness boundary. Cached medicine content can be stale, and account-backed actions may be queued or unavailable. Sensitive API responses should not be cached; the project explicitly states that they are not. Reminder delivery while the app is closed is not supported in the README. Offline tests exist, but real-device behavior, storage quotas, browser eviction, and synchronization conflicts require field validation.

## 36. Deployment configurations and operating modes

Deployment material covers local development, Render deployment for the Node application, Docker Compose, and manual VM deployment of the Python service. The Node app is identified as the supported full-stack mode in deployment documentation, with SQLite on persistent storage and a single-instance constraint. The container stack also includes reverse-proxy and backend elements.

### Implementation analysis

Multiple deployment descriptions can confuse operators about the supported production topology. The exact service, database, backup, secret, and health-check choices must be documented for each supported profile. SQLite constrains horizontal scaling; Mongo or PostgreSQL alternatives need verified migrations and operational guidance. Deployment instructions should be tested from a clean environment and should not expose sample credentials or default secrets.

## 37. Testing strategy and available evidence

Tests cover Python APIs, clinical rules, dosage, interactions, authentication, reminders, tracker, scanner, offline behavior, emergency QR, and Node server behavior. JavaScript unit tests cover scanner parsing and results, database configuration, analytics, accessibility, and related components. The audit reports Python, Node server, and JavaScript unit suites passing at the time of audit.

### Implementation analysis

Coverage and environment constraints limit conclusions. The audit reports JavaScript coverage at 21.49% against a configured 90% threshold, live Ollama and MongoDB unavailable, Docker unavailable, and browser-runner reporting incomplete. Mocked tests are valuable for deterministic behavior but cannot establish external integrations. The research conclusion is that useful automated checks exist alongside a substantial verification gap; those findings should both remain visible.

## 38. Reliability, observability, and failure handling

The project includes health routes, timeouts, rate limits, provider fallbacks for places, retry logic, audit logging, and response diagnostics. The audit describes explicit handling for unavailable AI models, empty responses, request size, and database failures. These patterns help the interface fail predictably when dependencies are missing.

### Implementation analysis

Operational reliability requires measured service-level objectives, structured logs, alerting, backups, restore drills, and dependency health monitoring. Silent fallback can mislead users if the interface does not reveal degraded mode. AI and clinic search should communicate when results are unavailable or stale. The repository provides configuration and code paths, but no production telemetry or successful deployment evidence was available for this study.

## 39. Usability and human factors

The target population includes older adults, caregivers, and general users. Large fonts, high contrast, voice support, keyboard access, and consolidated medicine details reflect human factors that matter in medication workflows. Confirmation steps around scanning and schedule setup can reduce transcription errors.

### Implementation analysis

The target-user description is not equivalent to user research. A formal evaluation should recruit older adults and caregivers with varied vision, hearing, literacy, language, and digital confidence. Scenarios should include ambiguous medicine names, low connectivity, denied permissions, alert fatigue, and emergency access. Outcomes should measure task completion, error severity, comprehension of uncertainty, and perceived trust. No usability study is included in the repository evidence reviewed here.

## 40. Ethical and regulatory considerations

MediGuide AI operates in a high-consequence domain even when positioned as informational software. Its design intersects with informed consent, data minimization, accessibility, algorithmic transparency, clinical accountability, and appropriate escalation. The README advises pharmacist verification, translation review, HTTPS, and verified practitioners before real users.

### Implementation analysis

Regulatory classification depends on intended use, claims, features, jurisdiction, and deployment. This paper does not make a legal determination. The project should obtain qualified regulatory and privacy review before marketing patient-specific recommendations, handling sensitive health data at scale, or connecting to national health infrastructure. Product copy, app-store descriptions, and clinical outputs should align with the actual validation and operational controls.

## 41. Threat model and abuse cases

Relevant assets include credentials, medication history, prescription images, emergency profiles, shared reports, API keys, appointment details, and model prompts. Threat actors include opportunistic web attackers, malicious account holders, insiders, token recipients, and accidental disclosure through shared devices. Existing controls include rate limiting, token rotation, password hashing, access checks, and opaque emergency links.

### Implementation analysis

A complete threat model should map assets, trust boundaries, abuse cases, mitigations, and residual risks for each deployment profile. Tests should target object-level authorization, account enumeration, token leakage, upload abuse, prompt injection from images, replay, secret exposure, and denial of service. The audit records meaningful security fixes but also open issues in file retention, backend parity, and live infrastructure verification. Threat modeling must be refreshed as architecture changes.

## 42. Key findings

The strongest engineering contribution is the breadth of a modular feature set combined with a deterministic safety-rule layer and explicit evidence fields. The repository contains focused tests and implementation patterns for authentication, validation, audit logging, and secure emergency-link access. Accessibility, localization, offline access, voice, and reminder capabilities address real interaction barriers.

### Implementation analysis

The largest limitations are evidence and governance gaps: medicine data need pharmacist review; AI and handwriting recognition lack real-world evaluation; live MongoDB, Ollama, and container behavior were not verified in the audit; backend parity remains unresolved; and prescription retention policy is incomplete. Production readiness is not established. The system is better characterized as a substantial prototype or engineering project with testable components than as a clinically validated medicine decision system.

## 43. Recommendations and implementation sequence

First, define the supported production architecture and eliminate ambiguity about Node/SQLite, FastAPI/Mongo, and schema-only PostgreSQL paths. Second, establish a medicine-content governance process with authoritative sources, review dates, versioning, and pharmacist sign-off. Third, close privacy and retention gaps, including uploaded prescription lifecycle and emergency/report sharing semantics.

### Implementation analysis

Fourth, execute integration verification with live databases, Ollama models, browsers, containers, and deployment secrets. Fifth, evaluate OCR and AI against labeled datasets with clinically reviewed expected outputs and explicit abstention criteria. Sixth, test accessibility and usability with target users. Finally, publish a validation report and change-control process. These steps are sequenced to establish reliable foundations before expanding claims or inviting real patients.

## 44. Conclusion

MediGuide AI integrates medicine lookup, deterministic medication-safety rules, AI interaction, scanning, reminders, tracking, emergency access, and care-coordination features in one repository. Its modular design and test suite provide a strong basis for continued engineering. The presence of explicit evidence fields and documented caveats is a useful starting point for responsible development.

### Implementation analysis

The project’s current evidence does not support claims of clinical effectiveness or production readiness. The primary path forward is to turn documented intentions into independently reviewable evidence: curated content, consistent service contracts, live integration results, privacy lifecycle controls, and user-centered evaluation. Until that work is complete, MediGuide AI should be presented as an informational prototype requiring professional verification, not as a substitute for a clinician or pharmacist.

## Architecture diagrams

```mermaid
flowchart LR
  UI[Browser UI: index.html + js] --> NODE[Node server]
  NODE --> SQLITE[(SQLite primary app data)]
  NODE --> MONGO[(MongoDB optional analytics)]
  UI --> NGINX[Nginx alternative container mode]
  NGINX --> FAST[FastAPI service]
  FAST --> MONGO2[(MongoDB application data)]
  FAST --> AI[Ollama integration]
```

The paths above are alternative server modes; they are not a unified runtime.

## Database design

### SQLite tables

| Table | Purpose | Constraints/indexes |
|---|---|---|
| users | Accounts, role, profile, language, photo, 2FA/OAuth identifiers | id primary key; email unique |
| refresh_tokens | Hashed refresh-token sessions | id primary key; token_hash unique; user FK cascade |
| settings | Server settings such as sealed integration configuration | key primary key |
| med_uses | Medicine-use text by medicine identifier | med_id primary key |
| doctors | Clinician directory and account association | id primary key; user FK |
| appointments | Patient-doctor bookings and state | id primary key; user/doctor FKs; partial unique booked doctor+slot |
| reminders | Dose reminders and recurrence settings | id primary key; user FK |
| audit | Security and activity events | integer primary key |
| report_shares | Encrypted report snapshot with hashed share token/expiry/revoke | id primary key; token_hash unique; user FK |
| medication_schedules | Medication schedule definitions | id primary key; user FK; user and active indexes |
| medication_logs | Dose occurrence state | id primary key; user FK; user/schedule/time indexes |
| adverse_events | Patient-reported adverse events | id primary key; user FK; user index |

### MongoDB collections

| Collection | Purpose | Indexes defined |
|---|---|---|
| users | Account/profile | unique email; role; created_at; profile.blood_group |
| medications | Medicine catalogue | unique id; name/generic/ingredient/category; pregnancy/renal/hepatic; text index |
| interactions | Drug interaction pairs | unique med_a+med_b; severity |
| adverse_events | ADR reports | user, medicine, severity, status, created_at |
| medication_schedules | Dose plans | user, medication, active, user+active, start_date |
| medication_logs | Dose logs | user, schedule, timestamp, user+timestamp |
| dosage_assessments | Assessment records | user, medication, timestamp, risk, user+timestamp |
| source_conflicts | Evidence conflicts | medicine, resolved, created_at |
| emergency_profiles | Emergency profile | unique user_email; blood_group |
| clinic_search_history | Place queries | user, search_type, created_at |
| audit_logs | Audit/activity events | timestamp, action, user, resource |
| symptom_checks | Symptom reports | user_email, timestamp |
| reminders | Reminder records | user_email, active, start_date |
| revoked_tokens | Revoked JWT identifiers | unique jti; TTL expires_at |

### MongoDB analytics sources

| Collection | Use | Caveat |
|---|---|---|
| analysis_logs | ADR/analysis fallback | Writer-defined schema |
| medicine_scans | Scan count | Optional; empty is valid |
| scan_history | Fallback scan count | Alternate schema |
| recent_searches | Search aggregation fallback | Field names may differ |
| user_activity | Active user fallback | Identity fields vary |
| analytics | Legacy adherence fallback | Generic historical source |
| chat_analytics | Chat aggregates | Optional metrics |
| audit_logs | Search/activity analytics | Sensitive activity data |

Development Mongo seeds are conditional on nonproduction and empty collections; these are synthetic records, not patient data.

## API inventory — Node server routes

| Method | Route |
|---|---|
| POST | `/api/auth/register` |
| POST | `/api/auth/login` |
| POST | `/api/auth/refresh` |
| POST | `/api/auth/logout` |
| GET | `/api/auth/me` |
| POST | `/api/auth/2fa/setup` |
| POST | `/api/auth/2fa/enable` |
| POST | `/api/auth/2fa/disable` |
| GET | `/api/auth/oauth/status` |
| GET | `/api/auth/oauth/start` |
| GET | `/api/auth/oauth/callback` |
| GET | `/api/health` |
| GET | `/api/ai/status` |
| POST | `/api/ai/analyze-image` |
| POST | `/api/medicine/analyze` |
| GET | `/api/places/geocode` |
| GET | `/api/places/nearby` |
| PUT | `/api/profile` |
| GET | `/api/medicines/uses` |
| POST | `/api/medicine/ocr` |
| GET | `/api/medicine/search` |
| GET | `/api/health/sources` |
| POST | `/api/ai/generate` |
| GET | `/api/chat/history` |
| POST | `/api/chat/history` |
| DELETE | `/api/chat/history` |
| GET | `/api/doctors` |
| GET | `/api/doctors/{id}/slots` |
| POST | `/api/appointments` |
| GET | `/api/appointments` |
| GET | `/api/health/summary` |
| GET | `/api/health/report-shares` |
| POST | `/api/health/report-shares` |
| DELETE | `/api/health/report-shares/{id}` |
| POST | `/api/health/shared-report/access` |
| DELETE | `/api/appointments/{id}` |
| GET | `/api/doctor/appointments` |
| PATCH | `/api/doctor/appointments/{id}` |
| GET | `/api/reminders` |
| POST | `/api/reminders` |
| PUT | `/api/reminders/{id}` |
| DELETE | `/api/reminders/{id}` |
| GET | `/api/schedules` |
| POST | `/api/schedules` |
| GET | `/api/schedules/{id}` |
| PUT | `/api/schedules/{id}` |
| DELETE | `/api/schedules/{id}` |
| POST | `/api/schedules/{id}/log` |
| GET | `/api/schedules/{id}/adherence` |
| POST | `/api/safety/dosage-check` |
| POST | `/api/interactions/check` |
| POST | `/api/safety/score` |
| POST | `/api/adr` |
| GET | `/api/adr` |
| GET | `/api/adr/stats` |
| PUT | `/api/adr/{id}` |
| DELETE | `/api/adr/{id}` |
| GET | `/api/stats` |
| GET | `/api/admin/stats` |
| GET | `/api/analytics` |
| GET | `/api/analytics/adr` |
| GET | `/api/analytics/adherence` |
| GET | `/api/analytics/searches` |
| GET | `/api/analytics/users` |
| GET | `/api/admin/analytics` |
| GET | `/api/admin/analytics/users` |
| GET | `/api/admin/analytics/adr` |
| GET | `/api/admin/analytics/adherence` |
| GET | `/api/admin/analytics/searches` |
| GET | `/api/admin/analytics/chat` |
| POST | `/api/admin/analytics/export` |
| POST | `/api/analytics/medicine-search` |
| GET | `/api/admin/users` |
| POST | `/api/admin/doctors` |
| GET | `/api/admin/appointments` |
| POST | `/api/admin/appointments` |
| PUT | `/api/admin/appointments/{id}` |
| DELETE | `/api/admin/appointments/{id}` |
| PUT | `/api/admin/users/{id}/role` |
| GET | `/api/admin/audit` |
| PUT | `/api/admin/ai` |
| GET | `/api/admin/oauth` |
| PUT | `/api/admin/oauth` |
| PUT | `/api/admin/medicines/{id}/uses` |
| DELETE | `/api/admin/medicines/{id}/uses` |

## API inventory — FastAPI OpenAPI routes

| Method | Route |
|---|---|
| POST | `/api/safety/dosage-check` |
| POST | `/api/safety/score` |
| POST | `/api/interactions/check` |
| GET | `/api/reminders` |
| POST | `/api/reminders` |
| PUT | `/api/reminders/{reminder_id}` |
| DELETE | `/api/reminders/{reminder_id}` |
| GET | `/api/emergency/profile` |
| POST | `/api/emergency/profile` |
| GET | `/api/emergency/qr` |
| POST | `/api/symptom-check` |
| POST | `/api/adr` |
| GET | `/api/adr` |
| GET | `/api/adr/stats` |
| PUT | `/api/adr/{adr_id}` |
| DELETE | `/api/adr/{adr_id}` |
| POST | `/api/schedules` |
| GET | `/api/schedules` |
| GET | `/api/schedules/{schedule_id}` |
| PUT | `/api/schedules/{schedule_id}` |
| DELETE | `/api/schedules/{schedule_id}` |
| POST | `/api/schedules/{schedule_id}/log` |
| GET | `/api/schedules/{schedule_id}/adherence` |
| GET | `/` |
| GET | `/health` |
| GET | `/api/medicines/uses` |
| POST | `/api/auth/register` |
| POST | `/api/auth/login` |
| POST | `/api/auth/logout` |
| GET | `/api/auth/me` |
| POST | `/api/auth/refresh` |
| GET | `/api/places/nearby` |
| GET | `/api/medicine/search` |
| GET | `/api/medicine/{med_id}` |
| GET | `/api/medicine/{med_id}/alternatives` |
| POST | `/api/medicine/upload` |
| POST | `/api/prescription/upload` |
| POST | `/api/prescription/analyze-full` |
| POST | `/api/prescription/analyze` |
| POST | `/api/chat` |
| GET | `/api/company` |
| GET | `/api/company/{company_name}` |
| GET | `/api/profile` |
| PUT | `/api/profile` |
| GET | `/api/admin/stats` |
| GET | `/api/admin/users` |
| POST | `/api/admin/medicines` |
| GET | `/api/admin/audit` |
| GET | `/api/admin/database/status` |
| POST | `/api/admin/database/validate` |
| POST | `/api/admin/database/reindex` |
| POST | `/api/admin/database/migrate` |
| GET | `/api/emergency/view/{token}` |

FastAPI OpenAPI lists path/method operations and may not cover all runtime endpoints. Node authorization rules are partly explicit route options and partly handler-level. Treat the services as separate contracts until parity tests are established.

## OCR and prescription analysis

The OCR workflow accepts an image, delegates analysis through the configured vision route/provider, validates returned medicine candidates against known data, and presents results to the user. The repository does not provide evidence that image preprocessing, blur/brightness/rotation measurement, calibrated confidence, or handwritten extraction meets release thresholds. The evaluator has six passing harness tests but an empty corpus: 0 cases, 18 missing categories, `release_eligible=false`. No accuracy or zero-hallucination claim is justified.

## Security analysis

Controls visible in source include password hashing, JWT access tokens, rotating refresh tokens, optional TOTP and OAuth, role checks, rate limiting, request validation, security headers, audit events, opaque emergency/report sharing tokens, encrypted report snapshots, and sensitive-value redaction in diagnostics. Remaining work includes verifying object-level authorization across both services, documented data retention/deletion, production secret rotation, live TLS/database configuration, upload scanning/retention, and uniform route ownership.

## Testing catalogue — 50 cases

| # | Area | Test | Route/fixture | Expected evidence |
|---:|---|---|---|---|
| 1 | Authentication | Register accepts valid unique account | POST /api/auth/register | 201; user profile returned; password absent |
| 2 | Authentication | Registration rejects malformed email | POST /api/auth/register | 400 validation response; no account created |
| 3 | Authentication | Duplicate email is rejected | POST /api/auth/register | 409 conflict |
| 4 | Authentication | Login rejects incorrect password | POST /api/auth/login | 401; generic credential message |
| 5 | Authentication | Refresh rotates refresh token | POST /api/auth/refresh | New valid session; old token revoked |
| 6 | Authentication | Logout revokes refresh token | POST /api/auth/logout | Session cannot be refreshed |
| 7 | Authentication | Admin route rejects patient | GET /api/admin/users | 403 |
| 8 | Authentication | Expired JWT is rejected | Protected API route | 401; no private payload |
| 9 | Medicine | Search matches brand and generic names | GET /api/medicine/search | Expected fixture records returned |
| 10 | Medicine | Unknown medicine returns not found | GET /api/medicine/{id} | 404 |
| 11 | Medicine | Alternative is ingredient matched | GET /api/medicine/{id}/alternatives | Only same-ingredient candidates; disclaimer present |
| 12 | Medicine | Uses mapping serves frontend | GET /api/medicines/uses | JSON mapping returned |
| 13 | Medicine | Image upload rejects unsupported MIME type | POST /api/medicine/upload | 400; no file persisted |
| 14 | Medicine | Image upload rejects oversized payload | POST /api/medicine/upload | 400; limit surfaced |
| 15 | Safety | Dosage request rejects nonpositive dose | POST /api/safety/dosage-check | 422/400; no assessment persisted |
| 16 | Safety | Supported frequency computes daily exposure | POST /api/safety/dosage-check | Correct deterministic multiplication |
| 17 | Safety | Unsupported frequency is rejected or normalized explicitly | POST /api/safety/dosage-check | Documented validation behavior; no silent wrong dose |
| 18 | Safety | Pediatric weight boundary is handled | Safety engine unit case | Rule output cites missing/valid context as applicable |
| 19 | Safety | Pregnancy context is included | Safety engine unit case | Relevant finding returned with evidence |
| 20 | Safety | Renal impairment rule evaluates known context | Safety engine unit case | Rule finding includes severity/source fields |
| 21 | Safety | Interaction check requires at least two IDs | POST /api/interactions/check | Validation response for fewer than two |
| 22 | Safety | Known interaction pair is detected | POST /api/interactions/check | Pair and configured severity returned |
| 23 | Safety | Safety score handles empty medicine list | POST /api/safety/score | Defined validation/empty response; no fabricated score |
| 24 | OCR | Printed prescription extraction is exact | OCR labeled corpus | Names, strength, dose, doctor/date compared to ground truth |
| 25 | OCR | Handwriting abstains when ambiguous | Handwritten fixture | REVIEW_REQUIRED; no unsupported medicine |
| 26 | OCR | Blurry image yields quality warning | Mild-blur fixture | Quality/confidence warning checked |
| 27 | OCR | Unreadable image blocks extraction | Poor-quality fixture | POOR and no medicine prediction |
| 28 | OCR | Medicine strip identifies catalog item | Strip fixture | Brand/generic/strength compared to reviewed truth |
| 29 | OCR | Medicine box extracts manufacturer/strength | Box fixture | Fields checked against approved catalog |
| 30 | OCR | Multiple medicines preserve count and identity | Multi-item fixture | Every item compared; no extras |
| 31 | OCR | Rotated image is handled | Rotated fixture | Rotation capability verified against actual engine |
| 32 | OCR | Low-light image returns warning | Dark fixture | Quality warning and exact extraction checked |
| 33 | OCR | Random object produces no medicine | Negative fixture | No medicine false positive |
| 34 | OCR | Fake medicine string remains unverified | ABCXYZ-9999 fixture | Unverified text; no catalog hallucination |
| 35 | OCR | Doctor name is not guessed | Prescription fixture | Exact visible name or Not Detectable |
| 36 | OCR | Date preserves printed interpretation | Date fixture | Date matches ground truth policy |
| 37 | OCR | Dosage frequency maps correctly | Dosage fixture | Literal dose/frequency values checked |
| 38 | OCR | Duration is not inferred | Duration fixture | Only visible duration accepted |
| 39 | OCR | Catalog verification rejects unknown name | Catalog fixture | Unverified state unless catalog match |
| 40 | OCR | 100-run hallucination sweep | 100 reviewed runs | Zero unsupported medicines/doses/doctors/strengths required |
| 41 | Tracking | Schedule create/list/update/delete is owner scoped | /api/schedules | Correct persistence; cross-user access denied |
| 42 | Tracking | Dose log updates adherence counts | POST /api/schedules/{id}/log | Taken/missed/skipped totals consistent |
| 43 | Tracking | No dose logs yields null or explicit empty adherence | GET schedule adherence | No misleading 0% clinical interpretation |
| 44 | Reminders | Reminder rejects invalid date/time | POST /api/reminders | Validation error; no row saved |
| 45 | ADR | ADR report accepts valid severity and status | POST /api/adr | Created record; owner-scoped read |
| 46 | Emergency | Emergency QR token is opaque, expiring, revocable | GET /api/emergency/qr | Access only through active bearer token |
| 47 | Analytics | Empty collections return valid empty analytics | GET /api/analytics | available=true with zero totals and empty arrays |
| 48 | Analytics | Missing analytics collections are initialized/treated empty | Mongo analytics fixture | No 503 for empty/missing namespaces |
| 49 | Analytics | Mongo connection/TLS failure provides diagnosis | Mongo failure injection | available=false with sanitized actual reason; HTTP behavior verified |
| 50 | Analytics | ADR/adherence/search/users aggregations match fixtures | Analytics fixture | Groups and totals equal deterministic expected values |
| 51 | Operations | Health check reports service state | GET /api/health | Healthy app response; dependency state is distinguishable |
| 52 | Operations | Validation diagnostic redacts sensitive data | Invalid request | URL/body/response logged without credentials or PHI |

## Fresh verification results

| Check | Result | Interpretation |
|---|---|---|
| Python suite | 197 passed, 9 skipped, 8 warnings; 14.47 s | Passed with skips; no claim on production services |
| JavaScript unit suite | 102 passed, 6 failed across 11 files | Failed: analytics DOM fixtures (2), tracker backend mock export (3), stale service-worker precache graph (1) |
| Node aggregate npm test | medicine data checks 12 passed; server suite failed one assertion | Failure: tests/server.test.mjs:224 “language + context in system prompt” |
| Lint | npm run lint passed | Passed |
| OCR evaluator tests | 6 passed | Harness tests only; no image corpus scored |
| OCR benchmark report | 0 total cases; all 18 categories missing; release_eligible=false | No accuracy or zero-hallucination result can be claimed |
| Database integration | Not tested live in this report | No live Atlas/local Mongo connection; no TLS/IP allowlist/credential conclusion |
| Visual report rendering | Not verified: LibreOffice renderer unavailable in environment | DOCX generated and structurally inspected; page count is approximate |

JavaScript failures: analytics DOM fixtures (2), medication-tracker mock export `onChange` (3), stale service-worker precache graph (1). The aggregate Node test fails `tests/server.test.mjs:224` on “language + context in system prompt.” OCR evaluator passing tests validate harness behavior, not scanner accuracy.

## Deployment guide

Node/Render mode: Node server + SQLite primary store on persistent disk; optional MongoDB analytics. The local config example selects Mongo at `mongodb://127.0.0.1:27017/mediguide_db` for analytics. URI precedence: `MONGODB_URI` → `MONGODB_URL` → production-only `MONGO_URI` → local default. `DATABASE_NAME` defaults to `mediguide_db`.

Docker Compose mode: Nginx + FastAPI + MongoDB. It is a distinct deployment profile. An Atlas TLS handshake failure should be diagnosed through DNS/SRV records, TLS negotiation, Atlas IP network access list, credentials/authSource and cluster URI. Do not turn off certificate validation. Local fallback requires a reachable local MongoDB and does not migrate Atlas data.

## Limitations and future enhancements

Current evidence does not establish clinical validation, OCR release thresholds, production analytics connectivity, complete backend parity, production-scale performance, accessibility acceptance, or deployment recovery. Priorities: declare one authoritative deployment path; fix current JavaScript/Node test failures; govern medicine evidence; collect independently reviewed OCR fixtures; verify live dependencies; complete privacy lifecycle and accessibility studies; then publish evidence for any patient-facing clinical claims.

## References

- MediGuide AI repository source, documentation and tests. Snapshot reviewed 2 December 2026. Repository evidence; see Appendix G.
- MongoDB Node.js Driver: TLS/SSL. https://www.mongodb.com/docs/drivers/node/current/security/tls/
- MongoDB Node.js Driver: Connection troubleshooting. https://www.mongodb.com/docs/drivers/node/current/connect/connection-troubleshooting/
- MongoDB Node.js Driver: Connection options. https://www.mongodb.com/docs/drivers/node/current/connect/connection-options/
- Node.js documentation: SQLite. https://nodejs.org/api/sqlite.html
- FastAPI documentation. https://fastapi.tiangolo.com/
- Ollama: Vision models. https://ollama.com/blog/vision-models
- WHO. Ethics and governance of artificial intelligence for health. 2021. https://www.who.int/publications/i/item/9789240029200
- WHO. Ethics and governance of artificial intelligence for health: guidance on large multi-modal models. 2026. https://www.who.int/publications/i/item/9789240124073
- CDSCO. Drugs Rules and official publications. https://cdsco.gov.in/opencms/opencms/en/Acts-and-rules/Drugs-Rules/
- OWASP Authentication Cheat Sheet. https://cheatsheetseries.owasp.org/cheatsheets/Authentication_Cheat_Sheet.html
- OWASP Session Management Cheat Sheet. https://cheatsheetseries.owasp.org/cheatsheets/Session_Management_Cheat_Sheet.html

## Repository file inventory

318 tracked files were inventoried at report generation.
- `.agent/workflows/add-phase.md`
- `.agent/workflows/add-todo.md`
- `.agent/workflows/audit-milestone.md`
- `.agent/workflows/check-todos.md`
- `.agent/workflows/complete-milestone.md`
- `.agent/workflows/debug.md`
- `.agent/workflows/discuss-phase.md`
- `.agent/workflows/execute.md`
- `.agent/workflows/help.md`
- `.agent/workflows/insert-phase.md`
- `.agent/workflows/install.md`
- `.agent/workflows/list-phase-assumptions.md`
- `.agent/workflows/map.md`
- `.agent/workflows/new-milestone.md`
- `.agent/workflows/new-project.md`
- `.agent/workflows/pause.md`
- `.agent/workflows/plan-milestone-gaps.md`
- `.agent/workflows/plan.md`
- `.agent/workflows/progress.md`
- `.agent/workflows/remove-phase.md`
- `.agent/workflows/research-phase.md`
- `.agent/workflows/resume.md`
- `.agent/workflows/sprint.md`
- `.agent/workflows/update.md`
- `.agent/workflows/verify.md`
- `.agent/workflows/web-search.md`
- `.agent/workflows/whats-new.md`
- `.agents/agents/gsd-debugger.md`
- `.agents/agents/gsd-executor.md`
- `.agents/agents/gsd-planner.md`
- `.agents/agents/gsd-researcher.md`
- `.agents/agents/gsd-verifier.md`
- `.agents/skills/codebase-mapper/SKILL.md`
- `.agents/skills/context-compressor/SKILL.md`
- `.agents/skills/context-fetch/SKILL.md`
- `.agents/skills/context-health-monitor/SKILL.md`
- `.agents/skills/debugger/SKILL.md`
- `.agents/skills/empirical-validation/SKILL.md`
- `.agents/skills/executor/SKILL.md`
- `.agents/skills/plan-checker/SKILL.md`
- `.agents/skills/planner/SKILL.md`
- `.agents/skills/subagent-delegation/SKILL.md`
- `.agents/skills/token-budget/SKILL.md`
- `.agents/skills/verifier/SKILL.md`
- `.dockerignore`
- `.env.example`
- `.env.production.example`
- `.eslintignore`
- `.eslintrc.json`
- `.gemini/GEMINI.md`
- `.github/workflows/ci.yml`
- `.github/workflows/deploy-render.yml`
- `.gitignore`
- `.gsd/examples/cross-platform.md`
- `.gsd/examples/multi-wave-workflow.md`
- `.gsd/examples/quick-reference.md`
- `.gsd/examples/workflow-example.md`
- `.gsd/templates/DEBUG.md`
- `.gsd/templates/PLAN.md`
- `.gsd/templates/RESEARCH.md`
- `.gsd/templates/SUMMARY.md`
- `.gsd/templates/UAT.md`
- `.gsd/templates/VERIFICATION.md`
- `.gsd/templates/architecture.md`
- `.gsd/templates/context.md`
- `.gsd/templates/decisions.md`
- `.gsd/templates/discovery.md`
- `.gsd/templates/journal.md`
- `.gsd/templates/milestone.md`
- `.gsd/templates/phase-summary.md`
- `.gsd/templates/project.md`
- `.gsd/templates/requirements.md`
- `.gsd/templates/roadmap.md`
- `.gsd/templates/spec.md`
- `.gsd/templates/sprint.md`
- `.gsd/templates/stack.md`
- `.gsd/templates/state.md`
- `.gsd/templates/state_snapshot.md`
- `.gsd/templates/todo.md`
- `.gsd/templates/token_report.md`
- `.gsd/templates/user-setup.md`
- `AUDIT_REPORT.md`
- `DEPLOYMENT.md`
- `Dockerfile`
- `Dockerfile.frontend`
- `GSD-STYLE.md`
- `Images/11042_2020_10151_Fig1_HTML.png`
- `Images/doctor-portraits.png`
- `Images/download.jpg`
- `Images/images (1).jpg`
- `Images/images (2).jpg`
- `Images/images.jpg`
- `Images/medicine.jpg`
- `Images/patient-portraits.png`
- `Images/prescription.jpg`
- `PROJECT_RULES.md`
- `PROJECT_STATUS.md`
- `README.md`
- `VERSION`
- `adapters/CLAUDE.md`
- `adapters/GEMINI.md`
- `adapters/GPT_OSS.md`
- `analytics-dashboard-preview.png`
- `backend/__init__.py`
- `backend/api/__init__.py`
- `backend/api/db.py`
- `backend/api/deps.py`
- `backend/api/middleware.py`
- `backend/api/routes/__init__.py`
- `backend/api/routes/admin.py`
- `backend/api/routes/adr.py`
- `backend/api/routes/ai.py`
- `backend/api/routes/auth.py`
- `backend/api/routes/company.py`
- `backend/api/routes/dosage.py`
- `backend/api/routes/emergency.py`
- `backend/api/routes/interactions.py`
- `backend/api/routes/medicines.py`
- `backend/api/routes/ollama.md`
- `backend/api/routes/ollama.py`
- `backend/api/routes/places.py`
- `backend/api/routes/prescriptions.py`
- `backend/api/routes/profile.py`
- `backend/api/routes/reminders.py`
- `backend/api/routes/tracker.py`
- `backend/clinical_rules/__pycache__/base_rule.cpython-314.pyc`
- `backend/clinical_rules/__pycache__/context.cpython-314.pyc`
- `backend/clinical_rules/__pycache__/elderly_rule.cpython-314.pyc`
- `backend/clinical_rules/__pycache__/hepatic_rule.cpython-314.pyc`
- `backend/clinical_rules/__pycache__/interaction_rule.cpython-314.pyc`
- `backend/clinical_rules/__pycache__/pediatric_rule.cpython-314.pyc`
- `backend/clinical_rules/__pycache__/pregnancy_rule.cpython-314.pyc`
- `backend/clinical_rules/__pycache__/renal_rule.cpython-314.pyc`
- `backend/clinical_rules/__pycache__/rule_engine.cpython-314.pyc`
- `backend/clinical_rules/__pycache__/source_conflict_rule.cpython-314.pyc`
- `backend/clinical_rules/__pycache__/weight_rule.cpython-314.pyc`
- `backend/clinical_rules/base_rule.py`
- `backend/clinical_rules/context.py`
- `backend/clinical_rules/elderly_rule.py`
- `backend/clinical_rules/hepatic_rule.py`
- `backend/clinical_rules/interaction_rule.py`
- `backend/clinical_rules/pediatric_rule.py`
- `backend/clinical_rules/pregnancy_rule.py`
- `backend/clinical_rules/renal_rule.py`
- `backend/clinical_rules/rule_engine.py`
- `backend/clinical_rules/source_conflict_rule.py`
- `backend/clinical_rules/weight_rule.py`
- `backend/database.py`
- `backend/main.py`
- `backend/models/__pycache__/clinical.cpython-314.pyc`
- `backend/models/__pycache__/safety.cpython-314.pyc`
- `backend/models/clinical.py`
- `backend/models/safety.py`
- `backend/requirements.txt`
- `backend/response_models.py`
- `backend/safety_engine.py`
- `backend/source_conflict_engine.py`
- `backend/utils/__init__.py`
- `backend/utils/audit_logger.py`
- `backend/utils/rate_limiter.py`
- `backend/utils/validators.py`
- `backend/validators.py`
- `check_brackets.py`
- `css/components.css`
- `css/modals.css`
- `css/style.css`
- `data/medications_100.json`
- `data/medications_500.json`
- `data/medications_additional.json`
- `data/medicines.json`
- `debug_gemini.mjs`
- `docker-compose.yml`
- `docs/400-503-audit.md`
- `docs/API_SPEC.md`
- `docs/MediGuide_AI_Research_Report.docx`
- `docs/MediGuide_AI_Research_Report_Illustrated.docx`
- `docs/report-images/admin-analytics-preview.png`
- `docs/report-images/medication-tracker-test-screenshot.png`
- `"e -File -Include \357\200\252.py,\357\200\252.json,\357\200\252.yaml,\357\200\252.yml \357\201\274"`
- `electron-main.js`
- `entrypoint.sh`
- `gunicorn.conf.py`
- `icons/icon.svg`
- `index.html`
- `js/app.js`
- `js/components/admin.js`
- `js/components/appointments.js`
- `js/components/auth.js`
- `js/components/chatBot.js`
- `js/components/clinicFinder.js`
- `js/components/clinicalFindings.js`
- `js/components/companyList.js`
- `js/components/consent.js`
- `js/components/healthDashboard.js`
- `js/components/healthReport.js`
- `js/components/medicationTracker.js`
- `js/components/medicineDetail.js`
- `js/components/reminders.js`
- `js/components/scanner.js`
- `js/components/search.js`
- `js/components/settings.js`
- `js/components/symptomChecker.js`
- `js/config.js`
- `js/data/medicineDB.js`
- `js/i18n.js`
- `js/services/analytics.js`
- `js/services/backend.js`
- `js/services/chatHistory.js`
- `js/services/healthAssistant.js`
- `js/services/healthSources.js`
- `js/services/ollama.js`
- `js/services/voice.js`
- `js/sharedReport.js`
- `js/utils/abha.js`
- `js/utils/audit.js`
- `js/utils/helpers.js`
- `js/utils/profilePhoto.js`
- `js/utils/rxParser.js`
- `js/utils/scannerResult.js`
- `js/utils/storage.js`
- `js/utils/totp.js`
- `manifest.json`
- `model_capabilities.yaml`
- `nginx-security-headers.conf`
- `nginx.conf`
- `openapi.json`
- `package-lock.json`
- `package.json`
- `playwright.config.js`
- `pytest.ini`
- `render.yaml`
- `scripts/build_research_report.py`
- `scripts/db_init.py`
- `scripts/e2e-server.mjs`
- `scripts/live-api-matrix.mjs`
- `scripts/live-one-scan.mjs`
- `scripts/production-live-validation.mjs`
- `scripts/search_repo.ps1`
- `scripts/search_repo.sh`
- `scripts/seed_database.py`
- `scripts/seed_interactions.py`
- `scripts/seed_medications.py`
- `scripts/setup_search.ps1`
- `scripts/setup_search.sh`
- `scripts/validate-agents.ps1`
- `scripts/validate-agents.sh`
- `scripts/validate-all.ps1`
- `scripts/validate-all.sh`
- `scripts/validate-encoding.ps1`
- `scripts/validate-encoding.sh`
- `scripts/validate-skills.ps1`
- `scripts/validate-skills.sh`
- `scripts/validate-templates.ps1`
- `scripts/validate-templates.sh`
- `scripts/validate-workflows.ps1`
- `scripts/validate-workflows.sh`
- `scripts/verify-scan-actions.mjs`
- `server/app.js`
- `server/cli.js`
- `server/index.js`
- `server/lib/analytics.js`
- `server/lib/config.js`
- `server/lib/db.js`
- `server/lib/healthSources.js`
- `server/lib/http.js`
- `server/lib/mongo.js`
- `server/lib/ollama.js`
- `server/lib/security.js`
- `server/routes/api.js`
- `server/routes/auth.js`
- `server/schema.postgres.sql`
- `server/schema.sql`
- `shared-report.html`
- `sw.js`
- `tests/backend/server.test.js`
- `tests/browser.e2e.py.txt`
- `tests/conftest.py`
- `tests/e2e/medicine-scanner.spec.js`
- `tests/fakegem.mjs`
- `tests/run.mjs`
- `tests/server.test.mjs`
- `tests/setup.js`
- `tests/test_adr_reporting.py`
- `tests/test_api_dosage.py`
- `tests/test_auth_token_rotation.py`
- `tests/test_clinical_rules.py`
- `tests/test_database_schema.py`
- `tests/test_db_seeding.py`
- `tests/test_dosage_charts.py`
- `tests/test_emergency_qr.py`
- `tests/test_emergency_qr_access.py`
- `tests/test_interactions.py`
- `tests/test_medication_tracker.py`
- `tests/test_medications_validation.py`
- `tests/test_nearby_clinic.py`
- `tests/test_ollama_route.py`
- `tests/test_phase1_auth_validation.py`
- `tests/test_phase2_dosage.py`
- `tests/test_phase2_routes.py`
- `tests/test_prescription_analyzer.py`
- `tests/test_pwa_offline.py`
- `tests/test_safety_engine.py`
- `tests/test_safety_score.py`
- `tests/test_smart_reminders.py`
- `tests/test_source_conflict.py`
- `tests/test_voice_mode.py`
- `tests/unit/accessibility-vitest.test.js`
- `tests/unit/analytics-pipeline.test.js`
- `tests/unit/medication-tracker-auth.test.js`
- `tests/unit/medicine-db.test.js`
- `tests/unit/mongo-config.test.js`
- `tests/unit/ollama-scan-verification.test.js`
- `tests/unit/scanner-core.test.js`
- `tests/unit/scanner-result.test.js`
- `tests/unit/scanner-rx.test.js`
- `tests/unit/service-worker-shell.test.js`
- `uvicorn.py`
- `vitest.config.js`

## Repository update addendum — 5 December 2026

This addendum records scanner changes made after the 2 December repository snapshot described above. The image path now preserves images up to a 2,048-pixel working edge, samples average exposure and applies a brightness adjustment to very dark or overexposed frames, and requests up to two overlapping zoom views when the full-frame OCR text is short or uncertain. The scanner selects the strongest literal transcription candidate and displays progress while it re-reads focused views. Medicine names remain unverified until they match visible OCR evidence and a catalog entry; no model confidence is represented as a measured accuracy percentage.

Focused verification of the OCR, scanner prescription, and OCR benchmark-harness tests passed 43 tests across three files. These are software-path tests, not a real-image accuracy result. The checked-in labeled OCR corpus remains empty, and the configured Ollama service was unreachable during the latest live-preview check; therefore this addendum does not establish a measured improvement in recognition accuracy or live readiness.
