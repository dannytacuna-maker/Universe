import {
  compileIntelligenceEdition,
  IntelligenceIngestionUnavailableError,
} from "@/lib/server/intelligence-compile";
import { isIntelligenceDatabaseConfigured } from "@/lib/server/intelligence-database";
import {
  getMissionAuthorization,
  isSameOriginRequest,
} from "@/lib/server/mission-auth";

export const dynamic = "force-dynamic";
export const maxDuration = 120;
export const runtime = "nodejs";

const privateHeaders = {
  "Cache-Control": "private, no-store",
} as const;

export async function POST(request: Request) {
  if (!isSameOriginRequest(request)) {
    return Response.json(
      { error: "Cross-origin refresh is not allowed." },
      { headers: privateHeaders, status: 403 },
    );
  }

  if (!isIntelligenceDatabaseConfigured()) {
    return Response.json(
      { error: "The Observatory is not configured yet." },
      { headers: privateHeaders, status: 503 },
    );
  }

  const authorization = await getMissionAuthorization();

  if (!authorization.authenticated || authorization.owner === null) {
    return Response.json(
      { error: "Sign in required." },
      { headers: privateHeaders, status: 401 },
    );
  }

  if (authorization.owner.role !== "admin") {
    return Response.json(
      { error: "Only admins can compile Observatory editions." },
      { headers: privateHeaders, status: 403 },
    );
  }

  try {
    const result = await compileIntelligenceEdition();
    return Response.json(result, { headers: privateHeaders });
  } catch (error: unknown) {
    if (error instanceof IntelligenceIngestionUnavailableError) {
      return Response.json(
        {
          error: "No monitored intelligence source was available.",
          sources: error.sources,
        },
        { headers: privateHeaders, status: 502 },
      );
    }

    console.error("Owner-triggered intelligence refresh failed.", error);
    return Response.json(
      { error: "Daily intelligence refresh failed." },
      { headers: privateHeaders, status: 500 },
    );
  }
}
