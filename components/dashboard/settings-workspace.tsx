"use client";

import { useEffect, useState } from "react";

import type { CalendarSchedulePayload } from "@/lib/calendar-schedule";
import {
  applyMissionTheme,
  getNimbusSettings,
  subscribeNimbusSettings,
  updateNimbusSettings,
  type EventCardStyle,
  type MissionThemeMode,
} from "@/lib/nimbus-settings";

import styles from "./settings-workspace.module.css";
import { useNimbusToast } from "@/components/ui/nimbus-toast";
import { useGmailBrief } from "./use-gmail-brief";

type SettingsWorkspaceProps = Readonly<{
  onOpenModules?: () => void;
}>;

export function SettingsWorkspace({ onOpenModules }: SettingsWorkspaceProps) {
  const toast = useNimbusToast();
  const gmail = useGmailBrief();
  const [gmailConfigured, setGmailConfigured] = useState(true);
  const [gmailEmail, setGmailEmail] = useState<string | null>(null);
  const [settings, setSettings] = useState(() => getNimbusSettings());
  const [icsDraft, setIcsDraft] = useState("");
  const [feedStatus, setFeedStatus] = useState<
    CalendarSchedulePayload["status"] | "idle" | "loading"
  >("idle");
  const [feedDetail, setFeedDetail] = useState<string | null>(null);
  const [feedCount, setFeedCount] = useState(0);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    return subscribeNimbusSettings(() => {
      setSettings(getNimbusSettings());
    });
  }, []);

  const refreshFeed = async () => {
    setFeedStatus("loading");
    try {
      const response = await fetch("/api/calendar/schedule", {
        credentials: "same-origin",
      });
      const payload = (await response.json()) as CalendarSchedulePayload;
      setFeedStatus(payload.status);
      setFeedDetail(payload.detail);
      setFeedCount(payload.events?.length ?? 0);
    } catch {
      setFeedStatus("unavailable");
      setFeedDetail("Could not check calendar feed.");
    }
  };

  useEffect(() => {
    void refreshFeed();
  }, []);

  useEffect(() => {
    void (async () => {
      try {
        const response = await fetch("/api/gmail/status", {
          credentials: "same-origin",
        });
        if (!response.ok) return;
        const payload = (await response.json()) as {
          configured?: boolean;
          connected?: boolean;
          emailAddress?: string | null;
        };
        setGmailConfigured(payload.configured !== false);
        setGmailEmail(payload.emailAddress ?? null);
      } catch {
        // Ignore status failures.
      }
    })();
  }, []);

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const gmailFlag = params.get("gmail");
    if (!gmailFlag) return;
    if (gmailFlag === "ok") {
      toast.push({
        title: "Gmail connected",
        detail: "Scan mail from Settings when you want a fresh brief.",
        tone: "success",
      });
      void gmail.scan().catch(() => undefined);
    } else {
      toast.push({
        title: "Gmail connect failed",
        detail: `Code: ${gmailFlag}`,
        tone: "danger",
      });
    }
    params.delete("gmail");
    const next = `${window.location.pathname}?${params.toString()}`.replace(
      /\?$/,
      "",
    );
    window.history.replaceState({}, "", next || "/?section=settings");
    // Intentional: run once on mount for OAuth return query.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const setTheme = (theme: MissionThemeMode) => {
    const next = updateNimbusSettings({ theme });
    applyMissionTheme(next.theme);
    setSettings(next);
  };

  const setCardStyle = (eventCardStyle: EventCardStyle) => {
    setSettings(updateNimbusSettings({ eventCardStyle }));
  };

  const connectFeed = async () => {
    const icsUrl = icsDraft.trim();
    if (!icsUrl) return;
    setSaving(true);
    try {
      const response = await fetch("/api/calendar/schedule", {
        method: "POST",
        credentials: "same-origin",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ icsUrl }),
      });
      const payload = (await response.json()) as CalendarSchedulePayload;
      setFeedStatus(payload.status);
      setFeedDetail(payload.detail);
      setFeedCount(payload.events?.length ?? 0);
      if (payload.status === "ok") {
        setIcsDraft("");
        toast.push({
          title: "Calendar connected",
          detail: "Events from your feed show on Calendar.",
          tone: "success",
        });
      } else {
        toast.push({
          title: "Couldn’t connect",
          detail: payload.detail ?? "Check the subscribe URL and try again.",
          tone: "danger",
        });
      }
    } catch {
      toast.push({
        title: "Couldn’t connect",
        detail: "Network error while saving the calendar URL.",
        tone: "danger",
      });
    } finally {
      setSaving(false);
    }
  };

  const disconnectFeed = async () => {
    setSaving(true);
    try {
      const response = await fetch("/api/calendar/schedule", {
        method: "DELETE",
        credentials: "same-origin",
      });
      const payload = (await response.json()) as CalendarSchedulePayload;
      setFeedStatus(payload.status);
      setFeedDetail(payload.detail);
      setFeedCount(payload.events?.length ?? 0);
      toast.push({
        title: "Calendar disconnected",
        detail: "Your Schedule keeps events you added in Nimbus.",
        tone: "success",
      });
    } catch {
      toast.push({
        title: "Couldn’t disconnect",
        detail: "Try again in a moment.",
        tone: "danger",
      });
    } finally {
      setSaving(false);
    }
  };

  return (
    <section aria-label="Settings" className={styles.page}>
      <header className={styles.header}>
        <div>
          <p className={styles.eyebrow}>Your OS</p>
          <h2 className={styles.title}>Settings</h2>
          <p className={styles.lead}>Make Nimbus fit how you live.</p>
        </div>
      </header>

      <div className={styles.stack}>
        <section className={styles.rowCard}>
          <div className={styles.rowCopy}>
            <h3 className={styles.cardTitle}>Theme</h3>
            <p className={styles.rowHint}>Light or dark.</p>
          </div>
          <div className={styles.segment} role="group" aria-label="Theme">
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
        </section>

        <section className={styles.card}>
          <h3 className={styles.cardTitle}>Calendar</h3>
          <p className={styles.copy}>How events look on your Schedule.</p>

          <div className={styles.fieldBlock}>
            <p className={styles.fieldLabel}>Event boxes</p>
            <div className={styles.segment} role="group" aria-label="Event boxes">
              <button
                data-active={settings.eventCardStyle === "dot"}
                onClick={() => setCardStyle("dot")}
                type="button"
              >
                Dot
              </button>
              <button
                data-active={settings.eventCardStyle === "soft"}
                onClick={() => setCardStyle("soft")}
                type="button"
              >
                Soft fill
              </button>
            </div>
          </div>

          <label className={styles.toggle}>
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
          <label className={styles.toggle}>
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
            <span>Ask before deleting</span>
          </label>
        </section>

        <section className={styles.card}>
          <h3 className={styles.cardTitle}>Connect Gmail</h3>
          <p className={styles.copy}>
            Readonly access for professor mail. Nimbus briefs what matters and
            proposes University homework — Approve required before anything is
            written.
          </p>
          <div className={styles.statusRow}>
            <p
              className={styles.status}
              data-tone={gmail.connected ? "ok" : undefined}
            >
              {!gmailConfigured
                ? "Gmail OAuth secret missing on Vercel."
                : gmail.connected
                  ? `Connected${gmailEmail ? ` · ${gmailEmail}` : ""}${
                      gmail.scannedAt
                        ? ` · scanned ${new Date(gmail.scannedAt).toLocaleString()}`
                        : ""
                    }`
                  : "Not connected"}
            </p>
            <div className={styles.statusActions}>
              {gmail.connected ? (
                <>
                  <button
                    className={styles.linkButton}
                    disabled={gmail.loading}
                    onClick={() => {
                      void gmail.scan().then((result) => {
                        toast.push({
                          title: "Gmail scanned",
                          detail: `${result.brief.length} brief · ${result.homework.filter((item) => item.status === "pending").length} homework`,
                          tone: "success",
                        });
                      }).catch((caught: unknown) => {
                        toast.push({
                          title: "Scan failed",
                          detail:
                            caught instanceof Error
                              ? caught.message
                              : "Try again.",
                          tone: "danger",
                        });
                      });
                    }}
                    type="button"
                  >
                    {gmail.loading ? "Scanning…" : "Scan inbox"}
                  </button>
                  <button
                    className={styles.linkButton}
                    disabled={gmail.loading}
                    onClick={() => {
                      void fetch("/api/gmail/brief", {
                        method: "DELETE",
                        credentials: "same-origin",
                      }).then(() => {
                        setGmailEmail(null);
                        void gmail.refresh();
                        toast.push({
                          title: "Gmail disconnected",
                          detail: "Tokens cleared for this account.",
                          tone: "success",
                        });
                      });
                    }}
                    type="button"
                  >
                    Disconnect
                  </button>
                </>
              ) : (
                <a className={styles.primary} href="/api/gmail/connect">
                  Connect Gmail
                </a>
              )}
            </div>
          </div>
        </section>

        <section className={styles.card}>
          <h3 className={styles.cardTitle}>Connect Google / Apple</h3>
          <p className={styles.copy}>
            Paste your secret calendar link. Events pull into Nimbus as read-only
            (Google stays the source). Edits you make in Nimbus stay in Nimbus
            until two-way Google sign-in ships.
          </p>
          <ol className={styles.steps}>
            <li>Google Calendar → Settings → your calendar</li>
            <li>Integrate calendar → copy Secret address in iCal format</li>
          </ol>
          <div className={styles.connectRow}>
            <input
              aria-label="Calendar subscribe URL"
              className={styles.input}
              onChange={(event) => setIcsDraft(event.target.value)}
              placeholder="https://calendar.google.com/calendar/ical/…/basic.ics"
              type="url"
              value={icsDraft}
            />
            <button
              className={styles.primary}
              disabled={saving || icsDraft.trim().length === 0}
              onClick={() => void connectFeed()}
              type="button"
            >
              {saving ? "Saving…" : "Connect"}
            </button>
          </div>
          <div className={styles.statusRow}>
            <p
              className={styles.status}
              data-tone={
                feedStatus === "ok"
                  ? "ok"
                  : feedStatus === "needs_calendar_access"
                    ? "warn"
                    : undefined
              }
            >
              {feedStatus === "loading"
                ? "Checking…"
                : feedStatus === "ok"
                  ? `Connected · ${feedCount} event${feedCount === 1 ? "" : "s"} pulled in`
                  : (feedDetail ?? "Not connected")}
            </p>
            <div className={styles.statusActions}>
              {feedStatus === "ok" ? (
                <>
                  <button
                    className={styles.linkButton}
                    disabled={saving}
                    onClick={() => void refreshFeed()}
                    type="button"
                  >
                    Refresh
                  </button>
                  <button
                    className={styles.linkButton}
                    disabled={saving}
                    onClick={() => void disconnectFeed()}
                    type="button"
                  >
                    Disconnect
                  </button>
                </>
              ) : null}
            </div>
          </div>
        </section>

        <section className={styles.rowCard}>
          <div className={styles.rowCopy}>
            <h3 className={styles.cardTitle}>Workspace</h3>
            <p className={styles.rowHint}>Turn modules on or off and rename them.</p>
          </div>
          {onOpenModules ? (
            <button
              className={styles.secondary}
              onClick={onOpenModules}
              type="button"
            >
              Modules
            </button>
          ) : null}
        </section>
      </div>
    </section>
  );
}
