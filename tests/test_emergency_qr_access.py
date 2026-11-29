"""Regression tests for private, revocable public emergency QR links."""

import hashlib
import os
import re
from datetime import datetime, timedelta, timezone

import pytest
from fastapi import Response
from starlette.requests import Request

os.environ.setdefault("SECRET_KEY", "test-secret-key-for-testing-at-least-32-chars-long!")
from backend.api.routes import emergency


class Cursor:
    def __init__(self, rows=()):
        self.rows = rows

    def __aiter__(self):
        self._iterator = iter(self.rows)
        return self

    async def __anext__(self):
        try:
            return next(self._iterator)
        except StopIteration:
            raise StopAsyncIteration


class Collection:
    def __init__(self, rows=()):
        self.rows = list(rows)

    async def find_one(self, query):
        return next((dict(row) for row in self.rows if all(row.get(k) == v for k, v in query.items())), None)

    async def update_one(self, query, update, upsert=False):
        row = next((row for row in self.rows if all(row.get(k) == v for k, v in query.items())), None)
        if row is None and upsert:
            row = dict(query)
            self.rows.append(row)
        if row is not None:
            row.update(update.get("$set", {}))
            for key in update.get("$unset", {}):
                row.pop(key, None)

    def find(self, query):
        return Cursor([row for row in self.rows if all(row.get(k) == v for k, v in query.items())])


class FakeDb:
    def __init__(self):
        self.collections = {
            "users": Collection([{"email": "patient@example.test", "name": "Patient"}]),
            "emergency_profiles": Collection([{
                "user_email": "patient@example.test", "blood_group": "O+", "allergies": ["Penicillin"],
            }]),
            "medication_schedules": Collection(),
        }

    def __getitem__(self, name):
        return self.collections[name]


def make_request():
    return Request({
        "type": "http", "scheme": "https", "server": ("mediguide.example", 443),
        "headers": [(b"host", b"mediguide.example")], "path": "/api/emergency/qr",
        "query_string": b"", "root_path": "",
    })


@pytest.mark.asyncio
async def test_qr_link_uses_opaque_token_and_email_lookup_is_not_enough(monkeypatch):
    fake_db = FakeDb()
    monkeypatch.setattr(emergency, "db", fake_db)
    result = await emergency.generate_emergency_qr(make_request(), {"email": "patient@example.test", "name": "Patient"})

    match = re.search(r"/api/emergency/view/([A-Za-z0-9_-]{40,})$", result["view_url"])
    assert match
    token = match.group(1)
    profile = fake_db["emergency_profiles"].rows[0]
    assert profile["public_view_token_hash"] == hashlib.sha256(token.encode()).hexdigest()
    assert token not in profile["public_view_token_hash"]

    response = Response()
    public_result = await emergency.view_emergency_info(token, response)
    assert public_result["emergency_data"]["blood_group"] == "O+"
    assert "email" not in public_result["emergency_data"]
    assert response.headers["cache-control"] == "no-store"

    with pytest.raises(Exception) as invalid:
        await emergency.view_emergency_info("patient@example.test", Response())
    assert getattr(invalid.value, "status_code", None) == 404


@pytest.mark.asyncio
async def test_emergency_qr_token_expires(monkeypatch):
    expired = (datetime.now(timezone.utc) - timedelta(days=1)).isoformat()
    fake_db = FakeDb()
    fake_db["emergency_profiles"].rows[0].update({
        "public_view_token_hash": hashlib.sha256(b"expired-token").hexdigest(),
        "public_view_token_expires": expired,
    })
    monkeypatch.setattr(emergency, "db", fake_db)

    with pytest.raises(Exception) as expired_error:
        await emergency.view_emergency_info("expired-token", Response())
    assert getattr(expired_error.value, "status_code", None) == 404
