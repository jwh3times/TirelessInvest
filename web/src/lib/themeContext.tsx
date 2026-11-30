import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useLayoutEffect,
  useMemo,
  useState,
  type ReactNode,
} from "react";
import {
  loadPreference,
  resolveTheme,
  savePreference,
  type PreferenceStore,
  type Theme,
  type ThemePreference,
} from "./theme";

const DARK_QUERY = "(prefers-color-scheme: dark)";

/** This browser's storage; reading `localStorage` itself throws where site data is blocked. */
function browserStore(): PreferenceStore | null {
  try {
    return window.localStorage;
  } catch {
    return null;
  }
}

const deviceIsDark = () => window.matchMedia(DARK_QUERY).matches;

/** Put the theme on the root element, whose class selects the tokens in `styles.css`. */
function applyTheme(theme: Theme) {
  const root = document.documentElement;
  root.classList.toggle("theme-dark", theme === "dark");
  root.classList.toggle("theme-light", theme === "light");
}

/** Apply the saved choice before the first render, so the page doesn't paint the wrong theme. */
export function applySavedTheme() {
  applyTheme(resolveTheme(loadPreference(browserStore()), deviceIsDark()));
}

interface ThemeState {
  preference: ThemePreference;
  setPreference: (preference: ThemePreference) => void;
}

const ThemeContext = createContext<ThemeState | null>(null);

export function ThemeProvider({ children }: { children: ReactNode }) {
  const [preference, setPreferenceState] = useState(() => loadPreference(browserStore()));
  const [deviceDark, setDeviceDark] = useState(deviceIsDark);

  // System follows the device live, not only at load.
  useEffect(() => {
    const query = window.matchMedia(DARK_QUERY);
    const onChange = () => setDeviceDark(query.matches);
    query.addEventListener("change", onChange);
    return () => query.removeEventListener("change", onChange);
  }, []);

  const theme = resolveTheme(preference, deviceDark);
  useLayoutEffect(() => applyTheme(theme), [theme]);

  const setPreference = useCallback((next: ThemePreference) => {
    savePreference(browserStore(), next);
    setPreferenceState(next);
  }, []);

  const value = useMemo(() => ({ preference, setPreference }), [preference, setPreference]);
  return <ThemeContext.Provider value={value}>{children}</ThemeContext.Provider>;
}

export function useTheme(): ThemeState {
  const state = useContext(ThemeContext);
  if (!state) throw new Error("useTheme needs a ThemeProvider");
  return state;
}
