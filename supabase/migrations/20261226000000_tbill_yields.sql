-- The US Treasury's daily 3-month yields (#275): what uninvested cash earns, and what Sharpe,
-- Sortino and alpha measure a return against. The price sync keeps them current. A day the
-- Treasury published no yield has no row.
--
-- Additive: the previous release never reads this table, and no saved backtest is rewritten.

create table public.tbill_yields (
  date date primary key,
  annual_yield double precision not null -- a fraction: 0.0446 is 4.46%
);

alter table public.tbill_yields enable row level security;
revoke all on public.tbill_yields from anon, authenticated;
