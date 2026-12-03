"use client";

import {
  createContext,
  useCallback,
  useContext,
  useMemo,
  useState,
  type ReactNode,
} from "react";

export type DashboardChromeLayout = "overlay" | "page";

type DashboardChromeValue = Readonly<{
  layout: DashboardChromeLayout;
  /** Null means shell should use the section default title. */
  trail: readonly string[] | null;
  setTrail: (trail: readonly string[] | null) => void;
}>;

const DashboardChromeContext = createContext<DashboardChromeValue>({
  layout: "overlay",
  trail: null,
  setTrail: () => undefined,
});

type DashboardChromeProviderProps = Readonly<{
  children: ReactNode;
  layout?: DashboardChromeLayout;
}>;

export function DashboardChromeProvider({
  children,
  layout = "page",
}: DashboardChromeProviderProps) {
  const [trail, setTrailState] = useState<readonly string[] | null>(null);
  const setTrail = useCallback((next: readonly string[] | null) => {
    setTrailState(next);
  }, []);

  const value = useMemo(
    () => ({ layout, setTrail, trail }),
    [layout, setTrail, trail],
  );

  return (
    <DashboardChromeContext.Provider value={value}>
      {children}
    </DashboardChromeContext.Provider>
  );
}

export function useDashboardChrome() {
  return useContext(DashboardChromeContext);
}
