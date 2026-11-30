import { Link } from "react-router-dom";
import { AccountIcon, AdminIcon, ChevronIcon } from "../components/icons";
import { ThemeChoice } from "../components/ThemeButton";
import { useAuth } from "../lib/auth";
import { releaseLabel } from "../lib/release";
import { supabase } from "../lib/supabase";

/** The phone's More tab: what the desktop account menu holds, plus Admin for the admin. */
export function MorePage() {
  const { me } = useAuth();
  return (
    <div className="more">
      <div className="more-who">
        <span className="avatar" aria-hidden="true"><AccountIcon size={20} /></span>
        <span className="mono">{me?.email}</span>
      </div>

      <nav aria-label="More" className="more-list card">
        <Link to="/account">
          <AccountIcon /><span>Account</span><ChevronIcon size={16} />
        </Link>
        {/* Hiding the entry is cosmetic; the API enforces admin on every /admin call. */}
        {me?.is_admin && (
          <Link to="/admin">
            <AdminIcon /><span>Admin</span><ChevronIcon size={16} />
          </Link>
        )}
      </nav>

      <section className="more-section">
        <ThemeChoice label="Appearance" />
        <span className="hint">System follows your device's light or dark setting.</span>
      </section>

      <button type="button" className="ghost sign-out" onClick={() => supabase.auth.signOut()}>
        Sign out
      </button>

      <p className="muted small">Release <span className="mono">{releaseLabel}</span></p>
    </div>
  );
}
