"""Pharmaceutical Company API Routes for MediGuide AI."""

from fastapi import APIRouter, HTTPException

try:
    from ...api.deps import COMPANIES
except (ImportError, ValueError):
    from api.deps import COMPANIES

router = APIRouter(
    prefix="/api/company",
    tags=["Company"]
)


@router.get("")
async def list_companies():
    return {"companies": list(COMPANIES.keys()), "total": len(COMPANIES)}


@router.get("/{company_name}")
async def get_company(company_name: str):
    company = COMPANIES.get(company_name)
    if not company:
        for key, val in COMPANIES.items():
            if key.lower() == company_name.lower():
                return val
        raise HTTPException(status_code=404, detail="Company not found")
    return company
