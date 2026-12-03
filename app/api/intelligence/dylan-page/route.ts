import { getMissionAuthorization } from "@/lib/server/mission-auth";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

const privateHeaders = {
  "Cache-Control": "private, no-store",
} as const;

const dylanPageFeedUrl =
  "https://www.youtube.com/feeds/videos.xml?channel_id=UCzPpbeK8ANcNKg5aoMB0miw";
const dylanPageInstagramUrl = "https://www.instagram.com/dylanpage.ning/";
const dylanPageYouTubeUrl = "https://www.youtube.com/@dylan.page.";
const maximumItems = 8;
const feedTimeoutMs = 8_000;

export type DylanPageSignal = Readonly<{
  id: string;
  publishedAt: string | null;
  thumbnailUrl: string | null;
  title: string;
  url: string;
}>;

function decodeXmlEntities(value: string) {
  const withoutCdata = value.replace(/<!\[CDATA\[([\s\S]*?)\]\]>/giu, "$1");
  return withoutCdata.replace(
    /&(#x[\da-f]+|#\d+|amp|apos|gt|lt|quot);/giu,
    (entity, encoded: string) => {
      const normalized = encoded.toLowerCase();
      switch (normalized) {
        case "amp":
          return "&";
        case "apos":
          return "'";
        case "gt":
          return ">";
        case "lt":
          return "<";
        case "quot":
          return '"';
        default: {
          const radix = normalized.startsWith("#x") ? 16 : 10;
          const digits = normalized.slice(radix === 16 ? 2 : 1);
          const codePoint = Number.parseInt(digits, radix);
          if (!Number.isInteger(codePoint) || codePoint > 0x10ffff) {
            return entity;
          }
          return String.fromCodePoint(codePoint);
        }
      }
    },
  );
}

function normalizeText(value: string) {
  return decodeXmlEntities(value)
    .replace(/<[^>]*>/gu, " ")
    .replace(/\s+/gu, " ")
    .trim();
}

function extractTag(block: string, name: string) {
  const match = new RegExp(
    `<${name}(?:\\s[^>]*)?>([\\s\\S]*?)<\\/${name}\\s*>`,
    "iu",
  ).exec(block);
  return match?.[1] === undefined ? null : normalizeText(match[1]);
}

function extractAttribute(element: string, attribute: string) {
  const match = new RegExp(
    `\\b${attribute}\\s*=\\s*(["'])(.*?)\\1`,
    "iu",
  ).exec(element);
  return match?.[2] === undefined ? null : decodeXmlEntities(match[2]);
}

function parseDylanPageFeed(xml: string): DylanPageSignal[] {
  const entries = xml.match(/<entry\b[\s\S]*?<\/entry>/giu) ?? [];
  const items: DylanPageSignal[] = [];

  for (const entry of entries) {
    if (items.length >= maximumItems) break;
    const title = extractTag(entry, "title");
    const linkMatch = /<link\b[^>]*>/iu.exec(entry);
    const url =
      (linkMatch?.[0] === undefined
        ? null
        : extractAttribute(linkMatch[0], "href")) ??
      extractTag(entry, "id");
    if (title === null || title.length === 0 || url === null) continue;

    const publishedAt = extractTag(entry, "published");
    const thumbnailMatch = /<media:thumbnail\b[^>]*>/iu.exec(entry);
    const thumbnailUrl =
      thumbnailMatch?.[0] === undefined
        ? null
        : extractAttribute(thumbnailMatch[0], "url");
    const videoId =
      extractTag(entry, "yt:videoId") ??
      (/yt:video:([\w-]+)/u.exec(extractTag(entry, "id") ?? "")?.[1] ?? null);

    items.push({
      id: videoId ?? url,
      publishedAt,
      thumbnailUrl,
      title,
      url,
    });
  }

  return items;
}

export async function GET() {
  const authorization = await getMissionAuthorization();

  if (!authorization.authenticated || authorization.owner === null) {
    return Response.json(
      { error: "Sign in required." },
      { headers: privateHeaders, status: 401 },
    );
  }

  try {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), feedTimeoutMs);
    const response = await fetch(dylanPageFeedUrl, {
      headers: { Accept: "application/atom+xml, application/xml, text/xml" },
      next: { revalidate: 900 },
      signal: controller.signal,
    }).finally(() => clearTimeout(timeout));

    if (!response.ok) {
      return Response.json(
        { error: "Dylan Page feed is temporarily unavailable." },
        { headers: privateHeaders, status: 502 },
      );
    }

    const xml = await response.text();
    const items = parseDylanPageFeed(xml);

    return Response.json(
      {
        homepageUrl: dylanPageInstagramUrl,
        items,
        source: "Dylan Page",
        youtubeUrl: dylanPageYouTubeUrl,
      },
      { headers: privateHeaders },
    );
  } catch (error: unknown) {
    console.error("Dylan Page feed fetch failed.", error);
    return Response.json(
      { error: "Dylan Page feed is temporarily unavailable." },
      { headers: privateHeaders, status: 502 },
    );
  }
}
