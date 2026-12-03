"use client";

import { LayoutGroup, motion, useReducedMotion } from "framer-motion";
import {
  useCallback,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from "react";

import { AuthenticatedAccountControl } from "@/components/auth/authenticated-account-control";
import { PanelLeftCloseIcon } from "@/components/icons/panel-left-close";
import { PanelLeftOpenIcon } from "@/components/icons/panel-left-open";
import { SettingsIcon } from "@/components/icons/settings";
import {
  SidebarTooltip,
  SidebarTooltipGroup,
} from "@/components/ui/sidebar-tooltip";
import {
  dashboardAdminItems,
  dashboardTopLevelItems,
  sectionTitle,
  type DashboardSectionId,
} from "@/lib/dashboard-sections";
import {
  clearSyncStatusDismissalIfHealthy,
  dismissSyncStatusNotification,
  dismissUniversityOpenNotification,
  dismissWorkOpenNotification,
  isSyncStatusDismissed,
  isUniversityOpenDismissed,
  isWorkOpenDismissed,
  loadNotificationDismissals,
  type NotificationDismissals,
} from "@/lib/nimbus-notification-dismissals";
import type { MissionSyncStatus } from "@/lib/mission-record-sync";
import { useModifierKeyLabel } from "@/lib/modifier-key-label";
import type { NimbusUserRole } from "@/lib/nimbus-auth-types";
import { BREAKPOINTS, useMediaQuery } from "@/lib/use-media-query";
import {
  isModuleEnabled,
  moduleLabel,
  navGroupsForWorkspace,
} from "@/lib/workspace-modules";
import { useDashboardNavigationStore } from "@/store/dashboard-navigation-store-provider";

import { DashboardNavIcon } from "./dashboard-nav-icon";
import { useDashboardChrome } from "./dashboard-chrome";
import {
  DashboardNotificationsPopover,
  DashboardSearch,
  type DashboardNotification,
} from "./dashboard-shell-controls";
import controlStyles from "./dashboard-shell-controls.module.css";
import styles from "./dashboard-shell.module.css";
import {
  isNimbusRailMode,
  NIMBUS_ASSISTANT_ADMIN_ONLY,
  nimbusRailModeStorageKey,
  type NimbusRailMode,
} from "@/lib/nimbus-assistant";

import type { NimbusInboxPulse } from "./nimbus-inbox";
import { NimbusRailColumn } from "./nimbus-rail-column";
import { NimbusRailDock } from "./nimbus-rail-dock";
import { useNimbusSettings } from "./use-nimbus-settings";
import { useNimbusWorkspace } from "./use-nimbus-workspace";

type DashboardShellProps = Readonly<{
  children: ReactNode;
  inboxPulse: NimbusInboxPulse;
  isAdmin?: boolean;
  onMarkFeedbackRead?: (feedbackId: string) => void;
  onOpenFeedback?: () => void;
  onOpenFeedbackMessage?: (feedbackId: string) => void;
  onOpenModules?: () => void;
  openUniversityAssignments?: number;
  openWorkItems?: number;
  ownerEmail: string;
  ownerId: string;
  role?: NimbusUserRole;
  subnav?: ReactNode;
  syncStatus: MissionSyncStatus;
  unreadFeedback?: readonly Readonly<{
    detail: string;
    id: string;
    title: string;
    when: string;
  }>[];
  username?: string;
}>;

const sidebarStorageKey = "mission-control.sidebar-collapsed";

function NavButton({
  attention,
  attentionTone = "primary",
  collapsed,
  label,
  onSelect,
  section,
  selected,
}: Readonly<{
  attention?: boolean;
  attentionTone?: "danger" | "primary";
  collapsed: boolean;
  label: string;
  onSelect: (section: DashboardSectionId) => void;
  section: DashboardSectionId;
  selected: boolean;
}>) {
  const shouldReduceMotion = useReducedMotion() === true;

  return (
    <SidebarTooltip enabled={collapsed} label={label} sideOffset={10}>
      <button
        aria-current={selected ? "page" : undefined}
        className={styles.navLink}
        data-active={selected}
        onClick={() => onSelect(section)}
        type="button"
      >
        {selected ? (
          <motion.span
            aria-hidden="true"
            className={styles.navActivePill}
            layoutId={shouldReduceMotion ? undefined : "nimbus-nav-pill"}
            transition={{
              type: "spring",
              stiffness: 480,
              damping: 36,
              mass: 0.7,
            }}
          />
        ) : null}
        <span className={styles.navLinkMain}>
          <DashboardNavIcon active={selected} section={section} />
          <span className={styles.navLabel}>{label}</span>
        </span>
        {attention ? (
          <span
            aria-label="Unread messages"
            className={styles.attentionDot}
            data-tone={attentionTone === "danger" ? "danger" : undefined}
          />
        ) : null}
      </button>
    </SidebarTooltip>
  );
}

export function DashboardShell({
  children,
  inboxPulse,
  isAdmin = false,
  onMarkFeedbackRead,
  onOpenFeedback,
  onOpenFeedbackMessage,
  onOpenModules,
  openUniversityAssignments = 0,
  openWorkItems = 0,
  ownerEmail,
  ownerId,
  role = "member",
  subnav,
  syncStatus,
  unreadFeedback = [],
  username,
}: DashboardShellProps) {
  const section = useDashboardNavigationStore((state) => state.section);
  const navigate = useDashboardNavigationStore((state) => state.navigate);
  const isDesktop = useMediaQuery(BREAKPOINTS.lg);
  const modifierLabel = useModifierKeyLabel();
  const [collapsed, setCollapsed] = useState(false);
  const nimbusAssistantEnabled = isAdmin || !NIMBUS_ASSISTANT_ADMIN_ONLY;
  const [railMode, setRailMode] = useState<NimbusRailMode>("focus");
  const [mobileOpen, setMobileOpen] = useState(false);
  const [instantCollapse, setInstantCollapse] = useState(false);
  const [shortcutsOpen, setShortcutsOpen] = useState(false);
  const [notificationsOpen, setNotificationsOpen] = useState(false);
  const [notificationDismissals, setNotificationDismissals] =
    useState<NotificationDismissals>(() =>
      loadNotificationDismissals(ownerId),
    );

  useEffect(() => {
    setNotificationDismissals(loadNotificationDismissals(ownerId));
  }, [ownerId]);

  useEffect(() => {
    if (syncStatus.state === "error" || syncStatus.state === "offline") return;
    setNotificationDismissals((current) => {
      if (!current.synthetics["sync-status"]) return current;
      return clearSyncStatusDismissalIfHealthy(ownerId, syncStatus.state);
    });
  }, [ownerId, syncStatus.state]);
  const settings = useNimbusSettings();
  const { workspace } = useNimbusWorkspace();
  const { trail } = useDashboardChrome();
  const navGroups = useMemo(
    () => navGroupsForWorkspace(workspace),
    [workspace],
  );
  const sectionLabel = useMemo(() => {
    if (
      section === "work" ||
      section === "university" ||
      section === "jiu-jitsu" ||
      section === "strength-physique" ||
      section === "reading"
    ) {
      return moduleLabel(section, workspace);
    }
    return sectionTitle(section);
  }, [section, workspace]);
  const titlePill = useMemo(() => {
    if (trail && trail.length > 0) {
      return trail.filter(Boolean).join(" / ");
    }
    return sectionLabel;
  }, [sectionLabel, trail]);

  const railCollapsed = collapsed && isDesktop;
  const drawerOpen = mobileOpen && !isDesktop;

  useEffect(() => {
    try {
      const stored = window.localStorage.getItem(sidebarStorageKey);
      if (stored === "1") {
        setInstantCollapse(true);
        setCollapsed(true);
      }
      const railStored = window.localStorage.getItem(nimbusRailModeStorageKey);
      if (railStored && isNimbusRailMode(railStored)) {
        if (railStored === "nimbus" && !nimbusAssistantEnabled) {
          setRailMode("focus");
        } else {
          setRailMode(railStored);
        }
      }
    } catch {
      // Ignore storage failures; shell still works.
    }
  }, [nimbusAssistantEnabled]);

  const persistRailMode = useCallback((next: NimbusRailMode) => {
    setRailMode(next);
    try {
      window.localStorage.setItem(nimbusRailModeStorageKey, next);
    } catch {
      // Ignore storage failures.
    }
  }, []);

  const onRailDockSelect = useCallback(
    (next: Exclude<NimbusRailMode, "closed">) => {
      persistRailMode(railMode === next ? "closed" : next);
    },
    [persistRailMode, railMode],
  );

  useEffect(() => {
    if (!instantCollapse) return;
    const frame = window.requestAnimationFrame(() => setInstantCollapse(false));
    return () => window.cancelAnimationFrame(frame);
  }, [instantCollapse]);

  useEffect(() => {
    if (isDesktop) setMobileOpen(false);
  }, [isDesktop]);

  const setSidebarCollapsed = useCallback((next: boolean, instant = false) => {
    setInstantCollapse(instant);
    setCollapsed(next);
    try {
      window.localStorage.setItem(sidebarStorageKey, next ? "1" : "0");
    } catch {
      // Ignore storage failures.
    }
  }, []);

  const toggleSidebar = useCallback(
    (fromKeyboard = false) => {
      if (isDesktop) {
        setSidebarCollapsed(!collapsed, fromKeyboard);
        return;
      }
      setInstantCollapse(fromKeyboard);
      setMobileOpen((open) => !open);
    },
    [collapsed, isDesktop, setSidebarCollapsed],
  );

  const closeMobile = useCallback((instant = false) => {
    setInstantCollapse(instant);
    setMobileOpen(false);
  }, []);

  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      const target = event.target;
      const typing =
        target instanceof Element &&
        target.closest("input, textarea, [contenteditable=true]");
      if (typing) return;

      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === "b") {
        event.preventDefault();
        toggleSidebar(true);
      }

      if (event.key === "Escape" && drawerOpen) {
        event.preventDefault();
        closeMobile(true);
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [closeMobile, drawerOpen, toggleSidebar]);

  const goTo = (nextSection: DashboardSectionId) => {
    navigate({ section: nextSection });
    setShortcutsOpen(false);
    setNotificationsOpen(false);
    if (!isDesktop) closeMobile();
  };

  const notifications = useMemo((): readonly DashboardNotification[] => {
    const items: DashboardNotification[] = [];
    for (const feedback of unreadFeedback) {
      items.push({
        id: `feedback-${feedback.id}`,
        feedbackId: feedback.id,
        title: feedback.title,
        detail: feedback.detail,
        section: "inbox",
        when: feedback.when,
      });
    }
    if (
      isModuleEnabled("work", workspace) &&
      openWorkItems > 0 &&
      !isWorkOpenDismissed(notificationDismissals, openWorkItems)
    ) {
      const workLabel = moduleLabel("work", workspace);
      items.push({
        id: "work-open",
        title: `${workLabel} items`,
        detail: `${openWorkItems} overdue or urgent item${openWorkItems === 1 ? "" : "s"} need attention.`,
        section: "work",
        when: workLabel,
      });
    }
    if (
      isModuleEnabled("university", workspace) &&
      openUniversityAssignments > 0 &&
      !isUniversityOpenDismissed(
        notificationDismissals,
        openUniversityAssignments,
      )
    ) {
      const universityLabel = moduleLabel("university", workspace);
      items.push({
        id: "university-open",
        title: `${universityLabel} items`,
        detail: `${openUniversityAssignments} open item${openUniversityAssignments === 1 ? "" : "s"} need attention.`,
        section: "university",
        when: universityLabel,
      });
    }
    if (
      (syncStatus.state === "error" || syncStatus.state === "offline") &&
      !isSyncStatusDismissed(notificationDismissals, syncStatus.state)
    ) {
      items.push({
        id: "sync-status",
        title: "Cloud sync needs attention",
        detail: syncStatus.detail,
        when: "Sync",
      });
    }
    return items;
  }, [
    notificationDismissals,
    openUniversityAssignments,
    openWorkItems,
    syncStatus.detail,
    syncStatus.state,
    unreadFeedback,
    workspace,
  ]);

  const clearNotifications = useCallback(() => {
    for (const feedback of unreadFeedback) {
      onMarkFeedbackRead?.(feedback.id);
    }
    let next = notificationDismissals;
    if (notifications.some((item) => item.id === "work-open")) {
      next = dismissWorkOpenNotification(ownerId, openWorkItems);
    }
    if (notifications.some((item) => item.id === "university-open")) {
      next = dismissUniversityOpenNotification(
        ownerId,
        openUniversityAssignments,
      );
    }
    if (notifications.some((item) => item.id === "sync-status")) {
      next = dismissSyncStatusNotification(ownerId);
    }
    setNotificationDismissals(next);
  }, [
    notificationDismissals,
    notifications,
    onMarkFeedbackRead,
    openUniversityAssignments,
    openWorkItems,
    ownerId,
    unreadFeedback,
  ]);

  const collapseLabel = !isDesktop
    ? "Close menu"
    : railCollapsed
      ? "Expand sidebar"
      : "Collapse sidebar";

  return (
    <div
      className={styles.shell}
      data-collapsed={railCollapsed}
      data-density={settings.density}
      data-instant={instantCollapse || undefined}
      data-mobile-open={drawerOpen || undefined}
    >
      <aside
        aria-label="Sidebar"
        className={styles.sidebar}
        inert={!isDesktop && !drawerOpen ? true : undefined}
      >
        <SidebarTooltipGroup>
          <div className={styles.brandRow}>
            <AuthenticatedAccountControl
              collapsed={railCollapsed}
              dock="top"
              ownerEmail={ownerEmail}
              placement="sidebar"
              role={role}
              username={username}
            />
            <span aria-hidden="true" className={styles.collapseSlot} />
          </div>

          <div className={styles.collapseAnchor}>
            <SidebarTooltip
              enabled
              kbd={modifierLabel === "⌘" ? "⌘B" : "Ctrl+B"}
              label={collapseLabel}
              sideOffset={8}
            >
              <button
                aria-expanded={isDesktop ? !railCollapsed : undefined}
                aria-label={collapseLabel}
                className={`mc-press ${styles.collapseButton}`}
                data-collapsed={railCollapsed ? "true" : undefined}
                onClick={() => {
                  if (isDesktop) setSidebarCollapsed(!collapsed);
                  else closeMobile();
                }}
                type="button"
              >
                {railCollapsed ? (
                  <PanelLeftOpenIcon className="mc-animated-icon" size={16} />
                ) : (
                  <PanelLeftCloseIcon className="mc-animated-icon" size={16} />
                )}
              </button>
            </SidebarTooltip>
          </div>

          <nav aria-label="Main" className={styles.nav}>
            <div className={styles.collapseReserve} aria-hidden="true">
              <div className={styles.collapseReserveInner}>
                <div className={styles.collapseReserveSpace} />
              </div>
            </div>

            <div className={styles.topLinks}>
              {dashboardTopLevelItems.map((item) => (
                <NavButton
                  collapsed={railCollapsed}
                  key={item.id}
                  label={item.label}
                  onSelect={goTo}
                  section={item.id}
                  selected={section === item.id}
                />
              ))}
            </div>

            <div aria-hidden="true" className={styles.navDivider} />

            {navGroups.map((group, groupIndex) => (
              <div className={styles.group} key={group.id}>
                {groupIndex > 0 ? (
                  <div aria-hidden="true" className={styles.navDivider} />
                ) : null}
                <div className={styles.groupLabel}>{group.label}</div>
                <div className={styles.groupItems}>
                  {group.items.map((item) => (
                    <NavButton
                      collapsed={railCollapsed}
                      key={item.id}
                      label={item.label}
                      onSelect={goTo}
                      section={item.id}
                      selected={section === item.id}
                    />
                  ))}
                </div>
              </div>
            ))}

            {isAdmin ? (
              <>
                <div aria-hidden="true" className={styles.navDivider} />
                <div className={styles.group}>
                  <div className={styles.groupLabel}>Control</div>
                  <div className={styles.groupItems}>
                    {dashboardAdminItems.map((item) => (
                      <NavButton
                        attention={
                          item.id === "inbox" && unreadFeedback.length > 0
                        }
                        attentionTone="danger"
                        collapsed={railCollapsed}
                        key={item.id}
                        label={item.label}
                        onSelect={goTo}
                        section={item.id}
                        selected={section === item.id}
                      />
                    ))}
                  </div>
                </div>
              </>
            ) : null}
          </nav>

          <div className={styles.sidebarFooter}>
            <div
              className={controlStyles.settingsControl}
              data-collapsed={railCollapsed}
            >
              <SidebarTooltip
                enabled={railCollapsed}
                label="Settings"
                sideOffset={10}
              >
                <button
                  aria-current={section === "settings" ? "page" : undefined}
                  className={controlStyles.settingsTrigger}
                  data-active={section === "settings"}
                  onClick={() => goTo("settings")}
                  type="button"
                >
                  <SettingsIcon className="mc-animated-icon" size={16} />
                  <span className={controlStyles.settingsTriggerLabel}>
                    Settings
                  </span>
                </button>
              </SidebarTooltip>
            </div>
          </div>
        </SidebarTooltipGroup>
      </aside>

      <div
        aria-hidden="true"
        className={styles.scrim}
        onClick={() => closeMobile()}
      />

      <div
        className={styles.mainColumn}
        inert={drawerOpen ? true : undefined}
      >
        <header className={styles.header}>
          <div className={styles.headerCopy}>
            <SidebarTooltip
              enabled={!isDesktop && !drawerOpen}
              label="Open menu"
              sideOffset={8}
            >
              <button
                aria-label="Open menu"
                className={`mc-press ${styles.mobileMenuButton}`}
                onClick={() => toggleSidebar(false)}
                type="button"
              >
                <PanelLeftOpenIcon className="mc-animated-icon" size={16} />
              </button>
            </SidebarTooltip>
            <h1 className={styles.titlePill}>{titlePill}</h1>
          </div>
          <div className={styles.headerCenter}>
            <DashboardSearch
              onNavigate={goTo}
              onShortcutsOpenChange={(open) => {
                setShortcutsOpen(open);
                if (open) {
                  setNotificationsOpen(false);
                }
              }}
              shortcutsOpen={shortcutsOpen}
            />
            <DashboardNotificationsPopover
              items={notifications}
              onClear={clearNotifications}
              onNavigate={goTo}
              onOpenChange={setNotificationsOpen}
              onOpenFeedbackMessage={onOpenFeedbackMessage}
              open={notificationsOpen}
            />
          </div>
          <div className={styles.headerAside}>
            <NimbusRailDock
              mode={railMode}
              nimbusEnabled={nimbusAssistantEnabled}
              onSelect={onRailDockSelect}
            />
          </div>
        </header>

        <div className={styles.content}>
          <div className={styles.contentRow}>
            <div
              className={`scroll-line ${styles.stage}`}
              data-dashboard-stage="true"
            >
              {subnav === undefined ? null : (
                <div className={styles.subnav}>{subnav}</div>
              )}
              <div className={styles.contentInner} data-mission-content-inner="">
                <LayoutGroup id="mission-section-surfaces">
                  {children}
                </LayoutGroup>
              </div>
            </div>
            <NimbusRailColumn
              craftPresence={isAdmin}
              mode={railMode}
              nimbusEnabled={nimbusAssistantEnabled}
              onClose={() => persistRailMode("closed")}
              ownerId={ownerId}
              pulse={inboxPulse}
            />
          </div>
        </div>
      </div>
    </div>
  );
}
