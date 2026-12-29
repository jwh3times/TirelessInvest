// New backtest (#143). Its starting values come from the address: `?from=<id>` duplicates a saved
// run (Duplicate & edit), `?template=<key>` fills in a template (#144), `?strategy=` and
// `?universe=` select those (links from elsewhere in the app), and anything else starts from the
// defaults. A finished run opens its result page.
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { type ReactNode, useState } from "react";
import { Link, useLocation, useNavigate, useSearchParams } from "react-router-dom";
import { BacktestForm } from "../components/BacktestForm";
import { SavedMixesOnly } from "../components/SavedMixes";
import { api, send } from "../lib/api";
import { useAuth } from "../lib/auth";
import { ago } from "../lib/format";
import {
  defaultForm,
  type Prefill,
  type PrefillContext,
  prefillFromQuery,
  prefillFromRun,
  prefillFromTemplate,
} from "../lib/labPrefill";
import type { BacktestRecord, BacktestRequest, Catalog } from "../lib/types";

/** Today in the user's time zone, as `YYYY-MM-DD`. */
function localToday(): string {
  const d = new Date();
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

interface Start extends Prefill {
  /** Where the values came from, when that's a saved run. */
  banner: ReactNode;
}

function startFrom(
  query: URLSearchParams,
  source: { data?: BacktestRecord; error: Error | null },
  ctx: PrefillContext,
): Start {
  const fromId = query.get("from");
  const templateKey = query.get("template");
  if (!fromId && templateKey) {
    const template = ctx.catalog.templates.find((t) => t.key === templateKey);
    return {
      ...prefillFromTemplate(templateKey, ctx),
      banner: template && (
        <>
          Started from the template <strong>{template.name}</strong>. Change anything before you
          run it.
        </>
      ),
    };
  }
  if (!fromId) return { ...prefillFromQuery(query, ctx), banner: null };
  if (!source.data) {
    return {
      form: defaultForm(ctx),
      notes: [],
      banner: <>That run couldn't be opened ({source.error?.message}), so the form starts fresh.</>,
    };
  }
  const prefill = prefillFromRun(source.data.report.config, ctx);
  return {
    ...prefill,
    banner: (
      <>
        Started from <Link to={`/backtests/${fromId}`}>{source.data.name || "a saved run"}</Link>,
        saved {ago(source.data.created_at)}
        {source.data.old_scoring
          ? " with old scoring. Run it again to rank it: cash now earns the T-bill rate and Sharpe is measured above it, so its figures will differ."
          : prefill.notes.length ? "." : ". Run it unchanged to get the same result, or change anything first."}
      </>
    ),
  };
}

export function LabPage() {
  const { me } = useAuth();
  const queryClient = useQueryClient();
  const navigate = useNavigate();
  const { search } = useLocation();
  const [query] = useSearchParams();
  const fromId = query.get("from");
  const catalog = useQuery({ queryKey: ["catalog"], queryFn: () => api<Catalog>("/catalog") });
  // The same query the result page makes, so a duplicate from there needs no second fetch.
  const source = useQuery({
    queryKey: ["backtests", fromId],
    queryFn: () => api<BacktestRecord>(`/backtests/${fromId}`),
    enabled: !!fromId,
  });
  const run = useMutation({
    mutationFn: (req: BacktestRequest) => send<BacktestRecord>("/backtests", "POST", req),
    onSuccess: (record) => {
      // The result page opens on the record just returned; every other list or count refetches.
      queryClient.setQueryData(["backtests", record.id], record);
      queryClient.invalidateQueries({
        queryKey: ["backtests"],
        predicate: (q) => q.queryKey[1] !== record.id,
      });
      navigate(`/backtests/${record.id}`);
    },
  });

  if (catalog.isLoading || source.isLoading) return <p className="muted">Loading…</p>;
  if (catalog.error) return <p className="error">{catalog.error.message}</p>;
  if (!me?.permissions.includes("backtest:run")) {
    return (
      <div className="card">
        <p>Your account can't run backtests yet. Ask the admin.</p>
        <SavedMixesOnly leveragedSymbols={catalog.data?.leveraged_funds} />
      </div>
    );
  }

  const ctx: PrefillContext = {
    catalog: catalog.data!,
    canUseCustomUniverse: me.permissions.includes("backtest:custom_universe"),
    today: localToday(),
  };
  return (
    <LabStart
      // A new address starts the form over from its own values.
      key={me.id + search}
      start={() => startFrom(query, source, ctx)}
      ctx={ctx}
      busy={run.isPending}
      error={run.error?.message ?? null}
      onSubmit={(req) => run.mutate(req)}
    />
  );
}

/** The form with its starting values, taken once per address: a later refetch of the source run
 *  can't change the banner without changing the form. */
function LabStart({ start, ctx, busy, error, onSubmit }: {
  start: () => Start;
  ctx: PrefillContext;
  busy: boolean;
  error: string | null;
  onSubmit: (req: BacktestRequest) => void;
}) {
  const [{ form, notes, banner }] = useState(start);
  return (
    <div className="lab-page">
      {(banner || notes.length > 0) && (
        <div className="card lab-banner small" role="status">
          {banner && <p>{banner}</p>}
          {notes.map((n) => <p key={n} className="warn-text">{n}</p>)}
        </div>
      )}
      <BacktestForm
        catalog={ctx.catalog}
        initial={form}
        today={ctx.today}
        canUseCustomUniverse={ctx.canUseCustomUniverse}
        busy={busy}
        error={error}
        onSubmit={onSubmit}
      />
    </div>
  );
}
