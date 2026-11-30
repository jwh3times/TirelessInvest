import { describe, expect, it } from "vitest";
import { loadPreference, nextPreference, resolveTheme, savePreference } from "./theme";

/** A browser storage stand-in holding plain strings, like `localStorage`. */
function memoryStore(initial: Record<string, string> = {}) {
  const items = new Map(Object.entries(initial));
  return {
    getItem: (key: string) => items.get(key) ?? null,
    setItem: (key: string, value: string) => void items.set(key, value),
  };
}

describe("theme preference", () => {
  it("defaults to System when nothing is saved", () => {
    expect(loadPreference(memoryStore())).toBe("system");
  });

  it.each(["light", "dark", "system"] as const)("gives back a saved %s choice", (choice) => {
    const store = memoryStore();
    savePreference(store, choice);
    expect(loadPreference(store)).toBe(choice);
  });

  it("reads a choice saved on an earlier visit", () => {
    // The key is what earlier builds wrote; changing it would quietly forget every saved choice.
    expect(loadPreference(memoryStore({ "tirelessinvest.theme": "dark" }))).toBe("dark");
  });

  it("treats a saved value it doesn't know as System", () => {
    expect(loadPreference(memoryStore({ "tirelessinvest.theme": "sepia" }))).toBe("system");
  });

  it("falls back to System, without throwing, when the browser blocks storage", () => {
    const blocked = {
      getItem: (): string | null => {
        throw new DOMException("The operation is insecure.", "SecurityError");
      },
      setItem: () => {
        throw new DOMException("The quota has been exceeded.", "QuotaExceededError");
      },
    };
    expect(() => savePreference(blocked, "dark")).not.toThrow();
    expect(loadPreference(blocked)).toBe("system");
  });
});

describe("the theme shown", () => {
  it.each([
    ["system", true, "dark"],
    ["system", false, "light"],
    ["light", true, "light"],
    ["light", false, "light"],
    ["dark", true, "dark"],
    ["dark", false, "dark"],
  ] as const)("is %s on a device that prefers dark=%s: %s", (choice, deviceDark, shown) => {
    expect(resolveTheme(choice, deviceDark)).toBe(shown);
  });
});

describe("the theme button", () => {
  it("steps System → Light → Dark and back to System", () => {
    expect(nextPreference("system")).toBe("light");
    expect(nextPreference("light")).toBe("dark");
    expect(nextPreference("dark")).toBe("system");
  });
});
