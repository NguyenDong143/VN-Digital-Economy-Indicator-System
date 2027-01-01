from contextvars import ContextVar
from datetime import datetime, timezone
from decimal import Decimal
import enum
import json
import logging
import re
import sys
from typing import Any
from uuid import uuid4

from fastapi import Request
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.rate_limit import get_client_ip
from app.db.models import SecurityAuditLog

request_id_ctx: ContextVar[str | None] = ContextVar("request_id_ctx", default=None)

_SAFE_REQUEST_ID_RE = re.compile(r"^[A-Za-z0-9._-]{1,64}$")
_SENSITIVE_KEY_FRAGMENTS = (
    "password",
    "secret",
    "authorization",
    "cookie",
    "access_token",
    "refresh_token",
    "refresh_jti",
    "hashed_password",
    "api_key",
    "raw_token",
)
_EXTRA_FIELDS = (
    "method",
    "path",
    "status_code",
    "duration_ms",
    "client_ip",
    "bucket",
    "retry_after",
    "event_type",
    "audit_status",
)
_logger = logging.getLogger("vn_kts.audit")
_logging_configured = False


def sanitize_request_id(raw_value: str | None) -> str:
    if raw_value:
        candidate = raw_value.strip()
        if _SAFE_REQUEST_ID_RE.fullmatch(candidate):
            return candidate
    return uuid4().hex


def get_current_request_id() -> str | None:
    return request_id_ctx.get()


def _is_sensitive_key(key: str) -> bool:
    lowered = key.lower()
    return any(fragment in lowered for fragment in _SENSITIVE_KEY_FRAGMENTS)


def _scrub_value(value: Any) -> Any:
    if isinstance(value, dict):
        return {
            str(k): _scrub_value(v)
            for k, v in value.items()
            if not _is_sensitive_key(str(k))
        }
    if isinstance(value, (list, tuple)):
        return [_scrub_value(item) for item in value]
    if isinstance(value, Decimal):
        return str(value)
    if isinstance(value, enum.Enum):
        return value.value
    if isinstance(value, datetime):
        return value.isoformat()
    return value


def serialize_audit_details(details: dict[str, Any] | None) -> str | None:
    if not details:
        return None
    try:
        cleaned = _scrub_value(details)
        return json.dumps(cleaned, ensure_ascii=False, separators=(",", ":"), default=str)
    except Exception:
        _logger.warning("Failed to serialize audit event details", exc_info=False)
        return None


def parse_audit_details(details_json: str | None) -> dict[str, Any]:
    if not details_json:
        return {}
    try:
        parsed = json.loads(details_json)
        return parsed if isinstance(parsed, dict) else {"value": parsed}
    except (TypeError, ValueError):
        return {}


class JsonLogFormatter(logging.Formatter):
    """Structured single-line JSON formatter with request correlation ID."""

    def format(self, record: logging.LogRecord) -> str:
        payload: dict[str, Any] = {
            "timestamp": datetime.now(timezone.utc).isoformat(),
            "level": record.levelname,
            "logger": record.name,
            "message": record.getMessage(),
            "request_id": getattr(record, "request_id", None) or request_id_ctx.get(),
        }
        for field in _EXTRA_FIELDS:
            value = getattr(record, field, None)
            if value is not None:
                payload[field] = value
        if record.exc_info:
            payload["exception"] = self.formatException(record.exc_info)
        return json.dumps(payload, ensure_ascii=False, default=str)


def configure_structured_logging(level: int = logging.INFO) -> None:
    global _logging_configured
    root = logging.getLogger("vn_kts")
    root.setLevel(level)
    if _logging_configured and root.handlers:
        return
    if not any(isinstance(getattr(h, "formatter", None), JsonLogFormatter) for h in root.handlers):
        handler = logging.StreamHandler(stream=sys.stdout)
        handler.setFormatter(JsonLogFormatter())
        root.addHandler(handler)
    root.propagate = False
    _logging_configured = True


async def record_audit_event(
    db: AsyncSession,
    *,
    event_type: str,
    status: str,
    request: Request | None = None,
    actor_user_id: int | None = None,
    actor_email: str | None = None,
    target_type: str | None = None,
    target_id: str | None = None,
    details: dict[str, Any] | None = None,
    commit: bool = False,
) -> None:
    """Append an immutable security audit record without ever crashing the caller."""
    try:
        req_id: str | None = None
        ip_addr: str | None = None
        user_agent: str | None = None

        if request is not None:
            state_req_id = getattr(request.state, "request_id", None)
            req_id = str(state_req_id)[:64] if state_req_id else None
            ip_addr = get_client_ip(request)[:64]
            raw_ua = request.headers.get("user-agent")
            user_agent = raw_ua[:255] if raw_ua else None

        if not req_id:
            ctx_req_id = request_id_ctx.get()
            req_id = ctx_req_id[:64] if ctx_req_id else None

        entry = SecurityAuditLog(
            request_id=req_id,
            event_type=str(event_type)[:64],
            status=str(status)[:16],
            actor_user_id=actor_user_id,
            actor_email=actor_email[:255] if actor_email else None,
            target_type=target_type[:64] if target_type else None,
            target_id=str(target_id)[:128] if target_id is not None else None,
            ip_address=ip_addr,
            user_agent=user_agent,
            details_json=serialize_audit_details(details),
        )
        db.add(entry)
        if commit:
            await db.commit()
    except Exception:
        _logger.warning(
            "Failed to record security audit event",
            extra={"event_type": event_type, "audit_status": status},
            exc_info=True,
        )
        if commit:
            try:
                await db.rollback()
            except Exception:
                pass
