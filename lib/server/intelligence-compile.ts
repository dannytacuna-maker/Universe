import type { IntelligenceSourceStatus } from "@/lib/intelligence/contracts";
import { analyzeDailyIntelligence } from "@/lib/server/intelligence-analysis";
import {
  saveIntelligenceBriefing,
  saveWeeklyIntelligenceBriefing,
} from "@/lib/server/intelligence-database";
import { ingestIntelligenceFeeds } from "@/lib/server/intelligence-ingestion";

export type IntelligenceCompileResult = Readonly<{
  analysisError: string | null;
  analysisPublished: boolean;
  briefingDate: string;
  generatedAt: string;
  itemCount: number;
  ok: true;
  partial: boolean;
  sources: readonly IntelligenceSourceStatus[];
}>;

export class IntelligenceIngestionUnavailableError extends Error {
  readonly sources: readonly IntelligenceSourceStatus[];

  constructor(sources: readonly IntelligenceSourceStatus[]) {
    super("No monitored intelligence source was available.");
    this.name = "IntelligenceIngestionUnavailableError";
    this.sources = sources;
  }
}

function errorMessage(error: unknown) {
  return error instanceof Error ? error.message : "Unknown analysis failure.";
}

export async function compileIntelligenceEdition(): Promise<IntelligenceCompileResult> {
  const result = await ingestIntelligenceFeeds();

  if (result.briefing === null) {
    throw new IntelligenceIngestionUnavailableError(result.sources);
  }

  await saveIntelligenceBriefing(result.briefing);

  let analysisPublished = false;
  let analysisError: string | null = null;

  try {
    const dailyBriefing = await analyzeDailyIntelligence(result.briefing);
    await saveWeeklyIntelligenceBriefing(dailyBriefing);
    analysisPublished = true;
  } catch (error: unknown) {
    analysisError = errorMessage(error);
    console.warn(
      "Daily intelligence analysis was not published; the source briefing remains available.",
      error,
    );
  }

  return {
    analysisError,
    analysisPublished,
    briefingDate: result.briefing.briefingDate,
    generatedAt: result.briefing.generatedAt,
    itemCount: result.briefing.items.length,
    ok: true,
    partial: result.briefing.partial,
    sources: result.briefing.sources,
  };
}
