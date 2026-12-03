import {
  getLatestIntelligenceBriefing,
  getLatestWeeklyIntelligenceBriefing,
  isIntelligenceDatabaseConfigured,
} from "@/lib/server/intelligence-database";
import { getMissionAuthorization } from "@/lib/server/mission-auth";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

const privateHeaders = {
  "Cache-Control": "private, no-store",
} as const;

/** Prefer analysed edition only when it is not older than the source feed. */
function isAnalysisCurrent(
  analysisGeneratedAtIso: string,
  sourceGeneratedAt: string,
) {
  const analysisMs = Date.parse(analysisGeneratedAtIso);
  const sourceMs = Date.parse(sourceGeneratedAt);

  if (Number.isNaN(analysisMs) || Number.isNaN(sourceMs)) {
    return false;
  }

  // Allow same-day lag (analysis may finish minutes after ingest).
  const maxLagMs = 36 * 60 * 60 * 1_000;
  return analysisMs + maxLagMs >= sourceMs;
}

export async function GET() {
  if (!isIntelligenceDatabaseConfigured()) {
    return Response.json(
      { error: "The Observatory is not configured yet." },
      { headers: privateHeaders, status: 503 },
    );
  }

  const authorization = await getMissionAuthorization();

  if (!authorization.authenticated) {
    return Response.json(
      { error: "Sign in required." },
      { headers: privateHeaders, status: 401 },
    );
  }

  if (authorization.owner === null) {
    return Response.json(
      { error: "Sign in required." },
      { headers: privateHeaders, status: 403 },
    );
  }

  try {
    const [weeklyBriefing, sourceBriefing] = await Promise.all([
      getLatestWeeklyIntelligenceBriefing(),
      getLatestIntelligenceBriefing(),
    ]);

    if (
      weeklyBriefing !== null &&
      (sourceBriefing === null ||
        isAnalysisCurrent(
          weeklyBriefing.generatedAtIso,
          sourceBriefing.generatedAt,
        ))
    ) {
      return Response.json(
        { briefing: weeklyBriefing, kind: "daily" },
        { headers: privateHeaders },
      );
    }

    if (sourceBriefing === null) {
      return Response.json(
        { briefing: null },
        { headers: privateHeaders, status: 404 },
      );
    }

    return Response.json(
      { briefing: sourceBriefing, kind: "source" },
      { headers: privateHeaders },
    );
  } catch (error: unknown) {
    console.error("The latest intelligence briefing could not be read.", error);
    const detail =
      process.env.NODE_ENV === "development" && error instanceof Error
        ? ` ${error.message}`
        : "";

    return Response.json(
      { error: `The Observatory briefing is unavailable.${detail}` },
      { headers: privateHeaders, status: 500 },
    );
  }
}
