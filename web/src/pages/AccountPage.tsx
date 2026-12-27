import { useMutation, useQuery } from "@tanstack/react-query";
import { useState, type FormEvent } from "react";
import { ThemePicker } from "../components/ThemeButton";
import { send } from "../lib/api";
import { meQuery, useAuth } from "../lib/auth";
import { date } from "../lib/format";
import { supabase } from "../lib/supabase";
import type { Me } from "../lib/types";

export function AccountPage() {
  const { session } = useAuth();
  // Observed here as well as in AuthProvider, so each visit refetches the saved-backtest count.
  const me = useQuery(meQuery(session?.user.id));
  const email = me.data?.email ?? "";

  return (
    <div className="acct">
      <section className="result-header">
        <div className="result-title">
          {/* On a phone the top bar's h1 already says Account. */}
          <h2 className="desktop-only">Account</h2>
          <p className="sec acct-intro">
            Signed in as <span className="mono acct-email">{email || session?.user.email}</span>
          </p>
        </div>
      </section>

      <section className="card acct-panel" aria-labelledby="account-profile">
        <h3 id="account-profile">Profile</h3>
        {me.error ? (
          <p className="error">Couldn't load your account: {me.error.message}</p>
        ) : me.data ? (
          <Profile me={me.data} invited={!!session?.user.invited_at} />
        ) : (
          <p className="muted">Loading…</p>
        )}
      </section>

      <section className="card acct-panel" aria-labelledby="account-appearance">
        <div>
          <h3 id="account-appearance">Appearance</h3>
          <p className="sec small acct-note">
            Saved in this browser. System follows your device's light or dark setting.
          </p>
        </div>
        <ThemePicker labelledBy="account-appearance" />
      </section>

      <DeleteAccount email={email} isAdmin={me.data?.is_admin ?? false} />
    </div>
  );
}

function Profile({ me, invited }: { me: Me; invited: boolean }) {
  return (
    <dl className="acct-rows">
      <div>
        <dt>Email</dt>
        <dd className="mono">{me.email}</dd>
      </div>
      <div>
        <dt>Member since</dt>
        <dd className="mono">{date(me.created_at)}</dd>
      </div>
      <div>
        <dt>What you can do</dt>
        <dd>
          {me.permissions.length ? (
            <ul className="pills acct-pills">
              {me.permissions.map((p) => (
                <li key={p} className="pill mono">{p}</li>
              ))}
            </ul>
          ) : (
            // A user with no permissions is suspended (GLOSSARY.md); "None" says only that.
            <span className="sec">None</span>
          )}
        </dd>
      </div>
      <div>
        <dt>Saved backtests</dt>
        <dd className="mono">{me.backtest_count}</dd>
      </div>
      <div>
        <dt>Password</dt>
        {/* An invited user sets theirs on the set-password page; any other account had one
            when it was created. */}
        <dd className="sec">
          {invited ? "Set when you accepted your invitation" : "Set when your account was created"}
        </dd>
      </div>
    </dl>
  );
}

function DeleteAccount({ email, isAdmin }: { email: string; isAdmin: boolean }) {
  const [typed, setTyped] = useState("");
  // The server checks the confirmation too; matching here only enables the button.
  const confirmed = email !== "" && typed.trim().toLowerCase() === email.toLowerCase();

  const remove = useMutation({
    mutationFn: () => send<void>("/me", "DELETE", { confirm_email: typed }),
    // The account is gone, and Supabase revoked its refresh token with it. Clear the session
    // in this browser only: a global sign-out would ask Supabase about a user that no longer
    // exists.
    onSuccess: () => supabase.auth.signOut({ scope: "local" }),
  });

  function submit(e: FormEvent) {
    e.preventDefault();
    if (confirmed) remove.mutate();
  }

  return (
    <section className="card acct-panel acct-danger" aria-labelledby="account-delete">
      <h3 id="account-delete">Delete your account</h3>
      {isAdmin ? (
        <p className="sec acct-note">The admin account can't be deleted from the app.</p>
      ) : (
        <form className="form" onSubmit={submit}>
          <p className="acct-note">
            Deleting your account is immediate and permanent. Your saved backtests, saved mixes, permissions
            and settings are removed, and you're signed out. It can't be undone.
          </p>
          <label>
            Type your email address to confirm
            <input
              type="email"
              autoComplete="off"
              className="mono acct-confirm"
              value={typed}
              onChange={(e) => setTyped(e.target.value)}
            />
          </label>
          {remove.error && <p className="error">{remove.error.message}</p>}
          <button type="submit" className="danger" disabled={!confirmed || remove.isPending}>
            {remove.isPending ? "Deleting…" : "Delete my account"}
          </button>
        </form>
      )}
    </section>
  );
}
