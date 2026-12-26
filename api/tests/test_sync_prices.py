"""The price sync job reports each run's outcome to a heartbeat check (#208).

The settings, the price store and the heartbeat's HTTP transport are stubbed: these tests cover how
the job reports, not the sync itself."""

from __future__ import annotations

import logging
from dataclasses import dataclass, field

import httpx
import pytest

from tirelessinvest.config import Settings
from tirelessinvest.jobs import heartbeat, sync_prices
from tirelessinvest.market.treasury import TreasuryError

HEARTBEAT = "https://hc-ping.test/0b1c2d3e-secret"


class FakeStore:
    """Stands in for PostgresPriceStore: no database, no Alpaca, no Treasury."""

    error: BaseException | None = None
    yields_error: BaseException | None = None
    refreshed: list[str] = []

    def __init__(self, alpaca, backfill_floor, treasury):
        assert treasury is not None

    def ensure_history(self, symbols, start):
        if FakeStore.error is not None:
            raise FakeStore.error

    def refresh_all(self):
        FakeStore.refreshed.append("prices")
        return {"symbols": 1, "rows": 1}

    def refresh_tbill_yields(self):
        if FakeStore.yields_error is not None:
            raise FakeStore.yields_error
        FakeStore.refreshed.append("yields")
        return 1


@dataclass
class Job:
    """Runs the job with stubbed settings; `seen` is every request the heartbeat received."""

    monkeypatch: pytest.MonkeyPatch
    seen: list[httpx.Request] = field(default_factory=list)

    def run(self, *, heartbeat_url: str = "", alpaca: bool = True, respond=None) -> int:
        settings = Settings(
            _env_file=None,
            alpaca_key_id="k" if alpaca else "",
            alpaca_secret_key="s" if alpaca else "",
            sync_heartbeat_url=heartbeat_url,
        )
        self.monkeypatch.setattr(sync_prices, "get_settings", lambda: settings)

        def handler(request: httpx.Request) -> httpx.Response:
            self.seen.append(request)
            return respond(request) if respond else httpx.Response(200, text="OK")

        client = httpx.Client(transport=httpx.MockTransport(handler))
        return sync_prices.main(heartbeat_client=client)

    @property
    def urls(self) -> list[str]:
        return [str(r.url) for r in self.seen]


@pytest.fixture
def job(monkeypatch):
    FakeStore.error = FakeStore.yields_error = None
    FakeStore.refreshed = []
    monkeypatch.setattr(sync_prices, "PostgresPriceStore", FakeStore)
    monkeypatch.setattr(heartbeat, "RETRY_DELAY_SECONDS", 0)
    return Job(monkeypatch)


def test_successful_run_pings_the_heartbeat_once(job):
    assert job.run(heartbeat_url=HEARTBEAT) == 0
    assert FakeStore.refreshed == ["prices", "yields"]
    assert job.urls == [HEARTBEAT]


def test_a_treasury_failure_keeps_the_prices_and_pings_fail(job, caplog):
    FakeStore.yields_error = TreasuryError("Treasury yields for 2026: HTTP 503")
    assert job.run(heartbeat_url=HEARTBEAT) == 1
    assert FakeStore.refreshed == ["prices"]
    assert job.urls == [f"{HEARTBEAT}/fail"]
    errors = [r.getMessage() for r in caplog.records if r.levelname == "ERROR"]
    assert len(errors) == 1 and "HTTP 503" in errors[0]


def test_run_without_alpaca_keys_pings_fail_with_no_body_and_keeps_its_status(job):
    assert job.run(heartbeat_url=HEARTBEAT, alpaca=False) == 1
    assert job.urls == [f"{HEARTBEAT}/fail"]
    assert job.seen[0].content == b""


def test_run_that_raises_pings_fail_and_still_raises_the_same_error(job):
    FakeStore.error = error = RuntimeError("database unreachable at db.internal")
    with pytest.raises(RuntimeError) as raised:
        job.run(heartbeat_url=HEARTBEAT)
    assert raised.value is error
    # The fail ping is sent before the error propagates, and never carries its text.
    assert job.urls == [f"{HEARTBEAT}/fail"]
    assert job.seen[0].content == b""


@pytest.mark.parametrize("stop", [SystemExit(1), KeyboardInterrupt()], ids=["exit", "interrupt"])
def test_an_interrupted_run_pings_fail_and_still_stops(job, stop):
    FakeStore.error = stop
    with pytest.raises(type(stop)) as raised:
        job.run(heartbeat_url=HEARTBEAT)
    assert raised.value is stop
    assert job.urls == [f"{HEARTBEAT}/fail"]


def test_without_a_heartbeat_url_no_outcome_pings_anything(job):
    assert job.run() == 0
    assert job.run(alpaca=False) == 1
    FakeStore.error = RuntimeError("boom")
    with pytest.raises(RuntimeError):
        job.run()
    assert job.seen == []


def _unreachable(request: httpx.Request) -> httpx.Response:
    raise httpx.ConnectError("connection refused", request=request)


@pytest.mark.parametrize(
    "alpaca, error, expected",
    [(True, None, 0), (False, None, 1), (True, RuntimeError("boom"), RuntimeError)],
    ids=["success", "non-zero", "raises"],
)
def test_an_unreachable_heartbeat_never_changes_the_outcome(job, caplog, alpaca, error, expected):
    FakeStore.error = error
    if error is None:
        assert job.run(heartbeat_url=HEARTBEAT, alpaca=alpaca, respond=_unreachable) == expected
    else:
        with pytest.raises(expected) as raised:
            job.run(heartbeat_url=HEARTBEAT, alpaca=alpaca, respond=_unreachable)
        assert raised.value is error
    warnings = [r for r in caplog.records if r.levelname == "WARNING" and "heartbeat" in r.message]
    assert len(warnings) == 1


def test_a_malformed_heartbeat_url_never_changes_the_outcome(job):
    """A URL pasted with a stray control character makes httpx raise InvalidURL, which isn't an
    httpx.HTTPError: it must still be only a warning."""
    bad = f"{HEARTBEAT}\x00"
    assert job.run(heartbeat_url=bad) == 0
    FakeStore.error = error = RuntimeError("boom")
    with pytest.raises(RuntimeError) as raised:
        job.run(heartbeat_url=bad)
    assert raised.value is error


@pytest.mark.parametrize(
    "alpaca, respond",
    [(True, None), (False, None), (True, _unreachable)],
    ids=["success", "fail", "unreachable"],
)
def test_the_heartbeat_url_is_never_logged(job, caplog, alpaca, respond):
    """The URL is a secret: anyone holding it can ping the check. httpx logs each request's URL
    at INFO, the level the job logs at."""
    caplog.set_level(logging.DEBUG)
    job.run(heartbeat_url=HEARTBEAT, alpaca=alpaca, respond=respond)
    assert job.seen, "the heartbeat was never pinged, so this test proves nothing"
    assert not [r for r in caplog.records if "0b1c2d3e-secret" in r.getMessage()]
