from pydantic import BaseModel, Field
from typing import List, Optional, Dict, Any
from datetime import datetime, timezone


def _utc_now_iso() -> str:
    return datetime.now(timezone.utc).isoformat()


class PatientProfile(BaseModel):
    model_config = {"populate_by_name": True, "extra": "ignore"}

    age: int = Field(..., ge=0, le=120)
    weight_kg: Optional[float] = Field(None, gt=0)
    weight: Optional[float] = None
    is_pregnant: bool = False
    pregnant: bool = False
    is_lactating: bool = False
    lactating: bool = False
    conditions: List[str] = Field(default_factory=list)
    current_medications: List[str] = Field(default_factory=list)

    def model_post_init(self, __context: Any) -> None:
        if self.weight is not None and self.weight_kg is None:
            self.weight_kg = self.weight
        elif self.weight_kg is not None and self.weight is None:
            self.weight = self.weight_kg
        if self.pregnant and not self.is_pregnant:
            self.is_pregnant = self.pregnant
        elif self.is_pregnant and not self.pregnant:
            self.pregnant = self.is_pregnant
        if self.lactating and not self.is_lactating:
            self.is_lactating = self.lactating
        elif self.is_lactating and not self.lactating:
            self.lactating = self.is_lactating


class DosageRequest(BaseModel):
    med_id: int
    dosage: float = Field(..., gt=0)
    unit: str = "mg"
    frequency: str = "OD"
    route: str = "oral"
    patient: Optional[PatientProfile] = None


class EvidenceAttribution(BaseModel):
    model_config = {"populate_by_name": True, "extra": "ignore"}

    sourceName: str = "CDSCO India"
    sourceUrl: Optional[str] = None
    sourceVersion: Optional[str] = "2026.1"
    evidenceTier: int = Field(1, ge=1, le=4)
    confidenceScore: int = Field(95, ge=0, le=100)
    retrievalDate: str = "2026-11-14"

    @property
    def source_name(self) -> str:
        return self.sourceName

    @property
    def source_url(self) -> Optional[str]:
        return self.sourceUrl

    @property
    def evidence_tier(self) -> int:
        return self.evidenceTier

    @property
    def confidence_score(self) -> int:
        return self.confidenceScore


class ClinicalFinding(BaseModel):
    model_config = {"populate_by_name": True, "extra": "ignore"}

    ruleType: str
    severity: str
    finding: str
    recommendation: str
    evidence: EvidenceAttribution
    confidenceScore: int
    triggered: bool
    ruleVersion: str = "1.0.0"

    @property
    def rule_type(self) -> str:
        return self.ruleType.lower() if self.ruleType else ""

    @property
    def confidence_score(self) -> int:
        return self.confidenceScore

    def __getitem__(self, item: str) -> Any:
        return getattr(self, item)

    def get(self, key: str, default: Any = None) -> Any:
        return getattr(self, key, default)

    def __contains__(self, item: str) -> bool:
        return hasattr(self, item)


class SafetyScoreRequest(BaseModel):
    med_ids: List[int]
    patient: Optional[PatientProfile] = None


class SafetyScoreResponse(BaseModel):
    score: float
    risk_category: str
    gauge_color: str
    total_medications: int
    total_findings: int
    severity_breakdown: dict
    assessments: List[dict]
    top_concerns: List[dict]
    timestamp: str = Field(default_factory=_utc_now_iso)


class DosageSafetyRequest(BaseModel):
    med_id: int
    dosage: float
    frequency: str
    patient: Optional[PatientProfile] = None


class DosageSafetyResponse(BaseModel):
    med_name: str
    input_dosage: float
    unit: str
    frequency: str
    daily_exposure: float
    reference_min: Optional[float]
    reference_max: Optional[float]
    risk_level: str
    overallClinicalSeverity: str
    findings: List[ClinicalFinding]
    evidence_tier: int
    confidence_score: int
    disclaimer: str


class DrugInteractionRequest(BaseModel):
    med_ids: List[int]
    patient: Optional[PatientProfile] = None


class DrugInteractionResponse(BaseModel):
    interactions: List[dict]
    total_interactions: int
    severity_breakdown: dict
    highest_severity: str
    recommendations: List[str]


class DosageAssessment(BaseModel):
    model_config = {"populate_by_name": True, "extra": "ignore"}

    med_name: str
    input_dosage: float
    unit: str = "mg"
    frequency: str = "OD"
    daily_exposure: float
    reference_min: Optional[float] = None
    reference_max: Optional[float] = None
    risk_level: str
    overallClinicalSeverity: Optional[str] = "LOW"
    findings: List[ClinicalFinding] = Field(default_factory=list)
    safety_notes: List[str] = Field(default_factory=list)
    warnings: List[str] = Field(default_factory=list)
    evidence: EvidenceAttribution
    disclaimer: str = (
        "For educational and clinical decision-support purposes only. "
        "Always verify recommendations using official prescribing information and qualified healthcare professionals."
    )

    @property
    def dosage(self) -> float:
        return self.input_dosage

    @property
    def daily_multiplier(self) -> int:
        freq_map = {
            "OD": 1, "ONCE DAILY": 1,
            "BD": 2, "TWICE DAILY": 2,
            "TDS": 3, "THRICE DAILY": 3,
            "QID": 4, "FOUR TIMES DAILY": 4,
            "Q6H": 4, "Q8H": 3, "Q12H": 2,
            "HS": 1, "BEDTIME": 1,
        }
        return freq_map.get(self.frequency.upper().strip(), 1)


class DosageCheckResponse(BaseModel):
    """Response wrapper for dosage safety check."""
    model_config = {"extra": "allow"}

    success: bool = True
    data: DosageAssessment
    message: str = "Dosage safety check completed"
    timestamp: str = Field(default_factory=_utc_now_iso)
    risk_level: Optional[str] = None

    def model_post_init(self, __context: Any) -> None:
        if self.risk_level is None and self.data:
            self.risk_level = self.data.risk_level


class SafetyScoreResponseWrapper(BaseModel):
    """Response wrapper for safety score."""
    model_config = {"extra": "allow"}

    success: bool = True
    data: SafetyScoreResponse
    message: str = "Safety score calculated"
    timestamp: str = Field(default_factory=_utc_now_iso)
    score: Optional[float] = None
    risk_category: Optional[str] = None

    def model_post_init(self, __context: Any) -> None:
        if self.data:
            if self.score is None:
                self.score = self.data.score
            if self.risk_category is None:
                self.risk_category = self.data.risk_category


class InteractionCheckResponse(BaseModel):
    """Response wrapper for drug interaction check."""
    model_config = {"extra": "allow"}

    success: bool = True
    data: DrugInteractionResponse
    message: str = "Interaction check completed"
    timestamp: str = Field(default_factory=_utc_now_iso)
    interactions: Optional[List[dict]] = None
    total_interactions: Optional[int] = None

    def model_post_init(self, __context: Any) -> None:
        if self.data:
            if self.interactions is None:
                self.interactions = self.data.interactions
            if self.total_interactions is None:
                self.total_interactions = self.data.total_interactions
