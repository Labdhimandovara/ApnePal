import {
  sharedReferenceAnalysisEngine,
  type ReferenceAnalysisProgress,
} from "@/features/reference-recreation/referenceAnalysisEngine";
import {
  detectUnsupportedSocialUrl,
  MAX_REFERENCE_VIDEO_BYTES,
  revokeReferenceAttachment,
  validateReferenceFiles,
  type ReferenceAttachment,
} from "@/features/reference-recreation/referenceValidation";
import type { CreativeStyleBlueprint } from "@/types/referenceBlueprint";

export const URL_FALLBACK_MESSAGE =
  "This URL cannot be accessed directly. Please upload the reference video instead.";

export interface UrlValidationApiResponse {
  accessible: boolean;
  normalized_url?: string | null;
  content_type?: string | null;
  content_length?: number | null;
  video_format?: "mp4" | "mov" | "webm" | null;
  reason: string;
  message: string;
}

export class ReferenceUrlLoadError extends Error {
  readonly reason: string;
  readonly statusCode: number;

  constructor(reason: string, statusCode: number, message?: string) {
    super(message?.trim() || URL_FALLBACK_MESSAGE);
    this.name = "ReferenceUrlLoadError";
    this.reason = reason;
    this.statusCode = statusCode;
  }
}

export function resolveReferenceApiBaseUrl(override?: string): string {
  const raw =
    override ||
    process.env.NEXT_PUBLIC_API_BASE_URL ||
    process.env.NEXT_PUBLIC_API_URL ||
    "http://127.0.0.1:8000";
  return raw.replace(/\/+$/, "");
}

function inferFilenameFromUrl(
  rawUrl: string,
  videoFormat?: "mp4" | "mov" | "webm" | null
): string {
  const fallbackExt = videoFormat || "mp4";
  try {
    const parsed = new URL(rawUrl);
    const segment = parsed.pathname.split("/").filter(Boolean).pop() || "";
    const clean = segment.replace(/[^a-zA-Z0-9._-]/g, "");
    if (clean && /\.(mp4|mov|webm|m4v)$/i.test(clean)) {
      return clean;
    }
  } catch {
    // Fall back to default filename
  }
  return `reference-video.${fallbackExt}`;
}

function formatFallbackMessage(backendMessage?: string): string {
  const msg = (backendMessage || "").trim();
  if (!msg) return URL_FALLBACK_MESSAGE;
  if (msg.includes(URL_FALLBACK_MESSAGE)) return msg;
  return `${msg} ${URL_FALLBACK_MESSAGE}`;
}

/**
 * Validates and fetches a publicly accessible reference video URL through the Phase A
 * backend endpoints, converting it into a standard ReferenceAttachment compatible with
 * sharedReferenceAnalysisEngine.analyzeAttachment().
 */
export async function loadReferenceAttachmentFromUrl(
  rawUrl: string,
  options?: {
    signal?: AbortSignal;
    apiBaseUrl?: string;
    onProgress?: (progress: ReferenceAnalysisProgress) => void;
  }
): Promise<ReferenceAttachment> {
  const trimmed = rawUrl.trim();
  if (!trimmed) {
    throw new ReferenceUrlLoadError("empty_url", 400, URL_FALLBACK_MESSAGE);
  }

  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    throw new ReferenceUrlLoadError("invalid_url", 400, URL_FALLBACK_MESSAGE);
  }

  if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
    throw new ReferenceUrlLoadError("invalid_scheme", 400, URL_FALLBACK_MESSAGE);
  }

  if (detectUnsupportedSocialUrl(trimmed)) {
    throw new ReferenceUrlLoadError(
      "platform_restricted",
      422,
      `Instagram and social links are protected by the platform and can't be fetched directly. ${URL_FALLBACK_MESSAGE}`
    );
  }

  const apiBase = resolveReferenceApiBaseUrl(options?.apiBaseUrl);
  options?.onProgress?.({
    message: "Checking reference video URL...",
    progress: 0.04,
  });

  let validateRes: Response;
  try {
    validateRes = await fetch(`${apiBase}/api/v1/reference/validate-url`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ url: trimmed }),
      signal: options?.signal,
    });
  } catch (err) {
    if (err instanceof DOMException && err.name === "AbortError") throw err;
    throw new ReferenceUrlLoadError("network_error", 502, URL_FALLBACK_MESSAGE);
  }

  let validation: UrlValidationApiResponse | null = null;
  try {
    validation = (await validateRes.json()) as UrlValidationApiResponse;
  } catch {
    validation = null;
  }

  if (!validateRes.ok || !validation?.accessible) {
    throw new ReferenceUrlLoadError(
      validation?.reason || "inaccessible",
      validateRes.status,
      formatFallbackMessage(validation?.message)
    );
  }

  if (
    typeof validation.content_length === "number" &&
    validation.content_length > MAX_REFERENCE_VIDEO_BYTES
  ) {
    throw new ReferenceUrlLoadError(
      "file_too_large",
      413,
      `Reference video exceeds the 120 MB limit. ${URL_FALLBACK_MESSAGE}`
    );
  }

  const targetUrl = validation.normalized_url || trimmed;
  options?.onProgress?.({
    message: "Loading reference video...",
    progress: 0.08,
  });

  let fetchRes: Response;
  try {
    fetchRes = await fetch(
      `${apiBase}/api/v1/reference/fetch-url?url=${encodeURIComponent(targetUrl)}`,
      {
        method: "GET",
        signal: options?.signal,
      }
    );
  } catch (err) {
    if (err instanceof DOMException && err.name === "AbortError") throw err;
    throw new ReferenceUrlLoadError("network_error", 502, URL_FALLBACK_MESSAGE);
  }

  if (!fetchRes.ok) {
    let detailMessage = "";
    try {
      const errJson = (await fetchRes.json()) as {
        detail?: { message?: string; reason?: string } | string;
      };
      if (typeof errJson.detail === "string") {
        detailMessage = errJson.detail;
      } else if (errJson.detail?.message) {
        detailMessage = errJson.detail.message;
      }
    } catch {
      // Ignore JSON parse errors on non-JSON error responses
    }
    throw new ReferenceUrlLoadError(
      fetchRes.status === 413 ? "file_too_large" : "fetch_failed",
      fetchRes.status,
      formatFallbackMessage(detailMessage)
    );
  }

  const headerLength = Number(fetchRes.headers.get("content-length") || "0");
  if (Number.isFinite(headerLength) && headerLength > MAX_REFERENCE_VIDEO_BYTES) {
    throw new ReferenceUrlLoadError(
      "file_too_large",
      413,
      `Reference video exceeds the 120 MB limit. ${URL_FALLBACK_MESSAGE}`
    );
  }

  const blob = await fetchRes.blob();
  if (!blob || blob.size === 0) {
    throw new ReferenceUrlLoadError("empty_response", 422, URL_FALLBACK_MESSAGE);
  }
  if (blob.size > MAX_REFERENCE_VIDEO_BYTES) {
    throw new ReferenceUrlLoadError(
      "file_too_large",
      413,
      `Reference video exceeds the 120 MB limit. ${URL_FALLBACK_MESSAGE}`
    );
  }

  const mimeMap: Record<string, string> = {
    mp4: "video/mp4",
    mov: "video/quicktime",
    webm: "video/webm",
  };
  const resolvedType =
    (blob.type && blob.type.split(";")[0].trim().toLowerCase()) ||
    validation.content_type ||
    (validation.video_format ? mimeMap[validation.video_format] : "video/mp4");

  const filename = inferFilenameFromUrl(targetUrl, validation.video_format);
  const file = new File([blob], filename, { type: resolvedType });

  const fileCheck = validateReferenceFiles([file]);
  if (!fileCheck.valid || fileCheck.acceptedFiles.length === 0) {
    throw new ReferenceUrlLoadError(
      "unsupported_format",
      422,
      formatFallbackMessage(fileCheck.error)
    );
  }

  const previewUrl = URL.createObjectURL(file);
  try {
    return {
      id: `ref-url-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
      sourceType: fileCheck.sourceType,
      files: fileCheck.acceptedFiles,
      previewUrls: [previewUrl],
      label: file.name,
    };
  } catch (err) {
    URL.revokeObjectURL(previewUrl);
    throw err;
  }
}

/**
 * Loads a public video URL into a ReferenceAttachment and analyzes it through the
 * exact same sharedReferenceAnalysisEngine pipeline used for uploaded files.
 */
export async function loadAndAnalyzeReferenceUrl(
  rawUrl: string,
  options?: {
    signal?: AbortSignal;
    apiBaseUrl?: string;
    onProgress?: (progress: ReferenceAnalysisProgress) => void;
    consentForMultimodalAnalysis?: boolean;
    userPrompt?: string;
  }
): Promise<{
  attachment: ReferenceAttachment;
  blueprint: CreativeStyleBlueprint;
  cleanup: () => void;
}> {
  const attachment = await loadReferenceAttachmentFromUrl(rawUrl, options);
  try {
    const blueprint = await sharedReferenceAnalysisEngine.analyzeAttachment(
      attachment,
      {
        signal: options?.signal,
        onProgress: options?.onProgress,
        consentForMultimodalAnalysis: options?.consentForMultimodalAnalysis,
        userPrompt: options?.userPrompt,
      }
    );
    return {
      attachment,
      blueprint,
      cleanup: () => revokeReferenceAttachment(attachment),
    };
  } catch (err) {
    revokeReferenceAttachment(attachment);
    throw err;
  }
}
