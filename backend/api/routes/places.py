"""Places and Nearby Clinics/Hospitals/Pharmacies API Routes for MediGuide AI."""

import time
from math import radians, cos, sin, sqrt, atan2
from typing import Optional, Dict, Any
import httpx
from fastapi import APIRouter, HTTPException, Depends, Request
from pydantic import BaseModel, Field

try:
    from ...api.deps import get_current_user_optional, log_audit
    from ...utils.rate_limiter import general_limiter
except (ImportError, ValueError):
    from api.deps import get_current_user_optional, log_audit
    from utils.rate_limiter import general_limiter

router = APIRouter(
    prefix="/api/places",
    tags=["Places"]
)

# In-memory TTL cache for Overpass queries to prevent redundant external calls
_PLACES_CACHE: Dict[str, Dict[str, Any]] = {}
CACHE_TTL_SECONDS = 300  # 5 minutes


class NearbyPlaceRequest(BaseModel):
    latitude: float = Field(..., ge=-90, le=90)
    longitude: float = Field(..., ge=-180, le=180)
    radius: int = Field(default=5000, ge=100, le=50000)
    type: str = Field(default="clinic", pattern="^(clinic|hospital|pharmacy|emergency)$")


@router.get("/nearby")
@general_limiter.limit("30/minute")
async def get_nearby_places(
    request: Request,
    latitude: float,
    longitude: float,
    radius: int = 5000,
    type: str = "clinic",
    current_user: Optional[dict] = Depends(get_current_user_optional)
):
    """Find nearby healthcare facilities using OpenStreetMap Overpass API with caching and error resilience."""
    if not (-90 <= latitude <= 90) or not (-180 <= longitude <= 180):
        raise HTTPException(status_code=400, detail="Invalid coordinates")

    radius = max(100, min(50000, radius))
    valid_types = {"clinic", "hospital", "pharmacy", "emergency"}
    if type not in valid_types:
        raise HTTPException(
            status_code=400,
            detail="Invalid facility type. Must be one of: clinic, hospital, pharmacy, emergency"
        )

    # Check cache
    cache_key = f"{round(latitude, 3)}:{round(longitude, 3)}:{radius}:{type}"
    cached = _PLACES_CACHE.get(cache_key)
    now = time.time()
    if cached and (now - cached["timestamp"]) < CACHE_TTL_SECONDS:
        return cached["data"]

    type_tags = {
        "clinic": '["amenity"="clinic"]',
        "hospital": '["amenity"="hospital"]',
        "pharmacy": '["amenity"="pharmacy"]',
        "emergency": '["emergency"="yes"]'
    }

    overpass_query = f"""
    [out:json][timeout:25];
    (
      node{type_tags[type]}(around:{radius},{latitude},{longitude});
      way{type_tags[type]}(around:{radius},{latitude},{longitude});
      relation{type_tags[type]}(around:{radius},{latitude},{longitude});
    );
    out center;
    """

    user_email = current_user["email"] if current_user else "guest"

    try:
        async with httpx.AsyncClient(timeout=25.0) as client:
            response = await client.post(
                "https://overpass-api.de/api/interpreter",
                data={"data": overpass_query},
                headers={"User-Agent": "MediGuide-AI/1.0"}
            )
            response.raise_for_status()
            data = response.json()
    except httpx.TimeoutException:
        raise HTTPException(status_code=504, detail="Request to Overpass API timed out")
    except httpx.RequestError as e:
        await log_audit("PLACES_ERROR", user_email, str(e))
        raise HTTPException(status_code=502, detail="Could not reach places service")
    except Exception as e:
        await log_audit("PLACES_ERROR", user_email, str(e))
        raise HTTPException(status_code=500, detail="Places service error")

    places = []
    for element in data.get("elements", []):
        if element.get("type") == "node":
            lat, lon = element.get("lat"), element.get("lon")
        elif "center" in element:
            lat, lon = element["center"].get("lat"), element["center"].get("lon")
        else:
            continue

        if lat is None or lon is None:
            continue

        tags = element.get("tags", {})
        name = tags.get("name", f"Unnamed {type.capitalize()}")
        address_parts = [tags[k] for k in ["addr:housenumber", "addr:street", "addr:city", "addr:postcode", "addr:suburb"] if k in tags]
        address = ", ".join(address_parts) if address_parts else "Address not available"

        R = 6371000  # Earth radius in meters
        lat1, lon1 = radians(latitude), radians(longitude)
        lat2, lon2 = radians(lat), radians(lon)
        dlat = lat2 - lat1
        dlon = lon2 - lon1
        a = sin(dlat / 2) ** 2 + cos(lat1) * cos(lat2) * sin(dlon / 2) ** 2
        distance = int(R * 2 * atan2(sqrt(a), sqrt(1 - a)))

        places.append({
            "name": name,
            "type": type,
            "address": address,
            "distance": distance,
            "latitude": lat,
            "longitude": lon,
            "directions_url": f"https://www.google.com/maps?q={lat},{lon}"
        })

    places.sort(key=lambda p: p["distance"])
    await log_audit("PLACES_SEARCH", user_email, f"type={type}, radius={radius}, results={len(places)}")

    result = {"places": places, "total": len(places)}
    _PLACES_CACHE[cache_key] = {"data": result, "timestamp": now}

    return result
