export type Rebalance = "never" | "daily" | "weekly" | "monthly" | "quarterly";

export interface Me {
  id: string;
  email: string | null;
  is_admin: boolean;
  permissions: string[];
  flags: Record<string, boolean>;
  /** When the account was created, as an ISO timestamp. */
  created_at: string;
  /** How many backtests the user has saved. */
  backtest_count: number;
}

export interface JsonSchemaProp {
  type?: string;
  anyOf?: JsonSchemaProp[];
  title?: string;
  description?: string;
  default?: unknown;
  minimum?: number;
  maximum?: number;
}

export interface StrategyInfo {
  key: string;
  label: string;
  description: string;
  default_rebalance: Rebalance;
  params_schema: { properties?: Record<string, JsonSchemaProp> };
  available: boolean;
  supports_mix?: boolean;
}

export interface UniverseInfo {
  key: string;
  label: string;
  description: string;
  symbols: string[];
  survivorship_biased: boolean;
  /** Each symbol's first trading day with stored prices, as `YYYY-MM-DD`; null when it isn't
   *  known, as under synthetic prices. */
  first_dates: Record<string, string | null>;
}

export interface RiskSettings {
  max_position_weight: number;
  target_volatility: number | null;
  vol_lookback_days: number;
  cash_buffer: number;
}

export interface Catalog {
  leveraged_funds?: string[];
  strategies: StrategyInfo[];
  universes: UniverseInfo[];
  risk_levels: { level: number; label: string; settings: RiskSettings }[];
  /** The dial's default level: New backtest starts on it, and Research highlights it. */
  default_risk_level: number;
  default_costs: { fee_bps: number; slippage_bps: number };
  /** New backtest's starting points, each a complete set of form values. */
  templates: TemplateInfo[];
  /** The long bear markets, peak to trough as `YYYY-MM`: a result whose data window spans
   *  neither says so. */
  long_bear_markets: { peak: string; trough: string }[];
}

/** A template: a backtest request without its end date, which the form sets to today. */
export interface TemplateInfo {
  key: string;
  name: string;
  description: string;
  config: Omit<BacktestRequest, "name" | "end_date" | "universe" | "rebalance"> & {
    universe: { preset: string };
    rebalance: Rebalance;
  };
}

export interface Mix {
  holdings: { symbol: string; fraction: number }[];
  name?: string | null;
}

export interface SavedMix extends Mix {
  id: string;
  name: string;
  updated_at: string;
  unavailable_reason?: string;
}

export interface BacktestRequest {
  name?: string | null;
  strategy: string;
  params: Record<string, unknown>;
  universe: { preset: string } | { symbols: string[] } | { mix: Mix };
  start_date: string;
  end_date: string;
  starting_cash: number;
  rebalance?: Rebalance | null;
  risk_level: number;
  /** Set on backtests saved on the old 1–5 dial; their explicit `risk` holds that level's settings. */
  legacy_risk_level?: number | null;
  /** Explicit risk settings, which override `risk_level`. */
  risk?: RiskSettings | null;
  costs: { fee_bps: number; slippage_bps: number };
  /** Skip trades smaller than this fraction of equity; the API defaults it. */
  rebalance_threshold?: number;
  benchmark: string;
  /** Report the last N years separately, as a holdout. */
  holdout_years?: number | null;
}

/** A run's configuration as its report saves it: the request the API ran, with the rebalance and
 *  risk settings it resolved and the universe's symbols. */
export interface RunConfig
  extends Omit<BacktestRequest, "name" | "universe" | "rebalance" | "risk"> {
  universe: { preset?: string | null; symbols?: string[] | null; mix?: Mix | null };
  mix_label?: string;
  rebalance: Rebalance;
  risk: RiskSettings;
  symbols: string[];
}

export type Metrics = Record<string, number | null>;

/** The API's risk-adjusted judgement of a strategy against its benchmark, over the same dates. */
export interface Verdict {
  /** False when a Sharpe ratio is undefined: a return that never strays from the T-bill rate. */
  comparable: boolean;
  /** Higher Sharpe than the benchmark's; null when no comparison is possible. */
  better_risk_adjusted: boolean | null;
  sharpe: number | null;
  benchmark_sharpe: number | null;
  /** Strategy CAGR minus benchmark CAGR, as context for the verdict. */
  cagr_difference: number | null;
}

/** The period a backtest actually had price data for, which can start after the requested date. */
export interface DataWindow {
  first_date: string;
  last_date: string;
  /** Set when the period spans neither the 2000–02 nor the 2008–09 bear market. */
  notice: string | null;
}

/** `GET /status`: how fresh and how long the stored prices are. */
export interface PriceStatus {
  /** When every tracked symbol had last synced (the last complete nightly sync); null before
   *  the first. */
  last_synced_at: string | null;
  /** The earliest to the latest stored day; null when no price is stored. */
  data_window: DataWindow | null;
}

/** One stretch of a backtest with a holdout, measured over its own dates against the benchmark. */
export interface HoldoutSection {
  first_date: string;
  last_date: string;
  summary: Metrics;
  benchmark: { summary: Metrics };
  verdict: Verdict;
}

export interface Report {
  config: RunConfig;
  summary: Metrics;
  benchmark: { symbol: string; summary: Metrics };
  verdict: Verdict;
  data_window: DataWindow;
  /** Set when the request held out its last years; absent on reports saved before holdouts. */
  in_sample?: HoldoutSection | null;
  holdout?: HoldoutSection | null;
  series: {
    dates: string[];
    equity: number[];
    benchmark: (number | null)[];
    drawdown: number[];
    benchmark_drawdown: (number | null)[];
    exposure: number[];
  };
  monthly_returns: { month: string; return: number }[];
  trades: {
    date: string;
    symbol: string;
    side: "buy" | "sell";
    shares: number;
    price: number;
    notional: number;
    fee: number;
    reason: string;
  }[];
  trades_truncated: boolean;
  final_positions: { symbol: string; shares: number; value: number; weight: number }[];
  final_cash: number;
  warnings: string[];
}

export interface BacktestRecord {
  leveraged?: boolean;
  id: string;
  name: string | null;
  created_at: string;
  duration_ms: number;
  /** Saved before cash earned the T-bill rate and Sharpe measured the return above it (#275): it
   *  keeps its figures and its verdict, and is never ranked. */
  old_scoring: boolean;
  report: Report;
}

export interface BacktestListItem {
  leveraged?: boolean;
  id: string;
  name: string | null;
  strategy: string;
  created_at: string;
  duration_ms: number;
  universe: RunConfig["universe"];
  mix_label?: string;
  start_date: string;
  end_date: string;
  starting_cash: string;
  risk_level: number;
  legacy_risk_level: number | null;
  /** The last N years reported separately; null for a run with no holdout. */
  holdout_years: number | null;
  /** On a survivorship-biased preset universe: never ranked, and never badged better or worse. */
  biased: boolean;
  /** On the user's own symbol list rather than a preset. */
  custom: boolean;
  /** As `BacktestRecord.old_scoring`: never ranked, and never badged better or worse. */
  old_scoring: boolean;
  summary: Metrics;
  verdict: Verdict;
}

/** One page of the caller's backtests, newest first, with how many match the filters. */
export interface BacktestPage {
  items: BacktestListItem[];
  total: number;
}

/** History's filters, as the list endpoint and the page's URL take them. */
export interface HistoryFilters {
  q?: string;
  strategy?: string;
  /** A preset universe's key, or "custom". */
  universe?: string;
  verdict?: "better" | "worse";
}

/** One run in a comparison. Its figures are re-measured over the shared dates, so they differ
 *  from what its own result page shows; they are null when the runs share no dates. */
export interface ComparedRun {
  leveraged?: boolean;
  id: string;
  name: string | null;
  strategy: string;
  created_at: string;
  config: RunConfig;
  biased: boolean;
  custom: boolean;
  /** Its growth is one in which cash earned nothing, though its figures here are today's. */
  old_scoring: boolean;
  /** Not biased, without old scoring and with a Sharpe edge: only ranked runs are ordered by
   *  their edge. */
  ranked: boolean;
  /** The run's own data window, before cutting to the shared dates. */
  window: { first_date: string; last_date: string };
  summary: Metrics | null;
  verdict: Verdict | null;
  sharpe_edge: number | null;
  /** Growth of $10,000 and drawdown, a value for each of the comparison's dates. */
  growth: number[] | null;
  drawdown: number[] | null;
}

/** Two to four runs over the dates they all share: ranked runs first, biased runs after them, and
 *  runs with old scoring last. */
export interface Comparison {
  /** Null when the runs share no dates; then no run carries figures. */
  shared_window: DataWindow | null;
  dates: string[];
  benchmark: { symbol: string; summary: Metrics; growth: number[]; drawdown: number[] } | null;
  runs: ComparedRun[];
}

/** A saved run's identity, as the summary names its top runs. */
export interface RunRef {
  id: string;
  name: string | null;
}

/** A run in the summary's ranking, or beside it when biased or with old scoring. */
export interface RankedRun extends RunRef {
  leveraged?: boolean;
  mix_label?: string;
  strategy: string;
  /** A preset's key, "custom" or "mix". */
  universe: string;
  biased: boolean;
  custom: boolean;
  old_scoring: boolean;
  holdout_years: number | null;
  /** Over the run's whole period; null when its verdict isn't comparable. */
  sharpe_edge: number | null;
  created_at: string;
}

/** How the caller's runs with one strategy have gone. The best edge and the runs that beat the
 *  benchmark count ranked runs only. */
export interface StrategyFigures {
  runs: number;
  ranked: number;
  /** How many of the runs have old scoring, and so are not ranked. */
  old_scoring: number;
  beat_benchmark: number;
  best_sharpe_edge: number | null;
}

/** One strategy × universe the caller has tried. A biased cell's edge is never a ranking. */
export interface GridCell {
  strategy: string;
  universe: string;
  biased: boolean;
  runs: number;
  /** How many of the runs have old scoring; the best edge is among the rest. */
  old_scoring: number;
  best_sharpe_edge: number | null;
}

/** A run in the recent-activity feed: as the ranking shows it, with its verdicts. */
export interface FeedItem extends RankedRun {
  verdict: Verdict;
  /** Set when the run had a holdout. */
  holdout_verdict: Verdict | null;
}

/** The caller's research so far, over all of their runs (`GET /backtests/summary`). */
export interface ResearchSummary {
  /** Ranked runs, highest Sharpe edge first. */
  ranking: RankedRun[];
  /** Runs on survivorship-biased universes: never ranked, shown beside the ranking. */
  biased: RankedRun[];
  /** Runs with old scoring, on a biased universe or not: also never ranked. */
  old_scoring: RankedRun[];
  /** Keyed by strategy; a strategy the caller hasn't run is absent. */
  strategies: Record<string, StrategyFigures>;
  grid: GridCell[];
  /** The newest runs, newest first. */
  feed: FeedItem[];
  /** The two highest-ranked runs. */
  top_runs: RunRef[];
  /** The road to paper trading for the top-ranked run; null with no ranked run. */
  road: {
    run: RunRef;
    sharpe_edge: number;
    holdout_years: number | null;
    holdout_verdict: Verdict | null;
  } | null;
}

export interface AdminUser {
  id: string;
  email: string;
  created_at: string;
  last_sign_in_at: string | null;
  is_admin: boolean;
  permissions: string[];
  backtest_count: number;
}

export interface Permission {
  key: string;
  description: string;
  granted_by_default: boolean;
}

export interface Flag {
  key: string;
  description: string;
  enabled: boolean;
  updated_at: string;
  overrides: { user_id: string; email: string; enabled: boolean }[];
}

export interface AuditEntry {
  id: number;
  action: string;
  target: string;
  detail: Record<string, unknown>;
  created_at: string;
  actor_email: string | null;
}
