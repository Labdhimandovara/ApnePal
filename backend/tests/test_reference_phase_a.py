"""Phase A tests for reference URL validation/streaming and 10-keyframe Gemini upgrade."""

from __future__ import annotations

import asyncio
import base64
import socket
from types import SimpleNamespace
from unittest.mock import MagicMock

import httpx
import pytest

from app.api.v1 import director_routes
from app.core.config import settings
from app.main import app
from app.schemas.director import ReferenceUnderstandResponse
from app.services import gemini_provider, reference_url_service


@pytest.fixture(autouse=True)
def _reset_rate_limit():
    director_routes._REQUEST_LOG.clear()
    yield
    director_routes._REQUEST_LOG.clear()

MP4_SAMPLE = b"\x00\x00\x00\x18ftypmp42\x00\x00\x00\x00mp42isom" + b"\x00" * 64
MOV_SAMPLE = b"\x00\x00\x00\x14ftypqt  \x00\x00\x00\x00qt  " + b"\x00" * 64
WEBM_SAMPLE = b"\x1a\x45\xdf\xa3\x9f\x42\x86\x81\x01" + b"\x00" * 64


def _public_addrinfo(*_args, **_kwargs):
    return [(socket.AF_INET, socket.SOCK_STREAM, 6, "", ("93.184.216.34", 443))]


def _post(path: str, json_body: dict) -> httpx.Response:
    async def _req() -> httpx.Response:
        transport = httpx.ASGITransport(app=app)
        async with httpx.AsyncClient(transport=transport, base_url="http://test") as client:
            return await client.post(path, json=json_body)

    return asyncio.run(_req())


def _get(path: str, params: dict | None = None) -> httpx.Response:
    async def _req() -> httpx.Response:
        transport = httpx.ASGITransport(app=app)
        async with httpx.AsyncClient(transport=transport, base_url="http://test") as client:
            return await client.get(path, params=params)

    return asyncio.run(_req())


def test_valid_public_video_urls_validate_and_stream(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setattr(socket, "getaddrinfo", _public_addrinfo)

    def _handler(request: httpx.Request) -> httpx.Response:
        if request.url.path.endswith(".webm"):
            return httpx.Response(200, headers={"content-type": "video/webm", "content-length": str(len(WEBM_SAMPLE))}, content=WEBM_SAMPLE)
        if request.url.path.endswith(".mov"):
            return httpx.Response(200, headers={"content-type": "video/quicktime", "content-length": str(len(MOV_SAMPLE))}, content=MOV_SAMPLE)
        return httpx.Response(200, headers={"content-type": "video/mp4", "content-length": str(len(MP4_SAMPLE))}, content=MP4_SAMPLE)

    mock_transport = httpx.MockTransport(_handler)
    orig_open = reference_url_service.open_validated_video_stream

    async def _wrapped_open(raw_url: str, transport=None):
        return await orig_open(raw_url, transport=mock_transport)

    monkeypatch.setattr(reference_url_service, "open_validated_video_stream", _wrapped_open)
    monkeypatch.setattr("app.api.v1.reference_routes.open_validated_video_stream", _wrapped_open)

    for url, expected_fmt in [
        ("https://cdn.example.com/clip.mp4", "mp4"),
        ("https://cdn.example.com/clip.mov", "mov"),
        ("https://cdn.example.com/clip.webm", "webm"),
    ]:
        res = _post("/api/v1/reference/validate-url", {"url": url})
        assert res.status_code == 200
        body = res.json()
        assert body["accessible"] is True
        assert body["video_format"] == expected_fmt

    stream_res = _get("/api/v1/reference/fetch-url", params={"url": "https://cdn.example.com/clip.mp4"})
    assert stream_res.status_code == 200
    assert stream_res.headers["content-type"] == "video/mp4"
    assert stream_res.content == MP4_SAMPLE


@pytest.mark.parametrize("status_code", [401, 403, 404])
def test_403_404_and_login_gated_urls(monkeypatch: pytest.MonkeyPatch, status_code: int) -> None:
    monkeypatch.setattr(socket, "getaddrinfo", _public_addrinfo)
    mock_transport = httpx.MockTransport(lambda _req: httpx.Response(status_code, content=b"denied"))
    orig_open = reference_url_service.open_validated_video_stream

    async def _wrapped_open(raw_url: str, transport=None):
        return await orig_open(raw_url, transport=mock_transport)

    monkeypatch.setattr(reference_url_service, "open_validated_video_stream", _wrapped_open)
    monkeypatch.setattr("app.api.v1.reference_routes.open_validated_video_stream", _wrapped_open)

    res = _post("/api/v1/reference/validate-url", {"url": "https://cdn.example.com/private.mp4"})
    assert res.status_code == 200
    body = res.json()
    assert body["accessible"] is False
    assert "upload the reference video" in body["message"].lower()

    fetch_res = _get("/api/v1/reference/fetch-url", params={"url": "https://cdn.example.com/private.mp4"})
    assert fetch_res.status_code == 422


@pytest.mark.parametrize(
    "social_url",
    [
        "https://www.instagram.com/reel/C123456/",
        "https://www.youtube.com/watch?v=dQw4w9WgXcQ",
        "https://youtu.be/dQw4w9WgXcQ",
        "https://www.tiktok.com/@user/video/1234567890",
    ],
)
def test_social_media_urls_rejected_clearly(social_url: str) -> None:
    res = _post("/api/v1/reference/validate-url", {"url": social_url})
    assert res.status_code == 200
    body = res.json()
    assert body["accessible"] is False
    assert body["reason"] == "platform_restricted"
    assert "upload the reference video" in body["message"].lower()


def test_oversized_file_header_and_stream_limit(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setattr(socket, "getaddrinfo", _public_addrinfo)
    monkeypatch.setattr(settings, "max_reference_url_bytes", 100)

    # 1) Rejected by Content-Length
    t_header = httpx.MockTransport(
        lambda _req: httpx.Response(200, headers={"content-type": "video/mp4", "content-length": "500"}, content=MP4_SAMPLE)
    )
    res_header = asyncio.run(reference_url_service.inspect_public_video_url("https://cdn.example.com/big.mp4", transport=t_header))
    assert res_header.accessible is False
    assert res_header.reason == "file_too_large"

    # 2) Rejected during chunked streaming when Content-Length is omitted
    oversized_payload = MP4_SAMPLE + b"\x00" * 200
    t_stream = httpx.MockTransport(
        lambda _req: httpx.Response(200, headers={"content-type": "video/mp4"}, content=oversized_payload)
    )
    res_stream = asyncio.run(reference_url_service.inspect_public_video_url("https://cdn.example.com/big2.mp4", transport=t_stream))
    assert res_stream.accessible is False
    assert res_stream.reason == "file_too_large"


def test_misleading_content_type_and_magic_bytes(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setattr(socket, "getaddrinfo", _public_addrinfo)

    # HTML page returned for .mp4 URL
    t_html = httpx.MockTransport(
        lambda _req: httpx.Response(200, headers={"content-type": "text/html"}, content=b"<html>Login</html>")
    )
    res_html = asyncio.run(reference_url_service.inspect_public_video_url("https://cdn.example.com/video.mp4", transport=t_html))
    assert res_html.accessible is False
    assert res_html.reason == "unsupported_content_type"

    # Server lies with Content-Type: video/mp4, but bytes are HTML
    t_fake = httpx.MockTransport(
        lambda _req: httpx.Response(200, headers={"content-type": "video/mp4"}, content=b"<html>Not a video</html>")
    )
    res_fake = asyncio.run(reference_url_service.inspect_public_video_url("https://cdn.example.com/fake.mp4", transport=t_fake))
    assert res_fake.accessible is False
    assert res_fake.reason == "invalid_video_signature"


@pytest.mark.parametrize(
    "blocked_url",
    [
        "http://localhost:8000/video.mp4",
        "http://127.0.0.1/video.mp4",
        "http://10.0.0.5/video.mp4",
        "http://172.16.0.1/video.mp4",
        "http://192.168.1.10/video.mp4",
        "http://169.254.169.254/latest/meta-data",
        "http://[::1]/video.mp4",
        "http://[fe80::1]/video.mp4",
        "http://[::ffff:127.0.0.1]/video.mp4",
    ],
)
def test_private_ipv4_and_ipv6_blocked(blocked_url: str) -> None:
    res = _post("/api/v1/reference/validate-url", {"url": blocked_url})
    assert res.status_code == 200
    body = res.json()
    assert body["accessible"] is False
    assert body["reason"] in {"blocked_host", "blocked_ip"}


def test_dns_resolving_to_private_ip_blocked(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setattr(
        socket,
        "getaddrinfo",
        lambda *_args, **_kwargs: [(socket.AF_INET, socket.SOCK_STREAM, 6, "", ("10.20.30.40", 443))],
    )
    res = _post("/api/v1/reference/validate-url", {"url": "https://rebind.example.com/clip.mp4"})
    assert res.status_code == 200
    body = res.json()
    assert body["accessible"] is False
    assert body["reason"] == "blocked_ip"


def test_redirect_to_blocked_destination_rejected(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setattr(socket, "getaddrinfo", _public_addrinfo)

    def _redirect_handler(request: httpx.Request) -> httpx.Response:
        if request.url.host == "cdn.example.com":
            return httpx.Response(302, headers={"location": "http://127.0.0.1/secret.mp4"})
        return httpx.Response(200, headers={"content-type": "video/mp4"}, content=MP4_SAMPLE)

    t_redir = httpx.MockTransport(_redirect_handler)
    res = asyncio.run(reference_url_service.inspect_public_video_url("https://cdn.example.com/clip.mp4", transport=t_redir))
    assert res.accessible is False
    assert res.reason == "blocked_ip"


def test_redirect_to_valid_public_destination_succeeds(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setattr(socket, "getaddrinfo", _public_addrinfo)

    def _redirect_handler(request: httpx.Request) -> httpx.Response:
        if request.url.path == "/start.mp4":
            return httpx.Response(302, headers={"location": "https://media.example.com/final.mp4"})
        return httpx.Response(200, headers={"content-type": "video/mp4", "content-length": str(len(MP4_SAMPLE))}, content=MP4_SAMPLE)

    t_redir = httpx.MockTransport(_redirect_handler)
    res = asyncio.run(reference_url_service.inspect_public_video_url("https://cdn.example.com/start.mp4", transport=t_redir))
    assert res.accessible is True
    assert res.normalized_url == "https://media.example.com/final.mp4"
    assert res.video_format == "mp4"


def test_stream_cleanup_closes_upstream(monkeypatch: pytest.MonkeyPatch) -> None:
    closed = {"response": False, "client": False}

    class _DummyResponse:
        async def aclose(self) -> None:
            closed["response"] = True

    class _DummyClient:
        async def aclose(self) -> None:
            closed["client"] = True

    async def _chunks():
        yield MP4_SAMPLE

    target = reference_url_service.ValidatedStreamTarget(
        final_url="https://cdn.example.com/a.mp4",
        content_type="video/mp4",
        content_length=len(MP4_SAMPLE),
        video_format="mp4",
        client=_DummyClient(),  # type: ignore[arg-type]
        response=_DummyResponse(),  # type: ignore[arg-type]
        first_chunk=MP4_SAMPLE,
        chunk_iter=_chunks(),
    )

    async def _consume() -> bytes:
        out = bytearray()
        async for c in reference_url_service.stream_validated_video(target):
            out.extend(c)
        return bytes(out)

    data = asyncio.run(_consume())
    assert data == MP4_SAMPLE + MP4_SAMPLE
    assert closed["response"] is True
    assert closed["client"] is True


def test_gemini_disabled_and_consent_enforcement(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setattr(settings, "enable_multimodal_reference_analysis", False)
    res_disabled = _post(
        "/api/v1/director/analyze-reference",
        {"consent_granted": True, "keyframes_base64": ["aGVsbG8="]},
    )
    assert res_disabled.status_code == 403

    monkeypatch.setattr(settings, "enable_multimodal_reference_analysis", True)
    res_no_consent = _post(
        "/api/v1/director/analyze-reference",
        {"consent_granted": False, "keyframes_base64": ["aGVsbG8="]},
    )
    assert res_no_consent.status_code == 403

    # Direct provider call when Gemini disabled returns used_gemini=False
    monkeypatch.setattr(settings, "enable_gemini", False)
    direct = gemini_provider.analyze_reference_frames_with_gemini(["aGVsbG8="])
    assert direct.used_gemini is False


def test_ten_keyframe_limit_and_chronological_ordering(monkeypatch: pytest.MonkeyPatch) -> None:
    # 11 keyframes must be rejected by Pydantic schema validation (max_length=10)
    res_11 = _post(
        "/api/v1/director/analyze-reference",
        {"consent_granted": True, "keyframes_base64": ["aGVsbG8="] * 11},
    )
    assert res_11.status_code == 422

    # Verify chronological sorting of 10 keyframes before Gemini call
    captured_contents: list = []

    class _FakeModels:
        def generate_content(self, **_kwargs):
            captured_contents.extend(_kwargs["contents"])
            payload = ReferenceUnderstandResponse(
                used_gemini=True,
                layout_hint="multi-panel",
                editing_pace="fast",
                color_palette=["#FAF6EF", "#111111"],
                visual_treatment="warm-editorial",
                storytelling_structure=["opening", "montage", "finale"],
            )
            return SimpleNamespace(text=payload.model_dump_json())

    monkeypatch.setattr(settings, "enable_gemini", True)
    monkeypatch.setattr(settings, "gemini_api_key", "test-key")
    monkeypatch.setattr(gemini_provider.genai, "Client", MagicMock(return_value=SimpleNamespace(models=_FakeModels())))

    frames = [base64.b64encode(f"frame-{i}".encode()).decode() for i in range(10)]
    unsorted_ts = [9.0, 1.0, 5.0, 0.0, 7.0, 3.0, 8.0, 2.0, 6.0, 4.0]
    result = gemini_provider.analyze_reference_frames_with_gemini(
        keyframes_base64=frames,
        user_prompt="Match style",
        keyframe_timestamps_sec=unsorted_ts,
    )
    assert result.used_gemini is True
    assert result.keyframes_analyzed == 10
    assert "Keyframe timestamps (sec): [0.0, 1.0, 2.0, 3.0, 4.0, 5.0, 6.0, 7.0, 8.0, 9.0]" in captured_contents[0]


def test_connection_level_dns_rebinding_blocked(monkeypatch: pytest.MonkeyPatch) -> None:
    """First DNS lookup returns public IP; second lookup at connect_tcp rebinds to 127.0.0.1."""
    calls = {"count": 0}

    def _rebinding_getaddrinfo(host, port, *_args, **_kwargs):
        calls["count"] += 1
        ip = "93.184.216.34" if calls["count"] == 1 else "127.0.0.1"
        return [(2, 1, 6, "", (ip, port))]

    monkeypatch.setattr(reference_url_service.socket, "getaddrinfo", _rebinding_getaddrinfo)

    async def _run():
        return await reference_url_service.open_validated_video_stream("https://rebind.example.com/video.mp4")

    with pytest.raises(reference_url_service.UrlValidationError) as exc_info:
        asyncio.run(_run())

    assert exc_info.value.status_code == 422
    assert exc_info.value.reason == "blocked_ip"
    assert calls["count"] >= 2


def test_small_initial_chunks_magic_bytes_and_streaming(monkeypatch: pytest.MonkeyPatch) -> None:
    """Header split across tiny (<12 byte) HTTP chunks still passes validation and streams intact."""
    monkeypatch.setattr(
        reference_url_service,
        "_resolve_and_validate_host",
        lambda *_args: ["93.184.216.34"],
    )

    class _ChunkedStream(httpx.AsyncByteStream):
        async def __aiter__(self):
            yield b"\x00\x00\x00\x18"
            yield b"ftyp"
            yield b"isom"
            yield b"\x00\x00\x02\x00"
            yield b"isomiso2"

    def _handler(_request: httpx.Request) -> httpx.Response:
        return httpx.Response(
            200,
            headers={"content-type": "video/mp4"},
            stream=_ChunkedStream(),
        )

    transport = httpx.MockTransport(_handler)

    async def _run():
        target = await reference_url_service.open_validated_video_stream(
            "https://cdn.example.com/chunked.mp4",
            transport=transport,
        )
        chunks = [c async for c in reference_url_service.stream_validated_video(target)]
        return target.video_format, b"".join(chunks)

    fmt, body = asyncio.run(_run())
    assert fmt == "mp4"
    assert body == b"\x00\x00\x00\x18ftypisom\x00\x00\x02\x00isomiso2"


def test_ipv6_tunneling_and_cgnat_blocked() -> None:
    import ipaddress

    # 6to4 embedding 127.0.0.1 -> 2002:7f00:0001::1
    assert reference_url_service._is_blocked_ip(ipaddress.ip_address("2002:7f00:0001::1")) is True
    # Teredo with private server/client -> 2001:0000:0a00:0001::1
    assert reference_url_service._is_blocked_ip(ipaddress.ip_address("2001:0000:0a00:0001::1")) is True
    # CGNAT 100.64.0.1
    assert reference_url_service._is_blocked_ip(ipaddress.ip_address("100.64.0.1")) is True


def test_gemini_analyze_reference_without_user_prompt(monkeypatch: pytest.MonkeyPatch) -> None:
    """Omitting user_prompt remains valid and does not require a text prompt."""
    monkeypatch.setattr(settings, "enable_multimodal_reference_analysis", True)
    monkeypatch.setattr(settings, "enable_gemini", False)
    res = _post(
        "/api/v1/director/analyze-reference",
        {"consent_granted": True, "keyframes_base64": ["aGVsbG8="]},
    )
    assert res.status_code == 200
    assert res.json()["used_gemini"] is False
