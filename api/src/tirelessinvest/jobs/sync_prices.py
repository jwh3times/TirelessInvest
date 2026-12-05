"""Scheduled job: refresh stored prices. Run with `python -m tirelessinvest.jobs.sync_prices`.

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
from .heartbeat import report_heartbeat


def main(heartbeat_client: httpx.Client | None = None) -> int:
    logging.basicConfig(level=logging.INFO, format="%(asctime)s %(levelname)s %(message)s")
    settings = get_settings()
    url = settings.sync_heartbeat_url
    try:
        status = _sync(settings)
    except BaseException:
        # Any way the run ends early, a killed run included, is a failure; the error still
        # propagates, and its text never goes to the heartbeat.
        if url:
            report_heartbeat(url, ok=False, client=heartbeat_client)
        raise
    if url:
        report_heartbeat(url, ok=status == 0, client=heartbeat_client)
    return status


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
    store = PostgresPriceStore(alpaca, settings.backfill_floor)
    try:
        # Make sure every preset universe is tracked, then refresh everything tracked.
        presets = sorted({s for u in UNIVERSES.values() for s in u.symbols})
        store.ensure_history(presets, settings.backfill_floor)
        result = store.refresh_all()
        logging.info("price sync complete: %s", result)
        return 0
    finally:
        close_pool()


if __name__ == "__main__":
    sys.exit(main())
