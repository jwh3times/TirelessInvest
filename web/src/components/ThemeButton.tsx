import { nextPreference, type ThemePreference } from "../lib/theme";
import { useTheme } from "../lib/themeContext";

const NAMES: Record<ThemePreference, string> = { system: "System", light: "Light", dark: "Dark" };

/** Cycles System → Light → Dark. The icon shows the choice, not the theme it resolves to. */
export function ThemeButton() {
  const { preference, setPreference } = useTheme();
  return (
    <button
      type="button"
      className="icon-button"
      aria-label={`Theme: ${NAMES[preference]}. Change theme`}
      title={`Theme: ${NAMES[preference]}`}
      onClick={() => setPreference(nextPreference(preference))}
    >
      <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor"
        strokeWidth="2" strokeLinecap="round" aria-hidden="true">
        {preference === "light" && (
          <>
            <circle cx="12" cy="12" r="4" />
            <path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4" />
          </>
        )}
        {preference === "dark" && <path d="M20 14.5A8 8 0 0 1 9.5 4a8 8 0 1 0 10.5 10.5Z" />}
        {preference === "system" && (
          <>
            <path d="M12 3a9 9 0 1 0 0 18Z" fill="currentColor" />
            <circle cx="12" cy="12" r="9" />
          </>
        )}
      </svg>
    </button>
  );
}
