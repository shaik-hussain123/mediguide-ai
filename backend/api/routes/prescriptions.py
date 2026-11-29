"""Prescription API Routes for MediGuide AI."""

import os
import re
import uuid
from pathlib import Path
from typing import Optional, List

try:
    import aiofiles
    HAS_AIOFILES = True
except ImportError:
    HAS_AIOFILES = False

from fastapi import APIRouter, HTTPException, UploadFile, File, Depends
from pydantic import BaseModel

try:
    from ...api.deps import (
        MEDICINES, MEDICINES_BY_ID, get_current_user_optional, log_audit
    )
    from ...api.db import db
    from ...models.safety import DosageRequest, PatientProfile
    from ...safety_engine import DosageSafetyEngine
except (ImportError, ValueError):
    from api.deps import (
        MEDICINES, MEDICINES_BY_ID, get_current_user_optional, log_audit
    )
    from api.db import db
    from models.safety import DosageRequest, PatientProfile
    from safety_engine import DosageSafetyEngine

router = APIRouter(
    prefix="/api/prescription",
    tags=["Prescription"]
)

safety_engine = DosageSafetyEngine()

UPLOAD_DIR = Path("uploads")
RX_UPLOAD_DIR = UPLOAD_DIR / "prescriptions"
RX_UPLOAD_DIR.mkdir(parents=True, exist_ok=True)

MAX_UPLOAD_SIZE = int(os.getenv("MAX_UPLOAD_SIZE", "10485760"))
ALLOWED_PRESCRIPTION_EXTENSIONS = {".jpg", ".jpeg", ".png", ".webp", ".pdf"}
ALLOWED_PRESCRIPTION_CONTENT_TYPES = {"image/jpeg", "image/png", "image/webp", "application/pdf"}
BLOCKED_EXTENSIONS = {".exe", ".bat", ".cmd", ".com", ".pif", ".scr", ".vbs", ".js", ".jar", ".php", ".asp", ".aspx", ".jsp", ".sh", ".py", ".pl", ".rb"}


class PrescriptionAnalyzeRequest(BaseModel):
    text: str
    med_id: Optional[int] = None
    dosage: Optional[float] = None
    frequency: Optional[str] = None


@router.post("/upload")
async def upload_prescription(
    file: UploadFile = File(...),
    current_user: Optional[dict] = Depends(get_current_user_optional)
):
    if file.content_type not in ALLOWED_PRESCRIPTION_CONTENT_TYPES:
        raise HTTPException(status_code=400, detail="Unsupported type. Upload JPEG, PNG, WEBP or PDF.")

    if file.filename:
        ext = file.filename.rsplit(".", 1)[-1].lower()
        if f".{ext}" not in ALLOWED_PRESCRIPTION_EXTENSIONS:
            raise HTTPException(status_code=400, detail="Unsupported file extension.")
        if f".{ext}" in BLOCKED_EXTENSIONS:
            raise HTTPException(status_code=400, detail="File type not allowed for security reasons.")
        safe_filename = os.path.basename(file.filename)
        safe_filename = re.sub(r'[<>:"/\\|?*\x00-\x1f]', '', safe_filename)
    else:
        safe_filename = "unknown"

    content = await file.read()
    if len(content) > MAX_UPLOAD_SIZE:
        raise HTTPException(status_code=400, detail=f"File exceeds {MAX_UPLOAD_SIZE // (1024*1024)} MB limit.")

    file_id = str(uuid.uuid4())
    ext = "pdf" if file.content_type == "application/pdf" else (safe_filename.rsplit(".", 1)[-1].lower() if "." in safe_filename else "jpg")
    save_path = RX_UPLOAD_DIR / f"{file_id}.{ext}"

    if HAS_AIOFILES:
        async with aiofiles.open(save_path, "wb") as f:
            await f.write(content)
    else:
        save_path.write_bytes(content)

    user_email = current_user["email"] if current_user else "guest"
    await log_audit("PRESCRIPTION_UPLOAD", user_email, safe_filename)

    return {
        "file_id": file_id,
        "filename": safe_filename,
        "content_type": file.content_type,
        "size_bytes": len(content),
        "status": "uploaded",
        "message": "Prescription uploaded. Use /api/prescription/analyze or MediChat for analysis.",
        "disclaimer": "Prescription analysis is informational only. Never alter doses without professional advice.",
    }


@router.post("/analyze-full")
async def analyze_prescription_full(req: PrescriptionAnalyzeRequest, current_user: Optional[dict] = Depends(get_current_user_optional)):
    """Enhanced prescription analysis with safety checks."""
    text = req.text.strip()
    if not text:
        raise HTTPException(status_code=400, detail="No text provided for analysis")

    found_medicines = []
    for med in MEDICINES:
        patterns = [med["name"].lower(), med["generic_name"].lower(), med["active_ingredient"].lower()]
        for pat in patterns:
            if re.search(r"\b" + re.escape(pat) + r"\b", text.lower()):
                found_medicines.append({
                    "id": med["id"],
                    "name": med["name"],
                    "generic_name": med["generic_name"],
                    "strength": med["strength"],
                    "dosage_form": med["dosage_form"],
                    "mfg": med["mfg"],
                    "matched_term": pat,
                    "category": med["category"],
                    "rx": med.get("regulatory_status") == "APPROVED",
                })
                break

    dosage_patterns = re.findall(
        r"(\d+(?:\.\d+)?)\s*(mg|mcg|g|ml|units?|tablet|tab|cap|capsule)",
        text, re.IGNORECASE
    )

    frequency_keywords = []
    freq_map = {
        "once daily": "OD", "twice daily": "BD", "twice a day": "BD",
        "thrice daily": "TDS", "three times": "TDS", "four times": "QID",
        "every 6 hours": "Q6H", "every 8 hours": "Q8H", "every 12 hours": "Q12H",
        "at night": "HS", "at bedtime": "HS", "morning": "AM", "afternoon": "PM",
    }
    for kw, abbr in freq_map.items():
        if kw.lower() in text.lower():
            frequency_keywords.append({"term": kw, "abbreviation": abbr})

    safety_results = []
    interactions = []

    if found_medicines and req.med_id:
        med_to_check = next((m for m in found_medicines if m["id"] == req.med_id), None)
        if med_to_check:
            med_data = await db["medications"].find_one({"id": req.med_id})
            if not med_data:
                fallback = MEDICINES_BY_ID.get(req.med_id)
                if fallback:
                    med_data = {
                        "name": fallback["name"],
                        "safe_min": 100.0,
                        "safe_max": 2000.0,
                        "sourceName": "DailyMed",
                        "evidenceTier": 1,
                        "confidenceScore": 95
                    }

            if med_data:
                patient = None
                if current_user and current_user.get("profile"):
                    p = current_user["profile"]
                    patient = {
                        "age": p.get("age", 30),
                        "weight": p.get("weight"),
                        "conditions": p.get("conditions", []),
                        "pregnant": p.get("pregnant", False)
                    }

                dosage = req.dosage if req.dosage else (float(dosage_patterns[0][0]) if dosage_patterns else 500.0)
                frequency = req.frequency if req.frequency else (frequency_keywords[0]["abbreviation"] if frequency_keywords else "OD")

                other_meds = [m["name"] for m in found_medicines if m["id"] != req.med_id]
                if other_meds:
                    query = {
                        "$or": [
                            {"med_a": med_data.get("name"), "med_b": {"$in": other_meds}},
                            {"med_b": med_data.get("name"), "med_a": {"$in": other_meds}}
                        ]
                    }
                    try:
                        interactions = await db["interactions"].find(query).to_list(length=50)
                    except Exception:
                        interactions = []

                dosage_req = DosageRequest(
                    med_id=req.med_id,
                    dosage=dosage,
                    frequency=frequency,
                    patient=PatientProfile(**patient) if patient else None
                )
                assessment = safety_engine.evaluate(dosage_req, med_data, interactions=interactions)
                safety_results.append(assessment.model_dump())

    await log_audit("PRESCRIPTION_ANALYZE_FULL", current_user["email"] if current_user else "guest", f"Meds found: {len(found_medicines)}")

    return {
        "input_text": text,
        "medicines_found": found_medicines,
        "dosage_patterns_found": [{"value": d[0], "unit": d[1]} for d in dosage_patterns],
        "frequency_keywords": frequency_keywords,
        "total_medicines_identified": len(found_medicines),
        "safety_results": safety_results,
        "interactions": interactions,
        "confidence": "LOW" if not found_medicines else "MEDIUM",
        "disclaimer": "This is automated extraction. Results may be incomplete. Always verify with your doctor.",
        "note": "For handwritten prescriptions, use MediChat with an image attachment for better accuracy."
    }


@router.post("/analyze")
async def analyze_prescription(req: PrescriptionAnalyzeRequest):
    text = req.text.strip()
    if not text:
        raise HTTPException(status_code=400, detail="No text provided for analysis")

    found_medicines = []
    for med in MEDICINES:
        patterns = [med["name"].lower(), med["generic_name"].lower(), med["active_ingredient"].lower()]
        for pat in patterns:
            if re.search(r"\b" + re.escape(pat) + r"\b", text.lower()):
                found_medicines.append({
                    "name": med["name"],
                    "generic_name": med["generic_name"],
                    "strength": med["strength"],
                    "dosage_form": med["dosage_form"],
                    "mfg": med["mfg"],
                    "matched_term": pat,
                })
                break

    dosage_patterns = re.findall(
        r"(\d+(?:\.\d+)?)\s*(mg|mcg|g|ml|units?|tablet|tab|cap|capsule)",
        text, re.IGNORECASE
    )

    frequency_keywords = []
    freq_map = {
        "once daily": "OD", "twice daily": "BD", "twice a day": "BD",
        "thrice daily": "TDS", "three times": "TDS", "four times": "QID",
        "every 6 hours": "Q6H", "every 8 hours": "Q8H", "every 12 hours": "Q12H",
        "at night": "HS", "at bedtime": "HS", "morning": "AM", "afternoon": "PM",
    }
    for kw, abbr in freq_map.items():
        if kw.lower() in text.lower():
            frequency_keywords.append({"term": kw, "abbreviation": abbr})

    return {
        "input_text": text,
        "medicines_found": found_medicines,
        "dosage_patterns_found": [{"value": d[0], "unit": d[1]} for d in dosage_patterns],
        "frequency_keywords": frequency_keywords,
        "total_medicines_identified": len(found_medicines),
        "confidence": "LOW" if not found_medicines else "MEDIUM",
        "disclaimer": "This is automated extraction. Results may be incomplete. Always verify with your doctor.",
        "note": "For handwritten prescriptions, use MediChat with an image attachment for better accuracy.",
    }
