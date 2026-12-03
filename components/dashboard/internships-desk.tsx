"use client";

import { useMemo, useState } from "react";

import { NimbusDrawer } from "@/components/ui/nimbus-drawer";
import {
  internshipStatuses,
  internshipStatusLabels,
  type InternshipApplication,
  type InternshipApplicationDraft,
  type InternshipStatus,
} from "@/lib/internships";

import styles from "./internships-desk.module.css";
import { useNimbusInternships } from "./use-nimbus-internships";

type FilterId = InternshipStatus | "all";

const emptyDraft = (): InternshipApplicationDraft => ({
  company: "",
  notes: "",
  role: "",
  status: "saved",
  url: "",
});

function draftFromApplication(
  application: InternshipApplication,
): InternshipApplicationDraft {
  return {
    company: application.company,
    notes: application.notes,
    role: application.role,
    status: application.status,
    url: application.url,
  };
}

function formatUpdated(iso: string) {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "—";
  return date.toLocaleDateString(undefined, {
    day: "numeric",
    month: "short",
    year: "numeric",
  });
}

export function InternshipsDesk() {
  const { applications, remove, save, setStatus } = useNimbusInternships();
  const [filter, setFilter] = useState<FilterId>("all");
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [creating, setCreating] = useState(false);
  const [draft, setDraft] = useState<InternshipApplicationDraft>(emptyDraft);
  const [error, setError] = useState<string | null>(null);

  const selected = useMemo(
    () => applications.find((entry) => entry.id === selectedId) ?? null,
    [applications, selectedId],
  );

  const filtered = useMemo(() => {
    if (filter === "all") return applications;
    return applications.filter((entry) => entry.status === filter);
  }, [applications, filter]);

  const openCreate = () => {
    setCreating(true);
    setSelectedId(null);
    setDraft(emptyDraft());
    setError(null);
  };

  const openEdit = (application: InternshipApplication) => {
    setCreating(false);
    setSelectedId(application.id);
    setDraft(draftFromApplication(application));
    setError(null);
  };

  const closeDrawer = () => {
    setCreating(false);
    setSelectedId(null);
    setError(null);
  };

  const onSave = () => {
    try {
      const saved = save(draft, creating ? undefined : (selectedId ?? undefined));
      setCreating(false);
      setSelectedId(saved.id);
      setDraft(draftFromApplication(saved));
      setError(null);
    } catch (caught: unknown) {
      setError(caught instanceof Error ? caught.message : "Could not save.");
    }
  };

  const onDelete = () => {
    if (!selectedId) return;
    remove(selectedId);
    closeDrawer();
  };

  const drawerOpen = creating || selectedId !== null;

  return (
    <section className={styles.page}>
      <header className={styles.header}>
        <div>
          <h2>Internships</h2>
          <p className={styles.lede}>
            Track roles you care about — saved, applied, interview, offer. No
            auto-apply; this is your application desk.
          </p>
        </div>
        <div className={styles.headerActions}>
          <button className={styles.addButton} onClick={openCreate} type="button">
            Add role
          </button>
        </div>
      </header>

      <div className={styles.filters} role="tablist" aria-label="Filter by status">
        <button
          className={styles.filterChip}
          data-active={filter === "all"}
          onClick={() => setFilter("all")}
          type="button"
        >
          All · {applications.length}
        </button>
        {internshipStatuses.map((status) => {
          const count = applications.filter(
            (entry) => entry.status === status,
          ).length;
          return (
            <button
              key={status}
              className={styles.filterChip}
              data-active={filter === status}
              onClick={() => setFilter(status)}
              type="button"
            >
              {internshipStatusLabels[status]} · {count}
            </button>
          );
        })}
      </div>

      <div className={styles.board}>
        {filtered.length === 0 ? (
          <p className={styles.empty}>
            {applications.length === 0
              ? "No applications yet. Add a role you’re watching or applied to."
              : "Nothing in this status."}
          </p>
        ) : (
          filtered.map((application) => (
            <button
              key={application.id}
              className={styles.row}
              onClick={() => openEdit(application)}
              type="button"
            >
              <div className={styles.rowMain}>
                <p className={styles.rowTitle}>
                  {application.role} · {application.company}
                </p>
                <p className={styles.rowMeta}>
                  Updated {formatUpdated(application.updatedAt)}
                  {application.url ? ` · ${application.url}` : ""}
                </p>
              </div>
              <span
                className={styles.statusChip}
                data-tone={application.status}
              >
                {internshipStatusLabels[application.status]}
              </span>
            </button>
          ))
        )}
      </div>

      <NimbusDrawer
        footer={
          <div className={styles.drawerFooter}>
            {!creating && selectedId ? (
              <button
                className={styles.dangerButton}
                onClick={onDelete}
                type="button"
              >
                Delete
              </button>
            ) : null}
            <button
              className={styles.ghostButton}
              onClick={closeDrawer}
              type="button"
            >
              Close
            </button>
            <button className={styles.saveButton} onClick={onSave} type="button">
              Save
            </button>
          </div>
        }
        isOpen={drawerOpen}
        onClose={closeDrawer}
        title={creating ? "Add internship" : "Application"}
        width="md"
      >
        <div className={styles.drawerForm}>
          <label className={styles.field}>
            <span>Company</span>
            <input
              onChange={(event) =>
                setDraft((current) => ({
                  ...current,
                  company: event.target.value,
                }))
              }
              value={draft.company}
            />
          </label>
          <label className={styles.field}>
            <span>Role</span>
            <input
              onChange={(event) =>
                setDraft((current) => ({
                  ...current,
                  role: event.target.value,
                }))
              }
              value={draft.role}
            />
          </label>
          <label className={styles.field}>
            <span>Posting URL</span>
            <input
              onChange={(event) =>
                setDraft((current) => ({
                  ...current,
                  url: event.target.value,
                }))
              }
              placeholder="https://"
              type="url"
              value={draft.url}
            />
          </label>
          <label className={styles.field}>
            <span>Status</span>
            <select
              onChange={(event) => {
                const status = event.target.value as InternshipStatus;
                setDraft((current) => ({ ...current, status }));
                if (!creating && selectedId) {
                  try {
                    setStatus(selectedId, status);
                  } catch {
                    // Draft still holds the value for Save.
                  }
                }
              }}
              value={draft.status}
            >
              {internshipStatuses.map((status) => (
                <option key={status} value={status}>
                  {internshipStatusLabels[status]}
                </option>
              ))}
            </select>
          </label>
          <label className={styles.field}>
            <span>Notes</span>
            <textarea
              onChange={(event) =>
                setDraft((current) => ({
                  ...current,
                  notes: event.target.value,
                }))
              }
              value={draft.notes}
            />
          </label>
          {error ? <p className={styles.empty}>{error}</p> : null}
        </div>
      </NimbusDrawer>
    </section>
  );
}
