"""SSRF-safe public reference video URL validation and zero-retention chunked streaming."""

from __future__ import annotations

from dataclasses import dataclass
import ipaddress
import socket
from typing import AsyncIterator
from urllib.parse import urljoin, urlparse

import httpcore
from httpcore._backends.anyio import AnyIOBackend
import httpx
from pydantic import BaseModel, Field

from app.core.config import settings

SUPPORTED_VIDEO_CONTENT_TYPES = {
    "video/mp4",
    "video/quicktime",
    "video/webm",
}
AMBIGUOUS_BINARY_CONTENT_TYPES = {
    "application/octet-stream",
    "binary/octet-stream",
}
BLOCKED_SOCIAL_HOSTS = (
    "instagram.com",
    "instagr.am",
    "youtube.com",
    "youtu.be",
    "pinterest.com",
    "pin.it",
    "tiktok.com",
    "facebook.com",
    "fb.watch",
    "vimeo.com",
    "twitter.com",
    "x.com",
)
UPLOAD_INSTEAD_SUFFIX = "Please upload the reference video file instead (MP4, MOV, or WebM)."


class UrlValidationRequest(BaseModel):
    """Request body for POST /api/v1/reference/validate-url."""

    url: str = Field(..., min_length=8, max_length=2048)


class UrlValidationResponse(BaseModel):
    """Structured URL accessibility result for the frontend."""

    accessible: bool
    normalized_url: str = ""
    content_type: str = ""
    content_length: int | None = None
    video_format: str | None = None
    reason: str = ""
    message: str = ""


class UrlValidationError(Exception):
    """Controlled error surfaced with an HTTP status code and user-friendly message."""

    def __init__(self, status_code: int, reason: str, message: str) -> None:
        super().__init__(message)
        self.status_code = status_code
        self.reason = reason
        self.message = message


@dataclass
class ValidatedStreamTarget:
    """Resolved upstream stream handle ready for chunked proxying."""

    final_url: str
    content_type: str
    content_length: int | None
    video_format: str
    client: httpx.AsyncClient
    response: httpx.Response
    first_chunk: bytes
    chunk_iter: AsyncIterator[bytes]


_CGNAT_NETWORK = ipaddress.IPv4Network("100.64.0.0/10")


def _is_blocked_ip(ip_obj: ipaddress.IPv4Address | ipaddress.IPv6Address) -> bool:
    if isinstance(ip_obj, ipaddress.IPv6Address):
        if ip_obj.ipv4_mapped is not None and _is_blocked_ip(ip_obj.ipv4_mapped):
            return True
        if ip_obj.sixtofour is not None and _is_blocked_ip(ip_obj.sixtofour):
            return True
        if ip_obj.teredo is not None:
            client_ip, server_ip = ip_obj.teredo
            if _is_blocked_ip(client_ip) or _is_blocked_ip(server_ip):
                return True
    elif ip_obj in _CGNAT_NETWORK:
        return True

    return bool(
        ip_obj.is_private
        or ip_obj.is_loopback
        or ip_obj.is_link_local
        or ip_obj.is_multicast
        or ip_obj.is_reserved
        or ip_obj.is_unspecified
        or not ip_obj.is_global
    )


def _is_blocked_social_host(hostname: str) -> bool:
    host = hostname.lower().rstrip(".")
    return any(host == d or host.endswith(f".{d}") for d in BLOCKED_SOCIAL_HOSTS)


def _validate_url_syntax(raw_url: str) -> tuple[str, str, int]:
    cleaned = raw_url.strip()
    parsed = urlparse(cleaned)
    scheme = (parsed.scheme or "").lower()
    if scheme not in {"http", "https"}:
        raise UrlValidationError(
            400,
            "invalid_scheme",
            f"Only public HTTP and HTTPS video URLs are supported. {UPLOAD_INSTEAD_SUFFIX}",
        )
    if not parsed.hostname:
        raise UrlValidationError(
            400,
            "missing_host",
            f"Invalid video URL. {UPLOAD_INSTEAD_SUFFIX}",
        )
    if parsed.username or parsed.password:
        raise UrlValidationError(
            422,
            "authenticated_url",
            f"Password-protected URLs are not supported. {UPLOAD_INSTEAD_SUFFIX}",
        )
    hostname = parsed.hostname.lower().rstrip(".")
    if hostname in {"localhost"} or hostname.endswith(".localhost") or hostname.endswith(".local") or hostname.endswith(".internal"):
        raise UrlValidationError(
            422,
            "blocked_host",
            f"Private or local network URLs are not allowed. {UPLOAD_INSTEAD_SUFFIX}",
        )
    if _is_blocked_social_host(hostname):
        raise UrlValidationError(
            422,
            "platform_restricted",
            f"Social media and video-platform links cannot be accessed directly due to platform protections. {UPLOAD_INSTEAD_SUFFIX}",
        )
    port = parsed.port or (443 if scheme == "https" else 80)
    return cleaned, hostname, port


def _resolve_and_validate_host(hostname: str, port: int) -> list[str]:
    try:
        ip_literal = ipaddress.ip_address(hostname)
    except ValueError:
        ip_literal = None

    if ip_literal is not None:
        if _is_blocked_ip(ip_literal):
            raise UrlValidationError(
                422,
                "blocked_ip",
                f"Private, loopback, or reserved IP addresses are not allowed. {UPLOAD_INSTEAD_SUFFIX}",
            )
        return [str(ip_literal)]

    try:
        addr_infos = socket.getaddrinfo(hostname, port, type=socket.SOCK_STREAM)
    except OSError as exc:
        raise UrlValidationError(
            422,
            "dns_resolution_failed",
            f"Could not resolve the video URL host. {UPLOAD_INSTEAD_SUFFIX}",
        ) from exc

    if not addr_infos:
        raise UrlValidationError(
            422,
            "dns_resolution_failed",
            f"Could not resolve the video URL host. {UPLOAD_INSTEAD_SUFFIX}",
        )

    validated_ips: list[str] = []
    for info in addr_infos:
        sockaddr = info[4]
        raw_ip = sockaddr[0].split("%", 1)[0]
        ip_obj = ipaddress.ip_address(raw_ip)
        if _is_blocked_ip(ip_obj):
            raise UrlValidationError(
                422,
                "blocked_ip",
                f"URL resolves to a private, loopback, or reserved network address. {UPLOAD_INSTEAD_SUFFIX}",
            )
        ip_str = str(ip_obj)
        if ip_str not in validated_ips:
            validated_ips.append(ip_str)
    return validated_ips


class _SafeAsyncNetworkBackend(AnyIOBackend):
    """Enforce DNS/IP validation at TCP connect time and pin connection to validated IP."""

    async def connect_tcp(
        self,
        host: str,
        port: int,
        timeout: float | None = None,
        local_address: str | None = None,
        socket_options=None,
    ) -> httpcore.AsyncNetworkStream:
        validated_ips = _resolve_and_validate_host(host, port)
        last_exc: Exception | None = None
        for ip_str in validated_ips:
            try:
                return await super().connect_tcp(
                    ip_str,
                    port,
                    timeout=timeout,
                    local_address=local_address,
                    socket_options=socket_options,
                )
            except Exception as exc:
                last_exc = exc
        if last_exc is not None:
            raise last_exc
        raise UrlValidationError(
            422,
            "dns_resolution_failed",
            f"Could not resolve the video URL host. {UPLOAD_INSTEAD_SUFFIX}",
        )


class _SSRFProtectedTransport(httpx.AsyncHTTPTransport):
    """Async HTTP transport pinned to validated public IPs with env proxies disabled."""

    def __init__(self) -> None:
        super().__init__(verify=True, trust_env=False)
        ssl_context = httpx.create_ssl_context(verify=True, trust_env=False)
        self._pool = httpcore.AsyncConnectionPool(
            ssl_context=ssl_context,
            max_connections=20,
            max_keepalive_connections=5,
            keepalive_expiry=5.0,
            network_backend=_SafeAsyncNetworkBackend(),
        )


def detect_video_format_from_bytes(chunk: bytes, content_type: str) -> str | None:
    """Verify actual container magic bytes (MP4, QuickTime MOV, or WebM)."""
    ct = content_type.split(";", 1)[0].strip().lower()
    if len(chunk) >= 4 and chunk[:4] == b"\x1a\x45\xdf\xa3":
        return "webm"
    if len(chunk) >= 8 and chunk[4:8] == b"ftyp":
        brand = chunk[8:12].lower() if len(chunk) >= 12 else b""
        if brand == b"qt  " or ct == "video/quicktime":
            return "mov"
        return "mp4"
    if len(chunk) >= 8 and chunk[4:8] in {b"moov", b"mdat", b"wide", b"free"}:
        return "mov" if ct == "video/quicktime" else "mp4"
    return None


def _parse_content_length(headers: httpx.Headers) -> int | None:
    raw = headers.get("content-length")
    if not raw:
        return None
    try:
        val = int(raw.strip())
        return val if val >= 0 else None
    except ValueError:
        return None


def _check_response_headers(response: httpx.Response) -> tuple[str, int | None]:
    if response.status_code in {401, 403}:
        raise UrlValidationError(
            422,
            "access_restricted",
            f"This video URL is login-gated or access-restricted (HTTP {response.status_code}). {UPLOAD_INSTEAD_SUFFIX}",
        )
    if response.status_code == 404:
        raise UrlValidationError(
            422,
            "not_found",
            f"No video was found at that URL (HTTP 404). {UPLOAD_INSTEAD_SUFFIX}",
        )
    if response.status_code >= 400:
        raise UrlValidationError(
            422,
            "upstream_error",
            f"The video URL returned HTTP {response.status_code}. {UPLOAD_INSTEAD_SUFFIX}",
        )

    content_length = _parse_content_length(response.headers)
    if content_length is not None and content_length > settings.max_reference_url_bytes:
        max_mb = settings.max_reference_url_bytes // (1024 * 1024)
        raise UrlValidationError(
            413,
            "file_too_large",
            f"Reference video exceeds the {max_mb} MB limit. {UPLOAD_INSTEAD_SUFFIX}",
        )

    ct = (response.headers.get("content-type") or "").split(";", 1)[0].strip().lower()
    if ct and ct not in SUPPORTED_VIDEO_CONTENT_TYPES and ct not in AMBIGUOUS_BINARY_CONTENT_TYPES:
        raise UrlValidationError(
            422,
            "unsupported_content_type",
            f"URL did not return a direct MP4, MOV, or WebM video (got '{ct}'). {UPLOAD_INSTEAD_SUFFIX}",
        )
    return ct, content_length


async def open_validated_video_stream(
    raw_url: str,
    transport: httpx.AsyncBaseTransport | None = None,
) -> ValidatedStreamTarget:
    """
    Safely resolve redirects, validate every hop against SSRF/DNS rebinding,
    check headers and magic bytes, and return an open chunked stream.
    Caller must close `target.response` and `target.client`.
    """
    current_url, hostname, port = _validate_url_syntax(raw_url)
    _resolve_and_validate_host(hostname, port)

    effective_transport = transport if transport is not None else _SSRFProtectedTransport()
    client = httpx.AsyncClient(
        timeout=httpx.Timeout(settings.url_fetch_timeout_sec),
        follow_redirects=False,
        trust_env=False,
        transport=effective_transport,
    )

    try:
        response: httpx.Response | None = None
        for _hop in range(settings.max_url_redirects + 1):
            req = client.build_request(
                "GET",
                current_url,
                headers={"User-Agent": "igedits-ai-reference-checker/1.0"},
            )
            response = await client.send(req, stream=True)

            if response.status_code in {301, 302, 303, 307, 308}:
                location = response.headers.get("location")
                await response.aclose()
                if not location:
                    raise UrlValidationError(
                        422,
                        "invalid_redirect",
                        f"Video URL returned an empty redirect. {UPLOAD_INSTEAD_SUFFIX}",
                    )
                next_url = urljoin(current_url, location)
                current_url, hostname, port = _validate_url_syntax(next_url)
                _resolve_and_validate_host(hostname, port)
                continue
            break
        else:
            raise UrlValidationError(
                422,
                "too_many_redirects",
                f"Video URL redirected too many times. {UPLOAD_INSTEAD_SUFFIX}",
            )

        assert response is not None
        ct, content_length = _check_response_headers(response)

        chunk_iter = response.aiter_bytes(chunk_size=65536)
        prefix_buffer = bytearray()
        async for chunk in chunk_iter:
            if not chunk:
                continue
            if len(prefix_buffer) + len(chunk) > settings.max_reference_url_bytes:
                await response.aclose()
                max_mb = settings.max_reference_url_bytes // (1024 * 1024)
                raise UrlValidationError(
                    413,
                    "file_too_large",
                    f"Reference video exceeds the {max_mb} MB limit. {UPLOAD_INSTEAD_SUFFIX}",
                )
            prefix_buffer.extend(chunk)
            if len(prefix_buffer) >= 16:
                break

        first_chunk = bytes(prefix_buffer)
        if not first_chunk:
            await response.aclose()
            raise UrlValidationError(
                422,
                "empty_response",
                f"Video URL returned an empty file. {UPLOAD_INSTEAD_SUFFIX}",
            )

        video_format = detect_video_format_from_bytes(first_chunk, ct)
        if not video_format:
            await response.aclose()
            raise UrlValidationError(
                422,
                "invalid_video_signature",
                f"URL content is not a valid MP4, MOV, or WebM video file. {UPLOAD_INSTEAD_SUFFIX}",
            )

        resolved_ct = ct if ct in SUPPORTED_VIDEO_CONTENT_TYPES else {
            "mp4": "video/mp4",
            "mov": "video/quicktime",
            "webm": "video/webm",
        }[video_format]

        return ValidatedStreamTarget(
            final_url=current_url,
            content_type=resolved_ct,
            content_length=content_length,
            video_format=video_format,
            client=client,
            response=response,
            first_chunk=first_chunk,
            chunk_iter=chunk_iter,
        )
    except UrlValidationError:
        await client.aclose()
        raise
    except httpx.TimeoutException as exc:
        await client.aclose()
        raise UrlValidationError(
            504,
            "timeout",
            f"Timed out waiting for the video URL. {UPLOAD_INSTEAD_SUFFIX}",
        ) from exc
    except httpx.HTTPError as exc:
        await client.aclose()
        raise UrlValidationError(
            422,
            "network_error",
            f"Could not retrieve the video from that URL. {UPLOAD_INSTEAD_SUFFIX}",
        ) from exc


async def inspect_public_video_url(
    raw_url: str,
    transport: httpx.AsyncBaseTransport | None = None,
) -> UrlValidationResponse:
    """Validate whether a public video URL is accessible and contains MP4/MOV/WebM bytes."""
    try:
        target = await open_validated_video_stream(raw_url, transport=transport)
    except UrlValidationError as err:
        return UrlValidationResponse(
            accessible=False,
            reason=err.reason,
            message=err.message,
        )

    try:
        return UrlValidationResponse(
            accessible=True,
            normalized_url=target.final_url,
            content_type=target.content_type,
            content_length=target.content_length,
            video_format=target.video_format,
            reason="ok",
            message="Public video URL verified.",
        )
    finally:
        await target.response.aclose()
        await target.client.aclose()


async def stream_validated_video(target: ValidatedStreamTarget) -> AsyncIterator[bytes]:
    """Yield video chunks in memory while enforcing byte limit and cleaning up upstream."""
    total_bytes = 0
    try:
        total_bytes += len(target.first_chunk)
        if total_bytes > settings.max_reference_url_bytes:
            raise UrlValidationError(
                413,
                "file_too_large",
                "Reference video exceeds the maximum allowed size.",
            )
        yield target.first_chunk
        async for chunk in target.chunk_iter:
            if not chunk:
                continue
            total_bytes += len(chunk)
            if total_bytes > settings.max_reference_url_bytes:
                raise UrlValidationError(
                    413,
                    "file_too_large",
                    "Reference video exceeds the maximum allowed size.",
                )
            yield chunk
    finally:
        await target.response.aclose()
        await target.client.aclose()
