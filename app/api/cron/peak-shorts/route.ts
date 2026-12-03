import { runPeakShortsDailyEnqueue } from "@/lib/server/peak-shorts-production";
import { isPeakShortsJobsStoreConfigured } from "@/lib/server/peak-shorts-jobs-store";

export const dynamic = "force-dynamic";
export const maxDuration = 60;
export const runtime = "nodejs";

function hasValidCronAuthorization(request: Request) {
  const secret =
    process.env.CRON_SECRET?.trim() ||
    process.env.PEAK_SHORTS_WORKER_SECRET?.trim();
  return (
    Boolean(secret) &&
    request.headers.get("authorization") === `Bearer ${secret}`
  );
}

/** Daily enqueue: open Madrid slots → producer jobs (hunt/render/publish). */
export async function GET(request: Request) {
  if (!hasValidCronAuthorization(request)) {
    return Response.json({ error: "Unauthorized." }, { status: 401 });
  }

  if (!isPeakShortsJobsStoreConfigured()) {
    return Response.json(
      { error: "Database not configured for Peak Shorts jobs." },
      { status: 503 },
    );
  }

  try {
    const result = await runPeakShortsDailyEnqueue();
    return Response.json({ ok: true, ...result });
  } catch (error: unknown) {
    console.error("Peak Shorts cron failed.", error);
    return Response.json(
      {
        error:
          error instanceof Error
            ? error.message
            : "Peak Shorts cron failed.",
      },
      { status: 500 },
    );
  }
}
