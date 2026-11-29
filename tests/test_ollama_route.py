"""Contract tests for the Python Ollama vision proxy."""

import base64
import os
import pytest
from fastapi import HTTPException
import httpx
from starlette.applications import Starlette
from starlette.requests import Request
from starlette.responses import PlainTextResponse
from starlette.routing import Route

os.environ.setdefault("SECRET_KEY", "test-secret-key-for-testing-at-least-32-chars-long!")
from backend.api.routes import ollama
from backend.main import RequestSizeLimitMiddleware, app as fastapi_app


class FakeResponse:
    status_code = 200

    def json(self):
        return {"response": "Label text", "message": {"content": "Label text"}}

    def raise_for_status(self):
        return None


class FakeAsyncClient:
    last_request = None

    def __init__(self, timeout):
        self.timeout = timeout

    async def __aenter__(self):
        return self

    async def __aexit__(self, *_args):
        return None

    async def post(self, url, *, json, headers):
        self.last_request = {"url": url, "json": json, "headers": headers, "timeout": self.timeout}
        FakeAsyncClient.last_request = self.last_request
        return FakeResponse()


@pytest.mark.asyncio
async def test_image_proxy_uses_qwen_chat_endpoint_configured_model_and_prompt(monkeypatch):
    monkeypatch.setattr(ollama.httpx, "AsyncClient", FakeAsyncClient)
    encoded = base64.b64encode(b"image").decode()

    result = await ollama.analyze_image(ollama.ImageAnalyzeRequest(
        image=f"data:image/jpeg;base64,{encoded}", prompt="Read the prescription"
    ))

    request = FakeAsyncClient.last_request
    assert request["url"].endswith("/api/chat")
    assert request["json"]["model"] == "qwen3-vl:4b"
    assert request["json"]["messages"][0]["content"] == "Read the prescription"
    assert request["json"]["messages"][0]["images"] == [encoded]
    assert request["json"]["options"]["num_predict"] == 1024
    assert result == {"text": "Label text", "model": "qwen3-vl:4b"}
    assert request["timeout"] == 120.0


@pytest.mark.asyncio
async def test_image_proxy_reserves_larger_budget_for_structured_prescription(monkeypatch):
    monkeypatch.setattr(ollama.httpx, "AsyncClient", FakeAsyncClient)
    encoded = base64.b64encode(b"image").decode()

    await ollama.analyze_image(ollama.ImageAnalyzeRequest(
        image=f"data:image/jpeg;base64,{encoded}",
        prompt='Return JSON: {"documentType":"prescription","medicines":[]}',
    ))

    assert FakeAsyncClient.last_request["json"]["options"]["num_predict"] == 4096


@pytest.mark.asyncio
async def test_image_proxy_falls_back_when_configured_vision_model_is_missing(monkeypatch):
    calls = []

    async def post(_self, url, *, json, headers):
        calls.append({"url": url, "json": json, "headers": headers})
        return type("Response", (), {
            "status_code": 404 if json["model"] == "qwen3-vl:4b" else 200,
            "json": lambda _self: {"response": "Fallback OCR text"},
            "raise_for_status": lambda _self: None,
        })()

    monkeypatch.setattr(ollama.httpx, "AsyncClient", FakeAsyncClient)
    monkeypatch.setattr(FakeAsyncClient, "post", post)
    encoded = base64.b64encode(b"image").decode()
    result = await ollama.analyze_image(ollama.ImageAnalyzeRequest(
        image=f"data:image/jpeg;base64,{encoded}", prompt="Transcribe medicine lines"
    ))
    assert [call["json"]["model"] for call in calls] == ["qwen3-vl:4b", "llava:latest"]
    assert [call["json"].get("messages", [{"content": call["json"].get("prompt")}])[0]["content"] for call in calls] == ["Transcribe medicine lines"] * 2
    assert result == {"text": "Fallback OCR text", "model": "llava:latest"}


@pytest.mark.asyncio
async def test_image_proxy_rejects_untrusted_data_uri_and_over_limit_payload(monkeypatch):
    monkeypatch.setattr(ollama.httpx, "AsyncClient", FakeAsyncClient)
    with pytest.raises(HTTPException) as invalid:
        await ollama.analyze_image(ollama.ImageAnalyzeRequest(image="data:text/html;base64,PGh0bWw+"))
    assert invalid.value.status_code == 400

    too_large = base64.b64encode(b"x" * (ollama.MAX_IMAGE_BYTES + 1)).decode()
    with pytest.raises(HTTPException) as oversized:
        await ollama.analyze_image(ollama.ImageAnalyzeRequest(image=f"data:image/png;base64,{too_large}"))
    assert oversized.value.status_code == 413


def test_text_chat_is_pinned_to_llama32_latest():
    assert ollama.OLLAMA_MODEL == "llama3.2:latest"


def test_frontend_ollama_paths_are_registered_for_the_nginx_proxy():
    paths = fastapi_app.openapi()["paths"]
    assert "/api/health" in paths
    assert "/api/ai/status" in paths
    assert "/api/ai/generate" in paths
    assert "/api/ai/analyze-image" in paths
    assert "/api/medicine/analyze" in paths
    assert "/api/medicine/ocr" in paths


@pytest.mark.asyncio
async def test_chat_uses_frontend_text_and_assistant_history(monkeypatch):
    calls = []

    async def fake_chat(messages, model):
        calls.append((messages, model))
        return "Reply"

    monkeypatch.setattr(ollama, "_call_ollama_chat", fake_chat)
    result = await ollama.generate_ai(ollama.AiGenerateRequest(
        system="Be helpful",
        parts=[{"text": "What is this medicine?"}],
        history=[{"role": "model", "text": "Earlier answer"}],
    ))

    messages, model = calls[0]
    assert messages[-1]["content"] == "What is this medicine?"
    assert messages[-2] == {"role": "assistant", "content": "Earlier answer"}
    assert model == "llama3.2:latest"
    assert result["text"] == "Reply"


@pytest.mark.asyncio
async def test_chat_passes_validated_image_parts_to_ollama_chat(monkeypatch):
    calls = []

    async def fake_chat(messages, model):
        calls.append((messages, model))
        return "Image reply"

    monkeypatch.setattr(ollama, "_call_ollama_chat", fake_chat)
    encoded = base64.b64encode(b"image").decode()
    await ollama.generate_ai(ollama.AiGenerateRequest(
        system="Analyze images",
        parts=[{"text": "Read this label"}, {"inline_data": {"mime_type": "image/jpeg", "data": encoded}}],
    ))

    user_message = calls[0][0][-1]
    assert user_message["content"] == "Read this label"
    assert user_message["images"] == [encoded]


@pytest.mark.asyncio
async def test_body_limit_covers_chunked_requests_and_allows_scanner_payloads():
    async def echo_body_size(request: Request):
        return PlainTextResponse(str(len(await request.body())))

    inner = Starlette(routes=[
        Route("/api/profile", echo_body_size, methods=["POST"]),
        Route("/ai/analyze-image", echo_body_size, methods=["POST"]),
    ])
    app = RequestSizeLimitMiddleware(inner, max_json_size=4, max_upload_size=100)
    async with httpx.AsyncClient(transport=httpx.ASGITransport(app=app), base_url="http://test") as client:
        async def chunked_body():
            yield b"123"
            yield b"45"

        oversized = await client.post("/api/profile", content=chunked_body())
        assert oversized.status_code == 413

        image_payload = await client.post("/ai/analyze-image", content=chunked_body())
        assert image_payload.status_code == 200
        assert image_payload.text == "5"
