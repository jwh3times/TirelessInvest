"""Minimal client for the US Treasury's daily par yield curve rates (the 3-month yield only)."""

from __future__ import annotations

import csv
import io
from collections.abc import Callable
from datetime import date, datetime

import httpx
import pandas as pd

FIRST_YEAR = 1990
"""The first year the Treasury publishes the yield curve for."""

DATE, THREE_MONTH = "Date", "3 Mo"

NEW_YEAR_GRACE_DAYS = 7
"""How long into January a year may have no file: the site answers 404 until its first yields."""


class TreasuryError(RuntimeError):
    pass


class TreasuryClient:
    def __init__(
        self,
        *,
        base_url: str = "https://home.treasury.gov",
        http: httpx.Client | None = None,
        today: Callable[[], date] = date.today,
    ) -> None:
        self._http = http or httpx.Client(timeout=30)
        self._base_url = base_url.rstrip("/")
        self._today = today

    def three_month_yields(self, first_year: int, last_year: int) -> pd.Series:
        """Every 3-month yield published in these calendar years, both included, as annual
        fractions by date, oldest first."""
        yields: dict[pd.Timestamp, float] = {}
        for year in range(first_year, last_year + 1):
            yields.update(self._year(year))
        return pd.Series(yields, dtype=float).sort_index()

    def _year(self, year: int) -> dict[pd.Timestamp, float]:
        try:
            response = self._http.get(
                f"{self._base_url}/resource-center/data-chart-center/interest-rates"
                f"/daily-treasury-rates.csv/{year}/all",
                params={
                    "type": "daily_treasury_yield_curve",
                    "field_tdr_date_value": year,
                    "_format": "csv",
                },
            )
        except httpx.HTTPError as exc:
            raise TreasuryError(f"Treasury yields for {year}: {exc}") from exc
        if response.status_code == 404 and self._just_begun(year):
            return {}
        if response.status_code != 200:
            raise TreasuryError(f"Treasury yields for {year}: HTTP {response.status_code}")
        try:
            return _parse(response.text)
        # A row cut short has no 3-month value at all, not a blank one.
        except (AttributeError, KeyError, ValueError) as exc:
            raise TreasuryError(f"Treasury yields for {year}: not the expected file") from exc

    def _just_begun(self, year: int) -> bool:
        today = self._today()
        return (today.year, today.month) == (year, 1) and today.day <= NEW_YEAR_GRACE_DAYS


def _parse(text: str) -> dict[pd.Timestamp, float]:
    """The columns differ from year to year, as maturities were added, so they are read by name.
    A day can have other maturities and no 3-month yield."""
    rows = csv.DictReader(io.StringIO(text))
    if THREE_MONTH not in (rows.fieldnames or []):
        raise ValueError(f"no '{THREE_MONTH}' column")
    return {
        pd.Timestamp(datetime.strptime(row[DATE], "%m/%d/%Y")): float(row[THREE_MONTH]) / 100
        for row in rows
        if row[THREE_MONTH].strip()
    }
