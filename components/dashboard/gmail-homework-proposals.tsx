"use client";

import { useMemo } from "react";

import { listActiveUniversityCourses } from "@/components/universe/galaxies/university/university-course-catalog";
import { useUniversityRecords } from "@/components/universe/galaxies/university/use-university-records";
import { useNimbusToast } from "@/components/ui/nimbus-toast";

import styles from "./gmail-homework-proposals.module.css";
import { useGmailBrief } from "./use-gmail-brief";

type GmailHomeworkProposalsProps = Readonly<{
  records: ReturnType<typeof useUniversityRecords>;
}>;

export function GmailHomeworkProposals({
  records,
}: GmailHomeworkProposalsProps) {
  const toast = useNimbusToast();
  const { homework, setHomeworkStatus } = useGmailBrief();
  const courses = useMemo(() => listActiveUniversityCourses(), []);

  const pending = homework.filter((entry) => entry.status === "pending");
  if (pending.length === 0) return null;

  const defaultCourseId = courses[0]?.id ?? "custom-general";

  return (
    <section className={styles.panel} aria-label="Email homework proposals">
      <header className={styles.header}>
        <h3 className={styles.title}>From Gmail</h3>
        <p className={styles.copy}>
          Homework signals from your mailbox. Approve to add to University —
          nothing writes until you say so.
        </p>
      </header>
      <ul className={styles.list}>
        {pending.map((proposal) => (
          <li key={proposal.id} className={styles.card}>
            <p className={styles.kind}>University assignment</p>
            <p className={styles.summary}>{proposal.summary}</p>
            <p className={styles.meta}>
              {proposal.title}
              {proposal.from ? ` · ${proposal.from}` : ""}
            </p>
            <div className={styles.actions}>
              <button
                className={styles.approve}
                onClick={() => {
                  void (async () => {
                    try {
                      const courseId =
                        proposal.courseHint.trim() ||
                        courses.find((course) => {
                          const label = (
                            course.displayName || course.name
                          ).toLowerCase();
                          return (
                            label.length > 2 &&
                            proposal.subject.toLowerCase().includes(label)
                          );
                        })?.id ||
                        defaultCourseId;
                      await records.addAssignment({
                        courseId,
                        details: proposal.details,
                        dueAt: proposal.dueAt,
                        status: "planned",
                        title: proposal.title,
                      });
                      await setHomeworkStatus(proposal.id, "approved");
                      toast.push({
                        title: "Assignment added",
                        detail: proposal.title,
                        tone: "success",
                      });
                    } catch (caught: unknown) {
                      toast.push({
                        title: "Couldn’t add assignment",
                        detail:
                          caught instanceof Error
                            ? caught.message
                            : "Try again.",
                        tone: "danger",
                      });
                    }
                  })();
                }}
                type="button"
              >
                Approve
              </button>
              <button
                className={styles.reject}
                onClick={() => {
                  void setHomeworkStatus(proposal.id, "rejected").catch(() => {
                    toast.push({
                      title: "Couldn’t reject",
                      detail: "Try again.",
                      tone: "danger",
                    });
                  });
                }}
                type="button"
              >
                Reject
              </button>
            </div>
          </li>
        ))}
      </ul>
    </section>
  );
}
