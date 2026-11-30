import { useEffect, useId, useRef, useState } from "react";
import { Link, useLocation } from "react-router-dom";
import { useAuth } from "../lib/auth";
import { supabase } from "../lib/supabase";
import { AccountIcon } from "./icons";
import { ThemeChoice } from "./ThemeButton";

/** The desktop avatar: a disclosure holding your email, Account, Appearance and Sign out. */
export function AccountMenu() {
  const { me } = useAuth();
  const [open, setOpen] = useState(false);
  const root = useRef<HTMLDivElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const { pathname } = useLocation();
  const panelId = useId();

  // Any navigation closes it, including one that comes from outside the menu.
  useEffect(() => setOpen(false), [pathname]);

  // While open, Escape closes it and returns focus to the avatar; a click or focus elsewhere closes
  // it too.
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      setOpen(false);
      trigger.current?.focus();
    };
    const onPointer = (e: PointerEvent) => {
      if (!root.current?.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener("keydown", onKey);
    document.addEventListener("pointerdown", onPointer);
    return () => {
      document.removeEventListener("keydown", onKey);
      document.removeEventListener("pointerdown", onPointer);
    };
  }, [open]);

  return (
    <div className="account-menu" ref={root} onBlur={(e) => {
      if (!root.current?.contains(e.relatedTarget as Node | null)) setOpen(false);
    }}>
      <button ref={trigger} type="button" className="avatar" aria-label="Account menu"
        aria-expanded={open} aria-controls={panelId} onClick={() => setOpen(!open)}>
        <AccountIcon size={18} />
      </button>
      {open && (
        // Focusable, so a click on its text, or on a button in a browser that doesn't focus buttons
        // (Safari), keeps focus inside and the onBlur above leaves it open.
        <div className="account-panel card" id={panelId} tabIndex={-1}>
          <div className="account-email">
            <span className="muted small">Signed in as</span>
            <span className="mono">{me?.email}</span>
          </div>
          {/* Closes on click too: from /account itself the path doesn't change. */}
          <Link to="/account" className="menu-item" onClick={() => setOpen(false)}>Account</Link>
          <div className="menu-section">
            <ThemeChoice label="Appearance" />
          </div>
          <button type="button" className="menu-item sign-out" onClick={() => supabase.auth.signOut()}>
            Sign out
          </button>
        </div>
      )}
    </div>
  );
}
