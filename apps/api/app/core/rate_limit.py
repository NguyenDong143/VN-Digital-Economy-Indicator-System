from collections import deque
import logging
import math
import threading
import time
from typing import Callable

from fastapi import HTTPException, Request, status

from app.core.config import settings

logger = logging.getLogger("vn_kts.rate_limit")


class SlidingWindowRateLimiter:
    """Thread-safe in-memory sliding-window rate limiter with bounded memory."""

    def __init__(self, max_keys: int = 10_000) -> None:
        self._max_keys = max_keys
        self._buckets: dict[str, deque[float]] = {}
        self._lock = threading.Lock()
        self._last_cleanup = time.monotonic()

    def _prune_stale(self, now: float, max_age: float = 300.0) -> None:
        expired_keys = [
            key
            for key, timestamps in self._buckets.items()
            if not timestamps or (now - timestamps[-1]) > max_age
        ]
        for key in expired_keys:
            self._buckets.pop(key, None)

        if len(self._buckets) > self._max_keys:
            sorted_keys = sorted(
                self._buckets.items(),
                key=lambda item: item[1][-1] if item[1] else 0.0,
            )
            overflow = len(self._buckets) - self._max_keys
            for key, _ in sorted_keys[:overflow]:
                self._buckets.pop(key, None)

    def check(self, key: str, limit: int, window_seconds: int) -> tuple[bool, int]:
        now = time.monotonic()
        cutoff = now - window_seconds

        with self._lock:
            if (now - self._last_cleanup) >= 60.0 or len(self._buckets) > self._max_keys:
                self._prune_stale(now, max_age=max(window_seconds, 300))
                self._last_cleanup = now

            timestamps = self._buckets.get(key)
            if timestamps is None:
                timestamps = deque()
                self._buckets[key] = timestamps

            while timestamps and timestamps[0] <= cutoff:
                timestamps.popleft()

            if len(timestamps) >= limit:
                oldest = timestamps[0]
                retry_after = max(1, math.ceil(window_seconds - (now - oldest)))
                return False, retry_after

            timestamps.append(now)
            return True, 0

    def reset(self) -> None:
        with self._lock:
            self._buckets.clear()
            self._last_cleanup = time.monotonic()


_rate_limiter = SlidingWindowRateLimiter()


def get_client_ip(request: Request) -> str:
    if settings.TRUSTED_PROXY_HOPS > 0:
        forwarded_for = request.headers.get("x-forwarded-for")
        if forwarded_for:
            ips = [ip.strip() for ip in forwarded_for.split(",") if ip.strip()]
            if ips:
                if len(ips) >= settings.TRUSTED_PROXY_HOPS:
                    return ips[-settings.TRUSTED_PROXY_HOPS]
                return ips[0]
    if request.client and request.client.host:
        return request.client.host
    return "unknown"


def reset_rate_limiter() -> None:
    """Clear all in-memory rate limit counters (primarily for tests)."""
    _rate_limiter.reset()


def rate_limit_dependency(
    bucket: str,
    limit: int,
    window_seconds: int | None = None,
) -> Callable:
    def _enforce(request: Request) -> None:
        if not settings.AUTH_RATE_LIMIT_ENABLED:
            return
        effective_window = window_seconds if window_seconds is not None else settings.AUTH_RATE_LIMIT_WINDOW_SECONDS
        client_ip = get_client_ip(request)
        key = f"{bucket}:{client_ip}"
        allowed, retry_after = _rate_limiter.check(key, limit=limit, window_seconds=effective_window)
        if not allowed:
            req_id = getattr(request.state, "request_id", None)
            logger.warning(
                "Rate limit exceeded",
                extra={
                    "event_type": "RATE_LIMIT_EXCEEDED",
                    "audit_status": "DENIED",
                    "bucket": bucket,
                    "client_ip": client_ip,
                    "retry_after": retry_after,
                    "request_id": req_id,
                },
            )
            raise HTTPException(
                status_code=status.HTTP_429_TOO_MANY_REQUESTS,
                detail=(
                    f"Bạn đã gửi quá nhiều yêu cầu. Vui lòng thử lại sau {retry_after} giây."
                ),
                headers={"Retry-After": str(retry_after)},
            )

    return _enforce
