"""In-memory rate limits (per client IP) for endpoints that cost money or guard credentials.

Enough for one API instance (Render free/starter). Put a shared limiter (e.g. Redis) in front if you scale out.
"""

import time
from collections import defaultdict, deque

from starlette.middleware.base import BaseHTTPMiddleware
from starlette.requests import Request
from starlette.responses import JSONResponse

from app.config import get_settings

# (method, path prefix) -> (max requests, window seconds)
RULES: list[tuple[str, str, int, float]] = [
    ("POST", "/auth/login", 10, 60),
    ("POST", "/auth/register", 5, 60),
    ("POST", "/chat", 30, 60),  # every turn is an LLM call
    ("POST", "/discovery/run", 5, 300),
    ("POST", "/tools/generate", 5, 300),
    ("POST", "/twilio/test-call", 3, 300),  # real phone calls cost money
    ("POST", "/connections", 15, 300),
]


def client_ip(request: Request) -> str:
    # Render/Vercel put the real client first in X-Forwarded-For
    fwd = request.headers.get("x-forwarded-for", "")
    return fwd.split(",")[0].strip() or (request.client.host if request.client else "?")


_HITS: dict[tuple[str, str], deque[float]] = defaultdict(deque)


def reset() -> None:
    _HITS.clear()


class RateLimit(BaseHTTPMiddleware):
    async def dispatch(self, request: Request, call_next):
        if not get_settings().rate_limit_enabled:
            return await call_next(request)
        for method, prefix, limit, window in RULES:
            if request.method == method and request.url.path.startswith(prefix):
                key = (prefix, client_ip(request))
                now = time.monotonic()
                q = _HITS[key]
                while q and now - q[0] > window:
                    q.popleft()
                if len(q) >= limit:
                    return JSONResponse(
                        {"detail": "Too many requests. Please wait a moment and try again."},
                        status_code=429,
                        headers={"Retry-After": str(int(window))},
                    )
                q.append(now)
                break
        return await call_next(request)


# Backwards-compatible name
AuthRateLimit = RateLimit
