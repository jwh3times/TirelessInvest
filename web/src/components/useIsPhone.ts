import { useSyncExternalStore } from "react";

/** The shell's phone breakpoint (styles.css): below 760px the phone layout takes over. */
const PHONE_QUERY = "(max-width: 759px)";

function subscribe(onChange: () => void) {
  const query = window.matchMedia(PHONE_QUERY);
  query.addEventListener("change", onChange);
  return () => query.removeEventListener("change", onChange);
}

/** Whether the window is phone-width now, following it as it changes. For layouts that differ
 *  in what they draw, not only in how it is styled: a chart drawn once, not hidden twice. */
export function useIsPhone(): boolean {
  return useSyncExternalStore(subscribe, () => window.matchMedia(PHONE_QUERY).matches);
}
