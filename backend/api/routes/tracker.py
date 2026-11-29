"""Medication Tracker (Schedules and Adherence Logs) API Routes for MediGuide AI."""

from datetime import datetime, timezone, timedelta
from typing import Optional, List
from bson import ObjectId
from fastapi import APIRouter, HTTPException, Depends, Request
from pydantic import BaseModel

try:
    from ...api.deps import get_current_user, log_audit
    from ...api.db import db
    from ...utils.rate_limiter import general_limiter
except (ImportError, ValueError):
    from api.deps import get_current_user, log_audit
    from api.db import db
    from utils.rate_limiter import general_limiter

router = APIRouter(
    prefix="/api/schedules",
    tags=["Medication Tracker"]
)


class ScheduleCreateRequest(BaseModel):
    med_id: int
    med_name: str
    dosage: str
    times: List[str]  # e.g., ["08:00", "14:00", "20:00", "22:00"]
    days: List[int] = [0, 1, 2, 3, 4, 5, 6]  # 0=Sun, 6=Sat, default all days
    start_date: str
    end_date: Optional[str] = None
    notes: Optional[str] = None


class ScheduleUpdateRequest(BaseModel):
    times: Optional[List[str]] = None
    days: Optional[List[int]] = None
    end_date: Optional[str] = None
    notes: Optional[str] = None
    active: Optional[bool] = None


class LogCreateRequest(BaseModel):
    scheduled_time: str  # ISO datetime
    status: str = "taken"  # taken, skipped, missed
    notes: Optional[str] = None


@router.post("")
@general_limiter.limit("30/minute")
async def create_schedule(req: ScheduleCreateRequest, request: Request, current_user: dict = Depends(get_current_user)):
    """Create a new medication schedule."""
    now_iso = datetime.now(timezone.utc).isoformat()
    schedule_doc = {
        "user_email": current_user["email"],
        "med_id": req.med_id,
        "med_name": req.med_name,
        "dosage": req.dosage,
        "times": req.times,
        "days": req.days,
        "start_date": req.start_date,
        "end_date": req.end_date,
        "notes": req.notes,
        "active": True,
        "created_at": now_iso,
        "updated_at": now_iso,
    }
    result = await db["medication_schedules"].insert_one(schedule_doc)
    schedule_doc["_id"] = str(result.inserted_id)
    await log_audit("SCHEDULE_CREATE", current_user["email"], f"Med: {req.med_name}")
    return {"schedule": schedule_doc, "message": "Schedule created successfully"}


@router.get("")
async def list_schedules(
    active_only: bool = True,
    current_user: dict = Depends(get_current_user)
):
    """List all medication schedules for the current user."""
    query = {"user_email": current_user["email"]}
    if active_only:
        query["active"] = True

    schedules = []
    async for doc in db["medication_schedules"].find(query).sort("created_at", -1):
        doc["_id"] = str(doc["_id"])
        schedules.append(doc)

    return {"schedules": schedules, "total": len(schedules)}


@router.get("/{schedule_id}")
async def get_schedule(schedule_id: str, current_user: dict = Depends(get_current_user)):
    """Get a specific schedule with its logs."""
    try:
        oid = ObjectId(schedule_id)
    except Exception:
        raise HTTPException(status_code=400, detail="Invalid schedule ID")

    schedule = await db["medication_schedules"].find_one({"_id": oid, "user_email": current_user["email"]})
    if not schedule:
        raise HTTPException(status_code=404, detail="Schedule not found")

    schedule["_id"] = str(schedule["_id"])

    logs = []
    async for log in db["medication_logs"].find({"schedule_id": schedule_id}).sort("scheduled_time", -1).limit(50):
        log["_id"] = str(log["_id"])
        logs.append(log)

    return {"schedule": schedule, "logs": logs}


@router.put("/{schedule_id}")
async def update_schedule(schedule_id: str, req: ScheduleUpdateRequest, current_user: dict = Depends(get_current_user)):
    """Update a medication schedule."""
    try:
        oid = ObjectId(schedule_id)
    except Exception:
        raise HTTPException(status_code=400, detail="Invalid schedule ID")

    update_data = {k: v for k, v in req.model_dump().items() if v is not None}
    update_data["updated_at"] = datetime.now(timezone.utc).isoformat()

    result = await db["medication_schedules"].update_one(
        {"_id": oid, "user_email": current_user["email"]},
        {"$set": update_data}
    )

    if result.matched_count == 0:
        raise HTTPException(status_code=404, detail="Schedule not found")

    await log_audit("SCHEDULE_UPDATE", current_user["email"], f"Schedule: {schedule_id}")
    return {"message": "Schedule updated successfully"}


@router.delete("/{schedule_id}")
async def delete_schedule(schedule_id: str, current_user: dict = Depends(get_current_user)):
    """Delete (deactivate) a medication schedule."""
    try:
        oid = ObjectId(schedule_id)
    except Exception:
        raise HTTPException(status_code=400, detail="Invalid schedule ID")

    result = await db["medication_schedules"].update_one(
        {"_id": oid, "user_email": current_user["email"]},
        {"$set": {"active": False, "updated_at": datetime.now(timezone.utc).isoformat()}}
    )

    if result.matched_count == 0:
        raise HTTPException(status_code=404, detail="Schedule not found")

    await log_audit("SCHEDULE_DELETE", current_user["email"], f"Schedule: {schedule_id}")
    return {"message": "Schedule deactivated successfully"}


@router.post("/{schedule_id}/log")
async def log_dose(schedule_id: str, req: LogCreateRequest, current_user: dict = Depends(get_current_user)):
    """Log a dose as taken/skipped/missed."""
    try:
        oid = ObjectId(schedule_id)
    except Exception:
        raise HTTPException(status_code=400, detail="Invalid schedule ID")

    schedule = await db["medication_schedules"].find_one({"_id": oid, "user_email": current_user["email"]})
    if not schedule:
        raise HTTPException(status_code=404, detail="Schedule not found")

    log_doc = {
        "schedule_id": schedule_id,
        "user_email": current_user["email"],
        "scheduled_time": req.scheduled_time,
        "status": req.status,
        "notes": req.notes,
        "logged_at": datetime.now(timezone.utc).isoformat(),
    }
    result = await db["medication_logs"].insert_one(log_doc)
    log_doc["_id"] = str(result.inserted_id)

    await log_audit("DOSE_LOG", current_user["email"], f"Schedule: {schedule_id}, Status: {req.status}")
    return {"log": log_doc, "message": "Dose logged successfully"}


@router.get("/{schedule_id}/adherence")
async def get_adherence(schedule_id: str, days: int = 30, current_user: dict = Depends(get_current_user)):
    """Get adherence statistics for a schedule."""
    try:
        oid = ObjectId(schedule_id)
    except Exception:
        raise HTTPException(status_code=400, detail="Invalid schedule ID")

    schedule = await db["medication_schedules"].find_one({"_id": oid, "user_email": current_user["email"]})
    if not schedule:
        raise HTTPException(status_code=404, detail="Schedule not found")

    end_date = datetime.now(timezone.utc)
    start_date = end_date - timedelta(days=days)

    logs = []
    async for log in db["medication_logs"].find({
        "schedule_id": schedule_id,
        "scheduled_time": {"$gte": start_date.isoformat(), "$lte": end_date.isoformat()}
    }):
        logs.append(log)

    total_scheduled = len(logs)
    taken = len([l for l in logs if l.get("status") == "taken"])
    skipped = len([l for l in logs if l.get("status") == "skipped"])
    missed = len([l for l in logs if l.get("status") == "missed"])

    adherence_pct = (taken / total_scheduled * 100) if total_scheduled > 0 else 0

    return {
        "schedule_id": schedule_id,
        "period_days": days,
        "total_scheduled": total_scheduled,
        "taken": taken,
        "skipped": skipped,
        "missed": missed,
        "adherence_percentage": round(adherence_pct, 1),
        "message": f"Adherence: {round(adherence_pct, 1)}% ({taken}/{total_scheduled} doses taken)"
    }
