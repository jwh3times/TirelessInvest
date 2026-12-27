"""The Treasury's daily 3-month yields (#275). The CSV bodies are cut from the files
home.treasury.gov served on 2026-12-26, and a year with no yields yet answers as it did then."""

from __future__ import annotations

from datetime import date

import httpx
import pandas as pd
import pytest

from tirelessinvest.market.treasury import TreasuryClient, TreasuryError

# Fewer maturities were published in 2000, so "3 Mo" is the second column, not the fifth.
YEAR_2000 = """Date,"3 Mo","6 Mo","1 Yr","2 Yr","3 Yr","5 Yr","7 Yr","10 Yr","20 Yr","30 Yr"
12/29/2000,5.89,5.70,5.32,5.11,5.06,4.99,5.16,5.12,5.59,5.46
12/28/2000,5.87,5.79,5.40,5.18,5.12,5.02,5.21,5.13,5.59,5.44
"""
YEAR_2008 = """Date,"1 Mo","3 Mo","6 Mo","1 Yr","2 Yr","3 Yr","5 Yr","7 Yr","10 Yr","20 Yr","30 Yr"
12/26/2008,0.01,0.03,0.23,0.38,0.89,1.08,1.51,1.80,2.16,2.91,2.61
12/24/2008,0.00,,0.23,0.40,0.90,1.14,1.54,1.83,2.20,2.94,2.63
12/23/2008,0.01,0.02,0.26,0.41,0.90,1.13,1.53,1.81,2.18,2.93,2.63
"""
YEAR_2026 = (
    'Date,"1 Mo","1.5 Month","2 Mo","3 Mo","4 Mo","6 Mo","1 Yr","2 Yr","3 Yr","5 Yr","7 Yr",'
    '"10 Yr","20 Yr","30 Yr"\n'
    "12/24/2026,4.35,4.44,4.48,4.46,4.57,4.66,4.77,4.85,4.85,4.86,4.93,5.04,5.46,5.43\n"
)
FILES = {"2000": YEAR_2000, "2008": YEAR_2008, "2026": YEAR_2026}


def treasury(today: date = date(2026, 12, 26)) -> TreasuryClient:
    """A client whose site serves `FILES` by year, and 404 with a web page for any other year."""

    def handler(request: httpx.Request) -> httpx.Response:
        year = request.url.params["field_tdr_date_value"]
        assert request.url.params["type"] == "daily_treasury_yield_curve"
        if year not in FILES:
            return httpx.Response(404, html="<!doctype html><html lang=en-us></html>")
        return httpx.Response(200, text=FILES[year], headers={"content-type": "text/csv"})

    http = httpx.Client(transport=httpx.MockTransport(handler))
    return TreasuryClient(http=http, today=lambda: today)


def test_reads_the_three_month_yield_wherever_its_column_is():
    early = treasury().three_month_yields(2000, 2000)
    late = treasury().three_month_yields(2026, 2026)
    # Yields are published in percent, newest first; they come back as fractions, oldest first.
    assert early.to_dict() == pytest.approx(
        {pd.Timestamp("2000-12-28"): 0.0587, pd.Timestamp("2000-12-29"): 0.0589}
    )
    assert list(early.index) == sorted(early.index)
    assert late.to_dict() == pytest.approx({pd.Timestamp("2026-12-24"): 0.0446})


def test_leaves_out_a_day_with_no_yield():
    yields = treasury().three_month_yields(2008, 2008)
    assert [d.date().isoformat() for d in yields.index] == ["2008-12-23", "2008-12-26"]


def _refuses(request: httpx.Request) -> httpx.Response:
    raise httpx.ConnectError("connection refused", request=request)


@pytest.mark.parametrize(
    "respond",
    [
        _refuses,
        # An error is an error even when its body reads as a file.
        lambda request: httpx.Response(503, text=YEAR_2026),
        lambda request: httpx.Response(404, html="<!doctype html><html lang=en-us></html>"),
        # A page in place of the file, and a file without the column.
        lambda request: httpx.Response(200, html="<!doctype html><html lang=en-us></html>"),
        lambda request: httpx.Response(200, text='Date,"1 Mo"\n12/24/2026,4.35\n'),
        lambda request: httpx.Response(200, text='Date,"3 Mo"\n12/24/2026,N/A\n'),
        lambda request: httpx.Response(200, text='Date,"1 Mo","3 Mo"\n12/24/2026,4.35'),
    ],
    ids=[
        "unreachable",
        "server-error",
        "missing-year",
        "web-page",
        "no-column",
        "not-a-number",
        "cut-short",
    ],
)
def test_anything_but_a_file_of_yields_is_one_kind_of_error(respond):
    http = httpx.Client(transport=httpx.MockTransport(respond))
    client = TreasuryClient(http=http, today=lambda: date(2026, 12, 26))
    with pytest.raises(TreasuryError, match="2026"):
        client.three_month_yields(2026, 2026)


@pytest.mark.parametrize(
    ("today", "excused"),
    [
        (date(2027, 1, 1), True),
        (date(2027, 1, 7), True),
        (date(2027, 1, 8), False),
        (date(2027, 2, 1), False),
    ],
)
def test_a_new_year_may_have_no_file_for_its_first_week_only(today, excused):
    client = treasury(today=today)
    if excused:
        yields = client.three_month_yields(2026, 2027)
        assert [d.date() for d in yields.index] == [date(2026, 12, 24)]
    else:
        with pytest.raises(TreasuryError, match="2027"):
            client.three_month_yields(2026, 2027)


def test_the_first_week_excuses_only_the_new_year_and_only_its_missing_file():
    new_year = date(2027, 1, 2)
    with pytest.raises(TreasuryError, match="2025"):
        treasury(today=new_year).three_month_yields(2025, 2025)
    down = httpx.Client(transport=httpx.MockTransport(lambda request: httpx.Response(503)))
    with pytest.raises(TreasuryError, match="2027"):
        TreasuryClient(http=down, today=lambda: new_year).three_month_yields(2027, 2027)
