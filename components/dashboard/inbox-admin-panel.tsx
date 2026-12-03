"use client";

import { feedbackKindLabels } from "@/lib/nimbus-auth-types";

import styles from "./inbox-admin-panel.module.css";
import type {
  AdminFeedbackItem,
  useAdminFeedbackInbox,
} from "./use-admin-feedback-inbox";

type InboxAdminPanelProps = Readonly<{
  inbox: ReturnType<typeof useAdminFeedbackInbox>;
  onOpenMessage: (item: AdminFeedbackItem) => void;
}>;

export function InboxAdminPanel({
  inbox,
  onOpenMessage,
}: InboxAdminPanelProps) {
  return (
    <section className={styles.panel} aria-label="Inbox">
      <header className={styles.header}>
        <div>
          <span>Control</span>
          <h2>Inbox</h2>
        </div>
      </header>

      {inbox.error ? (
        <p className={styles.error} role="alert">
          {inbox.error}
        </p>
      ) : null}

      {inbox.items.length === 0 ? (
        <p className={styles.empty}>No messages yet.</p>
      ) : (
        <ul className={styles.list}>
          {inbox.items.map((item) => (
            <li
              className={item.readAt === null ? styles.unread : undefined}
              key={item.id}
            >
              <button
                className={styles.rowButton}
                onClick={() => onOpenMessage(item)}
                type="button"
              >
                <div className={styles.meta}>
                  <strong>{feedbackKindLabels[item.kind]}</strong>
                  <span>
                    @{item.fromUsername} · {item.fromEmail}
                  </span>
                  <time dateTime={item.createdAt}>
                    {new Date(item.createdAt).toLocaleString()}
                  </time>
                </div>
                {item.subject ? <h3>{item.subject}</h3> : null}
                <p>{item.body}</p>
              </button>
              <div className={styles.actions}>
                {item.archivedAt === null ? (
                  <button
                    disabled={inbox.busy}
                    onClick={() => {
                      void inbox.patchItem(item.id, "archive");
                    }}
                    type="button"
                  >
                    Archive
                  </button>
                ) : (
                  <span className={styles.badge}>Archived</span>
                )}
              </div>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
