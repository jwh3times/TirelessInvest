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
