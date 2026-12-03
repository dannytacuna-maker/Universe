"use client";

import { AnimatePresence, motion, useReducedMotion } from "framer-motion";
import {
  useEffect,
  useId,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type CSSProperties,
  type ReactNode,
  type RefObject,
} from "react";
import { createPortal } from "react-dom";
import { BellIcon } from "@/components/icons/bell";
import { KeyboardIcon } from "@/components/icons/keyboard";
import { SearchIcon } from "@/components/icons/search";
import { SettingsIcon } from "@/components/icons/settings";
import { XIcon } from "@/components/icons/x";
import {
  searchableDashboardDestinations,
  type DashboardSectionId,
} from "@/lib/dashboard-sections";
import {
  nestedPopoverVariants,
  motionDurations,
  motionEase,
} from "@/lib/design/motion";
import {
  getNimbusSettings,
  subscribeNimbusSettings,
  updateNimbusSettings,
  applyMissionTheme,
  type NimbusSettings,
  type MissionThemeMode,
} from "@/lib/nimbus-settings";
import { useModifierKeyLabel } from "@/lib/modifier-key-label";
import { filterSearchDestinationsByModules } from "@/lib/workspace-modules";
import { SidebarTooltip } from "@/components/ui/sidebar-tooltip";
import { useDashboardNavigationStore } from "@/store/dashboard-navigation-store-provider";
import type { QuickCreateIntent } from "@/store/dashboard-navigation-store";
import { useNimbusWorkspace } from "./use-nimbus-workspace";

import styles from "./dashboard-shell-controls.module.css";

const quickCreateActions: readonly Readonly<{
  hint: string;
  intent: QuickCreateIntent;
  label: string;
  keywords: readonly string[];
}>[] = [
  {
    intent: "note",
    label: "New note",
    hint: "Capture a thought",
    keywords: ["note", "write", "capture"],
  },
  {
    intent: "project",
    label: "New project",
    hint: "Add to the board",
    keywords: ["project", "task", "board"],
  },
  {
    intent: "event",
    label: "New calendar block",
    hint: "Place on the day",
    keywords: ["event", "calendar", "schedule", "block"],
  },
];

const reducedPopoverVariants = {
  initial: { opacity: 0 },
  animate: { opacity: 1, transition: { duration: 0.12 } },
  exit: { opacity: 0, transition: { duration: 0.1 } },
} as const;

const searchResultsVariants = {
  initial: nestedPopoverVariants.initial,
  animate: nestedPopoverVariants.animate,
  exit: {
    opacity: 0,
    scale: nestedPopoverVariants.initial.scale,
    y: 4,
    transition: {
      duration: motionDurations.pageExit,
      ease: motionEase.ui,
    },
  },
} as const;

export type DashboardNotification = Readonly<{
  detail: string;
  feedbackId?: string;
  id: string;
  section?: DashboardSectionId;
  title: string;
  when: string;
}>;

type DashboardSearchProps = Readonly<{
  onNavigate: (section: DashboardSectionId) => void;
  onShortcutsOpenChange?: (open: boolean) => void;
  shortcutsOpen?: boolean;
}>;

type DashboardShortcutsProps = Readonly<{
  open: boolean;
  onOpenChange: (open: boolean) => void;
}>;

type DashboardSettingsProps = Readonly<{
  collapsed?: boolean;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onOpenModules?: () => void;
}>;

type DashboardNotificationsProps = Readonly<{
  items: readonly DashboardNotification[];
  onNavigate: (section: DashboardSectionId) => void;
  onOpenFeedbackMessage?: (feedbackId: string) => void;
  onClear: () => void;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}>;

function PopoverFrame({
  children,
  className,
  id,
  label,
  onClose,
  bare = false,
  style,
  frameRef,
}: Readonly<{
  bare?: boolean;
  children: ReactNode;
  className?: string;
  frameRef?: RefObject<HTMLDivElement | null>;
  id: string;
  label: string;
  onClose: () => void;
  style?: CSSProperties;
}>) {
  const shouldReduceMotion = useReducedMotion() === true;

  return (
    <motion.div
      aria-label={label}
      className={
        className ? `${styles.popover} ${className}` : styles.popover
      }
      exit="exit"
      id={id}
      initial="initial"
      animate="animate"
      ref={frameRef}
      role="dialog"
      style={style}
      variants={
        shouldReduceMotion ? reducedPopoverVariants : nestedPopoverVariants
      }
    >
      {bare ? null : (
        <div className={styles.popoverHeader}>
          <strong>{label}</strong>
          <button
            aria-label="Close"
            className={`mc-press ${styles.iconGhost}`}
            onClick={onClose}
            type="button"
          >
            <XIcon className="mc-animated-icon" size={14} />
          </button>
        </div>
      )}
      {children}
    </motion.div>
  );
}

export function DashboardSearch({
  onNavigate,
  onShortcutsOpenChange,
  shortcutsOpen = false,
}: DashboardSearchProps) {
  const inputRef = useRef<HTMLInputElement>(null);
  const rootRef = useRef<HTMLDivElement>(null);
  const shortcutsId = useId();
  const shouldReduceMotion = useReducedMotion() === true;
  const modifierLabel = useModifierKeyLabel();
  const { workspace } = useNimbusWorkspace();
  const requestQuickCreate = useDashboardNavigationStore(
    (state) => state.requestQuickCreate,
  );
  const [query, setQuery] = useState("");
  const [open, setOpen] = useState(false);
  const searchShortcut =
    modifierLabel === "⌘" ? "⌘K" : "Ctrl+K";

  const results = useMemo(() => {
    const allowed = filterSearchDestinationsByModules(
      searchableDashboardDestinations,
      workspace,
    );
    const normalized = query.trim().toLowerCase();
    if (normalized.length === 0) return allowed;
    return allowed.filter((destination) => {
      if (destination.label.toLowerCase().includes(normalized)) return true;
      return destination.keywords.some((keyword) =>
        keyword.includes(normalized),
      );
    });
  }, [query, workspace]);

  const createActions = useMemo(() => {
    const normalized = query.trim().toLowerCase();
    if (normalized.length === 0) return quickCreateActions;
    return quickCreateActions.filter(
      (action) =>
        action.label.toLowerCase().includes(normalized) ||
        action.keywords.some((keyword) => keyword.includes(normalized)),
    );
  }, [query]);

  const runQuickCreate = (intent: QuickCreateIntent) => {
    requestQuickCreate(intent);
    setQuery("");
    setOpen(false);
    inputRef.current?.blur();
  };

  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      const target = event.target;
      const typing =
        target instanceof Element &&
        target.closest("input, textarea, [contenteditable=true]");
      const chordK =
        (event.metaKey || event.ctrlKey) && event.key.toLowerCase() === "k";
      const slash =
        event.key === "/" && !typing && !event.metaKey && !event.ctrlKey;
      if (chordK || slash) {
        event.preventDefault();
        inputRef.current?.focus();
        setOpen(true);
        return;
      }
      if (
        event.key === "Escape" &&
        inputRef.current !== null &&
        document.activeElement === inputRef.current
      ) {
        setQuery("");
        setOpen(false);
        inputRef.current.blur();
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, []);

  useEffect(() => {
    if (!open) return;
    const handlePointerDown = (event: PointerEvent) => {
      if (
        event.target instanceof Node &&
        !rootRef.current?.contains(event.target)
      ) {
        setOpen(false);
      }
    };
    document.addEventListener("pointerdown", handlePointerDown);
    return () => document.removeEventListener("pointerdown", handlePointerDown);
  }, [open]);

  return (
    <div className={styles.search} ref={rootRef}>
      <div className={styles.searchField}>
        <SearchIcon
          aria-hidden="true"
          className="mc-animated-icon"
          size={15}
        />
        <input
          aria-label="Search Nimbus"
          onChange={(event) => {
            setQuery(event.target.value);
            setOpen(true);
          }}
          onFocus={() => setOpen(true)}
          placeholder="Search..."
          ref={inputRef}
          type="search"
          value={query}
        />
        <kbd className={styles.searchKbd}>{searchShortcut}</kbd>
        {onShortcutsOpenChange ? (
          <button
            aria-controls={shortcutsId}
            aria-expanded={shortcutsOpen}
            aria-label="Keyboard shortcuts"
            className={styles.searchAction}
            data-active={shortcutsOpen}
            onClick={() => onShortcutsOpenChange(!shortcutsOpen)}
            type="button"
          >
            <KeyboardIcon className="mc-animated-icon" size={14} />
          </button>
        ) : null}
      </div>

      <AnimatePresence>
        {open ? (
          <motion.div
            animate="animate"
            className={styles.searchResults}
            exit="exit"
            initial="initial"
            key="search-results"
            role="listbox"
            variants={
              shouldReduceMotion
                ? reducedPopoverVariants
                : searchResultsVariants
            }
          >
            {createActions.length === 0 && results.length === 0 ? (
              <p className={styles.empty}>No matching workspaces.</p>
            ) : (
              <>
                {createActions.length > 0 ? (
                  <div className={styles.searchGroup}>
                    <p className={styles.searchGroupLabel}>Create</p>
                    {createActions.map((action) => (
                      <button
                        key={action.intent}
                        onClick={() => runQuickCreate(action.intent)}
                        role="option"
                        type="button"
                      >
                        <strong>{action.label}</strong>
                        <span>{action.hint}</span>
                      </button>
                    ))}
                  </div>
                ) : null}
                {results.length > 0 ? (
                  <div className={styles.searchGroup}>
                    <p className={styles.searchGroupLabel}>Go to</p>
                    {results.map((destination) => (
                      <button
                        key={destination.id}
                        onClick={() => {
                          onNavigate(destination.id);
                          setQuery("");
                          setOpen(false);
                        }}
                        role="option"
                        type="button"
                      >
                        <strong>{destination.label}</strong>
                        <span>Open workspace</span>
                      </button>
                    ))}
                  </div>
                ) : null}
              </>
            )}
          </motion.div>
        ) : null}
      </AnimatePresence>

      <AnimatePresence>
        {shortcutsOpen && onShortcutsOpenChange ? (
          <PopoverFrame
            className={styles.shortcutsFromSearch}
            id={shortcutsId}
            key="shortcuts-popover"
            label="Keyboard shortcuts"
            onClose={() => onShortcutsOpenChange(false)}
          >
            <ul className={styles.shortcutList}>
              <li>
                <span>Focus search / Quick Create</span>
                <span className={styles.shortcutKeys}>
                  <kbd>{searchShortcut}</kbd>
                  <kbd>/</kbd>
                </span>
              </li>
              <li>
                <span>Toggle sidebar</span>
                <kbd>{modifierLabel === "⌘" ? "⌘B" : "Ctrl+B"}</kbd>
              </li>
              <li>
                <span>Clear search / close popovers</span>
                <kbd>Esc</kbd>
              </li>
            </ul>
          </PopoverFrame>
        ) : null}
      </AnimatePresence>
    </div>
  );
}

export function DashboardSettingsPopover({
  collapsed = false,
  open,
  onOpenChange,
  onOpenModules,
}: DashboardSettingsProps) {
  const panelId = useId();
  const rootRef = useRef<HTMLDivElement>(null);
  const panelRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const [mounted, setMounted] = useState(false);
  const [coords, setCoords] = useState<Readonly<{
    left: number;
    bottom: number;
    width: number;
  }> | null>(null);
  const [settings, setSettings] = useState<NimbusSettings>(() =>
    getNimbusSettings(),
  );

  useEffect(() => {
    setMounted(true);
  }, []);

  useEffect(() => {
    return subscribeNimbusSettings(() => {
      setSettings(getNimbusSettings());
    });
  }, []);

  useLayoutEffect(() => {
    if (!open) {
      setCoords(null);
      return;
    }

    const update = () => {
      const trigger = triggerRef.current;
      if (!trigger) return;
      const rect = trigger.getBoundingClientRect();
      // Expanded: open above the trigger, same width as the sidebar rail.
      // Collapsed: park beside the narrow rail so the panel still fits.
      const width = collapsed
        ? Math.min(17.5 * 16, window.innerWidth - 16)
        : Math.min(rect.width, window.innerWidth - 16);
      const left = collapsed
        ? Math.min(
            Math.max(8, rect.right + 10),
            window.innerWidth - width - 8,
          )
        : Math.max(8, rect.left);
      const bottom = Math.max(8, window.innerHeight - rect.top + 8);
      setCoords({ left, bottom, width });
    };

    update();
    window.addEventListener("resize", update);
    window.addEventListener("scroll", update, true);
    return () => {
      window.removeEventListener("resize", update);
      window.removeEventListener("scroll", update, true);
    };
  }, [collapsed, open]);

  useEffect(() => {
    if (!open) return;
    const handlePointerDown = (event: PointerEvent) => {
      if (!(event.target instanceof Node)) return;
      if (rootRef.current?.contains(event.target)) return;
      if (panelRef.current?.contains(event.target)) return;
      onOpenChange(false);
    };
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") onOpenChange(false);
    };
    document.addEventListener("pointerdown", handlePointerDown);
    document.addEventListener("keydown", handleKeyDown);
    return () => {
      document.removeEventListener("pointerdown", handlePointerDown);
      document.removeEventListener("keydown", handleKeyDown);
    };
  }, [onOpenChange, open]);

  const setTheme = (theme: MissionThemeMode) => {
    const next = updateNimbusSettings({ theme });
    applyMissionTheme(next.theme);
    setSettings(next);
  };

  const settingsPanel =
    open && coords ? (
      <PopoverFrame
        bare
        className={styles.settingsPopover}
        frameRef={panelRef}
        id={panelId}
        key="settings-panel"
        label="Settings"
        onClose={() => onOpenChange(false)}
        style={{
          left: coords.left,
          bottom: coords.bottom,
          top: "auto",
          right: "auto",
          width: coords.width,
        }}
      >
        <div className={styles.settingsBody}>
          <div className={styles.settingsBlock}>
            <span className={styles.settingsLabel}>Appearance</span>
            <div className={styles.settingsSegment} role="group">
              <button
                data-active={settings.theme === "light"}
                onClick={() => setTheme("light")}
                type="button"
              >
                Light
              </button>
              <button
                data-active={settings.theme === "dark"}
                onClick={() => setTheme("dark")}
                type="button"
              >
                Dark
              </button>
            </div>
          </div>

          <div className={styles.settingsBlock}>
            <span className={styles.settingsLabel}>Calendar</span>
            <label className={styles.settingsToggle}>
              <input
                checked={settings.showEventLocations}
                onChange={() =>
                  setSettings(
                    updateNimbusSettings({
                      showEventLocations: !settings.showEventLocations,
                    }),
                  )
                }
                type="checkbox"
              />
              <span>Show locations on cards</span>
            </label>
            <label className={styles.settingsToggle}>
              <input
                checked={settings.confirmEventDelete}
                onChange={() =>
                  setSettings(
                    updateNimbusSettings({
                      confirmEventDelete: !settings.confirmEventDelete,
                    }),
                  )
                }
                type="checkbox"
              />
              <span>Confirm before deleting</span>
            </label>
          </div>

          {onOpenModules ? (
            <button
              className={styles.modulesButton}
              onClick={() => {
                onOpenChange(false);
                onOpenModules();
              }}
              type="button"
            >
              Workspace modules
            </button>
          ) : null}

          <p className={styles.settingsHint}>
            Preferences stay on this device.
          </p>
        </div>
      </PopoverFrame>
    ) : null;

  return (
    <div
      className={styles.settingsControl}
      data-collapsed={collapsed}
      ref={rootRef}
    >
      <SidebarTooltip enabled={collapsed && !open} label="Settings" sideOffset={10}>
        <button
          aria-controls={panelId}
          aria-expanded={open}
          className={styles.settingsTrigger}
          data-active={open}
          onClick={() => onOpenChange(!open)}
          ref={triggerRef}
          type="button"
        >
          <SettingsIcon className="mc-animated-icon" size={16} />
          <span className={styles.settingsTriggerLabel}>Settings</span>
        </button>
      </SidebarTooltip>
      {mounted
        ? createPortal(
            <AnimatePresence>
              {settingsPanel}
            </AnimatePresence>,
            document.body,
          )
        : null}
    </div>
  );
}

export function DashboardShortcutsPopover({
  open,
  onOpenChange,
}: DashboardShortcutsProps) {
  const panelId = useId();
  const rootRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const handlePointerDown = (event: PointerEvent) => {
      if (
        event.target instanceof Node &&
        !rootRef.current?.contains(event.target)
      ) {
        onOpenChange(false);
      }
    };
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") onOpenChange(false);
    };
    document.addEventListener("pointerdown", handlePointerDown);
    document.addEventListener("keydown", handleKeyDown);
    return () => {
      document.removeEventListener("pointerdown", handlePointerDown);
      document.removeEventListener("keydown", handleKeyDown);
    };
  }, [onOpenChange, open]);

  return (
    <div className={styles.control} ref={rootRef}>
      <button
        aria-controls={panelId}
        aria-expanded={open}
        aria-label="Help and keyboard shortcuts"
        className={`mc-press ${styles.iconButton}`}
        data-active={open}
        onClick={() => onOpenChange(!open)}
        type="button"
      >
        <KeyboardIcon className="mc-animated-icon" size={16} />
      </button>
      <AnimatePresence>
        {open ? (
          <PopoverFrame
            id={panelId}
            key="shortcuts-popover"
            label="Keyboard shortcuts"
            onClose={() => onOpenChange(false)}
          >
            <ul className={styles.shortcutList}>
              <li>
                <span>Focus search</span>
                <kbd>/</kbd>
              </li>
              <li>
                <span>Toggle sidebar</span>
                <kbd>⌘ B</kbd>
              </li>
              <li>
                <span>Clear search / close popovers</span>
                <kbd>Esc</kbd>
              </li>
            </ul>
          </PopoverFrame>
        ) : null}
      </AnimatePresence>
    </div>
  );
}

export function DashboardNotificationsPopover({
  items,
  onClear,
  onNavigate,
  onOpenFeedbackMessage,
  open,
  onOpenChange,
}: DashboardNotificationsProps) {
  const panelId = useId();
  const rootRef = useRef<HTMLDivElement>(null);
  const unread = items.length > 0;

  useEffect(() => {
    if (!open) return;
    const handlePointerDown = (event: PointerEvent) => {
      if (
        event.target instanceof Node &&
        !rootRef.current?.contains(event.target)
      ) {
        onOpenChange(false);
      }
    };
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") onOpenChange(false);
    };
    document.addEventListener("pointerdown", handlePointerDown);
    document.addEventListener("keydown", handleKeyDown);
    return () => {
      document.removeEventListener("pointerdown", handlePointerDown);
      document.removeEventListener("keydown", handleKeyDown);
    };
  }, [onOpenChange, open]);

  return (
    <div className={styles.control} ref={rootRef}>
      <button
        aria-controls={panelId}
        aria-expanded={open}
        aria-label="Notifications"
        className={`mc-press ${styles.iconButton}`}
        data-active={open}
        onClick={() => onOpenChange(!open)}
        type="button"
      >
        <BellIcon className="mc-animated-icon" size={16} />
        {unread ? <span aria-hidden="true" className={styles.badge} /> : null}
      </button>
      <AnimatePresence>
        {open ? (
          <PopoverFrame
            id={panelId}
            key="notifications-popover"
            label="Notifications"
            onClose={() => onOpenChange(false)}
          >
            {items.length === 0 ? (
              <p className={styles.empty}>You are caught up.</p>
            ) : (
              <>
                <ul className={styles.notificationList}>
                  {items.map((item) => (
                    <li key={item.id}>
                      <button
                        onClick={() => {
                          if (item.feedbackId !== undefined) {
                            onOpenFeedbackMessage?.(item.feedbackId);
                            onOpenChange(false);
                            return;
                          }
                          if (item.section !== undefined) {
                            onNavigate(item.section);
                          }
                          onOpenChange(false);
                        }}
                        type="button"
                      >
                        <strong>{item.title}</strong>
                        <span>{item.detail}</span>
                        <small>{item.when}</small>
                      </button>
                    </li>
                  ))}
                </ul>
                <button
                  className={styles.clearButton}
                  onClick={() => {
                    onClear();
                    onOpenChange(false);
                  }}
                  type="button"
                >
                  Clear all
                </button>
              </>
            )}
          </PopoverFrame>
        ) : null}
      </AnimatePresence>
    </div>
  );
}
