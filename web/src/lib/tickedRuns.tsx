// The runs ticked in History, for the ⌘K palette (#151) to compare. History keeps its own ticks
// and publishes them here while it is open; leaving History clears them, as it always has.
import { createContext, type ReactNode, useContext, useEffect, useMemo, useState } from "react";

const TickedRuns = createContext<{ ticked: string[]; publish: (ids: string[]) => void }>({
  ticked: [],
  publish: () => {},
});

export function TickedRunsProvider({ children }: { children: ReactNode }) {
  const [ticked, publish] = useState<string[]>([]);
  const value = useMemo(() => ({ ticked, publish }), [ticked]);
  return <TickedRuns.Provider value={value}>{children}</TickedRuns.Provider>;
}

/** The runs ticked in History, in the order ticked; empty on every other page. */
export const useTickedRuns = () => useContext(TickedRuns).ticked;

/** History's side: publish its ticks while it is open, and clear them when it closes. */
export function usePublishTickedRuns(ids: string[]) {
  const { publish } = useContext(TickedRuns);
  const key = ids.join(",");
  useEffect(() => publish(key ? key.split(",") : []), [key, publish]);
  useEffect(() => () => publish([]), [publish]);
}
