"""Optional per-person logins (HTTP Basic) for sharing a hosted copy.

Set `TESTER_LOGINS` to `name:password` pairs separated by commas or new lines.
Without it the app is open, which is what local development uses.
"""

import base64
import binascii
import re
import secrets
from collections.abc import Mapping

from fastapi import FastAPI
from fastapi.responses import JSONResponse
from starlette.datastructures import Headers
from starlette.types import ASGIApp, Receive, Scope, Send

# Login attempts are not rate limited, so short passwords are refused.
MIN_PASSWORD_LENGTH = 12


def parse_logins(raw: str) -> dict[str, str]:
    """Errors give an entry's position, never its text, as startup errors are logged."""
    logins: dict[str, str] = {}
    entries = [entry.strip() for entry in re.split(r"[,\n]", raw) if entry.strip()]
    for position, entry in enumerate(entries, start=1):
        name, _, password = entry.partition(":")
        name, password = name.strip(), password.strip()
        if not name or not password:
            raise ValueError(f"TESTER_LOGINS entry {position} must be name:password")
        if len(password) < MIN_PASSWORD_LENGTH:
            raise ValueError(
                f"TESTER_LOGINS entry {position} needs a password of at least "
                f"{MIN_PASSWORD_LENGTH} characters"
            )
        if name in logins:
            raise ValueError(f"TESTER_LOGINS entry {position} repeats a name")
        logins[name] = password
    return logins


class LoginMiddleware:
    """Requires a valid login for every request: pages, static files and API."""

    def __init__(self, app: ASGIApp, logins: Mapping[str, str]) -> None:
        self.app = app
        self.logins = logins

    async def __call__(self, scope: Scope, receive: Receive, send: Send) -> None:
        if scope["type"] == "lifespan" or self._is_authorised(scope):
            await self.app(scope, receive, send)
            return
        response = JSONResponse(
            status_code=401,
            content={"detail": "Please sign in to use this tool."},
            headers={
                "WWW-Authenticate": 'Basic realm="EV Site Appraisal", charset="UTF-8"'
            },
        )
        await response(scope, receive, send)

    def _is_authorised(self, scope: Scope) -> bool:
        scheme, _, encoded = (
            Headers(scope=scope).get("authorization", "").partition(" ")
        )
        if scheme.lower() != "basic":
            return False
        try:
            decoded = base64.b64decode(encoded, validate=True).decode("utf-8")
        except (binascii.Error, ValueError):
            return False
        name, _, password = decoded.partition(":")
        expected = self.logins.get(name)
        # Compare even for unknown names, so timing does not reveal valid ones
        matches = secrets.compare_digest(
            password.encode("utf-8"), (expected or "").encode("utf-8")
        )
        return expected is not None and matches


def configure_logins(app: FastAPI, environ: Mapping[str, str]) -> None:
    logins = parse_logins(environ.get("TESTER_LOGINS", ""))
    if logins:
        app.add_middleware(LoginMiddleware, logins=logins)
    elif environ.get("RENDER"):
        # Render sets RENDER itself: never put the app online without a login
        raise ValueError("Set TESTER_LOGINS before running the app on Render")
