# MediGuide AI · Smart Medicine Assistant

Elderly-friendly medicine information for India: CDSCO-approved medicine search, dosage visuals, a multimodal
Ollama assistant, English/Hindi/Tamil/Bengali interface, voice-first mode, medicine reminders, doctor
appointments with video consultation links, prescription reading, ABHA linking, installable offline PWA.
Implements `MediGuide_AI_SRS_1.docx` including the §12.3 future-enhancement list. Node 22+, **no npm dependencies**.

## Run

```
npm start            # http://localhost:5600  (server + front-end, "server mode")
npm run make-admin -- you@example.com     # after registering in the app
npm test             # unit + 107 server integration assertions (fake Ollama + fake OAuth provider)
npm run static       # front-end only on :5500 ("local mode": no accounts/appointments server)
```

Open the app and register. Make yourself admin with the command above, then ensure Ollama is running. Pull `llama3.2` for chat and `qwen3-vl:4b` for image and prescription reading (`ollama pull llama3.2` and `ollama pull qwen3-vl:4b`). The scanner falls back to `llava:latest` when the configured vision model is not installed. Set `OLLAMA_VISION_MODEL` to select another installed vision model.

Two modes, chosen automatically (`/api/health`): **server mode** (everything below) and **local mode** (static hosting:
browser-only demo accounts, admin-entered key in that browser, local reminders; no appointments).

## Advanced features (SRS §12.3)

| Item | Status | Where |
|---|---|---|
| Backend API (Node.js) | Done: 31 endpoints, zero dependencies | `server/` |
| PostgreSQL | **Schema provided, not run.** The server uses SQLite (`node:sqlite`); port `server/lib/db.js` to `pg` | `server/schema.postgres.sql` |
| OAuth2 + JWT | Done: JWT access (15 min) + rotating HttpOnly refresh cookie with reuse detection; OAuth2 code flow + PKCE. **OAuth tested against a simulated provider only**, not live Google | `server/routes/auth.js` |
| 2FA | Done: TOTP (RFC 6238) enrolment and login in the UI | profile modal |
| Multi-language | UI + AI replies in hi/ta/bn. **Medicine facts stay English; translations need native/clinical review** | `js/i18n.js` |
| Voice-first | Done: voice search, dictation, read-aloud, Voice Mode (auto-read, auto-send). Needs a browser with speech support and language voices | `js/services/voice.js` |
| Prescription OCR | Done via local AI vision → structured table → one-tap reminders. Not benchmarked on real handwriting | `js/components/scanner.js` |
| PWA / offline | Done for static assets and bundled data. **No Web Push** | `sw.js` |
| Medicine reminders | Done (server-synced when logged in). **Alerts fire while the app is open** | `js/components/reminders.js` |
| ABHA | Number/address **format check and storage only**. No ABDM verification (needs NHA registration and credentials) | `js/utils/abha.js` |
| Doctor appointments | Done with **fictional sample doctors**, slot rules, double-booking protection. Video = third-party meet.jit.si link. No payments or doctor portal | `js/components/appointments.js` |

## Security summary

Scrypt password hashing · JWT HS256 with algorithm pinning · refresh rotation + reuse detection · TOTP 2FA · AES-256-GCM
for the stored API key · rate limiting (login, AI, booking, global) · strict CSP (no inline scripts) · no API caching in the
service worker · path-traversal-safe static server · input validation on every route · audit log without message content ·
Local AI runs on your device · consent before any data is processed.

## Before real users

1. Have a pharmacist verify every medicine, dose and alternative against CDSCO/label data.
2. Replace sample doctors with verified practitioners; add proper consent, payment and clinical-record rules.
3. Serve over HTTPS with `NODE_ENV=production`; set `JWT_SECRET` and `SERVER_SECRET`.
4. Get translations reviewed; run Lighthouse and real-device tests (not measured here).

## 📦 Features

### Core Platform
- **Medicine Search** – By name, company, category, symptoms
- **Medicine Details** – Dosage charts, side effects, alternatives
- **Company Directory** – Manufacturer filter chips with counts
- **Pharmacy Links** – 5 verified Indian pharmacies (Tata 1mg, Apollo, PlatinumRx, Netmeds, PharmEasy)

### Dosage Safety Platform
- **Safety Check Form** – Age, weight, conditions, dose, frequency
- **Daily Exposure Calculator** – From frequency to daily multiplier map
- **Risk Level Classification** – INFORMATIONAL → CRITICAL_REVIEW_REQUIRED
- **Evidence Attribution** – Source name, tier, confidence score, retrieval date

### Clinical Rules Engine
- **Pediatric Rule** – Age < 18, dose > pediatric_max (HIGH severity)
- **Weight-based Rule** – mg/kg > max_mg_per_kg or weight < 40kg (HIGH/MODERATE)
- **Elderly Rule** – Age ≥ 65 (MODERATE severity)
- **Pregnancy Rule** – Category C/D/X (CRITICAL/HIGH)
- **Renal/Hepatic Rules** – Condition + adjustment flag (HIGH severity)
- **Drug Interaction Rule** – Concurrent medications with known interactions
- **Source Conflict Rule** – Conflicting evidence across dosage/interaction sources

### AI Features
- **Multimodal Chat** – Text + image analysis (Ollama integration)
- **API Key Management** – Set, show/hide, validate Ollama API key prefix
- **Chat History Persistence** – Last 40 messages in localStorage
- **Quick-prompt Chips** – 5 common queries (side effects, dosage, interactions, pregnancy, elderly)
- **Disclaimer Enforcement** – On every AI response + app banner

### Voice Mode (Feature 1)
- **SpeechRecognition** – Continuous dictation with transcript preview
- **Microphone Handling** – Graceful error handling with guidance
- **Auto-submit** – Voice mode toggle to send to chat
- **Accessibility** – Elderly mode, high contrast, screen readers

### Medication Dosage Charts (Feature 2)
- **Adult/Pediatric Charts** – Safe dose ranges with risk colors
- **Daily Exposure Chart** – Current dose vs. safe limits
- **Evidence Attribution Display** – Source confidence scores

### Healthcare Facility Finder (Feature 3)
- **Geolocation** – Browser location with permission handling
- **Overpass API** – Backend proxy (no API keys in frontend)
- **Leaflet + OpenStreetMap** – Interactive map
- **Type/Radius Filters** – Clinic, hospital, pharmacy, emergency care

### Medication Tracker (Feature 4)
- **Schedule CRUD** – Create, read, update, delete medication schedules
- **Time Slots** – Morning, Afternoon, Evening, Bedtime
- **Dose Logging** – Taken/Skipped/Missed with notes
- **Adherence Dashboard** – 30-day stats with donut chart

### Smart Medication Reminders (Feature 5)
- **Browser Notifications** – In-page + browser push
- **Background Sync** – Sync when online
- **Snooze/Taken Actions** – Quick response buttons
- **Voice Mode Integration** – Speaks reminders

### Prescription Analyzer (Feature 6)
- **OCR Text Extraction** – Regex-based medicine/dosage/frequency detection
- **Medicine Detection** – Matches against CDSCO database
- **Safety Engine Integration** – Triggers dosage check, interactions, clinical rules

### Adverse Drug Reaction Reporting (Feature 7)
- **ADR CRUD** – Full adverse event management
- **Severity Levels** – Mild, Moderate, Severe, Critical
- **Stats Dashboard** – Top reactions, severity distribution

### Patient Safety Score (Feature 8)
- **Multi-medication Risk Aggregation** – Combined risk assessment
- **Visual Safety Gauge** – Donut chart with color-coded risk
- **Severity Breakdown** – Findings count by severity
- **Top 5 Concerns** – Sorted by severity

### Emergency Profile & QR (Feature 10)
- **Emergency Profile CRUD** – Blood group, allergies, conditions, contacts
- **QR Code Generation** – Base64 PNG with emergency data
- **Public View Endpoint** – No auth required for QR data

### PWA & Offline Mode (Feature 9)
- **Service Worker** – Cache strategies for performance
- **Install Prompt** – App install capability
- **Offline Read-only** – Medicine search works offline
- **Background Sync** – Sync reminders, schedules, chat

### Database (Feature 11)
- **13 Collections** – Users, audit_logs, medications, interactions, ADRs, schedules, etc.
- **Validation** – Schema validation on all operations
- **Indexes** – Unique, compound, text search
- **Migrations** – Auto-migration on startup

## 🎯 Target Users

- **Elderly patients and caregivers** – Elderly-friendly mode built-in
- **General public** – Medicine information and safety checks
- **Healthcare professionals** – Quick reference tool
- **Pharmacists** – Alternative lookup and verification

## 📋 Technical Details

### Technology Stack
| Layer | Technology |
|-------|------------|
| Frontend | Vanilla JS (ES Modules), CSS Custom Properties |
| Backend | Node.js Server, FastAPI (Python 3.11+) |
| Database | SQLite (server), MongoDB (backend) |
| AI | Ollama (local/remote: llama3, llava) |
| Auth | JWT (HS256), bcrypt password hashing |

### Architecture
```
Frontend (Vanilla ES Modules) ──► Node.js Server ──► FastAPI Backend ──► MongoDB
                            │                │                │
                            │                │                ├─ Clinical Rules Engine
                            │                │                ├─ Dosage Safety Engine
                            │                │                └─ Source Conflict Resolver
                            │
                            └─ WebSocket ↔ Ollama (Local / Cloud)
```

## 🛠 Development

### Local Mode
When `OLLAMA_ENDPOINT` points to localhost:
- Uses Ollama for AI responses
- No API keys needed in frontend
- Local inference and privacy

### Server Mode (with `app/init.js`)
When `/api/health` returns AI-ready:
- Uses backend /api/ai/generate endpoint
- Server stores AI keys securely
- Enables RAG, advanced features, admin controls

### Authentication
JWT tokens (30-min default) with refresh cookie. Auto-refresh handled transparently.

### Accessibility
- Elderly mode (larger fonts, spacing)
- High contrast mode (WCAG 2.1 AA)
- ARIA labels, keyboard navigation
- Screen reader compatible

## 📊 Deployment

### Production Docker
```bash
docker-compose -f docker-compose.yml up -d
```

### Environment Setup
```bash
# Build image
podman build -t mediguide-ai .

# Run with PostgreSQL/MongoDB
podman run -d --name mediguide-ai \
  -p 5600:5600 \
  -e "SECRET_KEY=your_secure_key" \
  -e "MONGODB_URI=mongodb://mongo:27017" \
  mediguide-ai
```

## 📖 API Documentation
See `docs/API_SPEC.md` for full endpoint details and examples.

## ✅ Testing

### Backend Tests (Python)
```bash
python -m pytest tests/ -v
```

### Frontend Tests (Node.js)
```bash
npm test
```

### All Tests
```bash
npm run test
```

## 📈 Code Quality

### Linting
- ESLint (frontend)
- Black + isort (backend)
- Pylint (backend)

### Formatting
- Prettier (frontend)
- Black (backend)

### Type Safety
- TypeScript compilation (optional)
- Pydantic models (backend)

## 🤝 Contributing

1. Fork the repository
2. Create a feature branch
3. Follow existing code style
4. Add tests for new functionality
5. Update documentation
6. Submit pull request

## 🛡️ Security

### Key Features
- **HTTPS in production** via Nginx
- **Content Security Policy** (CSP) headers
- **Request size limits**
- **Rate limiting**
- **Input validation**
- **Audit logging**

### Data Protection
- Passwords hashed with bcrypt
- JWT tokens with HttpOnly cookies
- MongoDB TLS/SSL for production
- API keys never exposed in frontend

## 📄 License
MIT. See LICENSE file.

---

*MediGuide AI v1.0.0 • Built for India's healthcare ecosystem • CDSCO-approved medicine database*
5. This is an information tool, not a medical device. Emergency: 112.
