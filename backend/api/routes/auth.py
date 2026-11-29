"""Authentication API Routes for MediGuide AI."""

import uuid
from datetime import datetime, timezone
from typing import Optional
from fastapi import APIRouter, HTTPException, Depends, Request
from pydantic import BaseModel, Field

try:
    from ...api.deps import (
        get_current_user, hash_password, verify_password,
        create_access_token, log_audit, revoke_token,
        ACCESS_TOKEN_EXPIRE_MINUTES
    )
    from ...api.db import db
    from ...utils.rate_limiter import auth_limiter
    from ...validators import validate_email, validate_password_strength
except (ImportError, ValueError):
    from api.deps import (
        get_current_user, hash_password, verify_password,
        create_access_token, log_audit, revoke_token,
        ACCESS_TOKEN_EXPIRE_MINUTES
    )
    from api.db import db
    from utils.rate_limiter import auth_limiter
    from validators import validate_email, validate_password_strength

router = APIRouter(
    prefix="/api/auth",
    tags=["Auth"]
)


class RegisterRequest(BaseModel):
    name: str = Field(..., min_length=1)
    email: str = Field(..., min_length=3)
    password: str = Field(..., min_length=8)
    consent: bool


class LoginRequest(BaseModel):
    email: str
    password: str


@router.post("/register")
@auth_limiter.limit("5/minute")
async def register(req: RegisterRequest, request: Request):
    email = req.email.lower().strip()
    users_coll = db["users"]
    existing_user = await users_coll.find_one({"email": email})
    if existing_user:
        raise HTTPException(status_code=400, detail="Email already registered")
    if not req.consent:
        raise HTTPException(status_code=400, detail="You must accept the disclaimer")
    if len(req.password) < 8:
        raise HTTPException(status_code=400, detail="Password must be at least 8 characters")

    pwd_validation = validate_password_strength(req.password)
    if not pwd_validation["is_valid"]:
        raise HTTPException(status_code=400, detail=f"Password too weak: {', '.join(pwd_validation['errors'])}")
    if not validate_email(email):
        raise HTTPException(status_code=400, detail="Invalid email address")

    user_doc = {
        "id": str(uuid.uuid4()),
        "name": req.name,
        "email": email,
        "password_hash": hash_password(req.password),
        "role": "user",
        "created_at": datetime.now(timezone.utc).isoformat(),
        "last_login": None,
        "age": None,
        "weight": None,
        "conditions": [],
        "allergies": []
    }

    result = await users_coll.insert_one(user_doc)
    user_doc["_id"] = str(result.inserted_id)

    access_token = create_access_token(data={"sub": user_doc["email"], "role": user_doc["role"]})
    await log_audit("REGISTER", email, "auth")

    safe_user = {k: v for k, v in user_doc.items() if k != "password_hash"}
    return {
        "accessToken": access_token,
        "expiresIn": ACCESS_TOKEN_EXPIRE_MINUTES * 60,
        "user": safe_user,
        "message": f"Welcome, {req.name}! Account created successfully.",
    }


@router.post("/login")
@auth_limiter.limit("5/minute")
async def login(req: LoginRequest, request: Request):
    email = req.email.lower().strip()
    users_coll = db["users"]
    user = await users_coll.find_one({"email": email})
    if not user or not verify_password(req.password, user["password_hash"]):
        raise HTTPException(status_code=401, detail="Invalid email or password")

    last_login = datetime.now(timezone.utc).isoformat()
    await users_coll.update_one({"_id": user["_id"]}, {"$set": {"last_login": last_login}})
    user["last_login"] = last_login
    user["_id"] = str(user["_id"])

    access_token = create_access_token(data={"sub": user["email"], "role": user.get("role", "user")})
    await log_audit("LOGIN", email, "auth")

    safe_user = {k: v for k, v in user.items() if k != "password_hash"}
    return {
        "accessToken": access_token,
        "expiresIn": ACCESS_TOKEN_EXPIRE_MINUTES * 60,
        "user": safe_user,
        "message": f"Welcome back, {user['name']}!",
    }


@router.post("/logout")
async def logout(request: Request, current_user: dict = Depends(get_current_user)):
    auth_header = request.headers.get("Authorization", "")
    if auth_header.startswith("Bearer "):
        token = auth_header.replace("Bearer ", "").strip()
        await revoke_token(token)
    await log_audit("LOGOUT", current_user["email"], "auth")
    return {"message": "Logged out successfully"}


@router.get("/me")
async def get_current_user_info(current_user: dict = Depends(get_current_user)):
    """Get current authenticated user info (for session resume)."""
    safe_user = {k: v for k, v in current_user.items() if k != "password_hash"}
    return {"user": safe_user}


@router.post("/refresh")
async def refresh_token(request: Request, current_user: dict = Depends(get_current_user)):
    """Rotate the access token, revoking the token used for this refresh."""
    auth_header = request.headers.get("Authorization", "")
    if auth_header.startswith("Bearer "):
        await revoke_token(auth_header.removeprefix("Bearer ").strip())
    access_token = create_access_token(data={"sub": current_user["email"], "role": current_user.get("role", "user")})
    await log_audit("TOKEN_REFRESH", current_user["email"], "auth")
    safe_user = {k: v for k, v in current_user.items() if k != "password_hash"}
    return {"accessToken": access_token, "expiresIn": ACCESS_TOKEN_EXPIRE_MINUTES * 60, "user": safe_user}
