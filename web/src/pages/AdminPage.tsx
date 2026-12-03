// Admin (#140), after the Admin board: summary tiles over the users table, flag cards whose
// override pills keep their flip and remove controls, and the audit log as plain text.
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useState, type FormEvent } from "react";
import { PageTabs, useTabParam } from "../components/PageTabs";
import { adminSummary, auditText, emailsById, isoDay, isSuspended, lastSignIn } from "../lib/adminView";
import { api, send } from "../lib/api";
import { dateTime } from "../lib/format";
import type { AdminUser, AuditEntry, Flag, Permission } from "../lib/types";

const TABS = [
  { key: "users", label: "Users & permissions" },
  { key: "flags", label: "Feature flags" },
  { key: "audit", label: "Audit log" },
] as const;

export function AdminPage() {
  const [tab, setTab] = useTabParam(TABS);
  return (
    <div className="admin">
      <section className="result-header">
        <div className="result-title">
          <div className="admin-title">
            {/* On a phone the top bar's h1 already says Admin. */}
            <h2 className="desktop-only">Admin</h2>
            <span className="pill">Owner only</span>
          </div>
          <p className="sec admin-intro">
            Every change here is checked by the API and written to the audit log.
          </p>
        </div>
        <PageTabs id="admin" label="Admin sections" tabs={TABS} tab={tab} onPick={setTab} />
      </section>
      <div id="admin-panel" role="tabpanel" aria-labelledby={`admin-tab-${tab}`}>
        {tab === "users" && <UsersPanel />}
        {tab === "flags" && <FlagsPanel />}
        {tab === "audit" && <AuditPanel />}
      </div>
    </div>
  );
}

function useInvalidate() {
  const qc = useQueryClient();
  return (...keys: string[]) => keys.forEach((k) => qc.invalidateQueries({ queryKey: [k] }));
}

const usersQuery = { queryKey: ["admin-users"], queryFn: () => api<AdminUser[]>("/admin/users") };

function UsersPanel() {
  const invalidate = useInvalidate();
  const users = useQuery(usersQuery);
  const perms = useQuery({
    queryKey: ["admin-permissions"],
    queryFn: () => api<Permission[]>("/admin/permissions"),
  });
  const save = useMutation({
    mutationFn: ({ userId, permissions }: { userId: string; permissions: string[] }) =>
      send(`/admin/users/${userId}/permissions`, "PUT", { permissions }),
    onSuccess: () => invalidate("admin-users", "admin-audit"),
  });

  if (users.isLoading || perms.isLoading) return <p className="muted">Loading…</p>;
  const loadError = users.error ?? perms.error;
  if (loadError) return <p className="error">{loadError.message}</p>;

  function toggle(user: AdminUser, key: string, on: boolean) {
    const next = on ? [...user.permissions, key] : user.permissions.filter((p) => p !== key);
    save.mutate({ userId: user.id, permissions: next });
  }

  const summary = adminSummary(users.data!);
  const defaults = perms.data!.filter((p) => p.granted_by_default).map((p) => p.key);
  return (
    <section className="admin-section" aria-label="Users and permissions">
      <dl className="admin-tiles">
        <Tile label="Users" value={summary.users} />
        <Tile label="Active this week" value={summary.activeThisWeek} />
        <Tile label="Backtests saved" value={summary.backtestsSaved} />
        <Tile label="Suspended" value={summary.suspended} note="No permissions left" />
      </dl>
      {save.error && <p className="error">{save.error.message}</p>}
      <div className="card admin-table">
        <table className="table">
          <thead>
            <tr>
              <th>User</th><th>Joined</th><th>Last sign-in</th><th className="num">Backtests</th>
              {perms.data!.map((p) => (
                <th key={p.key} title={p.description} className="center-text">{p.key}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {users.data!.map((u) => (
              <tr key={u.id}>
                <td>
                  <span className="mono">{u.email}</span>
                  {u.is_admin && <span className="pill admin-pill accent">admin</span>}
                  {isSuspended(u) && <span className="pill admin-pill">suspended</span>}
                </td>
                <td className="mono sec">{isoDay(u.created_at)}</td>
                <td className="mono sec" title={u.last_sign_in_at ? dateTime(u.last_sign_in_at) : undefined}>
                  {lastSignIn(u.last_sign_in_at)}
                </td>
                <td className="num">{u.backtest_count}</td>
                {perms.data!.map((p) => (
                  <td key={p.key} className="center-text">
                    {u.is_admin ? (
                      <span className="muted small" title="The admin holds every permission">all</span>
                    ) : (
                      <input type="checkbox" className="admin-check" aria-label={`${p.key} for ${u.email}`}
                        checked={u.permissions.includes(p.key)} disabled={save.isPending}
                        onChange={(e) => toggle(u, p.key, e.target.checked)} />
                    )}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className="sec admin-note">
        New users get the default permissions ({defaults.join(", ") || "none"}). Removing all of a
        user's permissions suspends them. Invitations are sent from Supabase, not from here.
      </p>
    </section>
  );
}

function Tile({ label, value, note }: { label: string; value: number; note?: string }) {
  return (
    <div className="tile">
      <dt className="tile-label">{label}</dt>
      <dd className="tile-value">{value}</dd>
      {note && <dd className="sec admin-tile-note">{note}</dd>}
    </div>
  );
}

function FlagsPanel() {
  const invalidate = useInvalidate();
  const flags = useQuery({ queryKey: ["admin-flags"], queryFn: () => api<Flag[]>("/admin/flags") });
  const users = useQuery(usersQuery);
  const done = () => invalidate("admin-flags", "admin-audit", "me", "catalog");
  const update = useMutation({
    mutationFn: ({ key, enabled }: { key: string; enabled: boolean }) =>
      send(`/admin/flags/${encodeURIComponent(key)}`, "PATCH", { enabled }),
    onSuccess: done,
  });
  const remove = useMutation({
    mutationFn: (key: string) => send(`/admin/flags/${encodeURIComponent(key)}`, "DELETE"),
    onSuccess: done,
  });
  const setOverride = useMutation({
    mutationFn: ({ key, userId, enabled }: { key: string; userId: string; enabled: boolean | null }) =>
      enabled === null
        ? send(`/admin/flags/${encodeURIComponent(key)}/overrides/${userId}`, "DELETE")
        : send(`/admin/flags/${encodeURIComponent(key)}/overrides/${userId}`, "PUT", { enabled }),
    onSuccess: done,
  });
  const create = useMutation({
    mutationFn: (body: { key: string; description: string }) => send("/admin/flags", "POST", body),
    onSuccess: done,
  });
  const [newKey, setNewKey] = useState("");
  const [newDesc, setNewDesc] = useState("");

  if (flags.isLoading) return <p className="muted">Loading…</p>;
  if (flags.error) return <p className="error">{flags.error.message}</p>;
  const error = update.error ?? remove.error ?? setOverride.error ?? create.error;

  function submitNew(e: FormEvent) {
    e.preventDefault();
    create.mutate({ key: newKey.trim(), description: newDesc.trim() },
      { onSuccess: () => { setNewKey(""); setNewDesc(""); } });
  }

  return (
    <section className="admin-section" aria-label="Feature flags">
      {error && <p className="error">{error.message}</p>}
      {flags.data!.map((f) => (
        <article className="card admin-flag" key={f.key}>
          <div className="admin-flag-head">
            <div className="admin-flag-name">
              <h3 className="mono" id={`flag-${f.key}`}>{f.key}</h3>
              <p className="sec">{f.description}</p>
            </div>
            <div className="admin-flag-actions">
              <button type="button" className="switch-button admin-switch" role="switch"
                aria-checked={f.enabled} aria-labelledby={`flag-${f.key} flag-${f.key}-state`}
                disabled={update.isPending}
                onClick={() => update.mutate({ key: f.key, enabled: !f.enabled })}>
                <span className="switch-track" aria-hidden="true"><span /></span>
                {/* Named by the flag's key and these words, so each switch says which flag it is. */}
                <span id={`flag-${f.key}-state`}>{f.enabled ? "On for everyone" : "Off globally"}</span>
              </button>
              <button type="button" className="ghost danger-text" aria-label={`Delete ${f.key}`}
                onClick={() => confirm(`Delete flag ${f.key}? Code that checks it will treat it as off.`)
                  && remove.mutate(f.key)}>
                Delete
              </button>
            </div>
          </div>
          <Overrides flag={f} users={users.data ?? []} busy={setOverride.isPending}
            onSet={(userId, enabled) => setOverride.mutate({ key: f.key, userId, enabled })} />
        </article>
      ))}
      <form className="card admin-new-flag" onSubmit={submitNew}>
        <label className="admin-new-key">
          New flag key
          <input className="mono" value={newKey} placeholder="strategy.my_idea" required
            onChange={(e) => setNewKey(e.target.value)} />
        </label>
        <label className="admin-new-desc">
          Description
          <input value={newDesc} placeholder="What it gates" required
            onChange={(e) => setNewDesc(e.target.value)} />
        </label>
        <button type="submit" disabled={create.isPending}>Create</button>
      </form>
      <p className="sec admin-note">
        A flag only does something once code checks it. Strategies declare their flag in the API
        (e.g. <span className="mono">strategy.mean_reversion</span>).
      </p>
    </section>
  );
}

function Overrides({ flag, users, busy, onSet }: {
  flag: Flag;
  users: AdminUser[];
  busy: boolean;
  onSet: (userId: string, enabled: boolean | null) => void;
}) {
  const [userId, setUserId] = useState("");
  const candidates = users.filter((u) => !flag.overrides.some((o) => o.user_id === u.id));
  return (
    <div className="admin-overrides">
      <span className="tile-label" id={`overrides-${flag.key}`}>Overrides</span>
      {flag.overrides.length > 0 ? (
        <ul className="pills" aria-labelledby={`overrides-${flag.key}`}>
          {flag.overrides.map((o) => (
            <li key={o.user_id} className="pill admin-override">
              <span><span className="mono">{o.email}</span> · {o.enabled ? "on" : "off"}</span>
              <button type="button" className="pill-button" disabled={busy}
                aria-label={`Flip ${o.email}'s override of ${flag.key} to ${o.enabled ? "off" : "on"}`}
                title="Flip" onClick={() => onSet(o.user_id, !o.enabled)}>
                Flip
              </button>
              <button type="button" className="pill-button" disabled={busy}
                aria-label={`Remove ${o.email}'s override of ${flag.key}`}
                title="Remove" onClick={() => onSet(o.user_id, null)}>
                ×
              </button>
            </li>
          ))}
        </ul>
      ) : (
        <span className="muted small">None</span>
      )}
      <div className="admin-override-add">
        <select value={userId} onChange={(e) => setUserId(e.target.value)}
          aria-label={`User to override ${flag.key} for`}>
          <option value="">Override for a user…</option>
          {candidates.map((u) => <option key={u.id} value={u.id}>{u.email}</option>)}
        </select>
        <button type="button" className="ghost" disabled={!userId || busy}
          onClick={() => { onSet(userId, !flag.enabled); setUserId(""); }}>
          Turn {flag.enabled ? "off" : "on"} for them
        </button>
      </div>
    </div>
  );
}

function AuditPanel() {
  const q = useQuery({ queryKey: ["admin-audit"], queryFn: () => api<AuditEntry[]>("/admin/audit") });
  // The log names users by id; the users list turns those into emails.
  const users = useQuery(usersQuery);
  if (q.isLoading) return <p className="muted">Loading…</p>;
  if (q.error) return <p className="error">{q.error.message}</p>;
  const emails = emailsById(users.data ?? []);
  return (
    <section className="card admin-table" aria-label="Audit log">
      <table className="table">
        <thead><tr><th>When</th><th>Who</th><th>Action</th><th>Target</th><th>Details</th></tr></thead>
        <tbody>
          {q.data!.map((a) => {
            const text = auditText(a, emails);
            return (
              <tr key={a.id}>
                <td className="mono sec">{dateTime(a.created_at)}</td>
                <td className="mono">{a.actor_email ?? "–"}</td>
                <td><span className="pill mono">{a.action}</span></td>
                <td className="mono">{text.target}</td>
                <td className="sec admin-detail">{text.detail}</td>
              </tr>
            );
          })}
        </tbody>
      </table>
      {q.data!.length === 0 && <p className="muted admin-empty">No admin changes yet.</p>}
    </section>
  );
}
