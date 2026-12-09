"""Security helpers: API key hashing, SSRF protection, secret redaction, and rate limiting."""

import hashlib
import ipaddress
import os
import re
import secrets
import socket
import threading
import time
from collections import defaultdict, deque
from urllib.parse import urlsplit

DEFAULT_REDACT_PATTERNS = (
    r"sk-[A-Za-z0-9_-]{16,}",
    r"ghp_[A-Za-z0-9]{20,}",
    r"AKIA[0-9A-Z]{16}",
    r"(?i)bearer\s+[A-Za-z0-9._\-]{12,}",
)

METADATA_HOSTS = {"metadata.google.internal", "metadata.goog"}


def hash_api_key(raw_key: str) -> str:
    return hashlib.sha256(raw_key.encode("utf-8")).hexdigest()


def generate_api_key() -> tuple[str, str, str]:
    raw = "ap_" + secrets.token_urlsafe(32)
    return raw, raw[:10], hash_api_key(raw)


def redact_secrets(value: str) -> str:
    if not value:
        return value
    patterns = list(DEFAULT_REDACT_PATTERNS)
    extra = os.getenv("REDACT_PATTERNS", "").strip()
    if extra:
        patterns.extend(p.strip() for p in extra.split(",") if p.strip())
    result = value
    for pat in patterns:
        try:
            result = re.sub(pat, "[REDACTED]", result)
        except re.error:
            continue
    return result


def redact_json(obj):
    if isinstance(obj, str):
        return redact_secrets(obj)
    if isinstance(obj, list):
        return [redact_json(item) for item in obj]
    if isinstance(obj, dict):
        return {k: redact_json(v) for k, v in obj.items()}
    return obj


def _is_blocked_ip(ip: ipaddress.IPv4Address | ipaddress.IPv6Address, allow_private: bool) -> bool:
    if ip.is_link_local or ip.is_multicast or ip.is_unspecified:
        return True
    if not allow_private and (ip.is_private or ip.is_loopback or ip.is_reserved):
        return True
    return False


def validate_agent_url(url: str) -> str | None:
    """Return an error reason if the URL violates SSRF rules, else None."""
    parts = urlsplit(url)
    if parts.scheme not in ("http", "https") or not parts.hostname:
        return "Agent URL must be a valid http/https URL"
    host = parts.hostname.lower()
    if host in METADATA_HOSTS:
        return "Agent URL cannot target cloud metadata hosts"
    allow_private = os.getenv("ALLOW_PRIVATE_AGENT_URLS", "0") == "1"
    try:
        ip = ipaddress.ip_address(host)
    except ValueError:
        ip = None
    if ip is not None:
        if _is_blocked_ip(ip, allow_private):
            return f"Agent URL IP {ip} is blocked by SSRF policy"
        return None
    if not allow_private:
        try:
            infos = socket.getaddrinfo(host, None)
            for info in infos:
                addr = ipaddress.ip_address(info[4][0])
                if _is_blocked_ip(addr, allow_private=False):
                    return f"Agent URL host {host} resolves to blocked IP {addr}"
        except socket.gaierror:
            # Allow unresolved hostnames to be handled by AGENT_URLS allowlist or adapter
            pass
    return None


class RateLimiter:
    """Thread-safe sliding window rate limiter."""

    def __init__(self) -> None:
        self._lock = threading.Lock()
        self._hits: dict[str, deque[float]] = defaultdict(deque)

    def allow(self, key: str, limit: int, window_seconds: float = 60.0) -> bool:
        if limit <= 0:
            return True
        now = time.monotonic()
        cutoff = now - window_seconds
        with self._lock:
            q = self._hits[key]
            while q and q[0] < cutoff:
                q.popleft()
            if len(q) >= limit:
                return False
            q.append(now)
            return True
