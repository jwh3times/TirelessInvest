-- Only the descriptions change. A rollback keeps the wider wording and the same grants.
update public.permissions
set description = 'Run backtests on presets and mixes of symbols from unbiased presets'
where key = 'backtest:run';

update public.permissions
set description = 'Run backtests on custom symbol lists and use other symbols in mixes'
where key = 'backtest:custom_universe';
