import type { FileUIPart, UIMessage } from "ai";

export const NIMBUS_CHAT_IMAGE_ACCEPT =
  "image/jpeg,image/png,image/webp,image/gif";

export const NIMBUS_CHAT_MAX_IMAGES = 3;
export const NIMBUS_CHAT_MAX_IMAGE_BYTES = 4 * 1024 * 1024;
const MAX_EDGE = 1_600;
const JPEG_QUALITY = 0.82;

export type NimbusPendingImage = {
  id: string;
  mediaType: string;
  name: string;
  previewUrl: string;
  /** Data URL used for the model. */
  url: string;
};

function isImageMediaType(value: string) {
  return value.startsWith("image/");
}

export function uiMessagesHaveImages(messages: UIMessage[]) {
  return messages.some((message) =>
    message.parts.some(
      (part) =>
        part.type === "file" &&
        typeof part.mediaType === "string" &&
        isImageMediaType(part.mediaType),
    ),
  );
}

/**
 * Keep image payloads only on the latest user message that includes them.
 * Older turns become text stubs so later requests stay under body limits.
 */
export function pruneOlderChatImages(messages: UIMessage[]): UIMessage[] {
  let keepIndex = -1;
  for (let index = messages.length - 1; index >= 0; index -= 1) {
    const message = messages[index];
    if (message?.role !== "user") continue;
    const hasImage = message.parts.some(
      (part) =>
        part.type === "file" &&
        typeof part.mediaType === "string" &&
        isImageMediaType(part.mediaType),
    );
    if (hasImage) {
      keepIndex = index;
      break;
    }
  }

  if (keepIndex < 0) return messages;

  return messages.map((message, index) => {
    if (index === keepIndex || message.role !== "user") return message;

    const nextParts = message.parts.filter((part) => part.type !== "file");
    const removed = nextParts.length !== message.parts.length;
    if (!removed) return message;

    const hasText = nextParts.some(
      (part) => part.type === "text" && part.text.trim().length > 0,
    );
    if (!hasText) {
      nextParts.push({
        type: "text",
        text: "[Earlier schedule image — already reviewed]",
      });
    }

    return { ...message, parts: nextParts };
  });
}

function readFileAsDataUrl(file: File) {
  return new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error("Could not read that image."));
    reader.onload = () => {
      if (typeof reader.result === "string") resolve(reader.result);
      else reject(new Error("Could not read that image."));
    };
    reader.readAsDataURL(file);
  });
}

function loadImageElement(url: string) {
  return new Promise<HTMLImageElement>((resolve, reject) => {
    const image = new Image();
    image.onload = () => resolve(image);
    image.onerror = () => reject(new Error("Could not decode that image."));
    image.src = url;
  });
}

async function compressImageFile(file: File): Promise<{
  mediaType: string;
  url: string;
}> {
  const sourceUrl = await readFileAsDataUrl(file);
  if (file.size <= 900_000 && file.type === "image/jpeg") {
    return { mediaType: file.type, url: sourceUrl };
  }

  try {
    const image = await loadImageElement(sourceUrl);
    const scale = Math.min(1, MAX_EDGE / Math.max(image.width, image.height));
    const width = Math.max(1, Math.round(image.width * scale));
    const height = Math.max(1, Math.round(image.height * scale));
    const canvas = document.createElement("canvas");
    canvas.width = width;
    canvas.height = height;
    const context = canvas.getContext("2d");
    if (!context) {
      return { mediaType: file.type || "image/jpeg", url: sourceUrl };
    }
    context.drawImage(image, 0, 0, width, height);
    const url = canvas.toDataURL("image/jpeg", JPEG_QUALITY);
    return { mediaType: "image/jpeg", url };
  } catch {
    return { mediaType: file.type || "image/jpeg", url: sourceUrl };
  }
}

export async function filesToPendingImages(
  files: Iterable<File>,
  existingCount: number,
): Promise<{ images: NimbusPendingImage[]; error: string | null }> {
  const images: NimbusPendingImage[] = [];
  let error: string | null = null;
  const room = Math.max(0, NIMBUS_CHAT_MAX_IMAGES - existingCount);

  for (const file of files) {
    if (images.length >= room) {
      error = `You can attach up to ${NIMBUS_CHAT_MAX_IMAGES} images.`;
      break;
    }
    if (!isImageMediaType(file.type)) {
      error = "Only image files work for schedule import.";
      continue;
    }
    if (file.size > NIMBUS_CHAT_MAX_IMAGE_BYTES) {
      error = "That image is too large (max 4 MB).";
      continue;
    }

    try {
      const compressed = await compressImageFile(file);
      const previewUrl = URL.createObjectURL(file);
      images.push({
        id: `img-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
        mediaType: compressed.mediaType,
        name: file.name || "schedule.jpg",
        previewUrl,
        url: compressed.url,
      });
    } catch (caught: unknown) {
      error =
        caught instanceof Error ? caught.message : "Could not prepare image.";
    }
  }

  return { error, images };
}

export function pendingImagesToFileParts(
  images: NimbusPendingImage[],
): FileUIPart[] {
  return images.map((image) => ({
    type: "file",
    filename: image.name,
    mediaType: image.mediaType,
    url: image.url,
  }));
}

export function revokePendingImages(images: NimbusPendingImage[]) {
  for (const image of images) {
    URL.revokeObjectURL(image.previewUrl);
  }
}

export function imageUrlsFromMessage(message: UIMessage) {
  return message.parts
    .filter(
      (part): part is FileUIPart =>
        part.type === "file" &&
        typeof part.mediaType === "string" &&
        isImageMediaType(part.mediaType) &&
        typeof part.url === "string",
    )
    .map((part) => part.url);
}
