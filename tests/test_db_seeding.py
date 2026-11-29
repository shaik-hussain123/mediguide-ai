
import sys
import os
import unittest
import json
from motor.motor_asyncio import AsyncIOMotorClient
from dotenv import load_dotenv

# Ensure the backend directory is in the path
sys.path.append(os.path.join(os.getcwd(), 'backend'))

from safety_engine import DosageSafetyEngine
from models.safety import DosageRequest, PatientProfile

# Load environment
load_dotenv()
MONGODB_URL = os.getenv("MONGODB_URL", "mongodb://localhost:27017")
DATABASE_NAME = os.getenv("DATABASE_NAME", "mediguide_db")

class TestMedicationDatabase(unittest.IsolatedAsyncioTestCase):
    async def asyncSetUp(self):
        dataset_path = os.path.join(os.getcwd(), 'data', 'medications_500.json')
        with open(dataset_path, encoding='utf-8') as dataset_file:
            self.medications = json.load(dataset_file)
        self.engine = DosageSafetyEngine()

    async def test_medication_retrieval(self):
        # Verify a seeded medicine exists
        med = next((item for item in self.medications if item.get("id") == 1), None)
        self.assertIsNotNone(med)
        self.assertEqual(med["name"], "Paracetamol")
        self.assertEqual(med["safe_max"], 4000.0)

    async def test_dosage_threshold_lookup(self):
        med = next((item for item in self.medications if item.get("id") == 1), None)
        req = DosageRequest(med_id=1, dosage=500.0, frequency="OD")
        assessment = self.engine.evaluate(req, med)
        self.assertEqual(assessment.reference_max, 4000.0)
        self.assertIn("CDSCO India", assessment.evidence.sourceName)

    async def test_fallback_behavior(self):
        # Test fallback with non-existent ID
        req = DosageRequest(med_id=999, dosage=500.0, frequency="OD")
        # Simulate the API's fallback when a medicine is absent from the dataset.
        med_data = next((item for item in self.medications if item.get("id") == 999), None)
        if not med_data:
            med_data = {"name": "Unknown", "safe_min": 100.0, "safe_max": 2000.0, "sourceName": "DailyMed"}

        assessment = self.engine.evaluate(req, med_data)
        self.assertEqual(assessment.reference_max, 2000.0)
        self.assertEqual(assessment.evidence.sourceName, "DailyMed")

if __name__ == "__main__":
    unittest.main()
