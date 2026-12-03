"use client";

import { NimbusDrawer } from "@/components/ui/nimbus-drawer";
import { feedbackKindLabels } from "@/lib/nimbus-auth-types";

import styles from "./inbox-admin-panel.module.css";
import type { AdminFeedbackItem } from "./use-admin-feedback-inbox";

type FeedbackMessagePopupProps = Readonly<{
  busy?: boolean;
  item: AdminFeedbackItem | null;
  onArchive?: (id: string) => void;
  onClose: () => void;
}>;

export function FeedbackMessagePopup({
  busy = false,
  item,
  onArchive,
  onClose,
}: FeedbackMessagePopupProps) {
  return (
    <NimbusDrawer
      footer={
        item === null ? null : (
          <>
            {item.archivedAt === null && onArchive ? (
              <button
                className={styles.drawerGhost}
                disabled={busy}
                onClick={() => onArchive(item.id)}
                type="button"
              >
                Archive
              </button>
            ) : null}
            <button
              className={styles.drawerSave}
              onClick={onClose}
              type="button"
            >
              Close
            </button>
          </>
        )
      }
      isOpen={item !== null}
      onClose={onClose}
      title={
        item?.subject?.trim() ||
        (item ? feedbackKindLabels[item.kind] : "Message")
      }
    >
      {item === null ? null : (
        <div className={styles.messageBody}>
          <p className={styles.messageMeta}>
            @{item.fromUsername} · {item.fromEmail}
            <br />
            {new Date(item.createdAt).toLocaleString()} ·{" "}
            {feedbackKindLabels[item.kind]}
          </p>
          <p className={styles.messageText}>{item.body}</p>
        </div>
      )}
    </NimbusDrawer>
  );
}
