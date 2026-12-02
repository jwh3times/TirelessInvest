import { useId, type ComponentType } from "react";
import { nextPreference, type ThemePreference } from "../lib/theme";
import { useTheme } from "../lib/themeContext";
import { MoonIcon, SunIcon, SystemIcon, type IconProps } from "./icons";

const NAMES: Record<ThemePreference, string> = { system: "System", light: "Light", dark: "Dark" };
const ICONS: Record<ThemePreference, ComponentType<IconProps>> = {
  system: SystemIcon,
  light: SunIcon,
  dark: MoonIcon,
};
/** The order the choice lists them in, the same as the button's cycle. */
const ORDER: ThemePreference[] = ["system", "light", "dark"];

/** Cycles System → Light → Dark. The icon shows the choice, not the theme it resolves to. */
export function ThemeButton() {
  const { preference, setPreference } = useTheme();
  const Icon = ICONS[preference];
  return (
    <button
      type="button"
      className="icon-button"
      aria-label={`Theme: ${NAMES[preference]}. Change theme`}
      title={`Theme: ${NAMES[preference]}`}
      onClick={() => setPreference(nextPreference(preference))}
    >
      <Icon size={18} />
    </button>
  );
}

/** Account's Appearance picker: each choice as a card with a preview of the look it gives. It
 * shares the saved choice with the theme button, so changing either changes both. The radios are
 * real inputs, so arrow keys move between them. */
export function ThemePicker({ labelledBy }: { labelledBy: string }) {
  const { preference, setPreference } = useTheme();
  const name = useId();
  return (
    <div className="theme-picker" role="radiogroup" aria-labelledby={labelledBy}>
      {ORDER.map((p) => (
        <label key={p} className="theme-option">
          <input
            type="radio"
            className="sr-only"
            name={name}
            value={p}
            checked={preference === p}
            onChange={() => setPreference(p)}
          />
          <span className={`theme-preview ${p}`} aria-hidden="true" />
          <span className="theme-option-name">
            {NAMES[p]}
            <span className="theme-tick" aria-hidden="true">{preference === p ? "✓" : ""}</span>
          </span>
        </label>
      ))}
    </div>
  );
}

/** The three choices side by side under a label, for the account menu and the More page. */
export function ThemeChoice({ label }: { label: string }) {
  const { preference, setPreference } = useTheme();
  const labelId = useId();
  return (
    <>
      <span id={labelId} className="menu-label">{label}</span>
      <div className="segmented theme-choice" role="group" aria-labelledby={labelId}>
        {ORDER.map((p) => (
          <button key={p} type="button" aria-pressed={preference === p}
            onClick={() => setPreference(p)}>
            {NAMES[p]}
          </button>
        ))}
      </div>
    </>
  );
}
