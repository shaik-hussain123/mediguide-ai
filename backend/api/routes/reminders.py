"""Medication Reminders API Routes for MediGuide AI."""

from datetime import datetime, timezone
from typing import Optional, List
from fastapi import APIRouter, HTTPException, Depends, Request
from pydantic import BaseModel
from bson import ObjectId

try:
    from ...api.deps import get_current_user, log_audit
    from ...api.db import db
    from ...utils.rate_limiter import general_limiter
except (ImportError, ValueError):
    from api.deps import get_current_user, log_audit
    from api.db import db
    from utils.rate_limiter import general_limiter

router = APIRouter(
    prefix="/api/reminders",
    tags=["Reminders"]
)


class ReminderCreateRequest(BaseModel):
    medicine: str
    dose: Optional[str] = ""
    times: List[str]  # ["08:00", "14:00"]
    start_date: str
    days: Optional[int] = None


class ReminderUpdateRequest(BaseModel):
    active: Optional[bool] = None
    times: Optional[List[str]] = None
    days: Optional[int] = None


@router.post("")
@general_limiter.limit("30/minute")
async def create_reminder(req: ReminderCreateRequest, request: Request, current_user: dict = Depends(get_current_user)):
    """Create a new medication reminder."""
    now_iso = datetime.now(timezone.utc).isoformat()
    reminder_doc = {
        "user_email": current_user["email"],
        "medicine": req.medicine,
        "dose": req.dose,
        "times": req.times,
        "start_date": req.start_date,
        "days": req.days,
        "active": True,
        "created_at": now_iso,
        "updated_at": now_iso,
    }
    result = await db["reminders"].insert_one(reminder_doc)
    reminder_doc["_id"] = str(result.inserted_id)
    await log_audit("REMINDER_CREATE", current_user["email"], f"Med: {req.medicine}")
    return {"reminder": reminder_doc, "message": "Reminder created successfully"}


@router.get("")
async def list_reminders(current_user: dict = Depends(get_current_user)):
    """List all reminders for the current user."""
    reminders = []
    async for doc in db["reminders"].find({"user_email": current_user["email"]}).sort("created_at", -1):
        doc["_id"] = str(doc["_id"])
        reminders.append(doc)
    return {"reminders": reminders, "total": len(reminders)}


@router.put("/{reminder_id}")
async def update_reminder(reminder_id: str, req: ReminderUpdateRequest, current_user: dict = Depends(get_current_user)):
    """Update a reminder."""
    try:
        oid = ObjectId(reminder_id)
    except Exception:
        raise HTTPException(status_code=400, detail="Invalid reminder ID")

    update_data = {k: v for k, v in req.model_dump().items() if v is not None}
    update_data["updated_at"] = datetime.now(timezone.utc).isoformat()

    result = await db["reminders"].update_one(
        {"_id": oid, "user_email": current_user["email"]},
        {"$set": update_data}
    )

    if result.matched_count == 0:
        raise HTTPException(status_code=404, detail="Reminder not found")

    await log_audit("REMINDER_UPDATE", current_user["email"], f"Reminder: {reminder_id}")
    return {"message": "Reminder updated successfully"}


@router.delete("/{reminder_id}")
async def delete_reminder(reminder_id: str, current_user: dict = Depends(get_current_user)):
    """Delete a reminder."""
    try:
        oid = ObjectId(reminder_id)
    except Exception:
        raise HTTPException(status_code=400, detail="Invalid reminder ID")

    result = await db["reminders"].delete_one({"_id": oid, "user_email": current_user["email"]})

    if result.deleted_count == 0:
        raise HTTPException(status_code=404, detail="Reminder not found")

    await log_audit("REMINDER_DELETE", current_user["email"], f"Reminder: {reminder_id}")
    return {"message": "Reminder deleted successfully"}
