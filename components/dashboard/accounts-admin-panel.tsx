"use client";

import { useCallback, useEffect, useState, type FormEvent } from "react";

import { NimbusDrawer } from "@/components/ui/nimbus-drawer";
import { PillSelect } from "@/components/ui/pill-select";

import styles from "./accounts-admin-panel.module.css";

type AdminUser = Readonly<{
  activity: Readonly<{
    collections: ReadonlyArray<
      Readonly<{ count: number; id: string; label: string }>
    >;
    lastSeenAt: string | null;
    recordCount: number;
    sessionCount: number;
  }>;
  createdAt: string;
  disabledAt: string | null;
  displayName: string | null;
  email: string;
  id: string;
  role: "admin" | "member";
  username: string;
}>;

type UserDraft = Readonly<{
  disabled: boolean;
  displayName: string;
  email: string;
  password: string;
  role: "admin" | "member";
  username: string;
}>;

const roleOptions = [
  { label: "Member", value: "member" },
  { label: "Admin", value: "admin" },
] as const;

function emptyDraft(): UserDraft {
  return {
    disabled: false,
    displayName: "",
    email: "",
    password: "",
    role: "member",
    username: "",
  };
}

function draftFromUser(user: AdminUser): UserDraft {
  return {
    disabled: user.disabledAt !== null,
    displayName: user.displayName ?? "",
    email: user.email,
    password: "",
    role: user.role,
    username: user.username,
  };
}

function formatWhen(iso: string | null) {
  if (!iso) return "Never";
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "Never";
  return new Intl.DateTimeFormat("en-GB", {
    day: "numeric",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  }).format(date);
}

function formatTenure(iso: string) {
  const created = new Date(iso).getTime();
  if (Number.isNaN(created)) return "—";
  const days = Math.max(0, Math.floor((Date.now() - created) / 86_400_000));
  if (days === 0) return "Joined today";
  if (days === 1) return "1 day on Nimbus";
  if (days < 30) return `${days} days on Nimbus`;
  const months = Math.floor(days / 30);
  if (months < 12) return `${months} mo on Nimbus`;
  const years = Math.floor(months / 12);
  return `${years}y on Nimbus`;
}

export function AccountsAdminPanel() {
  const [users, setUsers] = useState<AdminUser[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [createDraft, setCreateDraft] = useState<UserDraft>(emptyDraft);
  const [editing, setEditing] = useState<AdminUser | null>(null);
  const [editDraft, setEditDraft] = useState<UserDraft>(emptyDraft);
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    const response = await fetch("/api/admin/users", { cache: "no-store" });
    const payload: unknown = await response.json().catch(() => null);
    if (!response.ok) {
      const message =
        typeof payload === "object" &&
        payload !== null &&
        "error" in payload &&
        typeof (payload as { error?: unknown }).error === "string"
          ? (payload as { error: string }).error
          : "Could not load accounts.";
      setError(message);
      return;
    }
    if (
      typeof payload === "object" &&
      payload !== null &&
      "users" in payload &&
      Array.isArray((payload as { users?: unknown }).users)
    ) {
      setUsers((payload as { users: AdminUser[] }).users);
      setError(null);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const onCreate = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const response = await fetch("/api/admin/users", {
        body: JSON.stringify({
          displayName: createDraft.displayName.trim() || null,
          email: createDraft.email,
          password: createDraft.password,
          role: createDraft.role,
          username: createDraft.username,
        }),
        headers: { "Content-Type": "application/json" },
        method: "POST",
      });
      const payload: unknown = await response.json().catch(() => null);
      if (!response.ok) {
        const message =
          typeof payload === "object" &&
          payload !== null &&
          "error" in payload &&
          typeof (payload as { error?: unknown }).error === "string"
            ? (payload as { error: string }).error
            : "Could not create account.";
        setError(message);
        return;
      }
      setCreateDraft(emptyDraft());
      await load();
    } finally {
      setBusy(false);
    }
  };

  const onSaveEdit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (editing === null) return;
    setBusy(true);
    setError(null);
    try {
      const response = await fetch("/api/admin/users", {
        body: JSON.stringify({
          disabled: editDraft.disabled,
          displayName: editDraft.displayName.trim() || null,
          email: editDraft.email,
          password: editDraft.password.trim() || undefined,
          role: editDraft.role,
          userId: editing.id,
          username: editDraft.username,
        }),
        headers: { "Content-Type": "application/json" },
        method: "PATCH",
      });
      const payload: unknown = await response.json().catch(() => null);
      if (!response.ok) {
        const message =
          typeof payload === "object" &&
          payload !== null &&
          "error" in payload &&
          typeof (payload as { error?: unknown }).error === "string"
            ? (payload as { error: string }).error
            : "Could not update account.";
        setError(message);
        return;
      }
      setEditing(null);
      await load();
    } finally {
      setBusy(false);
    }
  };

  const removeUser = async (userId: string) => {
    setBusy(true);
    try {
      const response = await fetch(
        `/api/admin/users?userId=${encodeURIComponent(userId)}`,
        { method: "DELETE" },
      );
      if (!response.ok) {
        const payload: unknown = await response.json().catch(() => null);
        const message =
          typeof payload === "object" &&
          payload !== null &&
          "error" in payload &&
          typeof (payload as { error?: unknown }).error === "string"
            ? (payload as { error: string }).error
            : "Could not delete account.";
        setError(message);
        return;
      }
      if (editing?.id === userId) setEditing(null);
      await load();
    } finally {
      setBusy(false);
    }
  };

  const resetUser = async (userId: string) => {
    setBusy(true);
    setError(null);
    try {
      const response = await fetch("/api/admin/users", {
        body: JSON.stringify({ action: "reset", userId }),
        headers: { "Content-Type": "application/json" },
        method: "PATCH",
      });
      const payload: unknown = await response.json().catch(() => null);
      if (!response.ok) {
        const message =
          typeof payload === "object" &&
          payload !== null &&
          "error" in payload &&
          typeof (payload as { error?: unknown }).error === "string"
            ? (payload as { error: string }).error
            : "Could not reset account.";
        setError(message);
        return;
      }
      await load();
    } finally {
      setBusy(false);
    }
  };

  return (
    <section className={styles.panel} aria-label="Accounts">
      <header className={styles.header}>
        <div>
          <span>Control</span>
          <h2>Accounts</h2>
          <p className={styles.lede}>
            Create tester accounts. Each person gets their own Nimbus data —
            calendar, projects, training, notes — saved under their user id.
          </p>
        </div>
      </header>

      <form className={styles.createForm} onSubmit={onCreate}>
        <label>
          <span>Name</span>
          <input
            onChange={(event) =>
              setCreateDraft({ ...createDraft, displayName: event.target.value })
            }
            placeholder="Alex Rivera"
            value={createDraft.displayName}
          />
        </label>
        <label>
          <span>Username</span>
          <input
            onChange={(event) =>
              setCreateDraft({ ...createDraft, username: event.target.value })
            }
            required
            value={createDraft.username}
          />
        </label>
        <label>
          <span>Email</span>
          <input
            onChange={(event) =>
              setCreateDraft({ ...createDraft, email: event.target.value })
            }
            required
            type="email"
            value={createDraft.email}
          />
        </label>
        <label>
          <span>Password</span>
          <input
            minLength={8}
            onChange={(event) =>
              setCreateDraft({ ...createDraft, password: event.target.value })
            }
            required
            type="text"
            value={createDraft.password}
          />
        </label>
        <div className={styles.roleField}>
          <PillSelect
            label="Role"
            onChange={(value) =>
              setCreateDraft({
                ...createDraft,
                role: value as "admin" | "member",
              })
            }
            options={[...roleOptions]}
            value={createDraft.role}
          />
        </div>
        <button disabled={busy} type="submit">
          Add account
        </button>
      </form>

      {error ? (
        <p className={styles.error} role="alert">
          {error}
        </p>
      ) : null}

      <ul className={styles.list}>
        {users.map((user) => {
          const topCollections = user.activity.collections.slice(0, 3);
          return (
            <li key={user.id}>
              <div className={styles.userMain}>
                <strong>
                  {user.displayName ?? `@${user.username}`}
                  {user.displayName ? (
                    <span className={styles.handle}> @{user.username}</span>
                  ) : null}
                </strong>
                <span>{user.email}</span>
                <small>
                  {user.role}
                  {user.disabledAt !== null ? " · disabled" : ""}
                  {" · "}
                  {formatTenure(user.createdAt)}
                  {" · last seen "}
                  {formatWhen(user.activity.lastSeenAt)}
                </small>
                <p className={styles.activityLine}>
                  {user.activity.recordCount} synced records
                  {user.activity.sessionCount > 0
                    ? ` · ${user.activity.sessionCount} sessions`
                    : ""}
                  {topCollections.length > 0
                    ? ` · ${topCollections
                        .map((item) => `${item.label} ${item.count}`)
                        .join(", ")}`
                    : " · no cloud activity yet"}
                </p>
              </div>
              <div className={styles.rowActions}>
                <button
                  disabled={busy}
                  onClick={() => {
                    setEditing(user);
                    setEditDraft(draftFromUser(user));
                  }}
                  type="button"
                >
                  Manage
                </button>
                {user.role === "admin" ? (
                  <span className={styles.badge}>Main</span>
                ) : (
                  <>
                    <button
                      disabled={busy}
                      onClick={() => {
                        if (
                          window.confirm(
                            `Reset ${user.displayName ?? user.username} to the intro package? This clears their Nimbus data and shows onboarding again.`,
                          )
                        ) {
                          void resetUser(user.id);
                        }
                      }}
                      type="button"
                    >
                      Reset intro
                    </button>
                    <button
                      disabled={busy}
                      onClick={() => {
                        void removeUser(user.id);
                      }}
                      type="button"
                    >
                      Delete
                    </button>
                  </>
                )}
              </div>
            </li>
          );
        })}
      </ul>

      <NimbusDrawer
        footer={
          editing === null ? null : (
            <>
              {editing.role !== "admin" ? (
                <button
                  className={styles.drawerDanger}
                  disabled={busy}
                  onClick={() => {
                    void removeUser(editing.id);
                  }}
                  type="button"
                >
                  Delete
                </button>
              ) : null}
              <button
                className={styles.drawerGhost}
                onClick={() => setEditing(null)}
                type="button"
              >
                Cancel
              </button>
              <button
                className={styles.drawerSave}
                disabled={busy}
                form="account-edit-form"
                type="submit"
              >
                Save
              </button>
            </>
          )
        }
        isOpen={editing !== null}
        onClose={() => setEditing(null)}
        title={
          editing
            ? `Manage ${editing.displayName ?? `@${editing.username}`}`
            : "Manage account"
        }
      >
        {editing === null ? null : (
          <form
            className={styles.editForm}
            id="account-edit-form"
            onSubmit={onSaveEdit}
          >
            <label className={styles.editField}>
              <span>Name</span>
              <input
                onChange={(event) =>
                  setEditDraft({ ...editDraft, displayName: event.target.value })
                }
                value={editDraft.displayName}
              />
            </label>
            <label className={styles.editField}>
              <span>Username</span>
              <input
                onChange={(event) =>
                  setEditDraft({ ...editDraft, username: event.target.value })
                }
                required
                value={editDraft.username}
              />
            </label>
            <label className={styles.editField}>
              <span>Email</span>
              <input
                onChange={(event) =>
                  setEditDraft({ ...editDraft, email: event.target.value })
                }
                required
                type="email"
                value={editDraft.email}
              />
            </label>
            <label className={styles.editField}>
              <span>New password (optional)</span>
              <input
                minLength={8}
                onChange={(event) =>
                  setEditDraft({ ...editDraft, password: event.target.value })
                }
                placeholder="Leave blank to keep"
                type="text"
                value={editDraft.password}
              />
            </label>
            <PillSelect
              disabled={editing.role === "admin"}
              label="Role"
              onChange={(value) =>
                setEditDraft({
                  ...editDraft,
                  role: value as "admin" | "member",
                })
              }
              options={[...roleOptions]}
              value={editDraft.role}
            />
            {editing.role !== "admin" ? (
              <label className={styles.checkRow}>
                <input
                  checked={editDraft.disabled}
                  onChange={(event) =>
                    setEditDraft({
                      ...editDraft,
                      disabled: event.target.checked,
                    })
                  }
                  type="checkbox"
                />
                Disable account
              </label>
            ) : null}

            <div className={styles.activityBlock}>
              <strong>Activity</strong>
              <p>
                Joined {formatWhen(editing.createdAt)} ·{" "}
                {formatTenure(editing.createdAt)}
              </p>
              <p>Last seen {formatWhen(editing.activity.lastSeenAt)}</p>
              <p>
                {editing.activity.recordCount} synced records ·{" "}
                {editing.activity.sessionCount} sessions
              </p>
              {editing.activity.collections.length > 0 ? (
                <ul>
                  {editing.activity.collections.map((item) => (
                    <li key={item.id}>
                      {item.label}: {item.count}
                    </li>
                  ))}
                </ul>
              ) : (
                <p>No synced cloud data yet — local-only until first sync.</p>
              )}
            </div>
          </form>
        )}
      </NimbusDrawer>
    </section>
  );
}
