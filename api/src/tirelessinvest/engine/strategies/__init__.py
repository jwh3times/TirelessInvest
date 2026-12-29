from .base import Rebalance, Strategy, StrategyParams
from .library import FixedWeights, MeanReversion, Momentum, SmaTrend

STRATEGIES: dict[str, type[Strategy]] = {
    cls.key: cls for cls in (FixedWeights, Momentum, SmaTrend, MeanReversion)
}


def build_strategy(
    key: str, params: dict | None = None, *, mix: dict[str, float] | None = None
) -> Strategy:
    try:
        cls = STRATEGIES[key]
    except KeyError as exc:
        raise ValueError(f"unknown strategy '{key}'") from exc
    if cls is SmaTrend:
        return SmaTrend(cls.params_model.model_validate(params or {}), mix=mix)
    if mix is not None:
        params = {**(params or {}), "weights": mix}
    return cls(cls.params_model.model_validate(params or {}))


__all__ = ["STRATEGIES", "Rebalance", "Strategy", "StrategyParams", "build_strategy"]
