"""How fresh and how long the stored prices are, for Overview's status strip (#149).

Metadata, never a price, so any signed-in user may read it, an invited user included.
"""

from __future__ import annotations

from fastapi import APIRouter, Depends

from ..auth import CurrentUser, current_user
from ..engine.backtest import data_window
from ..engine.data import PriceStore
from .backtests import get_price_store

router = APIRouter(tags=["status"])


@router.get("/status")
def status(
    _: CurrentUser = Depends(current_user),
    store: PriceStore = Depends(get_price_store),
) -> dict:
    """When prices last synced, and the stored data window with the notice a run's result gives
    when it spans neither long bear market. Both null when no price is stored."""
    stored = store.coverage()
    first, last = stored.first_date, stored.last_date
    window = data_window(first, last) if first and last else None
    return {"last_synced_at": stored.last_synced_at, "data_window": window}
