import type {
  CreativeStyleBlueprint,
  ReferenceTransitionType,
} from "@/types/referenceBlueprint";

export interface SemanticSceneHint {
  start_ratio: number;
  end_ratio: number;
  layout_type: string;
  slot_count: number;
  motion_type: string;
  transition_type: string;
  has_video_motion: boolean;
}

export interface SemanticTypographyHint {
  text_summary: string;
  region: string;
  alignment: string;
  style: string;
  animation: string;
}

export interface SemanticReferenceUnderstandResponse {
  used_gemini: boolean;
  detected_objects: string[];
  layout_hint: string;
  creative_notes: string;
  unsupported_effects: string[];
  camera_movement?: string;
  scene_hints?: SemanticSceneHint[];
  typography_hints?: SemanticTypographyHint[];
}

const ALLOWED_TRANSITIONS: Set<ReferenceTransitionType> = new Set([
  "fade-in",
  "fade-out",
  "cross-dissolve",
  "horizontal-slide",
  "vertical-slide",
  "zoom-in",
  "zoom-out",
  "expanding-frame",
  "mask-reveal",
  "camera-shutter",
  "flash",
  "rotation",
  "paper-reveal",
  "photo-stacking",
  "film-strip",
  "hard-cut",
]);

/**
 * Consent-gated optional call to backend Gemini multimodal reference understanding.
 * Personal replacement photos/videos are never transmitted; only up to 10 chronological
 * reference keyframes are sent if and only if the user explicitly grants consent.
 */
export async function requestOptionalReferenceUnderstanding(
  keyframesBase64: string[],
  userPrompt = "",
  consentGranted = false,
  apiBaseUrl = process.env.NEXT_PUBLIC_API_BASE_URL ||
    process.env.NEXT_PUBLIC_API_URL ||
    "http://127.0.0.1:8000",
  keyframeTimestampsSec?: number[]
): Promise<SemanticReferenceUnderstandResponse | null> {
  if (!consentGranted || keyframesBase64.length === 0) {
    return null;
  }

  const paired = keyframesBase64.map((frame, idx) => ({
    frame,
    ts:
      keyframeTimestampsSec && typeof keyframeTimestampsSec[idx] === "number"
        ? keyframeTimestampsSec[idx]
        : idx,
  }));

  if (keyframeTimestampsSec && keyframeTimestampsSec.length === keyframesBase64.length) {
    paired.sort((a, b) => a.ts - b.ts);
  }

  const limited = paired.slice(0, 10);
  const orderedFrames = limited.map((p) => p.frame);
  const orderedTimestamps =
    keyframeTimestampsSec && keyframeTimestampsSec.length > 0
      ? limited.map((p) => Number(p.ts.toFixed(2)))
      : undefined;

  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 8000);
    const body: Record<string, unknown> = {
      consent_granted: true,
      keyframes_base64: orderedFrames,
      user_prompt: userPrompt.slice(0, 400),
    };
    if (orderedTimestamps) {
      body.keyframe_timestamps_sec = orderedTimestamps;
    }

    const res = await fetch(`${apiBaseUrl.replace(/\/+$/, "")}/api/v1/director/analyze-reference`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
      signal: controller.signal,
    });
    clearTimeout(timer);
    if (!res.ok) return null;
    const data = (await res.json()) as SemanticReferenceUnderstandResponse;
    return data.used_gemini ? data : null;
  } catch {
    return null;
  }
}

/**
 * Validates AI-generated semantic hints against measured computer vision evidence.
 * CV measurements (slot coordinates, slot counts, split boundaries, scroll motion) remain
 * authoritative; AI hints only enrich transitions, typography style/animation, and
 * unsupported-effect disclosures when corroborated by CV timing.
 */
export function validateAndFuseSemanticHints(
  blueprint: CreativeStyleBlueprint,
  semantic: SemanticReferenceUnderstandResponse | null
): CreativeStyleBlueprint {
  if (!semantic || !semantic.used_gemini) {
    return {
      ...blueprint,
      enhancedMultimodalUsed: false,
      hybridValidationSummary: {
        usedMultimodal: false,
        cvConfirmedScenes: blueprint.scenes.length,
        aiAdjustedTransitions: 0,
        notes: "Pure on-device computer vision layout extraction.",
      },
    };
  }

  const totalDur = Math.max(0.1, blueprint.referenceDurationSec);
  const updatedScenes = blueprint.scenes.map((scene) => ({ ...scene }));
  let aiAdjustedTransitions = 0;

  // Validate AI scene hints against CV scenes by temporal overlap
  for (const hint of semantic.scene_hints ?? []) {
    const hStart = Math.max(0, Math.min(1, hint.start_ratio)) * totalDur;
    const hEnd = Math.max(hStart, Math.min(1, hint.end_ratio) * totalDur);
    const matchingScene = updatedScenes.find((s) => {
      const overlap = Math.min(s.endTimeSec, hEnd) - Math.max(s.startTimeSec, hStart);
      return overlap > 0.4 * Math.max(0.2, s.durationSec);
    });
    if (!matchingScene) continue;

    // Only accept transition refinement if CV transition confidence was low/unknown
    const candidateTransition = hint.transition_type as ReferenceTransitionType;
    if (
      ALLOWED_TRANSITIONS.has(candidateTransition) &&
      (matchingScene.transitionConfidence < 0.72 || matchingScene.transitionIn === "unknown")
    ) {
      matchingScene.transitionIn = candidateTransition;
      matchingScene.transitionConfidence = Math.max(matchingScene.transitionConfidence, 0.74);
      aiAdjustedTransitions++;
    }
  }

  // Enrich extracted text overlays only where CV already measured a text region
  const updatedOverlays = (blueprint.extractedTextOverlays ?? []).map((overlay) => {
    const matchingText = (semantic.typography_hints ?? []).find((t) => {
      if (t.region === "top") return overlay.yNorm < 0.35;
      if (t.region === "bottom") return overlay.yNorm > 0.65;
      return overlay.yNorm >= 0.35 && overlay.yNorm <= 0.65;
    });
    if (!matchingText) return overlay;
    const styleMap: Record<string, "serif" | "sans" | "handwritten"> = {
      serif: "serif",
      script: "handwritten",
      handwritten: "handwritten",
      sans: "sans",
    };
    const animMap: Record<string, "fade-in" | "letter-reveal" | "slide-up" | "none"> = {
      "fade-in": "fade-in",
      fade: "fade-in",
      typewriter: "letter-reveal",
      "slide-up": "slide-up",
      slide: "slide-up",
      static: "none",
    };
    return {
      ...overlay,
      fontCategory: styleMap[matchingText.style] ?? overlay.fontCategory,
      animation: animMap[matchingText.animation] ?? overlay.animation,
    };
  });

  const mergedUnsupported = Array.from(
    new Set([...blueprint.unsupportedCharacteristics, ...(semantic.unsupported_effects ?? [])])
  );

  return {
    ...blueprint,
    scenes: updatedScenes,
    extractedTextOverlays: updatedOverlays,
    unsupportedCharacteristics: mergedUnsupported,
    enhancedMultimodalUsed: true,
    hybridValidationSummary: {
      usedMultimodal: true,
      cvConfirmedScenes: updatedScenes.length,
      aiAdjustedTransitions,
      notes:
        semantic.creative_notes ||
        "Hybrid CV + consent-gated multimodal validation applied.",
    },
  };
}
