"""Preset symbol universes.

ETF universes are the honest default: an index ETF's history already includes the companies
that failed. Lists of individual stocks picked today are survivorship-biased: they contain
only companies that grew big enough to be on today's list, which flatters any backtest.
"""

from __future__ import annotations

from dataclasses import dataclass

# US funds targeting ±2x or ±3x daily. Check each addition against its issuer's target.
LEVERAGED_FUNDS = frozenset(
    [
        # https://www.proshares.com/our-etfs/find-leveraged-and-inverse-etfs
        "AGQ",
        "BOIL",
        "DDM",
        "DIG",
        "DUG",
        "DXD",
        "GLL",
        "KOLD",
        "PST",
        "QID",
        "QLD",
        "REW",
        "ROM",
        "SCO",
        "SDOW",
        "SDS",
        "SKF",
        "SPXU",
        "SQQQ",
        "SRTY",
        "SSG",
        "SSO",
        "TBT",
        "TQQQ",
        "TTT",
        "TWM",
        "UBT",
        "UCO",
        "UDOW",
        "UGL",
        "UPRO",
        "URTY",
        "USD",
        "UWM",
        "UYG",
        "ZSL",
        # https://www.direxion.com/all-etfs
        "AAPU",
        "AMZU",
        "DPST",
        "DRIP",
        "DRN",
        "DUST",
        "ERX",
        "ERY",
        "FAS",
        "FAZ",
        "GUSH",
        "LABD",
        "LABU",
        "NAIL",
        "NUGT",
        "NVDU",
        "SOXL",
        "SOXS",
        "SPXL",
        "SPXS",
        "TECL",
        "TECS",
        "TMF",
        "TMV",
        "TNA",
        "TSLL",
        "TZA",
        "WEBL",
        "WEBS",
        "YANG",
        "YINN",
        # https://graniteshares.com/etfs/nvdl/
        "NVDL",
    ]
)


@dataclass(frozen=True)
class Universe:
    key: str
    label: str
    description: str
    symbols: tuple[str, ...]
    survivorship_biased: bool = False


UNIVERSES: dict[str, Universe] = {
    u.key: u
    for u in (
        Universe(
            "us_index",
            "S&P 500 index fund",
            "A single S&P 500 ETF. The baseline every other strategy has to beat.",
            ("SPY",),
        ),
        Universe(
            "us_size",
            "US large / mid / small cap",
            "S&P 500 (large), S&P MidCap 400 (mid) and Russell 2000 (small) ETFs.",
            ("SPY", "MDY", "IWM"),
        ),
        Universe(
            "multi_asset",
            "Multi-asset",
            "US and international stocks, Treasuries, gold and real estate.",
            ("SPY", "QQQ", "IWM", "EFA", "EEM", "TLT", "IEF", "GLD", "VNQ"),
        ),
        Universe(
            "us_sectors",
            "US sectors",
            "The S&P 500 sector ETFs.",
            ("XLB", "XLE", "XLF", "XLI", "XLK", "XLP", "XLU", "XLV", "XLY", "XLRE", "XLC"),
        ),
        Universe(
            "mega_caps_today",
            "Today's mega-cap stocks",
            "Large US companies as of 2026. Survivorship-biased: expect inflated results.",
            (
                "AAPL",
                "MSFT",
                "NVDA",
                "AMZN",
                "GOOGL",
                "META",
                "BRK.B",
                "JPM",
                "LLY",
                "AVGO",
                "XOM",
                "UNH",
                "V",
                "JNJ",
                "WMT",
            ),
            survivorship_biased=True,
        ),
    )
}
