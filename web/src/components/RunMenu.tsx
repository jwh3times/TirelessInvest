import { useEffect, useId, useRef } from "react";
import { Link } from "react-router-dom";
import { duplicateLink } from "../lib/labPrefill";
import { MoreIcon } from "./icons";

interface Props {
  id: string;
  name: string;
  busy: boolean;
  onDelete: () => void;
  /** Compares this run with the ticked ones, or ticks it when there are none to compare with. */
  onCompare: () => void;
}

/** A saved run's ⋯ menu: Open, Compare, Duplicate & edit and Delete.
 *  It is a popover, so it sits in the top layer above the table's scroll box instead of being
 *  clipped by it, and the browser closes it on Escape or a click outside. */
export function RunMenu({ id, name, busy, onDelete, onCompare }: Props) {
  const menuId = useId();
  const trigger = useRef<HTMLButtonElement>(null);
  const menu = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const el = menu.current;
    if (!el) return;
    const close = () => el.hidePopover();
    const onToggle = (e: Event) => {
      const open = (e as ToggleEvent).newState === "open";
      if (open) {
        // Under the button, its right edge on the button's; above it when there's no room below.
        const r = trigger.current!.getBoundingClientRect();
        const height = el.getBoundingClientRect().height;
        const below = r.bottom + 4 + height <= window.innerHeight;
        el.style.top = `${below ? r.bottom + 4 : Math.max(4, r.top - 4 - height)}px`;
        el.style.right = `${document.documentElement.clientWidth - r.right}px`;
      }
      // A fixed menu would drift from its row as the page or the table scrolls.
      if (open) window.addEventListener("scroll", close, { capture: true, once: true });
      else window.removeEventListener("scroll", close, { capture: true });
      window[open ? "addEventListener" : "removeEventListener"]("resize", close);
    };
    el.addEventListener("toggle", onToggle);
    return () => {
      el.removeEventListener("toggle", onToggle);
      window.removeEventListener("scroll", close, { capture: true });
      window.removeEventListener("resize", close);
    };
  }, []);

  return (
    <>
      <button ref={trigger} type="button" className="row-menu-button" popoverTarget={menuId}
        aria-label={`Actions for ${name}`}>
        <MoreIcon size={18} />
      </button>
      <div ref={menu} id={menuId} popover="auto" className="row-menu card">
        <Link to={`/backtests/${id}`} className="menu-item">Open</Link>
        <button type="button" className="menu-item" onClick={() => {
          menu.current?.hidePopover();
          onCompare();
        }}>
          Compare
        </button>
        <Link to={duplicateLink(id)} className="menu-item">Duplicate &amp; edit</Link>
        <button type="button" className="menu-item menu-danger" disabled={busy} onClick={() => {
          menu.current?.hidePopover();
          onDelete();
        }}>
          Delete
        </button>
      </div>
    </>
  );
}
