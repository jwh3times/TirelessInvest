import { useId, useState, type FormEvent } from "react";
import { AuthError, AuthShell } from "../components/AuthShell";
import { setPassword, useAuth } from "../lib/auth";
import { supabase } from "../lib/supabase";

// An invited person arrives signed in from the invitation link, with no password yet. They set
// one here before using the app, so later sign-ins work.
export function SetPasswordPage() {
  const { session } = useAuth();
  const [password, setPasswordValue] = useState("");
  const [confirm, setConfirm] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const hintId = useId();
  const email = session?.user.email;

  async function submit(e: FormEvent) {
    e.preventDefault();
    if (password !== confirm) {
      setError("The passwords don't match.");
      return;
    }
    setBusy(true);
    setError(null);
    const message = await setPassword(password);
    setBusy(false);
    setError(message);
  }

  return (
    <AuthShell onSubmit={submit}>
      <div className="auth-head">
        <span className="auth-eyebrow">Invitation accepted</span>
        <h2>Welcome to TirelessInvest</h2>
        <p>
          Choose a password for{" "}
          {email ? <span className="mono auth-email">{email}</span> : "your account"}. You'll use it
          to sign in from now on.
        </p>
      </div>
      <AuthError message={error} />
      <div className="auth-field">
        <label>
          New password
          <input
            type="password"
            autoComplete="new-password"
            required
            minLength={8}
            aria-describedby={hintId}
            value={password}
            onChange={(e) => setPasswordValue(e.target.value)}
          />
        </label>
        <span id={hintId} className="hint">At least 8 characters</span>
      </div>
      <label>
        Confirm password
        <input
          type="password"
          autoComplete="new-password"
          required
          minLength={8}
          value={confirm}
          onChange={(e) => setConfirm(e.target.value)}
        />
      </label>
      <button type="submit" className="auth-submit" disabled={busy}>
        Set password and continue
      </button>
      <button type="button" className="link auth-out" onClick={() => supabase.auth.signOut()}>
        Not you? Sign out
      </button>
    </AuthShell>
  );
}
