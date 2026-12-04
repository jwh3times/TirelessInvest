// Whether this is a Mac (or an iPhone or iPad), for the shortcut hints: ⌘ there, Ctrl elsewhere.
// Shared by the Lab's ⌘↵ and the palette's ⌘K (#151), so the two never disagree.
export const IS_MAC = typeof navigator !== "undefined" && /Mac|iPhone|iPad/.test(navigator.platform);
