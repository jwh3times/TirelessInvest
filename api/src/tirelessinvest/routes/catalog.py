from __future__ import annotations

from datetime import date

from fastapi import APIRouter, Depends, Query
from fastapi.exceptions import RequestValidationError
from pydantic import ValidationError

from ..access import flags_for, require_permission
from ..auth import CurrentUser, current_user
from ..engine.backtest import LONG_BEAR_MARKETS, UniverseSpec
from ..engine.data import PriceStore
from ..engine.risk import DEFAULT_RISK_LEVEL, RISK_PRESETS
from ..engine.simulator import Costs
from ..engine.strategies import STRATEGIES
from ..engine.templates import TEMPLATES
from ..engine.universes import LEVERAGED_FUNDS, UNIVERSES
from .backtests import get_price_store

router = APIRouter(tags=["catalog"])


def _iso(d: date | None) -> str | None:
    return d.isoformat() if d else None


@router.get("/catalog")
def catalog(
    user: CurrentUser = Depends(current_user),
    store: PriceStore = Depends(get_price_store),
) -> dict:
    """Everything the UI needs to build a backtest form."""
    flags = flags_for(user)
    first = store.first_dates(sorted({s for u in UNIVERSES.values() for s in u.symbols}))
    return {
        "leveraged_funds": sorted(LEVERAGED_FUNDS),
        "strategies": [
            {
                "key": cls.key,
                "label": cls.label,
                "description": cls.description,
                "default_rebalance": cls.default_rebalance,
                "supports_mix": cls.supports_mix,
                "params_schema": cls.params_model.model_json_schema(),
                "available": cls.feature_flag is None or flags.get(cls.feature_flag, False),
            }
            for cls in STRATEGIES.values()
        ],
        "universes": [
            {
                "key": u.key,
                "label": u.label,
                "description": u.description,
                "symbols": list(u.symbols),
                "survivorship_biased": u.survivorship_biased,
                # Null where the first trading day isn't known, as under synthetic prices.
                "first_dates": {s: _iso(first.get(s)) for s in u.symbols},
            }
            for u in UNIVERSES.values()
        ],
        "risk_levels": [
            {"level": level, "label": label, "settings": settings.model_dump()}
            for level, (label, settings) in RISK_PRESETS.items()
        ],
        "default_risk_level": DEFAULT_RISK_LEVEL,
        "default_costs": Costs().model_dump(),
        "templates": [
            {"key": t.key, "name": t.name, "description": t.description, "config": t.config()}
            for t in TEMPLATES
        ],
        # The months a run's data window must span one of, or its result says it spans neither.
        "long_bear_markets": [
            {"peak": str(peak), "trough": str(trough)} for peak, trough in LONG_BEAR_MARKETS
        ],
    }


@router.get("/catalog/first-dates")
def first_dates(
    symbols: str = Query(..., description="Comma-separated symbols, up to 50."),
    _: CurrentUser = Depends(require_permission("backtest:custom_universe")),
    store: PriceStore = Depends(get_price_store),
) -> dict:
    """First trading days for a custom symbol list, for New backtest's pre-run check."""
    try:
        spec = UniverseSpec(symbols=symbols.split(","))
    except ValidationError as exc:
        # As routes/backtests.py does for strategy parameters: a 422 at `query.symbols`, whose
        # message the app's handler gives without pydantic's prefix.
        errors = exc.errors(include_url=False)
        raise RequestValidationError(
            [{**e, "loc": ("query", "symbols", *e["loc"])} for e in errors]
        ) from exc
    found = store.first_dates(spec.resolve())
    return {"first_dates": {s: _iso(d) for s, d in found.items()}}
