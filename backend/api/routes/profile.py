"""User Profile API Routes for MediGuide AI."""

from fastapi import APIRouter, Request, Depends

try:
    from ...api.deps import get_current_user, log_audit
    from ...api.db import db
except (ImportError, ValueError):
    from api.deps import get_current_user, log_audit
    from api.db import db

router = APIRouter(
    prefix="/api/profile",
    tags=["Profile"]
)


@router.get("")
async def get_profile(current_user: dict = Depends(get_current_user)):
    return {k: v for k, v in current_user.items() if k != "password_hash"}


@router.put("")
async def update_profile(request: Request, current_user: dict = Depends(get_current_user)):
    body = await request.json()
    allowed = {"name", "age", "weight", "conditions", "allergies"}
    update_data = {k: v for k, v in body.items() if k in allowed}

    if update_data:
        try:
            await db["users"].update_one(
                {"email": current_user["email"]},
                {"$set": update_data}
            )
        except Exception:
            pass
        current_user.update(update_data)

    await log_audit("PROFILE_UPDATE", current_user["email"], "profile")
    return {"message": "Profile updated", "user": {k: v for k, v in current_user.items() if k != "password_hash"}}
