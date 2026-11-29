"""Medicines API Routes for MediGuide AI."""

import os
import re
import uuid
from pathlib import Path
from typing import Optional

try:
    import aiofiles
    HAS_AIOFILES = True
except ImportError:
    HAS_AIOFILES = False

from fastapi import APIRouter, HTTPException, UploadFile, File, Depends

try:
    from ...api.deps import (
        MEDICINES, MEDICINES_BY_ID, get_current_user_optional, log_audit
    )
except (ImportError, ValueError):
    from api.deps import (
        MEDICINES, MEDICINES_BY_ID, get_current_user_optional, log_audit
    )

router = APIRouter(
    tags=["Medicine"]
)

UPLOAD_DIR = Path("uploads")
MED_UPLOAD_DIR = UPLOAD_DIR / "medicine_images"
MED_UPLOAD_DIR.mkdir(parents=True, exist_ok=True)

MAX_UPLOAD_SIZE = int(os.getenv("MAX_UPLOAD_SIZE", "10485760"))  # 10MB default
ALLOWED_IMAGE_EXTENSIONS = {".jpg", ".jpeg", ".png", ".webp"}
ALLOWED_IMAGE_CONTENT_TYPES = {"image/jpeg", "image/png", "image/webp"}
BLOCKED_EXTENSIONS = {".exe", ".bat", ".cmd", ".com", ".pif", ".scr", ".vbs", ".js", ".jar", ".php", ".asp", ".aspx", ".jsp", ".sh", ".py", ".pl", ".rb"}


@router.get("/api/medicines/uses")
async def get_medicine_uses():
    """Return medicine uses mapping for frontend."""
    uses_map = {}
    for med in MEDICINES:
        uses_map[med["id"]] = med.get("uses", [])
    return {"uses": uses_map}


@router.get("/api/medicine/search")
async def search_medicine(q: str = "", category: str = "", limit: int = 20):
    results = MEDICINES
    q_lower = q.strip().lower()
    if q_lower:
        results = [
            m for m in MEDICINES
            if q_lower in m["name"].lower()
            or q_lower in m["generic_name"].lower()
            or q_lower in m["active_ingredient"].lower()
            or q_lower in m["mfg"].lower()
            or q_lower in m["category"].lower()
            or q_lower in m["description"].lower()
        ]
    if category:
        results = [m for m in results if m["category"] == category]
    return {"results": results[:limit], "total": len(results)}


@router.get("/api/medicine/{med_id}")
async def get_medicine(med_id: int):
    med = MEDICINES_BY_ID.get(med_id)
    if not med:
        raise HTTPException(status_code=404, detail="Medicine not found")
    return med


@router.get("/api/medicine/{med_id}/alternatives")
async def get_alternatives(med_id: int):
    med = MEDICINES_BY_ID.get(med_id)
    if not med:
        raise HTTPException(status_code=404, detail="Medicine not found")
    ingredient = med["active_ingredient"].lower()
    alts = [
        m for m in MEDICINES
        if m["id"] != med_id and ingredient in m["active_ingredient"].lower()
    ]
    return {
        "medicine": med["name"],
        "active_ingredient": med["active_ingredient"],
        "alternatives": alts,
        "disclaimer": "Do not substitute a prescribed medicine without consulting your doctor or pharmacist.",
    }


@router.post("/api/medicine/upload")
async def upload_medicine_image(
    file: UploadFile = File(...),
    current_user: Optional[dict] = Depends(get_current_user_optional)
):
    if file.content_type not in ALLOWED_IMAGE_CONTENT_TYPES:
        raise HTTPException(status_code=400, detail="Unsupported file type. Upload JPEG, PNG or WEBP.")

    if file.filename:
        ext = file.filename.rsplit(".", 1)[-1].lower()
        if f".{ext}" not in ALLOWED_IMAGE_EXTENSIONS:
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
    ext = safe_filename.rsplit(".", 1)[-1].lower() if "." in safe_filename else "jpg"
    save_path = MED_UPLOAD_DIR / f"{file_id}.{ext}"

    if HAS_AIOFILES:
        async with aiofiles.open(save_path, "wb") as f:
            await f.write(content)
    else:
        save_path.write_bytes(content)

    user_email = current_user["email"] if current_user else "guest"
    await log_audit("MEDICINE_IMAGE_UPLOAD", user_email, safe_filename)

    return {
        "file_id": file_id,
        "filename": safe_filename,
        "size_bytes": len(content),
        "status": "uploaded",
        "ocr_status": "pending",
        "message": "Image uploaded. Use MediChat AI assistant for image analysis.",
        "disclaimer": "Image-based medicine identification is for reference only. Always verify with a pharmacist.",
    }
