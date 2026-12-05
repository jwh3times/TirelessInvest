"""The heartbeat ping retries before giving up, and never raises (#208)."""

from __future__ import annotations

import logging

import httpx
import pytest

from tirelessinvest.jobs import heartbeat
from tirelessinvest.jobs.heartbeat import report_heartbeat

URL = "https://hc-ping.test/check"


@pytest.fixture(autouse=True)
def sleeps(monkeypatch) -> list[float]:
    """Every wait between tries, recorded instead of slept."""
    waited: list[float] = []
    monkeypatch.setattr(heartbeat.time, "sleep", waited.append)
    return waited


def _client(responses: list[int | Exception], seen: list[httpx.Request]) -> httpx.Client:
    """A client whose server answers each request with the next status, or raises the next error."""

    def handler(request: httpx.Request) -> httpx.Response:
        seen.append(request)
        answer = responses[len(seen) - 1]
        if isinstance(answer, Exception):
            raise answer
        return httpx.Response(answer)

    return httpx.Client(transport=httpx.MockTransport(handler))


def test_a_first_try_that_succeeds_is_one_ping_with_no_wait(sleeps):
    seen: list[httpx.Request] = []
    report_heartbeat(URL, ok=True, client=_client([200], seen))
    assert [str(r.url) for r in seen] == [URL]
    assert sleeps == []


def test_a_server_error_then_success_is_one_delivered_ping(caplog, sleeps):
    seen: list[httpx.Request] = []
    report_heartbeat(URL, ok=True, client=_client([503, 200], seen))
    assert [str(r.url) for r in seen] == [URL, URL]
    assert sleeps == [1.0]
    assert not [r for r in caplog.records if r.levelname == "WARNING"]


def test_a_timeout_then_success_is_one_delivered_ping(caplog):
    seen: list[httpx.Request] = []
    report_heartbeat(URL, ok=False, client=_client([httpx.ReadTimeout("slow"), 200], seen))
    assert [str(r.url) for r in seen] == [f"{URL}/fail", f"{URL}/fail"]
    assert not [r for r in caplog.records if r.levelname == "WARNING"]


def test_it_gives_up_after_three_tries_with_one_warning(caplog, sleeps):
    seen: list[httpx.Request] = []
    report_heartbeat(URL, ok=True, client=_client([500, 500, 500], seen))
    assert len(seen) == 3
    # It waits between tries, doubling each time, and not after the last.
    assert sleeps == [1.0, 2.0]
    warnings = [r.getMessage() for r in caplog.records if r.levelname == "WARNING"]
    assert warnings == ["heartbeat ping (success) failed after 3 tries: HTTPStatusError"]


def test_httpx_logs_requests_again_once_the_ping_is_done(caplog):
    """Its request log is muted only while the ping is in flight: the price sync's Alpaca requests
    stay in the job's log."""
    caplog.set_level(logging.INFO)
    report_heartbeat(URL, ok=True, client=_client([200], []))
    logging.getLogger("httpx").info("HTTP Request: GET https://data.alpaca.test/v2/stocks/bars")
    assert [r.getMessage() for r in caplog.records if r.name == "httpx"] == [
        "HTTP Request: GET https://data.alpaca.test/v2/stocks/bars"
    ]
