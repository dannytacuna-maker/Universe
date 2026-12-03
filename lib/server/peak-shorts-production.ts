import {
  enqueuePeakShortsJobs,
  getPeakShortsProductionState,
  touchPeakShortsCron,
} from "@/lib/server/peak-shorts-jobs-store";
import {
  getStoredPeakShortsQueue,
} from "@/lib/server/peak-shorts-queue-store";
import { waitingVideosFromSnapshot } from "@/lib/server/peak-shorts-queue";

export const PEAK_SHORTS_SLOTS = [
  "11:00",
  "13:00",
  "16:00",
  "18:00",
  "21:00",
] as const;

const MIN_FUTURE_BUFFER = 4;
const MAX_JOBS_PER_CRON = 5;

/** Europe/Madrid wall time → ISO with offset (+01:00 or +02:00 approx via Intl). */
export function madridPublishAt(dateKey: string, slotLocal: string): string {
  const [year, month, day] = dateKey.split("-").map(Number);
  const [hour, minute] = slotLocal.split(":").map(Number);
  // Build a UTC guess then format in Madrid and adjust — use fixed offset from
  // a Temporal-free approach: construct as Madrid local via toLocaleString hack.
  const utcProbe = new Date(Date.UTC(year!, month! - 1, day!, hour!, minute!, 0));
  const madridParts = new Intl.DateTimeFormat("en-GB", {
    timeZone: "Europe/Madrid",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
    timeZoneName: "shortOffset",
  }).formatToParts(utcProbe);
  const get = (type: string) =>
    madridParts.find((part) => part.type === type)?.value ?? "";
  // Difference between desired Madrid wall and what utcProbe shows in Madrid.
  const shownHour = Number(get("hour") === "24" ? "0" : get("hour"));
  const shownMinute = Number(get("minute"));
  const desiredMinutes = hour! * 60 + minute!;
  const shownMinutes = shownHour * 60 + shownMinute;
  const deltaMinutes = desiredMinutes - shownMinutes;
  const corrected = new Date(utcProbe.getTime() + deltaMinutes * 60_000);
  return corrected.toISOString();
}

function madridDateKey(now = new Date()): string {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Europe/Madrid",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(now);
  const get = (type: string) =>
    parts.find((part) => part.type === type)?.value ?? "00";
  return `${get("year")}-${get("month")}-${get("day")}`;
}

function addMadridDays(dateKey: string, days: number): string {
  const [y, m, d] = dateKey.split("-").map(Number);
  const utc = new Date(Date.UTC(y!, m! - 1, d! + days, 12, 0, 0));
  return madridDateKey(utc);
}

export async function runPeakShortsDailyEnqueue(now = new Date()) {
  const state = await getPeakShortsProductionState();
  if (state.paused) {
    await touchPeakShortsCron("Paused — no jobs enqueued.");
    return {
      enqueued: 0,
      paused: true as const,
      detail: "Production paused from desk.",
    };
  }

  const snapshot = await getStoredPeakShortsQueue();
  const waiting = waitingVideosFromSnapshot(snapshot, now);
  const futureCount = waiting.filter((video) => {
    if (!video.scheduledAt) return false;
    return Date.parse(video.scheduledAt) > now.getTime();
  }).length;

  const need = Math.max(0, MIN_FUTURE_BUFFER - futureCount);
  const toCreate = Math.min(MAX_JOBS_PER_CRON, Math.max(need, need > 0 ? need : 0));
  // Always top up toward buffer; if already buffered, still enqueue 0.
  if (toCreate === 0) {
    const detail = `Buffer ok (${futureCount} future). No new jobs.`;
    await touchPeakShortsCron(detail);
    return { enqueued: 0, paused: false as const, detail, futureCount };
  }

  const today = madridDateKey(now);
  const occupied = new Set(
    waiting
      .map((video) => video.scheduledAt)
      .filter((value): value is string => Boolean(value)),
  );

  const jobs: {
    id: string;
    publishAt: string;
    slotLocal: string;
    titleHint: string;
  }[] = [];

  for (let dayOffset = 0; dayOffset < 5 && jobs.length < toCreate; dayOffset += 1) {
    const dateKey = addMadridDays(today, dayOffset);
    for (const slot of PEAK_SHORTS_SLOTS) {
      if (jobs.length >= toCreate) break;
      const publishAt = madridPublishAt(dateKey, slot);
      if (Date.parse(publishAt) <= now.getTime()) continue;
      if ([...occupied].some((iso) => Math.abs(Date.parse(iso) - Date.parse(publishAt)) < 60_000)) {
        continue;
      }
      occupied.add(publishAt);
      const id = `ps-job-${dateKey}-${slot.replace(":", "")}`;
      jobs.push({
        id,
        publishAt,
        slotLocal: slot,
        titleHint: `Auto ranking · ${dateKey} ${slot} Madrid`,
      });
    }
  }

  const enqueued = await enqueuePeakShortsJobs(jobs);
  const detail = `Enqueued ${enqueued} hunt/render/publish job(s). Future buffer was ${futureCount}.`;
  await touchPeakShortsCron(detail);
  return {
    detail,
    enqueued,
    futureCount,
    jobs,
    paused: false as const,
  };
}
