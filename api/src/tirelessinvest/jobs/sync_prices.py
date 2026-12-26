"""Scheduled job: refresh stored prices and T-bill yields. Run with
`python -m tirelessinvest.jobs.sync_prices`.

Railway runs this on a cron schedule (set on the price-sync service). It must exit when done.
With `SYNC_HEARTBEAT_URL` set, each run reports its outcome to that heartbeat check, which emails
the owner when a run fails or never arrives (#208).
"""

from __future__ import annotations

import logging
import sys

import httpx

from ..config import Settings, get_settings
from ..db import close_pool
from ..engine.universes import UNIVERSES
from ..market.alpaca import AlpacaClient
from ..market.store import PostgresPriceStore
from ..market.treasury import TreasuryClient, TreasuryError
from .heartbeat import report_heartbeat


def main(heartbeat_client: httpx.Client | None = None) -> int:
    logging.basicConfig(level=logging.INFO, format="%(asctime)s %(levelname)s %(message)s")
    settings = get_settings()
    ok = False
    try:
        status = _sync(settings)
        ok = status == 0
        return status
    finally:
        # A non-zero status or any exception (sys.exit and Ctrl-C included) reports a failure,
        # and the exception still propagates; its text never goes to the heartbeat. A run
        # killed by a signal reports nothing, and the check's grace time catches it.
        if settings.sync_heartbeat_url:
            report_heartbeat(settings.sync_heartbeat_url, ok=ok, client=heartbeat_client)


def _sync(settings: Settings) -> int:
    if not settings.alpaca_configured:
        logging.error("ALPACA_KEY_ID / ALPACA_SECRET_KEY are not set")
        return 1
    alpaca = AlpacaClient(
        settings.alpaca_key_id,
        settings.alpaca_secret_key,
        base_url=settings.alpaca_data_url,
        feed=settings.alpaca_feed,
    )
    store = PostgresPriceStore(alpaca, settings.backfill_floor, TreasuryClient())
    try:
        # Make sure every preset universe is tracked, then refresh everything tracked.
        presets = sorted({s for u in UNIVERSES.values() for s in u.symbols})
        store.ensure_history(presets, settings.backfill_floor)
        result = store.refresh_all()
        logging.info("price sync complete: %s", result)
        try:
            count = store.refresh_tbill_yields()
        except TreasuryError as exc:
            # The prices are saved, and backtests go on with the last yield known, but the owner
            # should hear of it.
            logging.error("T-bill yields not refreshed: %s", exc)
            return 1
        logging.info("T-bill yields refreshed: %s", count)
        return 0
    finally:
        close_pool()


if __name__ == "__main__":
    sys.exit(main())
