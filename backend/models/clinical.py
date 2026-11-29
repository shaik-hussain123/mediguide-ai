from pydantic import BaseModel, Field
from typing import Optional, List, Dict, Any
from .safety import EvidenceAttribution


class ClinicalFinding(BaseModel):
    model_config = {"populate_by_name": True, "extra": "ignore"}

    ruleType: str
    severity: str  # LOW, MODERATE, HIGH, CRITICAL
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


class ClinicalContext(BaseModel):
    patient: Any
    medication: Dict[str, Any]
    dosageRequest: Any
    dosageAssessment: Any
