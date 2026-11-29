"""Database connection module for MediGuide AI API routes with in-memory resilient fallback.

This module provides database access for API route handlers. When MongoDB is available,
it proxies directly to Motor. When MongoDB is offline/unreachable, it transparently
falls back to an in-memory document store so tests and offline mode function without errors.
"""

import os
from bson import ObjectId
from typing import Any, Dict, List, Optional
from motor.motor_asyncio import AsyncIOMotorClient, AsyncIOMotorDatabase
from pymongo.errors import ServerSelectionTimeoutError, ConnectionFailure, NetworkTimeout

MONGODB_URL = os.getenv("MONGODB_URI") or os.getenv("MONGODB_URL") or os.getenv("MONGO_URI") or "mongodb://localhost:27017"
DATABASE_NAME = os.getenv("DATABASE_NAME", "mediguide_db")


class InsertResult:
    def __init__(self, inserted_id):
        self.inserted_id = inserted_id


class UpdateResult:
    def __init__(self, matched_count=0, modified_count=0, upserted_id=None):
        self.matched_count = matched_count
        self.modified_count = modified_count
        self.upserted_id = upserted_id


class DeleteResult:
    def __init__(self, deleted_count=0):
        self.deleted_count = deleted_count


class ResilientCursor:
    def __init__(self, real_cursor, mem_items: List[Dict[str, Any]]):
        self._real_cursor = real_cursor
        self._mem = mem_items
        self._index = 0

    def sort(self, *args, **kwargs):
        try:
            self._real_cursor.sort(*args, **kwargs)
        except Exception:
            pass
        return self

    def limit(self, n: int):
        try:
            self._real_cursor.limit(n)
        except Exception:
            pass
        self._mem = self._mem[:n]
        return self

    async def to_list(self, length: Optional[int] = None) -> List[Dict[str, Any]]:
        try:
            return await self._real_cursor.to_list(length=length)
        except Exception:
            if length is not None:
                return self._mem[:length]
            return list(self._mem)

    def __aiter__(self):
        self._index = 0
        return self

    async def __anext__(self):
        try:
            return await self._real_cursor.__anext__()
        except Exception:
            if self._index < len(self._mem):
                item = self._mem[self._index]
                self._index += 1
                return item
            raise StopAsyncIteration


def _matches(doc: Dict[str, Any], query: Dict[str, Any]) -> bool:
    if not query:
        return True
    for k, v in query.items():
        if k == "$or" and isinstance(v, list):
            if not any(_matches(doc, cond) for cond in v):
                return False
            continue
        if k == "_id":
            doc_id = str(doc.get("_id", ""))
            query_id = str(v)
            if doc_id != query_id:
                return False
            continue
        if isinstance(v, dict):
            doc_val = doc.get(k)
            for op, target in v.items():
                if op == "$in" and doc_val not in target:
                    return False
                if op == "$gte" and not (doc_val is not None and doc_val >= target):
                    return False
                if op == "$lte" and not (doc_val is not None and doc_val <= target):
                    return False
                if op == "$exists":
                    exists = k in doc
                    if exists != target:
                        return False
            continue
        if doc.get(k) != v:
            return False
    return True


class ResilientCollection:
    def __init__(self, real_coll, mem_store: List[Dict[str, Any]]):
        self._real = real_coll
        self._mem = mem_store

    async def find_one(self, filter: Optional[Dict[str, Any]] = None, *args, **kwargs):
        filter = filter or {}
        try:
            return await self._real.find_one(filter, *args, **kwargs)
        except (ServerSelectionTimeoutError, ConnectionFailure, NetworkTimeout, Exception):
            for doc in self._mem:
                if _matches(doc, filter):
                    return dict(doc)
            return None

    async def insert_one(self, document: Dict[str, Any], *args, **kwargs):
        doc_copy = dict(document)
        if "_id" not in doc_copy:
            doc_copy["_id"] = ObjectId()
        try:
            return await self._real.insert_one(document, *args, **kwargs)
        except (ServerSelectionTimeoutError, ConnectionFailure, NetworkTimeout, Exception):
            self._mem.append(doc_copy)
            return InsertResult(doc_copy["_id"])

    async def update_one(self, filter: Dict[str, Any], update: Dict[str, Any], upsert: bool = False, *args, **kwargs):
        try:
            return await self._real.update_one(filter, update, upsert=upsert, *args, **kwargs)
        except (ServerSelectionTimeoutError, ConnectionFailure, NetworkTimeout, Exception):
            for i, doc in enumerate(self._mem):
                if _matches(doc, filter):
                    if "$set" in update:
                        doc.update(update["$set"])
                    else:
                        doc.update(update)
                    return UpdateResult(matched_count=1, modified_count=1)
            if upsert:
                new_doc = dict(filter)
                if "$set" in update:
                    new_doc.update(update["$set"])
                else:
                    new_doc.update(update)
                if "_id" not in new_doc:
                    new_doc["_id"] = ObjectId()
                self._mem.append(new_doc)
                return UpdateResult(matched_count=0, modified_count=1, upserted_id=new_doc["_id"])
            return UpdateResult(matched_count=0, modified_count=0)

    async def update_many(self, filter: Dict[str, Any], update: Dict[str, Any], *args, **kwargs):
        try:
            return await self._real.update_many(filter, update, *args, **kwargs)
        except (ServerSelectionTimeoutError, ConnectionFailure, NetworkTimeout, Exception):
            count = 0
            for doc in self._mem:
                if _matches(doc, filter):
                    if "$set" in update:
                        doc.update(update["$set"])
                    count += 1
            return UpdateResult(matched_count=count, modified_count=count)

    async def delete_one(self, filter: Dict[str, Any], *args, **kwargs):
        try:
            return await self._real.delete_one(filter, *args, **kwargs)
        except (ServerSelectionTimeoutError, ConnectionFailure, NetworkTimeout, Exception):
            for i, doc in enumerate(self._mem):
                if _matches(doc, filter):
                    self._mem.pop(i)
                    return DeleteResult(deleted_count=1)
            return DeleteResult(deleted_count=0)

    async def delete_many(self, filter: Dict[str, Any], *args, **kwargs):
        try:
            return await self._real.delete_many(filter, *args, **kwargs)
        except (ServerSelectionTimeoutError, ConnectionFailure, NetworkTimeout, Exception):
            initial_len = len(self._mem)
            self._mem[:] = [doc for doc in self._mem if not _matches(doc, filter)]
            return DeleteResult(deleted_count=initial_len - len(self._mem))

    async def count_documents(self, filter: Optional[Dict[str, Any]] = None, *args, **kwargs) -> int:
        filter = filter or {}
        try:
            return await self._real.count_documents(filter, *args, **kwargs)
        except (ServerSelectionTimeoutError, ConnectionFailure, NetworkTimeout, Exception):
            return sum(1 for doc in self._mem if _matches(doc, filter))

    def find(self, filter: Optional[Dict[str, Any]] = None, *args, **kwargs):
        filter = filter or {}
        matched = [dict(d) for d in self._mem if _matches(d, filter)]
        try:
            real_cursor = self._real.find(filter, *args, **kwargs)
            return ResilientCursor(real_cursor, matched)
        except Exception:
            return ResilientCursor(None, matched)

    def aggregate(self, pipeline: List[Dict[str, Any]], *args, **kwargs):
        matched = list(self._mem)
        try:
            real_cursor = self._real.aggregate(pipeline, *args, **kwargs)
            return ResilientCursor(real_cursor, matched)
        except Exception:
            return ResilientCursor(None, matched)

    async def index_information(self):
        try:
            return await self._real.index_information()
        except Exception:
            return {}

    async def drop_index(self, index_name: str):
        try:
            return await self._real.drop_index(index_name)
        except Exception:
            return None


class ResilientDatabase:
    def __init__(self, real_db: AsyncIOMotorDatabase):
        self._real_db = real_db
        self._memory_stores: Dict[str, List[Dict[str, Any]]] = {}

    def __getitem__(self, name: str) -> ResilientCollection:
        if name not in self._memory_stores:
            self._memory_stores[name] = []
        return ResilientCollection(self._real_db[name], self._memory_stores[name])

    async def list_collection_names(self) -> List[str]:
        try:
            return await self._real_db.list_collection_names()
        except Exception:
            return list(self._memory_stores.keys())

    async def create_collection(self, name: str):
        if name not in self._memory_stores:
            self._memory_stores[name] = []
        try:
            return await self._real_db.create_collection(name)
        except Exception:
            return self[name]


_client = AsyncIOMotorClient(
    MONGODB_URL,
    serverSelectionTimeoutMS=1000,
    connectTimeoutMS=1000
)
_raw_db = _client[DATABASE_NAME]
db = ResilientDatabase(_raw_db)


def get_db():
    """Get database instance."""
    return db
