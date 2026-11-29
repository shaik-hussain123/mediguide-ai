"""Adverse Drug Reactions (ADR) API Routes for MediGuide AI."""

from datetime import datetime, timezone
from typing import Optional
from bson import ObjectId
from fastapi import APIRouter, HTTPException, Depends, Request
from pydantic import BaseModel, Field

try:
    from ...api.deps import get_current_user, log_audit
    from ...api.db import db
    from ...utils.rate_limiter import general_limiter
except (ImportError, ValueError):
    from api.deps import get_current_user, log_audit
    from api.db import db
    from utils.rate_limiter import general_limiter

router = APIRouter(
    prefix="/api/adr",
    tags=["Adverse Drug Reactions"]
)


class ADRCreateRequest(BaseModel):
    medication: str
    med_id: Optional[int] = None
    reaction: str
    severity: str = Field(..., pattern="^(mild|moderate|severe|critical)$")
    start_date: str
    end_date: Optional[str] = None
    notes: Optional[str] = None
    outcome: Optional[str] = None  # recovered, recovering, not_recovered, fatal, unknown


class ADRUpdateRequest(BaseModel):
    severity: Optional[str] = None
    end_date: Optional[str] = None
    notes: Optional[str] = None
    outcome: Optional[str] = None


@router.post("")
@general_limiter.limit("30/minute")
async def create_adr(req: ADRCreateRequest, request: Request, current_user: dict = Depends(get_current_user)):
    """Report an adverse drug reaction."""
    now_iso = datetime.now(timezone.utc).isoformat()
    adr_doc = {
        "user_email": current_user["email"],
        "medication": req.medication,
        "med_id": req.med_id,
        "reaction": req.reaction,
        "severity": req.severity,
        "start_date": req.start_date,
        "end_date": req.end_date,
        "notes": req.notes,
        "outcome": req.outcome,
        "created_at": now_iso,
        "updated_at": now_iso,
    }
    result = await db["adverse_events"].insert_one(adr_doc)
    adr_doc["_id"] = str(result.inserted_id)
    await log_audit("ADR_CREATE", current_user["email"], f"Med: {req.medication}, Severity: {req.severity}")
    return {"adr": adr_doc, "message": "Adverse reaction reported successfully"}


@router.get("")
async def list_adrs(
    severity: Optional[str] = None,
    current_user: dict = Depends(get_current_user)
):
    """List ADR reports for the current user."""
    query = {"user_email": current_user["email"]}
    if severity:
        query["severity"] = severity

    adrs = []
    async for doc in db["adverse_events"].find(query).sort("created_at", -1):
        doc["_id"] = str(doc["_id"])
        adrs.append(doc)

    return {"adrs": adrs, "total": len(adrs)}


@router.get("/stats")
async def adr_stats(current_user: dict = Depends(get_current_user)):
    """Get ADR statistics for the current user."""
    pipeline = [
        {"$match": {"user_email": current_user["email"]}},
        {"$group": {"_id": "$severity", "count": {"$sum": 1}}}
    ]
    severity_counts = {}
    async for doc in db["adverse_events"].aggregate(pipeline):
        severity_counts[doc["_id"]] = doc["count"]

    reaction_pipeline = [
        {"$match": {"user_email": current_user["email"]}},
        {"$group": {"_id": "$reaction", "count": {"$sum": 1}}},
        {"$sort": {"count": -1}},
        {"$limit": 10}
    ]
    top_reactions = []
    async for doc in db["adverse_events"].aggregate(reaction_pipeline):
        top_reactions.append({"reaction": doc["_id"], "count": doc["count"]})

    return {
        "severity_counts": severity_counts,
        "top_reactions": top_reactions,
        "total_reports": sum(severity_counts.values())
    }


@router.put("/{adr_id}")
async def update_adr(adr_id: str, req: ADRUpdateRequest, current_user: dict = Depends(get_current_user)):
    """Update an ADR report."""
    try:
        oid = ObjectId(adr_id)
    except Exception:
        raise HTTPException(status_code=400, detail="Invalid ADR ID")

    update_data = {k: v for k, v in req.model_dump().items() if v is not None}
    update_data["updated_at"] = datetime.now(timezone.utc).isoformat()

    result = await db["adverse_events"].update_one(
        {"_id": oid, "user_email": current_user["email"]},
        {"$set": update_data}
    )

    if result.matched_count == 0:
        raise HTTPException(status_code=404, detail="ADR report not found")

    await log_audit("ADR_UPDATE", current_user["email"], f"ADR: {adr_id}")
    return {"message": "ADR report updated successfully"}


@router.delete("/{adr_id}")
async def delete_adr(adr_id: str, current_user: dict = Depends(get_current_user)):
    """Delete an ADR report."""
    try:
        oid = ObjectId(adr_id)
    except Exception:
        raise HTTPException(status_code=400, detail="Invalid ADR ID")

    result = await db["adverse_events"].delete_one({"_id": oid, "user_email": current_user["email"]})

    if result.deleted_count == 0:
        raise HTTPException(status_code=404, detail="ADR report not found")

    await log_audit("ADR_DELETE", current_user["email"], f"ADR: {adr_id}")
    return {"message": "ADR report deleted successfully"}
