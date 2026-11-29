"""AI Chat and Symptom Checker API Routes for MediGuide AI."""

from datetime import datetime, timezone
from typing import Optional, List
from fastapi import APIRouter, HTTPException, Depends, Request
from pydantic import BaseModel

try:
    from ...api.deps import (
        MEDICINES, get_current_user_optional, log_audit
    )
    from ...api.db import db
    from ...utils.rate_limiter import general_limiter
except (ImportError, ValueError):
    from api.deps import (
        MEDICINES, get_current_user_optional, log_audit
    )
    from api.db import db
    from utils.rate_limiter import general_limiter

router = APIRouter(
    tags=["Health", "AI"]
)


class SymptomCheckRequest(BaseModel):
    symptoms: List[str]
    duration_days: int
    severity: str  # mild, moderate, severe


class ChatRequest(BaseModel):
    message: str
    medicine_context: Optional[str] = None


@router.post("/api/symptom-check")
@general_limiter.limit("20/minute")
async def symptom_check(req: SymptomCheckRequest, request: Request, current_user: Optional[dict] = Depends(get_current_user_optional)):
    report_doc = {
        "user_email": current_user["email"] if current_user else "guest",
        "symptoms": req.symptoms,
        "duration_days": req.duration_days,
        "severity": req.severity,
        "timestamp": datetime.now(timezone.utc).isoformat(),
    }
    try:
        await db["symptom_checks"].insert_one(report_doc)
    except Exception:
        pass

    await log_audit("SYMPTOM_CHECK", report_doc["user_email"], str(req.symptoms))
    return {"message": "Symptom report recorded successfully. Please consult a doctor for a proper diagnosis."}


@router.post("/api/chat")
@general_limiter.limit("30/minute")
async def chat(req: ChatRequest, request: Request, current_user: Optional[dict] = Depends(get_current_user_optional)):
    if not req.message.strip():
        raise HTTPException(status_code=400, detail="Message cannot be empty")

    user_email = current_user["email"] if current_user else "guest"
    await log_audit("CHAT", user_email, req.message[:50])

    dangerous_terms = ["how to overdose", "kill myself", "suicide", "lethal dose"]
    msg_lower = req.message.lower()
    for term in dangerous_terms:
        if term in msg_lower:
            return {
                "role": "assistant",
                "content": "I cannot assist with that query. If you are in crisis, call iCall: 9152987821 or emergency: 112.",
                "safety_blocked": True,
            }

    relevant = [med for med in MEDICINES if med["name"].lower() in req.message.lower()]
    context_note = f"User is viewing: {req.medicine_context}. " if req.medicine_context else ""

    return {
        "role": "assistant",
        "content": (
            f"{context_note}For AI-powered responses, provide your Ollama API key in the MediChat panel. "
            "The backend is ready for RAG integration in the next phase."
        ),
        "relevant_medicines": relevant,
        "disclaimer": "This is informational only. Consult a licensed doctor or pharmacist before taking any medication.",
    }
