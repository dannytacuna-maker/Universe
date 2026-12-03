"use client";

import {
  NimbusWorkspace,
  WorkspacePanel,
  useArrivalWorkspace,
} from "@/components/ui/nimbus-workspace";

import type {
  FrenchLearningProfile,
  FrenchLearningProfileUpdate,
  FrenchPracticeSession,
  FrenchPracticeSessionUpdate,
  NewFrenchPracticeSession,
} from "./french-learning-record";
import type { FrenchLearningSummary } from "./french-learning-summary";
import styles from "./french-station-dashboard.module.css";

type FrenchStationDashboardProps = Readonly<{
  isLoading: boolean;
  isVisible: boolean;
  onAddSession: (input: NewFrenchPracticeSession) => Promise<void>;
  onEditSession: (input: FrenchPracticeSessionUpdate) => Promise<void>;
  onRemoveSession: (sessionId: string) => Promise<void>;
  onUpdateProfile: (input: FrenchLearningProfileUpdate) => Promise<void>;
  profile: FrenchLearningProfile | null;
  sessions: readonly FrenchPracticeSession[];
  storageError: string | null;
  summary: FrenchLearningSummary;
}>;

const duolingoLearnUrl = "https://www.duolingo.com/learn";

export function FrenchStationDashboard({
  isLoading,
  isVisible,
}: FrenchStationDashboardProps) {
  const [isOpen, setIsOpen] = useArrivalWorkspace(isVisible);

  if (!isVisible) return null;

  return (
    <NimbusWorkspace
      description="Continue language practice on Duolingo, then return here."
      eyebrow="Personal Growth · Language"
      isBusy={isLoading}
      isOpen={isOpen}
      onOpenChange={setIsOpen}
      status="External practice"
      surfaceId="french-learning"
      title="Language"
    >
      <WorkspacePanel span={12}>
        <div className={styles.launch}>
          <p className={styles.copy}>
            Nimbus keeps the route. Language practice stays on Duolingo.
          </p>
          <a
            className={`mc-btn-primary ${styles.launchButton}`}
            href={duolingoLearnUrl}
            rel="noopener noreferrer"
            target="_blank"
          >
            Open Duolingo
            <span aria-hidden="true">↗</span>
          </a>
          <p className={styles.note}>
            Opens in a new tab. Your Duolingo account stays with Duolingo.
          </p>
        </div>
      </WorkspacePanel>
    </NimbusWorkspace>
  );
}
