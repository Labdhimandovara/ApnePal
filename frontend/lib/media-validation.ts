import type { LocalMediaItem } from "@/types/template";

export const ALLOWED_IMAGE_TYPES = new Set([
  "image/jpeg",
  "image/jpg",
  "image/png",
  "image/webp",
  "image/gif",
  "image/heic",
  "image/heif",
]);

export const ALLOWED_VIDEO_TYPES = new Set([
  "video/mp4",
  "video/webm",
  "video/quicktime",
  "video/x-m4v",
  "video/3gpp",
]);

function safeUuid(): string {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
    return crypto.randomUUID();
  }
  return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
}

export const MAX_FILE_SIZE_BYTES = 20 * 1024 * 1024; // 20 MB per photo
export const MAX_VIDEO_SIZE_BYTES = 80 * 1024 * 1024; // 80 MB per video clip
export const MAX_PHOTOS_PER_SESSION = 100;

export interface ValidationResult {
  validItems: LocalMediaItem[];
  errors: string[];
}

export function formatFileSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(0)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

export function validateAndCreateLocalMedia(
  files: FileList | File[],
  existingCount: number
): ValidationResult {
  const fileArray = Array.from(files);
  const validItems: LocalMediaItem[] = [];
  const errors: string[] = [];

  for (const file of fileArray) {
    if (existingCount + validItems.length >= MAX_PHOTOS_PER_SESSION) {
      errors.push(
        `You can add up to ${MAX_PHOTOS_PER_SESSION} items in one session.`
      );
      break;
    }

    const lowerType = (file.type || "").toLowerCase();
    const isImage =
      ALLOWED_IMAGE_TYPES.has(lowerType) ||
      (lowerType === "" && /\.(jpe?g|png|webp|gif|heic|heif)$/i.test(file.name)) ||
      (lowerType.startsWith("image/") && /\.(jpe?g|png|webp|gif|heic|heif)$/i.test(file.name));
    const isVideo =
      ALLOWED_VIDEO_TYPES.has(lowerType) ||
      (lowerType === "" && /\.(mp4|webm|mov|m4v|3gp)$/i.test(file.name)) ||
      (lowerType.startsWith("video/") && /\.(mp4|webm|mov|m4v|3gp)$/i.test(file.name));

    if (!isImage && !isVideo) {
      errors.push(
        `"${file.name}" was skipped. Please choose a JPG, PNG, WebP, HEIC photo or an MP4/WebM/MOV video clip.`
      );
      continue;
    }

    const limit = isVideo ? MAX_VIDEO_SIZE_BYTES : MAX_FILE_SIZE_BYTES;
    if (file.size > limit) {
      errors.push(
        `"${file.name}" exceeds the ${isVideo ? "80 MB" : "20 MB"} limit.`
      );
      continue;
    }

    validItems.push({
      id: `${file.name}-${file.size}-${safeUuid()}`,
      file,
      name: file.name,
      sizeBytes: file.size,
      mimeType: lowerType || (isVideo ? "video/mp4" : "image/jpeg"),
      previewUrl: URL.createObjectURL(file),
      mediaType: isVideo ? "video" : "image",
      trimStartSec: 0,
      playbackRate: 1.0,
    });
  }

  return { validItems, errors };
}

export function isVideoCodecSupported(mimeType: string): boolean {
  if (typeof document === "undefined") return true;
  const video = document.createElement("video");
  const support = video.canPlayType(mimeType);
  return support === "probably" || support === "maybe";
}

export async function extractVideoThumbnail(
  url: string
): Promise<string | null> {
  if (typeof document === "undefined") return null;
  return new Promise((resolve) => {
    const video = document.createElement("video");
    video.preload = "metadata";
    video.muted = true;
    video.playsInline = true;
    const timer = setTimeout(() => resolve(null), 2500);
    video.onloadeddata = () => {
      clearTimeout(timer);
      try {
        const w = Math.min(320, video.videoWidth || 320);
        const h = Math.max(
          1,
          Math.round((w * (video.videoHeight || 180)) / (video.videoWidth || 320))
        );
        const canvas = document.createElement("canvas");
        canvas.width = w;
        canvas.height = h;
        const ctx = canvas.getContext("2d");
        if (!ctx) {
          resolve(null);
          return;
        }
        ctx.drawImage(video, 0, 0, w, h);
        resolve(canvas.toDataURL("image/jpeg", 0.75));
      } catch {
        resolve(null);
      }
    };
    video.onerror = () => {
      clearTimeout(timer);
      resolve(null);
    };
    video.src = url;
  });
}

export async function readVideoDuration(url: string): Promise<number | null> {
  if (typeof document === "undefined") return null;
  return new Promise((resolve) => {
    const video = document.createElement("video");
    video.preload = "metadata";
    video.muted = true;
    video.playsInline = true;
    const timer = setTimeout(() => resolve(null), 2500);
    video.onloadedmetadata = () => {
      clearTimeout(timer);
      const dur = isFinite(video.duration) ? Number(video.duration.toFixed(2)) : null;
      resolve(dur);
    };
    video.onerror = () => {
      clearTimeout(timer);
      resolve(null);
    };
    video.src = url;
  });
}

export function revokeMediaList(items: LocalMediaItem[]): void {
  for (const item of items) {
    if (item.previewUrl.startsWith("blob:")) {
      URL.revokeObjectURL(item.previewUrl);
    }
  }
}
