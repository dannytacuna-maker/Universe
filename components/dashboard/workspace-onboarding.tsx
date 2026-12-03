"use client";

import { useEffect, useState } from "react";

import { NimbusCharacter } from "@/components/brand/nimbus-character";
import { NimbusModal } from "@/components/ui/nimbus-modal";
import {
  defaultWorkspaceModuleLabels,
  workspaceModuleIds,
  type NimbusWorkspacePreferences,
  type WorkspaceModuleId,
} from "@/lib/workspace-modules";

import styles from "./workspace-onboarding.module.css";

const moduleHints: Record<WorkspaceModuleId, string> = {
  work: "Deliverables and career deadlines",
  university: "Classes, courses, exams",
  "jiu-jitsu": "Martial arts or sport sessions",
  "strength-physique": "Gym / training program",
  reading: "Books you’re working through",
};

type WorkspaceOnboardingProps = Readonly<{
  mode: "first-run" | "settings";
  onClose?: () => void;
  onSave: (prefs: Partial<NimbusWorkspacePreferences>) => void;
  open: boolean;
  workspace: NimbusWorkspacePreferences;
}>;

export function WorkspaceOnboarding({
  mode,
  onClose,
  onSave,
  open,
  workspace,
}: WorkspaceOnboardingProps) {
  const [enabled, setEnabled] = useState<Set<WorkspaceModuleId>>(
    () => new Set(workspace.enabledModules),
  );
  const [labels, setLabels] = useState<
    Partial<Record<WorkspaceModuleId, string>>
  >(() => ({ ...workspace.labels }));

  // Sync draft only when the modal opens — not when workspace object refs
  // churn on parent re-renders (that was wiping rename keystrokes).
  useEffect(() => {
    if (!open) return;
    setEnabled(new Set(workspace.enabledModules));
    setLabels({ ...workspace.labels });
    // eslint-disable-next-line react-hooks/exhaustive-deps -- open edge only
  }, [open]);

  const toggle = (id: WorkspaceModuleId) => {
    setEnabled((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const handleSave = () => {
    const enabledModules = workspaceModuleIds.filter((id) => enabled.has(id));
    onSave({
      enabledModules:
        enabledModules.length > 0 ? enabledModules : ["reading"],
      labels,
      firstRunCompleted: true,
    });
    onClose?.();
  };

  const title =
    mode === "first-run" ? "Shape your Nimbus" : "Workspace modules";

  return (
    <NimbusModal
      descriptionId="workspace-onboarding-desc"
      isOpen={open}
      onClose={() => {
        if (mode === "settings") onClose?.();
      }}
      size="lg"
      title={title}
    >
      <div className={styles.body}>
        {mode === "first-run" ? (
          <div className={styles.hero}>
            <NimbusCharacter
              height={72}
              shadow
              variant={{ kind: "expression", name: "hello" }}
            />
            <p id="workspace-onboarding-desc" className={styles.lead}>
              Pick what you track. Schedule, notes, and Home stay on for
              everyone. Your data stays private to this account.
            </p>
          </div>
        ) : (
          <p id="workspace-onboarding-desc" className={styles.lead}>
            Turn modules on or off and rename them to match your life.
          </p>
        )}

        <ul className={styles.moduleList}>
          {workspaceModuleIds.map((id) => {
            const active = enabled.has(id);
            const label =
              labels[id]?.trim() || defaultWorkspaceModuleLabels[id];
            return (
              <li data-active={active ? "true" : undefined} key={id}>
                <label className={styles.moduleRow}>
                  <input
                    checked={active}
                    onChange={() => toggle(id)}
                    type="checkbox"
                  />
                  <span className={styles.moduleCopy}>
                    <strong>{defaultWorkspaceModuleLabels[id]}</strong>
                    <small>{moduleHints[id]}</small>
                  </span>
                </label>
                {active ? (
                  <input
                    aria-label={`Rename ${defaultWorkspaceModuleLabels[id]}`}
                    className={styles.rename}
                    onChange={(event) =>
                      setLabels((prev) => ({
                        ...prev,
                        [id]: event.target.value,
                      }))
                    }
                    placeholder={defaultWorkspaceModuleLabels[id]}
                    type="text"
                    value={labels[id] ?? ""}
                  />
                ) : null}
                {active && label !== defaultWorkspaceModuleLabels[id] ? (
                  <span className={styles.renameHint}>Shows as “{label}”</span>
                ) : null}
              </li>
            );
          })}
        </ul>

        <div className={styles.actions}>
          {mode === "settings" ? (
            <button
              className={styles.ghost}
              onClick={() => onClose?.()}
              type="button"
            >
              Cancel
            </button>
          ) : null}
          <button className={styles.primary} onClick={handleSave} type="button">
            {mode === "first-run" ? "Start with this kit" : "Save modules"}
          </button>
        </div>
      </div>
    </NimbusModal>
  );
}
