"use client";

import { useEffect, useMemo, useState } from "react";

import { NimbusDrawer } from "@/components/ui/nimbus-drawer";
import {
  peakShortsChannel,
  peakShortsRules,
  peakShortsStatusLabels,
  youtubeStudioUrl,
  youtubeWatchUrl,
  type PeakShortsVideo,
  type PeakShortsVideoStatus,
} from "@/lib/peak-shorts";

import styles from "./peak-shorts-admin-panel.module.css";

type PeakShortsTab = "overview" | "connect";
type DeskFilter = "all" | "waiting" | "live";

type LiveVideo = Readonly<{
  duration: string | null;
  id: string;
  publishedAt: string | null;
  thumbnailUrl: string | null;
  title: string;
  viewCount: number | null;
}>;

type LiveSnapshot = Readonly<{
  analyticsOk: boolean;
  channelId: string;
  handle: string;
  recentVideos: readonly LiveVideo[];
  subscriberCount: number | null;
  title: string;
  videoCount: number | null;
  viewCount: number | null;
}>;

type DeskRow = Readonly<{
  assetUrl: string | null;
  category: string | null;
  id: string;
  kind: "waiting" | "live";
  meta: string;
  scheduledAt: string | null;
  status: PeakShortsVideoStatus;
  thumbnailUrl: string | null;
  title: string;
  viewCount: number | null;
  youtubeId: string | null;
}>;

const tabs: readonly { id: PeakShortsTab; label: string }[] = [
  { id: "overview", label: "Overview" },
  { id: "connect", label: "Connect" },
];

function formatDate(iso: string | null) {
  if (!iso) return "—";
  return new Intl.DateTimeFormat("en-GB", {
    day: "numeric",
    month: "short",
    year: "numeric",
  }).format(new Date(iso));
}

function formatWhen(iso: string | null) {
  if (!iso) return "—";
  return new Intl.DateTimeFormat("en-GB", {
    day: "numeric",
    month: "short",
    hour: "2-digit",
    minute: "2-digit",
  }).format(new Date(iso));
}

function formatCount(value: number | null | undefined) {
  if (value == null) return "—";
  return value.toLocaleString("en-GB");
}

function statusTone(status: PeakShortsVideoStatus) {
  switch (status) {
    case "live":
      return "ok";
    case "approved":
    case "scheduled":
      return "brand";
    case "needs_sound":
      return "warn";
    case "rejected":
      return "danger";
    case "draft":
      return "muted";
    default: {
      const exhaustive: never = status;
      return exhaustive;
    }
  }
}

function isPlayableAsset(url: string | null) {
  if (!url) return false;
  if (url.includes("sample-aura-v1.mp4")) return false;
  return url.startsWith("http://") || url.startsWith("https://");
}

function readYtQueryFlag() {
  if (typeof window === "undefined") return null;
  return new URLSearchParams(window.location.search).get("yt");
}

function rowToSelected(row: DeskRow): PeakShortsVideo {
  return {
    assetUrl: isPlayableAsset(row.assetUrl) ? row.assetUrl : null,
    category: row.category,
    clipIds: [],
    createdAt: row.scheduledAt ?? new Date().toISOString(),
    description: "",
    id: row.id,
    rankingLabels: [],
    scheduledAt: row.scheduledAt,
    source: "pipeline",
    status: row.status,
    thumbnailUrl: row.thumbnailUrl,
    title: row.title,
    updatedAt: row.scheduledAt ?? new Date().toISOString(),
    youtubeId: row.youtubeId,
  };
}

export function PeakShortsAdminPanel() {
  const [tab, setTab] = useState<PeakShortsTab>("overview");
  const [filter, setFilter] = useState<DeskFilter>("all");
  const [youtubeConfigured, setYoutubeConfigured] = useState(false);
  const [youtubeConnected, setYoutubeConnected] = useState(false);
  const [live, setLive] = useState<LiveSnapshot | null>(null);
  const [liveError, setLiveError] = useState<string | null>(null);
  const [liveLoading, setLiveLoading] = useState(false);
  const [connectHint, setConnectHint] = useState<string | null>(null);
  const [selected, setSelected] = useState<PeakShortsVideo | null>(null);
  const [waiting, setWaiting] = useState<readonly PeakShortsVideo[]>([]);
  const [queueSource, setQueueSource] = useState<"seed" | "neon" | null>(null);
  const [queueSyncedAt, setQueueSyncedAt] = useState<string | null>(null);
  const [scheduleSlots, setScheduleSlots] = useState<readonly string[]>([
    "11:00",
    "13:00",
    "16:00",
    "18:00",
    "21:00",
  ]);
  const [assetByYoutubeId, setAssetByYoutubeId] = useState(
    () => new Map<string, string>(),
  );
  const [productionPaused, setProductionPaused] = useState(false);
  const [productionDetail, setProductionDetail] = useState<string | null>(null);
  const [queuedJobs, setQueuedJobs] = useState(0);
  const [jobsBusy, setJobsBusy] = useState(false);
  const [jobRows, setJobRows] = useState<
    readonly {
      id: string;
      publishAt: string;
      slotLocal: string;
      status: string;
      titleHint: string | null;
    }[]
  >([]);

  useEffect(() => {
    const flag = readYtQueryFlag();
    if (!flag) return;
    switch (flag) {
      case "ok":
        setConnectHint("Connected. Loading channel analytics.");
        setTab("overview");
        break;
      case "denied":
        setConnectHint("Google denied access. Try Connect again.");
        setTab("connect");
        break;
      case "state":
        setConnectHint("Connect session expired. Try Connect again.");
        setTab("connect");
        break;
      case "token":
        setConnectHint("Token exchange failed. Check the client secret.");
        setTab("connect");
        break;
      case "norefresh":
        setConnectHint("No refresh token returned. Reconnect with consent.");
        setTab("connect");
        break;
      default:
        setConnectHint(null);
    }
  }, []);

  useEffect(() => {
    let cancelled = false;
    void (async () => {
      try {
        const response = await fetch("/api/admin/peak-shorts/queue");
        if (!response.ok) return;
        const payload = (await response.json()) as {
          queue?: PeakShortsVideo[];
          scheduleSlots?: string[];
          source?: "seed" | "neon";
          syncedAt?: string | null;
          waiting?: PeakShortsVideo[];
        };
        if (cancelled) return;
        setWaiting(payload.waiting ?? []);
        setQueueSource(payload.source ?? null);
        setQueueSyncedAt(payload.syncedAt ?? null);
        if (payload.scheduleSlots?.length) {
          setScheduleSlots(payload.scheduleSlots);
        }
        const map = new Map<string, string>();
        for (const item of payload.queue ?? []) {
          if (item.youtubeId && isPlayableAsset(item.assetUrl)) {
            map.set(item.youtubeId, item.assetUrl!);
          }
        }
        setAssetByYoutubeId(map);
      } catch {
        // Queue optional until producer syncs.
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  const refreshJobs = async () => {
    try {
      const response = await fetch("/api/admin/peak-shorts/jobs");
      if (!response.ok) return;
      const payload = (await response.json()) as {
        jobs?: readonly { status: string }[];
        production?: {
          lastRunDetail?: string | null;
          paused?: boolean;
        };
      };
      setProductionPaused(Boolean(payload.production?.paused));
      setProductionDetail(payload.production?.lastRunDetail ?? null);
      const jobs = (payload.jobs ?? []) as {
        id: string;
        publishAt: string;
        slotLocal: string;
        status: string;
        titleHint: string | null;
      }[];
      setJobRows(jobs);
      setQueuedJobs(jobs.filter((job) => job.status === "queued").length);
    } catch {
      // optional
    }
  };

  useEffect(() => {
    void refreshJobs();
  }, []);

  useEffect(() => {
    let cancelled = false;
    void (async () => {
      try {
        const response = await fetch("/api/admin/peak-shorts/youtube/status");
        if (!response.ok) return;
        const payload = (await response.json()) as {
          configured?: boolean;
          connected?: boolean;
        };
        if (cancelled) return;
        setYoutubeConfigured(Boolean(payload.configured));
        setYoutubeConnected(Boolean(payload.connected));
      } catch {
        // best-effort
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    if (!youtubeConnected) {
      setLive(null);
      setLiveError(null);
      return;
    }
    let cancelled = false;
    setLiveLoading(true);
    void (async () => {
      try {
        const response = await fetch("/api/admin/peak-shorts/youtube/snapshot");
        const payload = (await response.json()) as {
          error?: string;
          snapshot?: LiveSnapshot;
        };
        if (cancelled) return;
        if (!response.ok || !payload.snapshot) {
          setLive(null);
          setLiveError(payload.error ?? "Could not load live YouTube data.");
          return;
        }
        setLive(payload.snapshot);
        setLiveError(null);
        setConnectHint(null);
      } catch {
        if (!cancelled) {
          setLive(null);
          setLiveError("Could not load live YouTube data.");
        }
      } finally {
        if (!cancelled) setLiveLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [youtubeConnected]);

  const youtubeIds = useMemo(() => {
    const ids = new Set<string>();
    for (const video of live?.recentVideos ?? []) ids.add(video.id);
    return ids;
  }, [live]);

  const waitingRows = useMemo((): DeskRow[] => {
    return waiting
      .filter((video) => {
        if (video.youtubeId && youtubeIds.has(video.youtubeId)) return false;
        return true;
      })
      .map((video) => ({
        assetUrl: isPlayableAsset(video.assetUrl) ? video.assetUrl : null,
        category: video.category,
        id: video.id,
        kind: "waiting" as const,
        meta: video.scheduledAt
          ? `Publishes ${formatWhen(video.scheduledAt)}`
          : video.category
            ? `Pipeline · ${video.category}`
            : "In pipeline",
        scheduledAt: video.scheduledAt,
        status: video.status,
        thumbnailUrl: video.thumbnailUrl,
        title: video.title,
        viewCount: null,
        youtubeId: video.youtubeId,
      }));
  }, [waiting, youtubeIds]);

  const liveRows = useMemo((): DeskRow[] => {
    return (live?.recentVideos ?? []).map((video) => ({
      assetUrl: assetByYoutubeId.get(video.id) ?? null,
      category: null,
      id: `live-${video.id}`,
      kind: "live" as const,
      meta: `${formatDate(video.publishedAt)} · ${formatCount(video.viewCount)} views`,
      scheduledAt: video.publishedAt,
      status: "live" as const,
      thumbnailUrl: video.thumbnailUrl,
      title: video.title,
      viewCount: video.viewCount,
      youtubeId: video.id,
    }));
  }, [assetByYoutubeId, live]);

  const deskRows = useMemo(() => {
    if (filter === "waiting") return waitingRows;
    if (filter === "live") return liveRows;
    return [...waitingRows, ...liveRows];
  }, [filter, liveRows, waitingRows]);

  const syncLabel =
    queueSource === "neon"
      ? queueSyncedAt
        ? `Worker synced ${formatWhen(queueSyncedAt)}`
        : "Worker queue live"
      : queueSource === "seed"
        ? "Queue seed (awaiting worker)"
        : "No queue yet";

  return (
    <section aria-label="YouTube Channel" className={styles.root}>
      <header className={styles.hero}>
        <div>
          <span className={styles.eyebrow}>Peak Shorts</span>
          <h2 className={styles.title}>
            {live?.title ?? peakShortsChannel.title}
          </h2>
          <p className={styles.copy}>
            Nimbus hunts, edits, and schedules Shorts for{" "}
            {live?.handle ?? peakShortsChannel.handle} on cadence{" "}
            {scheduleSlots.join(" · ")} Europe/Madrid. You oversee — you don’t
            supply clips.
          </p>
        </div>
        <div className={styles.heroActions}>
          <span
            className={styles.pill}
            data-tone={
              youtubeConnected ? "ok" : youtubeConfigured ? "warn" : "muted"
            }
          >
            {youtubeConnected
              ? "YouTube connected"
              : youtubeConfigured
                ? "Connect YouTube"
                : "Secret missing"}
          </span>
          <span
            className={styles.pill}
            data-tone={productionPaused ? "warn" : "ok"}
          >
            {productionPaused
              ? "Production paused"
              : `Auto · ${queuedJobs} queued`}
          </span>
          <span className={styles.pill} data-tone="muted">
            {syncLabel}
          </span>
          <button
            className={styles.ghostButton}
            disabled={jobsBusy}
            onClick={() => {
              setJobsBusy(true);
              void (async () => {
                try {
                  await fetch("/api/admin/peak-shorts/jobs", {
                    method: "POST",
                    headers: { "Content-Type": "application/json" },
                    body: JSON.stringify({
                      action: productionPaused ? "resume" : "pause",
                      paused: !productionPaused,
                    }),
                  });
                  await refreshJobs();
                } finally {
                  setJobsBusy(false);
                }
              })();
            }}
            type="button"
          >
            {productionPaused ? "Resume auto" : "Pause auto"}
          </button>
          <button
            className={styles.ghostButton}
            disabled={jobsBusy}
            onClick={() => {
              setJobsBusy(true);
              void (async () => {
                try {
                  await fetch("/api/admin/peak-shorts/jobs", {
                    method: "POST",
                    headers: { "Content-Type": "application/json" },
                    body: JSON.stringify({ action: "enqueue-now" }),
                  });
                  await refreshJobs();
                } finally {
                  setJobsBusy(false);
                }
              })();
            }}
            type="button"
          >
            Enqueue now
          </button>
          <a
            className={styles.ghostButton}
            href={`https://studio.youtube.com/channel/${peakShortsChannel.id}/videos/short`}
            rel="noreferrer"
            target="_blank"
          >
            Studio
          </a>
          <a
            className={styles.primaryButton}
            href="/api/admin/peak-shorts/youtube/connect"
          >
            {youtubeConnected ? "Reconnect" : "Connect"}
          </a>
        </div>
      </header>

      {connectHint ? <p className={styles.banner}>{connectHint}</p> : null}
      {liveError ? <p className={styles.banner}>{liveError}</p> : null}

      <div className={styles.tabs} role="tablist" aria-label="YouTube Channel">
        {tabs.map((entry) => (
          <button
            aria-selected={tab === entry.id}
            className={styles.tab}
            key={entry.id}
            onClick={() => setTab(entry.id)}
            role="tab"
            type="button"
          >
            {entry.label}
          </button>
        ))}
      </div>

      {tab === "overview" ? (
        <div className={styles.overview}>
          <div className={styles.kpiStrip} role="group" aria-label="Channel">
            <div className={styles.kpi}>
              <span className={styles.kpiLabel}>Subscribers</span>
              <strong className={styles.kpiValue}>
                {formatCount(live?.subscriberCount)}
              </strong>
            </div>
            <div className={styles.kpi}>
              <span className={styles.kpiLabel}>Views</span>
              <strong className={styles.kpiValue}>
                {formatCount(live?.viewCount)}
              </strong>
            </div>
            <div className={styles.kpi}>
              <span className={styles.kpiLabel}>On channel</span>
              <strong className={styles.kpiValue}>
                {formatCount(live?.videoCount ?? liveRows.length)}
              </strong>
            </div>
            <div className={styles.kpi}>
              <span className={styles.kpiLabel}>Waiting</span>
              <strong className={styles.kpiValue}>{waitingRows.length}</strong>
            </div>
          </div>

          <div className={styles.contentBoard}>
            <div className={styles.contentHead}>
              <h3 className={styles.panelTitle}>Channel desk</h3>
              <span className={styles.panelMeta}>
                {liveLoading ? "Loading channel…" : `${deskRows.length} shown`}
              </span>
            </div>
            <p className={styles.panelCopy}>
              Waiting = future scheduled Shorts from the auto producer. Live =
              public channel uploads.{" "}
              {productionDetail ? `Last cron: ${productionDetail}` : null}
            </p>

            {jobRows.some(
              (job) => job.status === "queued" || job.status === "running",
            ) ? (
              <ul className={styles.jobsStrip}>
                {jobRows
                  .filter(
                    (job) =>
                      job.status === "queued" || job.status === "running",
                  )
                  .slice(0, 8)
                  .map((job) => (
                    <li key={job.id}>
                      <span>
                        {job.status} · {job.slotLocal} ·{" "}
                        {formatWhen(job.publishAt)}
                        {job.titleHint ? ` · ${job.titleHint}` : ""}
                      </span>
                      {job.status === "queued" ? (
                        <button
                          className={styles.linkButton}
                          disabled={jobsBusy}
                          onClick={() => {
                            setJobsBusy(true);
                            void (async () => {
                              try {
                                await fetch("/api/admin/peak-shorts/jobs", {
                                  method: "POST",
                                  headers: {
                                    "Content-Type": "application/json",
                                  },
                                  body: JSON.stringify({
                                    action: "cancel",
                                    jobId: job.id,
                                  }),
                                });
                                await refreshJobs();
                              } finally {
                                setJobsBusy(false);
                              }
                            })();
                          }}
                          type="button"
                        >
                          Reject
                        </button>
                      ) : null}
                    </li>
                  ))}
              </ul>
            ) : null}

            <div
              className={styles.deskFilters}
              role="tablist"
              aria-label="Desk filter"
            >
              {(
                [
                  ["all", `All · ${waitingRows.length + liveRows.length}`],
                  ["waiting", `Waiting · ${waitingRows.length}`],
                  ["live", `Live · ${liveRows.length}`],
                ] as const
              ).map(([id, label]) => (
                <button
                  key={id}
                  className={styles.filterChip}
                  data-active={filter === id}
                  onClick={() => setFilter(id)}
                  type="button"
                >
                  {label}
                </button>
              ))}
            </div>

            {!youtubeConnected && waitingRows.length === 0 ? (
              <p className={styles.panelCopy}>
                Connect YouTube to load Live analytics, and point the render
                worker at this queue for Waiting items.
              </p>
            ) : deskRows.length === 0 ? (
              <p className={styles.panelCopy}>
                {filter === "waiting"
                  ? "Nothing waiting — no future schedules in the worker queue."
                  : filter === "live"
                    ? "No live uploads loaded yet."
                    : "Desk is empty."}
              </p>
            ) : (
              <ul className={styles.pipelineList}>
                {deskRows.map((row) => (
                  <li key={row.id}>
                    <button
                      className={styles.pipelineRowButton}
                      onClick={() => setSelected(rowToSelected(row))}
                      type="button"
                    >
                      <span className={styles.deskRow}>
                        {row.thumbnailUrl ? (
                          <span className={styles.deskThumb}>
                            {/* eslint-disable-next-line @next/next/no-img-element */}
                            <img alt="" src={row.thumbnailUrl} />
                          </span>
                        ) : (
                          <span
                            className={styles.deskThumb}
                            data-empty="true"
                          />
                        )}
                        <span className={styles.pipelineMain}>
                          <span
                            className={styles.statusChip}
                            data-tone={statusTone(row.status)}
                          >
                            {row.kind === "waiting"
                              ? peakShortsStatusLabels[row.status]
                              : "Live"}
                          </span>
                          <strong>{row.title}</strong>
                          <span className={styles.pipelineMeta}>
                            {row.meta}
                            {row.assetUrl
                              ? " · MP4 synced"
                              : row.kind === "waiting"
                                ? " · MP4 pending"
                                : ""}
                          </span>
                        </span>
                      </span>
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </div>
      ) : null}

      {tab === "connect" ? (
        <div className={styles.panelWide}>
          <h3 className={styles.panelTitle}>Channel + worker</h3>
          <p className={styles.panelCopy}>
            Sign in as <strong>acunaintern@gmail.com</strong> only. That owns{" "}
            {peakShortsChannel.handle}. The Python render worker POSTs{" "}
            <code>upload_queue.json</code> (with HTTPS <code>assetUrl</code> per
            MP4) so Waiting stays accurate.
          </p>
          <dl className={styles.envList}>
            <div>
              <dt>Channel</dt>
              <dd>{peakShortsChannel.id}</dd>
            </div>
            <div>
              <dt>YouTube</dt>
              <dd>
                {youtubeConnected
                  ? "Connected"
                  : youtubeConfigured
                    ? "Configured — click Connect"
                    : "Missing client secret"}
              </dd>
            </div>
            <div>
              <dt>Queue sync</dt>
              <dd>
                <code>POST /api/admin/peak-shorts/queue</code> · Bearer{" "}
                <code>PEAK_SHORTS_WORKER_SECRET</code>
              </dd>
            </div>
            <div>
              <dt>Rules</dt>
              <dd>{peakShortsRules.length} channel rules in code</dd>
            </div>
          </dl>
          <div className={styles.actions}>
            <a
              className={styles.primaryButton}
              href="/api/admin/peak-shorts/youtube/connect"
            >
              {youtubeConnected ? "Reconnect YouTube" : "Connect YouTube"}
            </a>
            <a
              className={styles.ghostButton}
              href={`https://www.youtube.com/channel/${peakShortsChannel.id}`}
              rel="noreferrer"
              target="_blank"
            >
              Open channel
            </a>
          </div>
        </div>
      ) : null}

      <NimbusDrawer
        isOpen={selected !== null}
        onClose={() => setSelected(null)}
        title={selected?.title ?? "Short"}
        width="lg"
        footer={
          selected ? (
            <div className={styles.drawerFooter}>
              {selected.youtubeId ? (
                <>
                  <a
                    className={styles.ghostButton}
                    href={
                      youtubeStudioUrl(selected.youtubeId) ??
                      `https://studio.youtube.com/video/${selected.youtubeId}/edit`
                    }
                    rel="noreferrer"
                    target="_blank"
                  >
                    Open in Studio
                  </a>
                  <a
                    className={styles.primaryButton}
                    href={
                      youtubeWatchUrl(selected.youtubeId) ??
                      `https://www.youtube.com/watch?v=${selected.youtubeId}`
                    }
                    rel="noreferrer"
                    target="_blank"
                  >
                    Open on YouTube
                  </a>
                </>
              ) : (
                <button
                  className={styles.ghostButton}
                  onClick={() => setSelected(null)}
                  type="button"
                >
                  Close
                </button>
              )}
            </div>
          ) : null
        }
      >
        {selected ? (
          <div className={styles.drawerBody}>
            {isPlayableAsset(selected.assetUrl) ? (
              <div className={styles.embed}>
                <video
                  className={styles.assetVideo}
                  controls
                  playsInline
                  preload="metadata"
                  src={selected.assetUrl!}
                >
                  <track kind="captions" />
                </video>
              </div>
            ) : (
              <div className={styles.assetPending}>
                {selected.thumbnailUrl ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img alt="" src={selected.thumbnailUrl} />
                ) : null}
                <p className={styles.panelCopy}>
                  MP4 not synced yet. When the render worker uploads the file and
                  sets <code>assetUrl</code>, playback lands here — not a YouTube
                  embed.
                </p>
              </div>
            )}
            <dl className={styles.drawerMeta}>
              <div>
                <dt>Status</dt>
                <dd>{peakShortsStatusLabels[selected.status]}</dd>
              </div>
              <div>
                <dt>Schedule</dt>
                <dd>
                  {selected.scheduledAt
                    ? formatWhen(selected.scheduledAt)
                    : "—"}
                </dd>
              </div>
              <div>
                <dt>Category</dt>
                <dd>{selected.category ?? "—"}</dd>
              </div>
              <div>
                <dt>Asset</dt>
                <dd>
                  <code>
                    {isPlayableAsset(selected.assetUrl)
                      ? selected.assetUrl!.split("/").pop()
                      : "pending"}
                  </code>
                </dd>
              </div>
            </dl>
          </div>
        ) : null}
      </NimbusDrawer>
    </section>
  );
}
