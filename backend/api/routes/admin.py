"""Admin API Routes for MediGuide AI."""

import os
import logging
from pathlib import Path
from datetime import datetime, timezone
from fastapi import APIRouter, HTTPException, Depends
from pydantic import BaseModel

logger = logging.getLogger(__name__)

try:
    from ...api.deps import (
        require_admin, log_audit, MEDICINES, MEDICINES_BY_ID, COMPANIES
    )
    from ...api.db import db
    from ...database import initialize_indexes, run_migrations, validate_all_documents
except (ImportError, ValueError):
    from api.deps import (
        require_admin, log_audit, MEDICINES, MEDICINES_BY_ID, COMPANIES
    )
    from api.db import db
    from database import initialize_indexes, run_migrations, validate_all_documents

router = APIRouter(
    prefix="/api/admin",
    tags=["Admin"]
)

UPLOAD_DIR = Path("uploads")


class MedicineCreateRequest(BaseModel):
    name: str
    generic_name: str
    active_ingredient: str
    strength: str
    dosage_form: str
    mfg: str
    category: str
    description: str
    regulatory_status: str = "APPROVED"


@router.get("/stats")
async def admin_stats(admin_user: dict = Depends(require_admin)):
    med_img_dir = UPLOAD_DIR / "medicine_images"
    rx_dir = UPLOAD_DIR / "prescriptions"
    med_img_count = len(list(med_img_dir.glob("*"))) if med_img_dir.exists() else 0
    rx_count = len(list(rx_dir.glob("*"))) if rx_dir.exists() else 0

    try:
        users_count = await db["users"].count_documents({})
        audit_count = await db["audit_logs"].count_documents({})
        recent_audit_cursor = db["audit_logs"].find({}, {"_id": 0}).sort("_id", -1).limit(10)
        recent_audit_events = await recent_audit_cursor.to_list(length=10)
    except Exception:
        users_count = 0
        audit_count = 0
        recent_audit_events = []

    return {
        "total_users": users_count,
        "total_medicines": len(MEDICINES),
        "total_companies": len(COMPANIES),
        "total_uploads_medicine": med_img_count,
        "total_uploads_prescription": rx_count,
        "total_audit_events": audit_count,
        "recent_audit_events": recent_audit_events,
        "timestamp": datetime.now(timezone.utc).isoformat(),
    }


@router.get("/users")
async def admin_list_users(admin_user: dict = Depends(require_admin)):
    users_list = []
    try:
        users_cursor = db["users"].find({}, {"password_hash": 0})
        async for u in users_cursor:
            u["_id"] = str(u["_id"])
            users_list.append(u)
    except Exception:
        users_list = []
    return {"users": users_list, "total": len(users_list)}


@router.post("/medicines")
async def admin_add_medicine(req: MedicineCreateRequest, admin_user: dict = Depends(require_admin)):
    new_id = max((m["id"] for m in MEDICINES), default=0) + 1
    new_med = {
        "id": new_id,
        "name": req.name,
        "generic_name": req.generic_name,
        "active_ingredient": req.active_ingredient,
        "strength": req.strength,
        "dosage_form": req.dosage_form,
        "mfg": req.mfg,
        "category": req.category,
        "description": req.description,
        "regulatory_status": req.regulatory_status,
        "cdsco": req.regulatory_status == "APPROVED",
        "dosage": req.strength,
        "frequency": "As prescribed",
        "side_effects": [],
        "contraindications": [],
        "source": "Admin Entry",
        "source_date": datetime.now(timezone.utc).date().isoformat(),
    }
    MEDICINES.append(new_med)
    MEDICINES_BY_ID[new_id] = new_med
    await log_audit("MEDICINE_ADDED", admin_user["email"], req.name)
    return {"message": f"Medicine '{req.name}' added", "id": new_id, "medicine": new_med}


@router.get("/audit")
async def admin_audit_log(limit: int = 50, admin_user: dict = Depends(require_admin)):
    try:
        audit_count = await db["audit_logs"].count_documents({})
        events_cursor = db["audit_logs"].find({}, {"_id": 0}).sort("_id", -1).limit(limit)
        events = await events_cursor.to_list(length=limit)
    except Exception:
        audit_count = 0
        events = []
    return {"events": events, "total": audit_count}


@router.get("/database/status")
async def admin_database_status(admin_user: dict = Depends(require_admin)):
    """Get database status: collections, counts, indexes."""
    try:
        collections = await db.list_collection_names()
        status_dict = {"collections": {}}

        for coll_name in collections:
            coll = db[coll_name]
            count = await coll.count_documents({})
            indexes = await coll.index_information()
            status_dict["collections"][coll_name] = {
                "count": count,
                "indexes": len(indexes)
            }

        total_docs = sum(c["count"] for c in status_dict["collections"].values())
        status_dict["total_documents"] = total_docs
        status_dict["total_collections"] = len(collections)

        await log_audit("ADMIN_DB_STATUS", admin_user["email"], f"Collections: {len(collections)}")
        return status_dict
    except Exception as e:
        logger.error(f"Database status error: {e}")
        raise HTTPException(status_code=500, detail="Failed to retrieve database status")


@router.post("/database/validate")
async def admin_database_validate(admin_user: dict = Depends(require_admin)):
    """Validate all documents against schemas."""
    try:
        report = await validate_all_documents(db)
        await log_audit("ADMIN_DB_VALIDATE", admin_user["email"], "Validated collections")
        return {"report": report, "validated_at": datetime.now(timezone.utc).isoformat()}
    except Exception as e:
        logger.error(f"Database validation error: {e}")
        raise HTTPException(status_code=500, detail="Failed to validate database")


@router.post("/database/reindex")
async def admin_database_reindex(admin_user: dict = Depends(require_admin)):
    """Recreate all indexes."""
    try:
        result = await initialize_indexes(db)
        await log_audit("ADMIN_DB_REINDEX", admin_user["email"], "Reindexed collections")
        return {"result": result, "reindexed_at": datetime.now(timezone.utc).isoformat()}
    except Exception as e:
        logger.error(f"Database reindex error: {e}")
        raise HTTPException(status_code=500, detail="Failed to reindex database")


@router.post("/database/migrate")
async def admin_database_migrate(admin_user: dict = Depends(require_admin)):
    """Run pending migrations."""
    try:
        applied = await run_migrations(db)
        await log_audit("ADMIN_DB_MIGRATE", admin_user["email"], f"Migrations: {len(applied)}")
        return {"applied": applied, "migrated_at": datetime.now(timezone.utc).isoformat()}
    except Exception as e:
        logger.error(f"Database migration error: {e}")
        raise HTTPException(status_code=500, detail="Failed to run database migrations")
