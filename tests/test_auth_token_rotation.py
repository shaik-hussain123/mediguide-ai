"""Persistent JWT revocation and access-token rotation regression tests."""

import os
import pytest
import jwt
from starlette.requests import Request

os.environ.setdefault("SECRET_KEY", "test-secret-key-for-testing-at-least-32-chars-long!")
from backend.api import deps
from backend.api.routes import auth


class RevokedTokenCollection:
    def __init__(self):
        self.rows = {}

    async def update_one(self, query, update, upsert=False):
        self.rows[query["jti"]] = update["$setOnInsert"]

    async def find_one(self, query):
        return self.rows.get(query.get("jti"))


class FakeDatabase:
    def __init__(self):
        self.revoked = RevokedTokenCollection()

    def __getitem__(self, name):
        assert name == "revoked_tokens"
        return self.revoked


def make_request(token):
    return Request({
        "type": "http", "method": "POST", "scheme": "http", "server": ("test", 80),
        "headers": [(b"authorization", f"Bearer {token}".encode())],
        "path": "/api/auth/refresh", "query_string": b"", "root_path": "",
    })


@pytest.mark.asyncio
async def test_refresh_rotates_access_token_and_persists_revocation(monkeypatch):
    database = FakeDatabase()
    monkeypatch.setattr(deps, "db", database)
    original = deps.create_access_token({"sub": "person@example.test", "role": "user"})

    result = await auth.refresh_token(make_request(original), {"email": "person@example.test", "role": "user"})
    original_payload = jwt.decode(original, deps.SECRET_KEY, algorithms=[deps.ALGORITHM])
    next_payload = jwt.decode(result["accessToken"], deps.SECRET_KEY, algorithms=[deps.ALGORITHM])

    assert original_payload["jti"] != next_payload["jti"]
    assert await deps.is_token_revoked(original_payload["jti"])
    assert not await deps.is_token_revoked(next_payload["jti"])


@pytest.mark.asyncio
async def test_logout_revocation_is_stored_by_jti_not_raw_token(monkeypatch):
    database = FakeDatabase()
    monkeypatch.setattr(deps, "db", database)
    token = deps.create_access_token({"sub": "person@example.test"})
    payload = jwt.decode(token, deps.SECRET_KEY, algorithms=[deps.ALGORITHM])

    await deps.revoke_token(token)

    assert list(database.revoked.rows) == [payload["jti"]]
    assert token not in repr(database.revoked.rows)
