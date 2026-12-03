import { createStore } from "zustand/vanilla";

import {
  defaultDashboardNavigation,
  type DashboardNavigation,
  type DashboardSectionId,
  type StrengthSubview,
} from "@/lib/dashboard-sections";

export type QuickCreateIntent = "note" | "project" | "event";

export type DashboardNavigateInput = Partial<DashboardNavigation> & {
  section: DashboardSectionId;
  /** When opening Schedule from Home week strip — consumed then cleared. */
  scheduleFocusDateKey?: string | null;
  /** Connected Day — focus a domain log on this date; consumed then cleared. */
  domainFocusDateKey?: string | null;
  /** Open create UI after navigation — consumed by the target workspace. */
  quickCreate?: QuickCreateIntent | null;
};

export type DashboardNavigationActions = {
  clearDomainFocus: () => void;
  clearQuickCreate: () => void;
  clearScheduleFocus: () => void;
  navigate: (navigation: DashboardNavigateInput) => void;
  replaceNavigation: (navigation: DashboardNavigation) => void;
  requestQuickCreate: (intent: QuickCreateIntent) => void;
  setStrengthSubview: (subview: StrengthSubview) => void;
};

export type DashboardNavigationStore = DashboardNavigation &
  DashboardNavigationActions & {
    domainFocusDateKey: string | null;
    quickCreateIntent: QuickCreateIntent | null;
    scheduleFocusDateKey: string | null;
  };

export function createDashboardNavigationStore(
  initialNavigation: DashboardNavigation = defaultDashboardNavigation,
) {
  return createStore<DashboardNavigationStore>()((set) => ({
    ...initialNavigation,
    domainFocusDateKey: null,
    quickCreateIntent: null,
    scheduleFocusDateKey: null,
    navigate: (navigation) =>
      set((state) => ({
        section: navigation.section,
        strengthSubview:
          navigation.strengthSubview ??
          (navigation.section === "strength-physique"
            ? state.strengthSubview
            : "training"),
        scheduleFocusDateKey:
          navigation.scheduleFocusDateKey !== undefined
            ? navigation.scheduleFocusDateKey
            : navigation.section === "schedule"
              ? state.scheduleFocusDateKey
              : null,
        domainFocusDateKey:
          navigation.domainFocusDateKey !== undefined
            ? navigation.domainFocusDateKey
            : null,
        quickCreateIntent:
          navigation.quickCreate !== undefined
            ? navigation.quickCreate
            : null,
      })),
    clearDomainFocus: () => set({ domainFocusDateKey: null }),
    clearQuickCreate: () => set({ quickCreateIntent: null }),
    clearScheduleFocus: () => set({ scheduleFocusDateKey: null }),
    requestQuickCreate: (intent) => {
      const section =
        intent === "note"
          ? "notes"
          : intent === "project"
            ? "projects"
            : "schedule";
      set({
        section,
        quickCreateIntent: intent,
        domainFocusDateKey: null,
        scheduleFocusDateKey: null,
        strengthSubview: "training",
      });
    },
    replaceNavigation: (navigation) =>
      set({
        ...navigation,
        domainFocusDateKey: null,
        quickCreateIntent: null,
        scheduleFocusDateKey: null,
      }),
    setStrengthSubview: (strengthSubview) => set({ strengthSubview }),
  }));
}

export type DashboardNavigationStoreApi = ReturnType<
  typeof createDashboardNavigationStore
>;
