"""MediGuide AI - CDSCO-approved medicine information & clinical safety API."""

import os
import uuid
import re
import logging
import json
from urllib.parse import parse_qsl, urlencode, urlsplit, urlunsplit
from contextlib import asynccontextmanager
from datetime import datetime, timezone
from pathlib import Path
from typing import Optional, List

from fastapi import FastAPI, HTTPException, Request, Depends, status, Response
from fastapi.encoders import jsonable_encoder
from fastapi.exceptions import RequestValidationError
from starlette.exceptions import HTTPException as StarletteHTTPException
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse, FileResponse
from fastapi.security import HTTPBearer, HTTPAuthorizationCredentials
from starlette.middleware.base import BaseHTTPMiddleware
from dotenv import load_dotenv
from motor.motor_asyncio import AsyncIOMotorClient
from passlib.context import CryptContext
from pydantic import BaseModel, Field

# Configure logging
logging.basicConfig(
    level=logging.INFO,
    format="%(asctime)s - %(name)s - %(levelname)s - %(message)s"
)
logger = logging.getLogger(__name__)

_DIAGNOSTIC_SENSITIVE_KEY = re.compile(
    r"password|passwd|secret|token|authorization|cookie|email|phone|address|"
    r"reaction|notes|image|base64|profile|birth|patient|input|medic(?:ine|ation)|"
    r"symptom|diagnos|allerg|condition|dosage|prompt|message|content|query",
    re.IGNORECASE,
)


def _diagnostic_value(value, key="", depth=0):
    if _DIAGNOSTIC_SENSITIVE_KEY.search(key):
        return "[REDACTED]"
    if depth > 5:
        return "[TRUNCATED]"
    if isinstance(value, dict):
        return {str(k): _diagnostic_value(v, str(k), depth + 1) for k, v in list(value.items())[:50]}
    if isinstance(value, (list, tuple)):
        return [_diagnostic_value(item, "", depth + 1) for item in value[:20]]
    if isinstance(value, str) and len(value) > 300:
        return f"{value[:300]}…[{len(value)} chars]"
    return value


def _diagnostic_url(request: Request):
    parts = urlsplit(str(request.url))
    query = [(key, "[REDACTED]" if _DIAGNOSTIC_SENSITIVE_KEY.search(key) or key.lower() in {"q", "code", "state"} else value)
             for key, value in parse_qsl(parts.query, keep_blank_values=True)]
    return urlunsplit(("", "", parts.path, urlencode(query), ""))


async def _diagnostic_request_body(request: Request):
    try:
        raw = getattr(request, "_body", None)
        if raw is None:
            raw = await request.body()
        if not raw:
            return {}
        if "json" not in request.headers.get("content-type", "").lower():
            return f"[non-JSON request body: {len(raw)} bytes]"
        try:
            return _diagnostic_value(json.loads(raw))
        except (json.JSONDecodeError, UnicodeDecodeError):
            return f"[unparsed request body: {len(raw)} bytes]"
    except Exception:
        return "[request body unavailable]"


async def _log_request_failure(request: Request, status_code: int, response_body, validation_error, headers=None):
    response_json = json.dumps(jsonable_encoder(response_body), default=str, separators=(",", ":"), ensure_ascii=False)
    response_headers = {
        "content-type": "application/json",
        "content-length": str(len(response_json.encode("utf-8"))),
        "x-frame-options": "DENY",
        "x-content-type-options": "nosniff",
        "referrer-policy": "strict-origin-when-cross-origin",
        "content-security-policy": CSP_POLICY,
        "strict-transport-security": "max-age=31536000; includeSubDomains",
        "vary": "Origin",
    }
    origin = request.headers.get("origin")
    if origin and origin in ALLOWED_ORIGINS:
        response_headers["access-control-allow-origin"] = origin
        response_headers["access-control-allow-credentials"] = "true"
    response_headers.update(headers or {})
    logger.error("[Request failure] %s", json.dumps({
        "url": _diagnostic_url(request),
        "method": request.method,
        "status": status_code,
        "requestBody": await _diagnostic_request_body(request),
        "responseBody": _diagnostic_value(response_body),
        "responseHeaders": response_headers,
        "validationError": _diagnostic_value(validation_error),
    }, default=str))

# ── Security & Environment Configuration ─────────────────────────────────────
load_dotenv()

SECRET_KEY = os.getenv("SECRET_KEY")
if not SECRET_KEY:
    logger.error("FATAL: SECRET_KEY environment variable is required but not set!")
    raise RuntimeError("SECRET_KEY environment variable is required")
if len(SECRET_KEY) < 32:
    logger.error(f"FATAL: SECRET_KEY must be at least 32 characters for HS256, got {len(SECRET_KEY)}")
    raise RuntimeError("SECRET_KEY must be at least 32 characters for HS256")

ALGORITHM = os.getenv("ALGORITHM", "HS256")
ACCESS_TOKEN_EXPIRE_MINUTES = int(os.getenv("ACCESS_TOKEN_EXPIRE_MINUTES", "30"))
MONGODB_URL = os.getenv("MONGODB_URI") or os.getenv("MONGODB_URL") or os.getenv("MONGO_URI") or "mongodb://localhost:27017"
DATABASE_NAME = os.getenv("DATABASE_NAME", "mediguide_db")

ALLOWED_ORIGINS = os.getenv("ALLOWED_ORIGINS", "http://localhost:3000,http://localhost:8000,http://127.0.0.1:3000,http://127.0.0.1:8000").split(",")
MAX_UPLOAD_SIZE = int(os.getenv("MAX_UPLOAD_SIZE", "10485760"))  # 10MB default
MAX_JSON_SIZE = int(os.getenv("MAX_JSON_SIZE", "1048576"))  # 1MB default

CSP_POLICY = (
    "default-src 'self'; script-src 'self' 'unsafe-inline' https://cdn.jsdelivr.net; "
    "style-src 'self' 'unsafe-inline' https://cdn.jsdelivr.net; img-src 'self' data: https:; "
    "font-src 'self' https://cdn.jsdelivr.net; connect-src 'self' https://overpass-api.de https://tile.openstreetmap.org https://*.tile.openstreetmap.org; "
    "frame-ancestors 'none'; base-uri 'self'; form-action 'self'"
)

# ── Database & Auth Setup ────────────────────────────────────────────────────
from backend.api.db import db, get_db
client = AsyncIOMotorClient(
    MONGODB_URL,
    serverSelectionTimeoutMS=1000,
    connectTimeoutMS=1000
)
users_collection = db["users"]
audit_collection = db["audit_logs"]

# Safe imports for internal modules (supporting package & standalone execution)
try:
    from backend.models.safety import DosageRequest, SafetyScoreRequest
    from backend.safety_engine import DosageSafetyEngine
    from backend.database import (
        initialize_database, run_migrations, validate_all_documents,
        seed_emergency_blood_groups, seed_pregnancy_categories,
        seed_interaction_severities, seed_adr_severities, seed_adr_statuses,
        seed_risk_levels, seed_clinical_severities
    )
    from backend.utils.rate_limiter import auth_limiter, rate_limit_exceeded_handler
    from backend.utils.audit_logger import audit_logger, setup_audit_logger
    from backend.response_models import APIResponse
    from backend.validators import validate_password_strength
    from backend.api.deps import (
        init_db, log_audit, get_current_user, get_current_user_optional,
        require_admin, hash_password, verify_password, create_access_token,
        revoke_token, is_token_revoked,
        MEDICINES, MEDICINES_BY_ID, COMPANIES
    )
    from backend.api.routes import (
        dosage, interactions, auth, reminders, emergency,
        adr, tracker, medicines, prescriptions, places,
        ai, company, profile, admin, ollama
    )
except (ImportError, ValueError):
    try:
        from .models.safety import DosageRequest, SafetyScoreRequest
        from .safety_engine import DosageSafetyEngine
        from .database import (
            initialize_database, run_migrations, validate_all_documents,
            seed_emergency_blood_groups, seed_pregnancy_categories,
            seed_interaction_severities, seed_adr_severities, seed_adr_statuses,
            seed_risk_levels, seed_clinical_severities
        )
        from .utils.rate_limiter import auth_limiter, rate_limit_exceeded_handler
        from .utils.audit_logger import audit_logger, setup_audit_logger
        from .response_models import APIResponse
        from .validators import validate_password_strength
        from .api.deps import (
            init_db, log_audit, get_current_user, get_current_user_optional,
            require_admin, hash_password, verify_password, create_access_token,
            revoke_token, is_token_revoked,
            MEDICINES, MEDICINES_BY_ID, COMPANIES
        )
        from .api.routes import (
            dosage, interactions, auth, reminders, emergency,
            adr, tracker, medicines, prescriptions, places,
            ai, company, profile, admin, ollama
        )
    except (ImportError, ValueError):
        from models.safety import DosageRequest, SafetyScoreRequest
        from safety_engine import DosageSafetyEngine
        from database import (
            initialize_database, run_migrations, validate_all_documents,
            seed_emergency_blood_groups, seed_pregnancy_categories,
            seed_interaction_severities, seed_adr_severities, seed_adr_statuses,
            seed_risk_levels, seed_clinical_severities
        )
        from utils.rate_limiter import auth_limiter, rate_limit_exceeded_handler
        from utils.audit_logger import audit_logger, setup_audit_logger
        from response_models import APIResponse
        from validators import validate_password_strength
        from api.deps import (
            init_db, log_audit, get_current_user, get_current_user_optional,
            require_admin, hash_password, verify_password, create_access_token,
            revoke_token, is_token_revoked,
            MEDICINES, MEDICINES_BY_ID, COMPANIES
        )
        from api.routes import (
            dosage, interactions, auth, reminders, emergency,
            adr, tracker, medicines, prescriptions, places,
            ai, company, profile, admin, ollama
        )

safety_engine = DosageSafetyEngine()
setup_audit_logger(db)
init_db(db)

# ── Security Middlewares ─────────────────────────────────────────────────────
class SecurityHeadersMiddleware(BaseHTTPMiddleware):
    async def dispatch(self, request: Request, call_next):
        response = await call_next(request)
        response.headers["X-Frame-Options"] = "DENY"
        response.headers["X-Content-Type-Options"] = "nosniff"
        response.headers["Referrer-Policy"] = "strict-origin-when-cross-origin"
        response.headers["Content-Security-Policy"] = CSP_POLICY
        response.headers["Strict-Transport-Security"] = "max-age=31536000; includeSubDomains"
        return response


class RequestSizeLimitMiddleware(BaseHTTPMiddleware):
    def __init__(self, app, max_json_size: int = MAX_JSON_SIZE, max_upload_size: int = MAX_UPLOAD_SIZE):
        super().__init__(app)
        self.max_json_size = max_json_size
        self.max_upload_size = max_upload_size

    async def dispatch(self, request: Request, call_next):
        content_length = request.headers.get("content-length")
        content_type = request.headers.get("content-type", "")
        image_json_limit = min(self.max_upload_size * 4 // 3 + 4096, 8 * 1024 * 1024)
        request_limit = self.max_upload_size if "multipart/form-data" in content_type else (
            image_json_limit if request.url.path.rstrip("/") in {
                "/ai/analyze-image", "/api/ai/analyze-image", "/api/medicine/analyze",
                "/api/medicine/ocr", "/api/ai/generate"
            }
            else self.max_json_size
        )

        if content_length:
            try:
                cl = int(content_length)
                if cl > request_limit:
                    return JSONResponse(
                        status_code=413,
                        content={"detail": f"Request body exceeds maximum size of {request_limit} bytes"}
                    )
            except ValueError:
                pass
        else:
            # Chunked requests have no Content-Length. Bound and replay the
            # body so the downstream parser receives it once, after validation.
            body = await request.body()
            if len(body) > request_limit:
                return JSONResponse(status_code=413, content={"detail": f"Request body exceeds maximum size of {request_limit} bytes"})
            sent = False
            async def replay_body():
                nonlocal sent
                if not sent:
                    sent = True
                    return {"type": "http.request", "body": body, "more_body": False}
                return {"type": "http.disconnect"}
            request._receive = replay_body

        return await call_next(request)


# ── Modern Lifespan Event Handler ────────────────────────────────────────────
@asynccontextmanager
async def lifespan(app: FastAPI):
    """Modern lifespan event handler for database initialization and graceful shutdown."""
    logger.info("MediGuide AI backend starting up...")
    try:
        # Check database connectivity
        await client.admin.command('ping')
        init_result = await initialize_database(db)
        logger.info(f"Database initialized: {init_result.get('total_collections', 0)} collections")
        init_db(db)

        # Seed admin user if configured and not present
        admin_email = os.getenv("ADMIN_EMAIL", "admin@mediguide.ai")
        admin_password = os.getenv("ADMIN_PASSWORD")
        if admin_password:
            existing_admin = await users_collection.find_one({"email": admin_email})
            if not existing_admin:
                admin_doc = {
                    "id": "admin-001",
                    "name": "MediGuide Admin",
                    "email": admin_email,
                    "password_hash": hash_password(admin_password),
                    "role": "admin",
                    "created_at": datetime.now(timezone.utc).isoformat(),
                    "last_login": None,
                    "profile": {
                        "age": None, "weight": None, "height": None,
                        "blood_group": "", "gender": "", "conditions": [],
                        "allergies": [], "is_pregnant": False, "is_lactating": False
                    },
                    "settings": {
                        "elderly_mode": False, "high_contrast": False,
                        "font_scale": 1, "notifications": True, "language": "en"
                    }
                }
                await users_collection.insert_one(admin_doc)
                logger.info("Admin user created")
    except Exception as e:
        logger.warning(f"Database ping/init bypassed or running in fallback mode: {e}")
        init_db(db)

    yield

    logger.info("MediGuide AI backend shutting down cleanly...")
    try:
        client.close()
    except Exception:
        pass


# ── Application Factory ──────────────────────────────────────────────────────
app = FastAPI(
    title="MediGuide AI API",
    description="India's CDSCO-approved medicine information & safety decision-support system",
    version="1.0.0",
    docs_url="/docs",
    redoc_url="/redoc",
    lifespan=lifespan,
)


@app.exception_handler(StarletteHTTPException)
async def log_http_request_failure(request: Request, exc: StarletteHTTPException):
    response_body = {"detail": exc.detail}
    safe_headers = {
        key.lower(): value for key, value in (exc.headers or {}).items()
        if key.lower() not in {"set-cookie", "cookie", "authorization"}
    }
    await _log_request_failure(request, exc.status_code, response_body, exc.detail, safe_headers)
    return JSONResponse(
        status_code=exc.status_code,
        content=jsonable_encoder(response_body),
        headers=exc.headers,
    )


@app.exception_handler(RequestValidationError)
async def log_validation_request_failure(request: Request, exc: RequestValidationError):
    details = [
        {key: value for key, value in error.items() if key in {"loc", "msg", "type"}}
        for error in exc.errors()
    ]
    response_body = {"detail": jsonable_encoder(exc.errors())}
    await _log_request_failure(request, 422, response_body, details)
    return JSONResponse(status_code=422, content=response_body)

# ── Middlewares ──────────────────────────────────────────────────────────────
app.add_middleware(RequestSizeLimitMiddleware)
app.add_middleware(SecurityHeadersMiddleware)
app.add_middleware(
    CORSMiddleware,
    allow_origins=ALLOWED_ORIGINS,
    allow_credentials=True,
    allow_methods=["GET", "POST", "PUT", "DELETE", "OPTIONS"],
    allow_headers=["*"],
)

app.state.limiter = auth_limiter
app.add_exception_handler(429, rate_limit_exceeded_handler)

# ── Modular Router Inclusions ────────────────────────────────────────────────
app.include_router(dosage.router)
app.include_router(interactions.router)
app.include_router(auth.router)
app.include_router(reminders.router)
app.include_router(emergency.router)
app.include_router(adr.router)
app.include_router(tracker.router)
app.include_router(medicines.router)
app.include_router(prescriptions.router)
app.include_router(places.router)
app.include_router(ai.router)
app.include_router(company.router)
app.include_router(profile.router)
app.include_router(admin.router)
app.include_router(ollama.router)

# ── Upload Directories & Frontend ────────────────────────────────────────────
UPLOAD_DIR = Path("uploads")
UPLOAD_DIR.mkdir(exist_ok=True)
(UPLOAD_DIR / "medicine_images").mkdir(exist_ok=True)
(UPLOAD_DIR / "prescriptions").mkdir(exist_ok=True)

# ── Ollama Configuration ─────────────────────────────────────────────────────────
try:
    from backend.api.routes import ollama as ollama_module
    OLLAMA_ENABLED = os.getenv("OLLAMA_ENDPOINT", "") != ""
    if OLLAMA_ENABLED:
        print(f"Ollama integration enabled: {ollama_module.OLLAMA_LOCAL_ENDPOINT}")
except (ImportError, ValueError, AttributeError):
    OLLAMA_ENABLED = False
    print("Ollama integration not available (httpx or Ollama not installed)")

FRONTEND_DIR = Path(__file__).parent.parent


# ── Health & Root Endpoints ──────────────────────────────────────────────────
@app.get("/", tags=["Health"])
async def root():
    return {"message": "MediGuide AI Backend is running", "version": "1.0.0"}


@app.get("/health", tags=["Health"])
async def health():
    try:
        users_count = await users_collection.count_documents({})
    except Exception:
        users_count = 0
    return {
        "status": "ok",
        "medicines": len(MEDICINES),
        "companies": len(COMPANIES),
        "users": users_count,
        "ai": True,
        "ollama": os.getenv("OLLAMA_ENDPOINT", "http://localhost:11434") != "",
        "timestamp": datetime.now(timezone.utc).isoformat(),
    }


@app.get("/app", include_in_schema=False)
async def serve_frontend():
    index_path = FRONTEND_DIR / "index.html"
    if index_path.exists():
        return FileResponse(str(index_path))
    return JSONResponse({"message": "Frontend not found. Open index.html directly in your browser."})


# ── Legacy Model & Helper Re-exports (Backwards Compatibility) ───────────────
RegisterRequest = auth.RegisterRequest
LoginRequest = auth.LoginRequest
ReminderCreateRequest = reminders.ReminderCreateRequest
ReminderUpdateRequest = reminders.ReminderUpdateRequest
EmergencyProfileRequest = emergency.EmergencyProfileRequest
ADRCreateRequest = adr.ADRCreateRequest
ADRUpdateRequest = adr.ADRUpdateRequest
ScheduleCreateRequest = tracker.ScheduleCreateRequest
ScheduleUpdateRequest = tracker.ScheduleUpdateRequest
LogCreateRequest = tracker.LogCreateRequest
PrescriptionAnalyzeRequest = prescriptions.PrescriptionAnalyzeRequest
NearbyPlaceRequest = places.NearbyPlaceRequest
SymptomCheckRequest = ai.SymptomCheckRequest
ChatRequest = ai.ChatRequest
MedicineCreateRequest = admin.MedicineCreateRequest

__all__ = [
    "app", "db", "client", "users_collection", "audit_collection",
    "log_audit", "get_current_user", "get_current_user_optional",
    "require_admin", "hash_password", "verify_password", "create_access_token",
    "MEDICINES", "MEDICINES_BY_ID", "COMPANIES"
]
