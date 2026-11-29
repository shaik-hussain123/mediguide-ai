"""Ollama API route — image analysis proxy for scanner & prescription pages."""

import base64
import logging
import os
import re
from datetime import datetime, timezone
from typing import Optional
from fastapi import APIRouter, HTTPException
from pydantic import BaseModel

try:
    from ...api.deps import log_audit
except (ImportError, ValueError):
    try:
        from api.deps import log_audit
    except (ImportError, ValueError):
        async def log_audit(action, user, resource=None):
            pass

try:
    import httpx
    HAS_HTTPX = True
except ImportError:
    HAS_HTTPX = False

router = APIRouter(tags=["AI"])
logger = logging.getLogger(__name__)

# ── Config ────────────────────────────────────────────────────────────────────
OLLAMA_LOCAL_ENDPOINT = os.getenv("OLLAMA_ENDPOINT", "http://localhost:11434")
OLLAMA_MODEL = "llama3.2:latest"
OLLAMA_VISION_MODEL = os.getenv("OLLAMA_VISION_MODEL", "qwen3-vl:4b")
OLLAMA_VISION_FALLBACK_MODEL = os.getenv("OLLAMA_VISION_FALLBACK_MODEL", "llava:latest")
OLLAMA_API_KEY = os.getenv("OLLAMA_API_KEY", "")  # For cloud/proxy use
MAX_IMAGE_BYTES = 5 * 1024 * 1024
IMAGE_DATA_URI_RE = re.compile(r"^data:image/(?:jpeg|png|webp);base64,([A-Za-z0-9+/]+={0,2})$")


# ── Request / Response models ────────────────────────────────────────────────
class AiGenerateRequest(BaseModel):
    system: str
    parts: list
    history: list = []
    lang: str = "en"
    context: Optional[str] = None
    share_profile: bool = False


class ImageAnalyzeRequest(BaseModel):
    image: str                   # base64-encoded image data (data:image/...;base64,...)
    prompt: Optional[str] = None
    prompt: Optional[str] = None  # defaults to a generic description prompt


def _build_user_message(parts: list) -> tuple[str, list[str]]:
    """Validate browser text/image parts and return Ollama's native message payload."""
    if not isinstance(parts, list) or not parts or len(parts) > 3:
        raise HTTPException(status_code=400, detail="Send between one and three message parts.")
    texts = []
    images = []
    for part in parts:
        if not isinstance(part, dict):
            raise HTTPException(status_code=400, detail="Unsupported message part.")
        if isinstance(part.get("text"), str):
            text = part["text"].strip()
            if text:
                texts.append(text[:4000])
            continue
        image = part.get("inline_data")
        if not isinstance(image, dict) or image.get("mime_type") not in {"image/jpeg", "image/png", "image/webp"}:
            raise HTTPException(status_code=400, detail="Unsupported attachment type.")
        encoded = image.get("data")
        if not isinstance(encoded, str) or not re.fullmatch(r"[A-Za-z0-9+/]+={0,2}", encoded):
            raise HTTPException(status_code=400, detail="Image attachment is not valid base64.")
        try:
            decoded = base64.b64decode(encoded, validate=True)
        except (ValueError, base64.binascii.Error):
            raise HTTPException(status_code=400, detail="Image attachment is not valid base64.")
        if not decoded or len(decoded) > MAX_IMAGE_BYTES:
            raise HTTPException(status_code=413, detail="Each image attachment must be between 1 byte and 5 MB.")
        images.append(encoded)
    content = "\n".join(texts)
    if not content and not images:
        raise HTTPException(status_code=400, detail="Message text or an image attachment is required.")
    return content, images


async def _call_ollama_chat(messages: list, model: str) -> str:
    """Call Ollama chat endpoint and return assistant text. Raises on failure."""
    if not HAS_HTTPX:
        raise HTTPException(status_code=503, detail="httpx not installed")

    payload = {
        "model": model,
        "messages": messages,
        "stream": False,
        "options": {"temperature": 0.3, "num_predict": 1024},
    }

    url = f"{OLLAMA_LOCAL_ENDPOINT}/api/chat"
    headers = {}
    if OLLAMA_API_KEY:
        headers["Authorization"] = f"Bearer {OLLAMA_API_KEY}"

    async with httpx.AsyncClient(timeout=60.0) as client:
        resp = await client.post(url, json=payload, headers=headers)
        resp.raise_for_status()
        data = resp.json()

    text = data.get("message", {}).get("content", "")
    if not text:
        raise HTTPException(status_code=502, detail="Empty response from Ollama")
    return text


async def ollama_status() -> dict:
    """Check the configured Ollama endpoint with a short, bounded timeout."""
    if not HAS_HTTPX:
        return {"ready": False, "models": []}
    try:
        async with httpx.AsyncClient(timeout=2.0) as client:
            response = await client.get(f"{OLLAMA_LOCAL_ENDPOINT}/api/tags")
            response.raise_for_status()
            models = [str(model.get("name", "")) for model in response.json().get("models", [])]
            return {"ready": True, "models": models}
    except Exception as exc:
        logger.info("Ollama status unavailable endpoint=%s error=%s", OLLAMA_LOCAL_ENDPOINT, exc)
        return {"ready": False, "models": []}


@router.get("/api/health")
async def frontend_health():
    status = await ollama_status()
    return {"ok": True, "ai": status["ready"], "time": datetime.now(timezone.utc).isoformat()}


@router.get("/api/ai/status")
async def ai_status():
    return {
        **(await ollama_status()),
        "model": OLLAMA_MODEL,
        "visionModel": OLLAMA_VISION_MODEL,
        "endpoint": OLLAMA_LOCAL_ENDPOINT,
    }


@router.post("/api/ai/generate")
async def generate_ai(req: AiGenerateRequest):
    """Generate AI response using Ollama (local or cloud proxy)."""
    content, images = _build_user_message(req.parts)
    user_message = {"role": "user", "content": content or "Analyze the attached image."}
    if images:
        user_message["images"] = images
    messages = [
        {"role": "system", "content": req.system},
        *([{"role": "assistant" if m.get("role") in ("assistant", "model") else "user", "content": m.get("text", "")}
           for m in req.history if isinstance(m, dict) and m.get("role") in ("user", "assistant", "model")]),
        user_message,
    ]

    try:
        text = await _call_ollama_chat(messages, OLLAMA_MODEL)
    except HTTPException:
        raise
    except httpx.HTTPStatusError as exc:
        if exc.response.status_code == 404:
            raise HTTPException(status_code=404, detail=f"Model '{OLLAMA_MODEL}' not found. Pull it first.")
        if exc.response.status_code == 429:
            raise HTTPException(status_code=429, detail="Rate limited. Please wait a moment.")
        raise HTTPException(status_code=502, detail=f"Ollama error: {exc.response.text[:200]}")
    except httpx.ConnectError:
        raise HTTPException(status_code=503, detail="Ollama service not reachable. Is it running?")
    except Exception as exc:
        raise HTTPException(status_code=500, detail=str(exc))

    return {"text": text}


@router.post("/api/ai/analyze-image")
@router.post("/api/medicine/analyze")
@router.post("/api/medicine/ocr")
async def analyze_image(req: ImageAnalyzeRequest):
    """Analyze a validated image with Ollama's native /api/generate vision API."""
    if not HAS_HTTPX:
        raise HTTPException(status_code=503, detail="Image analysis dependency is unavailable.")
    match = IMAGE_DATA_URI_RE.fullmatch(req.image or "")
    if not match:
        raise HTTPException(status_code=400, detail="Image must be a JPG, PNG, or WEBP data URI.")
    encoded = match.group(1)
    try:
        image_bytes = base64.b64decode(encoded, validate=True)
    except (ValueError, base64.binascii.Error):
        raise HTTPException(status_code=400, detail="Image data is not valid base64.")
    if not image_bytes or len(image_bytes) > MAX_IMAGE_BYTES:
        raise HTTPException(status_code=413, detail="Image must be between 1 byte and 5 MB.")

    prompt = (req.prompt or "Describe this image.").strip()[:4000]
    headers = {"Authorization": f"Bearer {OLLAMA_API_KEY}"} if OLLAMA_API_KEY else {}
    url = f"{OLLAMA_LOCAL_ENDPOINT}/api/generate"
    try:
        async with httpx.AsyncClient(timeout=120.0) as client:
            models = list(dict.fromkeys([OLLAMA_VISION_MODEL, OLLAMA_VISION_FALLBACK_MODEL]))
            for model in models:
                qwen_vision = model.lower().startswith("qwen3-vl")
                request_url = f"{OLLAMA_LOCAL_ENDPOINT}/api/chat" if qwen_vision else url
                payload = {
                    "model": model,
                    "messages": [{"role": "user", "content": prompt, "images": [encoded]}],
                    "stream": False,
                    "options": {
                        "temperature": 0.1,
                        "num_predict": 4096 if re.search(r"documentType|medicines\s*\[", prompt, re.I) else 1024,
                    },
                } if qwen_vision else {
                    "model": model,
                    "prompt": prompt,
                    "images": [encoded],
                    "stream": False,
                    "options": {"temperature": 0.1, "num_predict": 512},
                }
                response = await client.post(request_url, json=payload, headers=headers)
                logger.info("Ollama vision response endpoint=%s model=%s status=%s", request_url, model, response.status_code)
                if response.status_code == 404:
                    logger.warning("Configured vision model is not installed: %s", model)
                    continue
                if response.status_code == 429:
                    raise HTTPException(status_code=429, detail="Ollama is busy. Wait briefly and try again.")
                response.raise_for_status()
                result = response.json()
                text = result.get("message", {}).get("content", "") if qwen_vision else result.get("response", "")
                if not text:
                    logger.warning("Ollama vision returned no final text endpoint=%s model=%s", request_url, model)
                    continue
                return {"text": text, "model": model}
            raise HTTPException(status_code=503, detail=f"No configured vision model is installed. Run `ollama pull {OLLAMA_VISION_MODEL}`.")
    except HTTPException:
        raise
    except httpx.TimeoutException as exc:
        logger.warning("Ollama vision timeout endpoint=%s model=%s error=%s", url, OLLAMA_VISION_MODEL, exc)
        raise HTTPException(status_code=504, detail="Image analysis timed out. Try a smaller or clearer image.")
    except httpx.ConnectError as exc:
        logger.warning("Ollama vision unavailable endpoint=%s model=%s error=%s", url, OLLAMA_VISION_MODEL, exc)
        raise HTTPException(status_code=503, detail="Ollama is not reachable. Start Ollama and try again.")
    except httpx.HTTPStatusError as exc:
        logger.error("Ollama vision HTTP error endpoint=%s model=%s status=%s", url, OLLAMA_VISION_MODEL, exc.response.status_code)
        raise HTTPException(status_code=502, detail=f"Ollama image analysis failed with HTTP {exc.response.status_code}.")
    except Exception as exc:
        logger.exception("Unexpected Ollama vision error endpoint=%s model=%s", url, OLLAMA_VISION_MODEL)
        raise HTTPException(status_code=502, detail="Ollama image analysis failed unexpectedly.") from exc
