"""Validation utilities for MediGuide AI."""

from pydantic import BaseModel, Field, EmailStr, field_validator
from typing import Optional, List, Any


class DosageRequestValidator(BaseModel):
    med_id: int = Field(..., gt=0)
    dosage: float = Field(..., gt=0)
    frequency: str = Field(..., pattern="^(OD|BD|TDS|QID|Q8H|Q12H|HS)$")
    patient: Optional[dict] = None

    @field_validator('patient', mode='before')
    @classmethod
    def validate_patient(cls, v: Any) -> Any:
        if v and isinstance(v, dict):
            if 'age' in v and (v['age'] < 0 or v['age'] > 120):
                raise ValueError('Age must be between 0 and 120')
            if 'weight_kg' in v and v['weight_kg'] <= 0:
                raise ValueError('Weight must be positive')
        return v


class AuthValidator:
    @staticmethod
    def validate_email(email: str) -> bool:
        try:
            class _EmailModel(BaseModel):
                email: EmailStr
            _EmailModel(email=email)
            return True
        except Exception:
            return False

    @staticmethod
    def validate_password(password: str) -> bool:
        return len(password) >= 8


class SafetyScoreValidator(BaseModel):
    med_ids: List[int] = Field(..., min_length=1, max_length=10)
    patient: Optional[dict] = None

    @field_validator('med_ids', mode='before')
    @classmethod
    def validate_med_ids(cls, v: Any) -> Any:
        if isinstance(v, list) and any(isinstance(m, (int, float)) and m < 1 for m in v):
            raise ValueError('Medication IDs must be positive')
        return v
