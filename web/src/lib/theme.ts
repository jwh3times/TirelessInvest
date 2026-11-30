// The theme preference: which look the user chose, how it is kept in this browser, and the look
// it shows on the current device. No React and no DOM; `themeContext.tsx` wires it to the page.

/** The theme a user chose: follow the device (System), or always Light or Dark. */
export type ThemePreference = "system" | "light" | "dark";

/** The look actually shown. */
export type Theme = "light" | "dark";

/** Where the choice is kept: browser storage, or anything shaped like it. */
export interface PreferenceStore {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
}

/** In the theme button's order. */
const PREFERENCES: readonly ThemePreference[] = ["system", "light", "dark"];
const STORAGE_KEY = "tirelessinvest.theme";

const isPreference = (value: string | null | undefined): value is ThemePreference =>
  PREFERENCES.includes(value as ThemePreference);

/** The look a choice shows on a device whose setting is, or isn't, dark. */
export function resolveTheme(preference: ThemePreference, deviceDark: boolean): Theme {
  if (preference === "system") return deviceDark ? "dark" : "light";
  return preference;
}

/** The choice after this one, in the theme button's order: System → Light → Dark. */
export function nextPreference(preference: ThemePreference): ThemePreference {
  return PREFERENCES[(PREFERENCES.indexOf(preference) + 1) % PREFERENCES.length];
}

// A browser can refuse storage (blocked site data, a full quota) by throwing. The theme is a
// comfort, never worth breaking the page for: an unreadable choice is System, an unsaved one
// lasts until the page reloads.

/** The saved choice, or System when none is saved or the saved value isn't one. */
export function loadPreference(store: PreferenceStore | null): ThemePreference {
  try {
    const saved = store?.getItem(STORAGE_KEY);
    return isPreference(saved) ? saved : "system";
  } catch {
    return "system";
  }
}

/** Remember the choice in this browser. */
export function savePreference(store: PreferenceStore | null, preference: ThemePreference): void {
  try {
    store?.setItem(STORAGE_KEY, preference);
  } catch {
    // Not saved; see above.
  }
}
