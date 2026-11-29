"""Emergency Medical Profile and QR Code Routes for MediGuide AI."""

import base64
import hashlib
import os
import secrets
from io import BytesIO
from datetime import datetime, timedelta, timezone
from typing import Optional, List
import qrcode
from fastapi import APIRouter, HTTPException, Depends, Request, Response
from pydantic import BaseModel

try:
    from ...api.deps import get_current_user, log_audit
    from ...api.db import db
except (ImportError, ValueError):
    from api.deps import get_current_user, log_audit
    from api.db import db

router = APIRouter(
    prefix="/api/emergency",
    tags=["Emergency"]
)


class EmergencyProfileRequest(BaseModel):
    blood_group: Optional[str] = None  # A+, B-, O+, AB+, etc.
    allergies: List[str] = []
    conditions: List[str] = []
    emergency_contact_name: Optional[str] = None
    emergency_contact_phone: Optional[str] = None
    emergency_contact_relation: Optional[str] = None
    current_medications: List[str] = []
    notes: Optional[str] = None


@router.post("/profile")
async def save_emergency_profile(req: EmergencyProfileRequest, current_user: dict = Depends(get_current_user)):
    """Save or update emergency medical profile."""
    profile_doc = {
        "user_email": current_user["email"],
        "blood_group": req.blood_group,
        "allergies": req.allergies,
        "conditions": req.conditions,
        "emergency_contact_name": req.emergency_contact_name,
        "emergency_contact_phone": req.emergency_contact_phone,
        "emergency_contact_relation": req.emergency_contact_relation,
        "current_medications": req.current_medications,
        "notes": req.notes,
        "updated_at": datetime.now(timezone.utc).isoformat(),
    }
    await db["emergency_profiles"].update_one(
        {"user_email": current_user["email"]},
        {"$set": profile_doc, "$unset": {"public_view_token_hash": "", "public_view_token_expires": ""}},
        upsert=True
    )
    await log_audit("EMERGENCY_PROFILE_SAVE", current_user["email"], "Emergency profile updated")
    return {"message": "Emergency profile saved successfully"}


@router.get("/profile")
async def get_emergency_profile(current_user: dict = Depends(get_current_user)):
    """Get emergency medical profile."""
    profile = await db["emergency_profiles"].find_one({"user_email": current_user["email"]})
    if not profile:
        return {"profile": None}
    profile["_id"] = str(profile["_id"])
    return {"profile": profile}


@router.get("/qr")
async def generate_emergency_qr(request: Request, current_user: dict = Depends(get_current_user)):
    """Generate a revocable QR link for emergency medical information."""
    profile = await db["emergency_profiles"].find_one({"user_email": current_user["email"]})

    schedules = []
    async for s in db["medication_schedules"].find({"user_email": current_user["email"], "active": True}):
        schedules.append({"name": s.get("med_name"), "dosage": s.get("dosage"), "times": s.get("times")})

    emergency_data = {
        "name": current_user.get("name", ""),
        "email": current_user.get("email", ""),
        "blood_group": profile.get("blood_group") if profile else None,
        "allergies": profile.get("allergies", []) if profile else [],
        "conditions": profile.get("conditions", []) if profile else [],
        "emergency_contact": {
            "name": profile.get("emergency_contact_name") if profile else None,
            "phone": profile.get("emergency_contact_phone") if profile else None,
            "relation": profile.get("emergency_contact_relation") if profile else None
        } if profile else None,
        "current_medications": schedules,
        "notes": profile.get("notes") if profile else None,
        "generated_at": datetime.now(timezone.utc).isoformat()
    }

    token = secrets.token_urlsafe(32)
    expires_at = datetime.now(timezone.utc) + timedelta(days=30)
    await db["emergency_profiles"].update_one(
        {"user_email": current_user["email"]},
        {"$set": {
            "public_view_token_hash": hashlib.sha256(token.encode()).hexdigest(),
            "public_view_token_expires": expires_at.isoformat(),
        }},
        upsert=True,
    )
    public_base = os.getenv("PUBLIC_BASE_URL", "").strip().rstrip("/")
    base_url = public_base or str(request.base_url).rstrip("/")
    view_url = f"{base_url}/api/emergency/view/{token}"

    qr = qrcode.QRCode(
        version=1,
        error_correction=qrcode.constants.ERROR_CORRECT_M,
        box_size=10,
        border=4,
    )
    qr.add_data(view_url)
    qr.make(fit=True)

    img = qr.make_image(fill_color="black", back_color="white")
    buffer = BytesIO()
    img.save(buffer, format="PNG")
    buffer.seek(0)

    img_base64 = base64.b64encode(buffer.getvalue()).decode()
    await log_audit("EMERGENCY_QR_GENERATE", current_user["email"], "QR code generated")

    return {
        "qr_code": f"data:image/png;base64,{img_base64}",
        "emergency_data": emergency_data,
        "view_url": view_url,
        "expires_at": expires_at.isoformat(),
        "message": "QR code generated successfully"
    }


@router.get("/view/{token}")
async def view_emergency_info(token: str, response: Response):
    """View emergency information using the unguessable token issued with its QR."""
    if len(token) > 128:
        raise HTTPException(status_code=404, detail="Emergency link is invalid or expired")
    token_hash = hashlib.sha256(token.encode()).hexdigest()
    profile = await db["emergency_profiles"].find_one({"public_view_token_hash": token_hash})
    expiry = profile.get("public_view_token_expires") if profile else None
    try:
        if not profile or not expiry or datetime.fromisoformat(expiry) <= datetime.now(timezone.utc):
            raise HTTPException(status_code=404, detail="Emergency link is invalid or expired")
    except (TypeError, ValueError):
        raise HTTPException(status_code=404, detail="Emergency link is invalid or expired")

    response.headers["Cache-Control"] = "no-store"
    response.headers["Referrer-Policy"] = "no-referrer"
    user_email = profile.get("user_email")
    user = await db["users"].find_one({"email": user_email})
    if not user:
        raise HTTPException(status_code=404, detail="User not found")

    schedules = []
    async for s in db["medication_schedules"].find({"user_email": user_email, "active": True}):
        schedules.append({"name": s.get("med_name"), "dosage": s.get("dosage"), "times": s.get("times")})

    emergency_data = {
        "name": user.get("name", ""),
        "blood_group": profile.get("blood_group") if profile else "Not specified",
        "allergies": profile.get("allergies", []) if profile else [],
        "conditions": profile.get("conditions", []) if profile else [],
        "emergency_contact": {
            "name": profile.get("emergency_contact_name") if profile else None,
            "phone": profile.get("emergency_contact_phone") if profile else None,
            "relation": profile.get("emergency_contact_relation") if profile else None
        } if profile else None,
        "current_medications": schedules,
        "notes": profile.get("notes") if profile else None,
    }

    await log_audit("EMERGENCY_VIEW", user_email, "Emergency info viewed via QR")
    return {"emergency_data": emergency_data}
