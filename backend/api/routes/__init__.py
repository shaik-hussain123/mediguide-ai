"""API Routes Module for MediGuide AI."""

try:
    from . import (
        dosage, interactions, auth, reminders,
        emergency, adr, tracker, medicines,
        prescriptions, places, ai, company,
        profile, admin, ollama
    )
except (ImportError, ValueError):
    from api.routes import (
        dosage, interactions, auth, reminders,
        emergency, adr, tracker, medicines,
        prescriptions, places, ai, company,
        profile, admin, ollama
    )

__all__ = [
    "dosage",
    "interactions",
    "auth",
    "reminders",
    "emergency",
    "adr",
    "tracker",
    "medicines",
    "prescriptions",
    "places",
    "ai",
    "company",
    "profile",
    "admin",
    "ollama"
]
