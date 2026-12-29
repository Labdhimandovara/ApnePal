import {
  ALLOWED_IMAGE_TYPES,
  ALLOWED_VIDEO_TYPES,
  isVideoCodecSupported,
} from "@/lib/media-validation";
import type { ReferenceSourceType } from "@/types/referenceBlueprint";

export const MAX_REFERENCE_VIDEO_SEC = 60;
export const MAX_REFERENCE_VIDEO_BYTES = 120 * 1024 * 1024; // 120 MB
export const MAX_REFERENCE_SCREENSHOTS = 12;

export interface ReferenceAttachment {
  id: string;
  sourceType: ReferenceSourceType;
  files: File[];
  previewUrls: string[];
  durationSec?: number;
  thumbnailUrl?: string;
  label: string;
}

const VIDEO_EXT_TO_MIME: Record<string, string> = {
  mp4: "video/mp4",
  m4v: "video/mp4",
  webm: "video/webm",
  mov: "video/quicktime",
};

const IMAGE_EXTS = new Set(["jpg", "jpeg", "png", "webp", "gif"]);

function inferMimeType(file: File): string {
  const baseMime = (file.type || "").split(";")[0].trim().toLowerCase();
  if (baseMime) return baseMime;
  const ext = file.name.split(".").pop()?.toLowerCase() ?? "";
  if (VIDEO_EXT_TO_MIME[ext]) return VIDEO_EXT_TO_MIME[ext];
  if (IMAGE_EXTS.has(ext)) return ext === "jpg" ? "image/jpeg" : `image/${ext}`;
  return "";
}

export function detectUnsupportedSocialUrl(text: string): string | null {
  const m = text.match(
    /https?:\/\/(?:www\.)?(instagram\.com|instagr\.am|youtube\.com|youtu\.be|pinterest\.com|pin\.it|tiktok\.com)\S*/i
  );
  return m ? m[0] : null;
}

export function validateReferenceFiles(files: FileList | File[]): {
  valid: boolean;
  sourceType: ReferenceSourceType;
  acceptedFiles: File[];
  error?: string;
} {
  const list = Array.from(files);
  if (list.length === 0) {
    return {
      valid: false,
      sourceType: "local_video",
      acceptedFiles: [],
      error: "Please select a video or screenshots to use as a reference.",
    };
  }

  const first = list[0];
  const firstMime = inferMimeType(first);
  if (ALLOWED_VIDEO_TYPES.has(firstMime)) {
    if (!isVideoCodecSupported(firstMime)) {
      return {
        valid: false,
        sourceType: "local_video",
        acceptedFiles: [],
        error: `"${first.name}" uses a video codec this browser cannot decode. Please try an MP4 or WebM file.`,
      };
    }
    if (first.size > MAX_REFERENCE_VIDEO_BYTES) {
      return {
        valid: false,
        sourceType: "local_video",
        acceptedFiles: [],
        error: `"${first.name}" is larger than 120 MB. Please choose a shorter clip (up to 60 seconds).`,
      };
    }
    const isScreenRec = /screen|recording|capture/i.test(first.name);
    return {
      valid: true,
      sourceType: isScreenRec ? "screen_recording" : "local_video",
      acceptedFiles: [first],
    };
  }

  const images = list.filter((f) => ALLOWED_IMAGE_TYPES.has(inferMimeType(f)));
  if (images.length > 0) {
    return {
      valid: true,
      sourceType: "screenshots",
      acceptedFiles: images.slice(0, MAX_REFERENCE_SCREENSHOTS),
    };
  }

  return {
    valid: false,
    sourceType: "local_video",
    acceptedFiles: [],
    error:
      "Unsupported reference format. Please choose an MP4, WebM, MOV video or JPG/PNG/WebP screenshots.",
  };
}

export function revokeReferenceAttachment(
  attachment: ReferenceAttachment | null
): void {
  if (!attachment) return;
  if (typeof URL === "undefined" || typeof URL.revokeObjectURL !== "function") {
    return;
  }
  for (const url of attachment.previewUrls) {
    if (url.startsWith("blob:")) {
      URL.revokeObjectURL(url);
    }
  }
}
