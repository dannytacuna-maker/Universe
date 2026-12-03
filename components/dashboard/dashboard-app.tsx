"use client";

import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";

import { FeedbackComposer } from "@/components/auth/feedback-composer";
import { useNimbusCloudSync } from "@/components/nimbus/use-nimbus-cloud-sync";
import { JiuJitsuTrainingLog } from "@/components/universe/galaxies/personal-growth/jiu-jitsu/jiu-jitsu-training-log";
import { useJiuJitsuSessions } from "@/components/universe/galaxies/personal-growth/jiu-jitsu/use-jiu-jitsu-sessions";
import { CelestialLibraryDashboard } from "@/components/universe/galaxies/personal-growth/reading/celestial-library-dashboard";
import { useReadingLibrary } from "@/components/universe/galaxies/personal-growth/reading/use-reading-library";
import { GymPlaylistPlayer } from "@/components/universe/galaxies/personal-growth/strength-physique/gym-playlist-player";
import { TrainingProgramArchive } from "@/components/universe/galaxies/personal-growth/strength-physique/training-program-archive";
import { useStrengthPhysique } from "@/components/universe/galaxies/personal-growth/strength-physique/use-strength-physique";
import { WhisTrainingAssistant } from "@/components/universe/galaxies/personal-growth/strength-physique/whis-training-assistant";
import { deriveStrengthReview } from "@/components/universe/galaxies/personal-growth/strength-physique/derive-strength-review";
import { isUnreliableCanvasAssignmentTitle } from "@/components/universe/galaxies/university/university-campus-pulse";
import { isAssignmentResolved } from "@/components/universe/galaxies/university/university-operations-summary";
import {
  bindUniversityCourseCatalog,
  listActiveUniversityCourses,
} from "@/components/universe/galaxies/university/university-course-catalog";
import { UniversityOperationsDashboard } from "@/components/universe/galaxies/university/university-operations-dashboard";
import { universityLaneNoteKinds } from "@/components/universe/galaxies/university/university-record";
import {
  ensureDemoWorkNotes,
  purgeDemoWorkNotes,
} from "@/components/universe/galaxies/university/university-repository";
import { useUniversityRecords } from "@/components/universe/galaxies/university/use-university-records";
import { setDemoSeedWritesAllowed } from "@/lib/demo-seed-guard";
import { ensureDemoJohnPersonalSeed } from "@/lib/demo-john-personal-seed";
import {
  createDashboardNavigationUrl,
  readDashboardNavigation,
  type DashboardNavigation,
} from "@/lib/dashboard-sections";
import { bindNimbusCalendarOwner } from "@/lib/nimbus-calendar";
import { bindNimbusSettingsOwner } from "@/lib/nimbus-settings";
import {
  bindNimbusNotesOwner,
  ensureDemoJohnNotes,
} from "@/lib/nimbus-notes";
import { bindMissionOwnerContext } from "@/lib/mission-owner-context";
import { bindNimbusProfileOwner } from "@/lib/nimbus-profile";
import { applyNimbusAccountDataReset } from "@/lib/nimbus-account-reset";
import { bindInternshipsOwner } from "@/lib/internships";
import {
  bindNimbusProjectsOwner,
  ensureDemoJohnProjects,
  purgeDemoWorkProjects,
} from "@/lib/nimbus-projects";
import { bindNimbusWorkspaceOwner } from "@/lib/nimbus-workspace";
import type { NimbusUserRole } from "@/lib/nimbus-auth-types";
import { bindTrainingPreferencesOwner } from "@/lib/training-preferences";
import {
  isModuleEnabled,
  isSectionAllowed,
} from "@/lib/workspace-modules";
import { useDashboardNavigationStore } from "@/store/dashboard-navigation-store-provider";

import { useTrainingPreferences } from "./use-training-preferences";

import { refreshMissionCalendarSnapshot } from "./use-nimbus-calendar";

import { DashboardSectionFrame } from "@/components/ui/dashboard-section-frame";
import { NimbusToastProvider } from "@/components/ui/nimbus-toast";

import { AccountsAdminPanel } from "./accounts-admin-panel";
import { DashboardChromeProvider } from "./dashboard-chrome";
import { DashboardShell } from "./dashboard-shell";
import shellStyles from "./dashboard-shell.module.css";
import { FeedbackMessagePopup } from "./feedback-message-popup";
import { HomeStatusPage } from "./home-status-page";
import { InboxAdminPanel } from "./inbox-admin-panel";
import { GmailHomeworkProposals } from "./gmail-homework-proposals";
import { InternshipsDesk } from "./internships-desk";
import { PeakShortsAdminPanel } from "./peak-shorts-admin-panel";
import { NimbusDocumentSyncToasts } from "./nimbus-document-sync-toasts";
import { NimbusThemeSync } from "./nimbus-theme-sync";
import { NotesWorkspace } from "./notes-workspace";
import { ProjectsBoard } from "./projects-board";
import { ScheduleWorkspace } from "./schedule-workspace";
import { SettingsWorkspace } from "./settings-workspace";
import {
  useAdminFeedbackInbox,
  type AdminFeedbackItem,
} from "./use-admin-feedback-inbox";
import { useNimbusProjects } from "./use-nimbus-projects";
import { useNimbusWorkspace } from "./use-nimbus-workspace";
import { WorkspaceOnboarding } from "./workspace-onboarding";

function preferredAccountDisplayName(input: {
  displayName: string | null;
  email: string;
}) {
  const fromAuth = input.displayName?.trim();
  if (fromAuth) return fromAuth.slice(0, 80);

  const local = input.email.split("@")[0]?.trim() ?? "";
  if (local.includes(".")) {
    return local
      .split(".")
      .filter(Boolean)
      .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
      .join(" ")
      .slice(0, 80);
  }

  return "Member";
}

type DashboardAppProps = Readonly<{
  dataResetAt: string | null;
  displayName: string | null;
  ownerEmail: string;
  ownerId: string;
  role: NimbusUserRole;
  username: string;
}>;

export function DashboardApp({
  dataResetAt,
  displayName,
  ownerEmail,
  ownerId,
  role,
  username,
}: DashboardAppProps) {
  const section = useDashboardNavigationStore((state) => state.section);
  const strengthSubview = useDashboardNavigationStore(
    (state) => state.strengthSubview,
  );
  const replaceNavigation = useDashboardNavigationStore(
    (state) => state.replaceNavigation,
  );
  const setStrengthSubview = useDashboardNavigationStore(
    (state) => state.setStrengthSubview,
  );
  const hasSyncedLocation = useRef(false);
  const [feedbackOpen, setFeedbackOpen] = useState(false);
  const [modulesEditorOpen, setModulesEditorOpen] = useState(false);
  const [workspaceReady, setWorkspaceReady] = useState(false);
  const [openFeedbackMessage, setOpenFeedbackMessage] =
    useState<AdminFeedbackItem | null>(null);
  const isAdmin = role === "admin";
  const adminInbox = useAdminFeedbackInbox(isAdmin);
  const isDemoJohn =
    username.trim().toLowerCase() === "johnsmith" ||
    ownerEmail.trim().toLowerCase() === "john.smith@nimbus.demo";
  const { workspace, updateWorkspace } = useNimbusWorkspace();
  const domainFocusDateKey = useDashboardNavigationStore(
    (state) => state.domainFocusDateKey,
  );
  const clearDomainFocus = useDashboardNavigationStore(
    (state) => state.clearDomainFocus,
  );

  // Owner context only — never emit store listeners during render.
  bindMissionOwnerContext({ isAdmin, ownerId });
  setDemoSeedWritesAllowed(isDemoJohn);

  useLayoutEffect(() => {
    let cancelled = false;

    const boot = async () => {
      setDemoSeedWritesAllowed(isDemoJohn);
      await applyNimbusAccountDataReset({ dataResetAt, ownerId });
      if (cancelled) return;

      const accountName = isDemoJohn
        ? "John Smith"
        : preferredAccountDisplayName({ displayName, email: ownerEmail });

      bindNimbusCalendarOwner(ownerId, {
        seedProfile: isDemoJohn ? "demo" : isAdmin ? "owner" : "none",
      });
      bindNimbusSettingsOwner(ownerId);
      bindNimbusProfileOwner(ownerId, {
        defaultDisplayName: accountName,
        inheritLegacy: isAdmin,
        // Never keep a username (or other non-name handles) as the greeting name.
        replaceNames: [username, "Operator", "Member"],
      });
      bindNimbusNotesOwner(ownerId, { inheritLegacy: isAdmin });
      bindNimbusProjectsOwner(ownerId, { keepSharedSeeds: isDemoJohn });
      bindInternshipsOwner(ownerId);
      bindNimbusWorkspaceOwner(ownerId, {
        inheritFullKit: isAdmin || isDemoJohn,
        demoWorkLabel: isDemoJohn,
      });
      bindUniversityCourseCatalog(ownerId, {
        demoWorkCourses: isDemoJohn,
        includeBuiltinCourses: isAdmin && !isDemoJohn,
      });
      bindTrainingPreferencesOwner(ownerId);
      setWorkspaceReady(true);
      refreshMissionCalendarSnapshot();
    };

    void boot();
    return () => {
      cancelled = true;
    };
  }, [
    dataResetAt,
    displayName,
    isAdmin,
    isDemoJohn,
    ownerEmail,
    ownerId,
    username,
  ]);

  useEffect(() => {
    if (!workspaceReady) return;
    if (isDemoJohn) {
      ensureDemoJohnProjects();
      ensureDemoJohnNotes();
      void ensureDemoWorkNotes();
      void ensureDemoJohnPersonalSeed().then(() => {
        refreshMissionCalendarSnapshot();
      });
      return;
    }
    // Real accounts: strip leaked John Smith Work seeds off notes + Projects.
    purgeDemoWorkProjects();
    void purgeDemoWorkNotes().then(() => {
      purgeDemoWorkProjects();
    });
  }, [isDemoJohn, workspaceReady]);

  useEffect(() => {
    if (isAdmin) return;
    if (strengthSubview === "archive" || strengthSubview === "playlist") {
      setStrengthSubview("training");
    }
  }, [isAdmin, setStrengthSubview, strengthSubview]);

  useEffect(() => {
    if (section === "observatory" || section === "french") {
      replaceNavigation({ section: "home", strengthSubview });
      return;
    }
    if (isAdmin) return;
    if (
      section === "accounts" ||
      section === "inbox" ||
      section === "peak-shorts"
    ) {
      replaceNavigation({ section: "home", strengthSubview });
    }
  }, [isAdmin, replaceNavigation, section, strengthSubview]);

  useEffect(() => {
    if (!isSectionAllowed(section, workspace)) {
      replaceNavigation({ section: "home", strengthSubview });
    }
  }, [replaceNavigation, section, strengthSubview, workspace]);

  useEffect(() => {
    if (domainFocusDateKey === null) return;
    if (section === "jiu-jitsu" || section === "strength-physique") return;
    clearDomainFocus();
  }, [clearDomainFocus, domainFocusDateKey, section]);

  const {
    addSession,
    editSession,
    isLoading: isTrainingLogLoading,
    progress: jiuJitsuProgress,
    removeSession,
    sessions: jiuJitsuSessions,
    storageError: trainingStorageError,
  } = useJiuJitsuSessions();
  const {
    addTrainingSession,
    isLoading: isStrengthLoading,
    progress: strengthProgress,
    removeTrainingSession,
    editTrainingSession,
    sessions: strengthTrainingSessions,
    storageError: strengthStorageError,
  } = useStrengthPhysique();
  const { preferences: trainingPreferences } = useTrainingPreferences();
  const strengthWeeklySessions = useMemo(
    () => deriveStrengthReview(strengthTrainingSessions).weeklySessions,
    [strengthTrainingSessions],
  );
  const {
    addBook,
    addSession: addReadingSession,
    books: readingBooks,
    editBook,
    isLoading: isReadingLoading,
    removeBook: removeReadingBook,
    removeSession: removeReadingSession,
    sessions: readingSessions,
    storageError: readingStorageError,
    summary: readingSummary,
  } = useReadingLibrary();
  const universityRecords = useUniversityRecords();
  const cloudSync = useNimbusCloudSync();
  const navigationSnapshot = useMemo(
    (): DashboardNavigation => ({
      section,
      strengthSubview,
    }),
    [section, strengthSubview],
  );

  useEffect(() => {
    if (hasSyncedLocation.current) return;
    hasSyncedLocation.current = true;
    replaceNavigation(readDashboardNavigation(window.location.search));
  }, [replaceNavigation]);

  useEffect(() => {
    if (!hasSyncedLocation.current) return;

    const nextUrl = createDashboardNavigationUrl(
      window.location.href,
      navigationSnapshot,
    );
    if (
      `${window.location.pathname}${window.location.search}${window.location.hash}` !==
      nextUrl
    ) {
      window.history.pushState(null, "", nextUrl);
    }
  }, [navigationSnapshot]);

  useEffect(() => {
    const handlePopState = () => {
      replaceNavigation(readDashboardNavigation(window.location.search));
    };

    window.addEventListener("popstate", handlePopState);
    return () => window.removeEventListener("popstate", handlePopState);
  }, [replaceNavigation]);

  const { projects: nimbusProjects } = useNimbusProjects();

  /** True attention — overdue or urgent open projects, not every work note. */
  const workAttentionCount = useMemo(() => {
    if (!isModuleEnabled("work", workspace)) return 0;
    const todayKey = new Date().toISOString().slice(0, 10);
    return nimbusProjects.filter(
      (project) =>
        project.stage !== "done" &&
        (project.urgent ||
          (project.dueDateKey !== null && project.dueDateKey < todayKey)),
    ).length;
  }, [nimbusProjects, workspace]);

  const universityNoteCount = useMemo(() => {
    if (!isModuleEnabled("university", workspace)) return 0;
    const courseIds = new Set(
      listActiveUniversityCourses({ demoMode: false }).map(
        (course) => course.id,
      ),
    );
    const kinds = new Set<string>(universityLaneNoteKinds);
    return universityRecords.notes.filter(
      (note) => courseIds.has(note.courseId) && kinds.has(note.kind),
    ).length;
  }, [universityRecords.notes, workspace]);

  const universityAssignmentPulse = useMemo(() => {
    const relevant = universityRecords.assignments.filter(
      (assignment) => !isUnreliableCanvasAssignmentTitle(assignment.title),
    );
    const cleared = relevant.filter((assignment) =>
      isAssignmentResolved(assignment),
    ).length;
    const open = relevant.length - cleared;
    const total = relevant.length;
    return {
      cleared,
      open,
      overdue: universityRecords.summary.overdueCount,
      percent:
        total === 0 ? null : Math.round((cleared / total) * 100),
      total,
    };
  }, [universityRecords.assignments, universityRecords.summary.overdueCount]);

  const activeReadingBook = useMemo(() => {
    const active =
      readingSummary.currentBook ??
      readingBooks.find((book) => book.status === "reading") ??
      null;
    return active?.title ?? null;
  }, [readingBooks, readingSummary.currentBook]);

  const activeReadingProgress = useMemo(() => {
    const active =
      readingSummary.currentBook ??
      readingBooks.find((book) => book.status === "reading") ??
      null;
    if (active === null || active.totalPages <= 0) return null;
    return Math.min(100, (active.currentPage / active.totalPages) * 100);
  }, [readingBooks, readingSummary.currentBook]);

  // Archive + Playlist are owner-only personal surfaces.
  const subnav =
    section === "strength-physique" && isAdmin ? (
      <>
        <button
          className={shellStyles.subnavButton}
          data-active={strengthSubview === "training"}
          onClick={() => setStrengthSubview("training")}
          type="button"
        >
          Training
        </button>
        <button
          className={shellStyles.subnavButton}
          data-active={strengthSubview === "archive"}
          onClick={() => setStrengthSubview("archive")}
          type="button"
        >
          Archive
        </button>
        <button
          className={shellStyles.subnavButton}
          data-active={strengthSubview === "playlist"}
          onClick={() => setStrengthSubview("playlist")}
          type="button"
        >
          Playlist
        </button>
      </>
    ) : null;

  const showFirstRun = workspaceReady && !workspace.firstRunCompleted;

  const unreadFeedbackNotifications = useMemo(
    () =>
      adminInbox.unread.slice(0, 5).map((item) => ({
        detail: item.body.slice(0, 120),
        id: item.id,
        title:
          item.kind === "section-request"
            ? item.subject?.trim() ||
              `Section request from @${item.fromUsername}`
            : item.subject?.trim() || `Message from @${item.fromUsername}`,
        when: new Date(item.createdAt).toLocaleString(),
      })),
    [adminInbox.unread],
  );

  const openMessage = (item: AdminFeedbackItem) => {
    setOpenFeedbackMessage(item);
    if (item.readAt === null) {
      void adminInbox.patchItem(item.id, "read");
    }
  };

  return (
    <NimbusToastProvider>
    <NimbusDocumentSyncToasts />
    <NimbusThemeSync />
    <FeedbackComposer
      onClose={() => setFeedbackOpen(false)}
      open={feedbackOpen}
    />
    <FeedbackMessagePopup
      busy={adminInbox.busy}
      item={openFeedbackMessage}
      onArchive={(id) => {
        void adminInbox.patchItem(id, "archive");
        setOpenFeedbackMessage(null);
      }}
      onClose={() => setOpenFeedbackMessage(null)}
    />
    <WorkspaceOnboarding
      mode="first-run"
      onSave={updateWorkspace}
      open={showFirstRun}
      workspace={workspace}
    />
    <WorkspaceOnboarding
      mode="settings"
      onClose={() => setModulesEditorOpen(false)}
      onSave={(patch) => {
        updateWorkspace(patch);
        setModulesEditorOpen(false);
      }}
      open={modulesEditorOpen}
      workspace={workspace}
    />
    <DashboardChromeProvider layout="page">
      <DashboardShell
        inboxPulse={{
          activeReadingBook,
          activeReadingProgress,
          jiuJitsuWeeklySessions: jiuJitsuProgress.weeklySessions,
          jiuJitsuWeeklyTarget: trainingPreferences.jiuJitsuWeeklyTarget,
          strengthWeeklyCompleted: strengthWeeklySessions,
          strengthWeeklyTarget: trainingPreferences.strengthWeeklyTarget,
        }}
        isAdmin={isAdmin}
        onMarkFeedbackRead={(feedbackId) => {
          void adminInbox.patchItem(feedbackId, "read");
        }}
        onOpenFeedback={() => setFeedbackOpen(true)}
        onOpenFeedbackMessage={(feedbackId) => {
          const item = adminInbox.items.find(
            (entry) => entry.id === feedbackId,
          );
          if (item) openMessage(item);
        }}
        onOpenModules={() => setModulesEditorOpen(true)}
        openWorkItems={workAttentionCount}
        openUniversityAssignments={
          isModuleEnabled("university", workspace)
            ? universityAssignmentPulse.open
            : 0
        }
        ownerEmail={ownerEmail}
        ownerId={ownerId}
        role={role}
        subnav={subnav}
        syncStatus={cloudSync.status}
        unreadFeedback={unreadFeedbackNotifications}
        username={username}
      >
        <DashboardSectionFrame
          sectionKey={`${section}:${strengthSubview}`}
        >
        {section === "home" ? (
          <HomeStatusPage
            snapshot={{
              activeReadingBook,
              activeReadingProgress,
              jiuJitsuSessionCount: jiuJitsuSessions.length,
              jiuJitsuWeeklySessions: jiuJitsuProgress.weeklySessions,
              jiuJitsuWeeklyTarget: trainingPreferences.jiuJitsuWeeklyTarget,
              openUniversityAssignments:
                universityAssignmentPulse.open > 0
                  ? universityAssignmentPulse.open
                  : universityNoteCount,
              overdueUniversityAssignments: universityAssignmentPulse.overdue,
              strengthSessionCount: strengthTrainingSessions.length,
              strengthWeeklyCompleted: strengthWeeklySessions,
              strengthWeeklyTarget: trainingPreferences.strengthWeeklyTarget,
              trainingDays: [
                ...jiuJitsuSessions.map((session) => ({
                  dateKey: session.occurredOn,
                  count: 1 as const,
                  kind: "jiu-jitsu" as const,
                })),
                ...strengthTrainingSessions.map((session) => ({
                  dateKey: session.occurredOn,
                  count: 1 as const,
                  kind: "strength" as const,
                })),
              ],
              universityClearedAssignments: universityAssignmentPulse.cleared,
              universityProgress: universityAssignmentPulse.percent,
              universityTotalAssignments: universityAssignmentPulse.total,
            }}
          />
        ) : null}

        {section === "schedule" ? (
          <ScheduleWorkspace craftPreview enhancedCraft={isAdmin} />
        ) : null}

        {section === "notes" ? <NotesWorkspace /> : null}

        {section === "projects" ? (
          <ProjectsBoard
            craftPreview
            enhancedCraft={isAdmin}
          />
        ) : null}

        {section === "internships" ? <InternshipsDesk /> : null}

        {section === "work" && isSectionAllowed(section, workspace) ? (
          <UniversityOperationsDashboard
            craftPreview={isAdmin}
            defaultExpanded
            isVisible
            lane="work"
            records={universityRecords}
          />
        ) : null}

        {section === "university" && isSectionAllowed(section, workspace) ? (
          <div
            style={{
              display: "flex",
              flexDirection: "column",
              gap: "0.75rem",
              minHeight: 0,
              height: "100%",
              overflow: "auto",
              padding: "1rem var(--content-pad, 1.5rem) 0",
            }}
          >
            <GmailHomeworkProposals records={universityRecords} />
            <div style={{ minHeight: 0, flex: 1 }}>
              <UniversityOperationsDashboard
                craftPreview={isAdmin}
                defaultExpanded
                isVisible
                lane="university"
                records={universityRecords}
              />
            </div>
          </div>
        ) : null}

        {section === "jiu-jitsu" && isSectionAllowed(section, workspace) ? (
          <JiuJitsuTrainingLog
            focusDateKey={domainFocusDateKey}
            isLoading={isTrainingLogLoading}
            isVisible
            onAddSession={addSession}
            onEditSession={editSession}
            onFocusDateConsumed={clearDomainFocus}
            onRemoveSession={removeSession}
            progress={jiuJitsuProgress}
            sessions={jiuJitsuSessions}
            storageError={trainingStorageError}
          />
        ) : null}

        {section === "strength-physique" &&
        strengthSubview === "training" &&
        isSectionAllowed(section, workspace) ? (
          <WhisTrainingAssistant
            focusDateKey={domainFocusDateKey}
            isLoading={isStrengthLoading}
            isVisible
            onAddTrainingSession={addTrainingSession}
            onEditTrainingSession={editTrainingSession}
            onFocusDateConsumed={clearDomainFocus}
            onRemoveTrainingSession={removeTrainingSession}
            progress={strengthProgress}
            storageError={strengthStorageError}
            trainingSessions={strengthTrainingSessions}
          />
        ) : null}

        {isAdmin &&
        section === "strength-physique" &&
        strengthSubview === "archive" ? (
          <TrainingProgramArchive isVisible />
        ) : null}

        {isAdmin &&
        section === "strength-physique" &&
        strengthSubview === "playlist" ? (
          <GymPlaylistPlayer isVisible />
        ) : null}

        {section === "reading" ? (
          <CelestialLibraryDashboard
            books={readingBooks}
            craftPreview
            isLoading={isReadingLoading}
            isVisible
            onAddBook={addBook}
            onAddSession={addReadingSession}
            onEditBook={editBook}
            onRemoveBook={removeReadingBook}
            onRemoveSession={removeReadingSession}
            sessions={readingSessions}
            storageError={readingStorageError}
            summary={readingSummary}
          />
        ) : null}

        {isAdmin && section === "accounts" ? <AccountsAdminPanel /> : null}

        {isAdmin && section === "inbox" ? (
          <InboxAdminPanel
            inbox={adminInbox}
            onOpenMessage={openMessage}
          />
        ) : null}

        {isAdmin && section === "peak-shorts" ? (
          <PeakShortsAdminPanel />
        ) : null}

        {section === "settings" ? (
          <SettingsWorkspace
            onOpenModules={() => setModulesEditorOpen(true)}
          />
        ) : null}
        </DashboardSectionFrame>
      </DashboardShell>
    </DashboardChromeProvider>
    </NimbusToastProvider>
  );
}
