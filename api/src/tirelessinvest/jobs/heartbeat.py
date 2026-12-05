"""Report a scheduled job's outcome to its heartbeat check (#208).

The check (Healthchecks.io) alerts when no success ping arrives on schedule, and at once on a
`/fail` ping. Pinging is best effort: a heartbeat problem never changes the job's outcome, and a
lost ping costs at most a false alarm."""

from __future__ import annotations

import logging
import time

import httpx

TRIES = 3
TIMEOUT_SECONDS = 10.0
# Seconds before the second try; doubled before each later one.
RETRY_DELAY_SECONDS = 1.0
# httpx logs every request's full URL at INFO. (httpcore's DEBUG trace names the host, never
# the path that holds the check's secret.)
_HTTPX_LOGGER = "httpx"

log = logging.getLogger(__name__)


def report_heartbeat(url: str, ok: bool, client: httpx.Client | None = None) -> None:
    """Ping `url` on success, or `url` + `/fail` on failure, with no body. Never raises.

    The URL is a secret (anyone holding it can ping the check), so nothing logged names it: the
    request log httpx writes is muted while the ping is in flight."""
    http = client or httpx.Client()
    target = url if ok else f"{url}/fail"
    outcome = "success" if ok else "fail"
    httpx_log = logging.getLogger(_HTTPX_LOGGER)
    httpx_log.addFilter(_mute)
    try:
        error = ""
        for attempt in range(TRIES):
            if attempt:
                time.sleep(RETRY_DELAY_SECONDS * 2 ** (attempt - 1))
            try:
                http.get(target, timeout=TIMEOUT_SECONDS).raise_for_status()
                return
            # Not just httpx.HTTPError: a malformed URL raises httpx.InvalidURL, which isn't one.
            except Exception as exc:
                error = type(exc).__name__
        log.warning("heartbeat ping (%s) failed after %d tries: %s", outcome, TRIES, error)
    finally:
        httpx_log.removeFilter(_mute)
        if client is None:
            http.close()


def _mute(record: logging.LogRecord) -> bool:
    return False
