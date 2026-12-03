import {
  compileIntelligenceEdition,
  IntelligenceIngestionUnavailableError,
} from "@/lib/server/intelligence-compile";
import { isIntelligenceDatabaseConfigured } from "@/lib/server/intelligence-database";

export const dynamic = "force-dynamic";
export const maxDuration = 120;
export const runtime = "nodejs";

function hasValidCronAuthorization(request: Request) {
  const secret = process.env.CRON_SECRET;

  return (
    secret !== undefined &&
    secret.length > 0 &&
    request.headers.get("authorization") === `Bearer ${secret}`
  );
}

export async function GET(request: Request) {
  if (!hasValidCronAuthorization(request)) {
    return Response.json({ error: "Unauthorized." }, { status: 401 });
  }

  if (!isIntelligenceDatabaseConfigured()) {
    return Response.json(
      { error: "The Observatory database is not configured." },
      { status: 503 },
    );
  }

  try {
    const result = await compileIntelligenceEdition();
    return Response.json(result);
  } catch (error: unknown) {
    if (error instanceof IntelligenceIngestionUnavailableError) {
      console.error(
        "Intelligence ingestion failed for every configured source.",
        error.sources,
      );
      return Response.json(
        {
          error: "No monitored intelligence source was available.",
          sources: error.sources,
        },
        { status: 502 },
      );
    }

    console.error("Daily intelligence ingestion failed.", error);
    const detail =
      process.env.NODE_ENV === "development" && error instanceof Error
        ? ` ${error.message}`
        : "";

    return Response.json(
      { error: `Daily intelligence ingestion failed.${detail}` },
      { status: 500 },
    );
  }
}
