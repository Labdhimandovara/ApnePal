import type {
  CanonicalBlueprintElement,
  CanonicalBlueprintMediaSlot,
  CreativeStyleBlueprint,
  ReferenceEditingBlueprint,
  TrackedElementAnimation,
} from "@/types/referenceBlueprint";

function defaultAnim(
  type: TrackedElementAnimation["type"],
  startTimeSec: number,
  endTimeSec: number
): TrackedElementAnimation {
  return {
    type,
    startTimeSec,
    endTimeSec,
    durationSec: Number(Math.max(0.1, endTimeSec - startTimeSec).toFixed(2)),
    easing: "ease-out-cubic",
    params: {},
  };
}

/**
 * Builds the canonical ReferenceEditingBlueprint (v2.0) from extracted CV/temporal
 * signals so downstream compilation, preview, slot replacement, and export share
 * one unified, traceable element & media-slot record.
 */
export function buildCanonicalEditingBlueprint(
  bp: CreativeStyleBlueprint,
  sourceWidth = 720,
  sourceHeight = 1280
): ReferenceEditingBlueprint {
  const elements: CanonicalBlueprintElement[] = [];

  const sceneIdsForRange = (startSec: number, endSec: number): string[] =>
    bp.scenes
      .filter((s) => s.endTimeSec > startSec + 0.02 && s.startTimeSec < endSec - 0.02)
      .map((s) => s.id);

  // 1. Canonical background element
  elements.push({
    elementId: "el-bg",
    sceneIds: bp.scenes.map((s) => s.id),
    role: "background",
    visibleRange: { startTimeSec: 0, endTimeSec: bp.referenceDurationSec },
    zIndex: 0,
    baseBox: { x: 0.5, y: 0.5, widthNorm: 1, heightNorm: 1, rotationDeg: 0 },
    opacity: 1,
    keyframes: [
      {
        timeSec: 0,
        x: 0.5,
        y: 0.5,
        scaleX: 1,
        scaleY: 1,
        rotationDeg: 0,
        opacity: 1,
        easing: "linear",
      },
    ],
    entryAnimation: defaultAnim("none", 0, 0.1),
    exitAnimation: defaultAnim("none", bp.referenceDurationSec, bp.referenceDurationSec),
    shapeSpec: {
      primitive: "rect",
      fillColor: bp.stylePalette.backgroundColor,
    },
    confidence: 0.95,
    evidence: {
      detector: "cv_split",
      observedFrames: bp.temporalPrecision?.sampledTimestampsSec.length ?? 1,
      firstSeenSec: 0,
      lastSeenSec: bp.referenceDurationSec,
    },
    supportedByRenderer: true,
  });

  // 2. Replaceable media slots (progressive collage panels or layout-locked slots)
  if (bp.isProgressiveCollage && bp.progressivePanels && bp.progressivePanels.length > 0) {
    for (const p of bp.progressivePanels) {
      const elementId = `el-${p.id}`;
      elements.push({
        elementId,
        sceneIds: sceneIdsForRange(p.appearanceTimeSec, p.disappearanceTimeSec),
        role: "media_slot",
        visibleRange: {
          startTimeSec: p.appearanceTimeSec,
          endTimeSec: p.disappearanceTimeSec,
        },
        zIndex: p.zIndex,
        baseBox: {
          x: p.x,
          y: p.y,
          widthNorm: p.widthNorm,
          heightNorm: p.heightNorm,
          rotationDeg: 0,
        },
        opacity: p.opacity,
        keyframes: [
          {
            timeSec: p.appearanceTimeSec,
            x: p.x,
            y: p.y,
            scaleX: 1,
            scaleY: 1,
            rotationDeg: 0,
            opacity: p.opacity,
            easing: "ease-out-cubic",
          },
          {
            timeSec: p.disappearanceTimeSec,
            x: p.x,
            y: p.y,
            scaleX: 1,
            scaleY: 1,
            rotationDeg: 0,
            opacity: p.opacity,
            easing: "ease-out-cubic",
          },
        ],
        entryAnimation: defaultAnim(
          p.revealAnimation === "pop-in" ? "pop" : "fade",
          p.appearanceTimeSec,
          Math.min(p.disappearanceTimeSec, p.appearanceTimeSec + 0.35)
        ),
        exitAnimation: defaultAnim(
          "fade",
          Math.max(p.appearanceTimeSec, p.disappearanceTimeSec - 0.2),
          p.disappearanceTimeSec
        ),
        mask: { type: "rounded" },
        mediaSlot: {
          slotId: p.id,
          slotIndex: p.slotIndex,
          preferredOrientation:
            p.widthNorm > p.heightNorm * 1.15
              ? "landscape"
              : p.heightNorm > p.widthNorm * 1.15
                ? "portrait"
                : "square",
          isVideoPreferred: false,
          cropMode: "cover",
        },
        confidence: 0.85,
        evidence: {
          detector: "cv_collage",
          observedFrames: Math.max(2, Math.round((p.disappearanceTimeSec - p.appearanceTimeSec) * 4)),
          firstSeenSec: p.appearanceTimeSec,
          lastSeenSec: p.disappearanceTimeSec,
        },
        supportedByRenderer: true,
      });
    }
  } else if (bp.layoutLockedSlots && bp.layoutLockedSlots.length > 0) {
    for (const sl of bp.layoutLockedSlots) {
      const elementId = `el-${sl.slotId}`;
      elements.push({
        elementId,
        sceneIds: sceneIdsForRange(sl.activeRange.startTimeSec, sl.activeRange.endTimeSec),
        role: "media_slot",
        visibleRange: { ...sl.activeRange },
        zIndex: sl.zIndex,
        baseBox: {
          x: sl.x,
          y: sl.y,
          widthNorm: sl.widthNorm,
          heightNorm: sl.heightNorm,
          rotationDeg: sl.rotationDeg,
        },
        opacity: 1,
        keyframes:
          sl.geometryKeyframes.length > 0
            ? sl.geometryKeyframes.map((gk) => ({
                timeSec: gk.timeSec,
                x: gk.x,
                y: gk.y,
                scaleX: 1,
                scaleY: 1,
                rotationDeg: gk.rotationDeg,
                opacity: gk.opacity,
                clipBox: {
                  widthNorm: gk.widthNorm,
                  heightNorm: gk.heightNorm,
                },
                easing: gk.easing,
              }))
            : [
                {
                  timeSec: sl.activeRange.startTimeSec,
                  x: sl.x,
                  y: sl.y,
                  scaleX: 1,
                  scaleY: 1,
                  rotationDeg: sl.rotationDeg,
                  opacity: 1,
                  easing: "linear",
                },
              ],
        entryAnimation: defaultAnim(
          sl.transitionIn === "hard-cut" ? "none" : "fade",
          sl.activeRange.startTimeSec,
          Math.min(sl.activeRange.endTimeSec, sl.activeRange.startTimeSec + 0.25)
        ),
        exitAnimation: defaultAnim(
          "fade",
          Math.max(sl.activeRange.startTimeSec, sl.activeRange.endTimeSec - 0.2),
          sl.activeRange.endTimeSec
        ),
        mask: { type: sl.clippingMask.maskType },
        mediaSlot: {
          slotId: sl.slotId,
          slotIndex: sl.slotIndex,
          preferredOrientation: sl.preferredOrientation,
          isVideoPreferred: Boolean(sl.isVideoSlot),
          cropMode: "cover",
        },
        confidence: sl.confidence,
        evidence: {
          detector: "cv_split",
          observedFrames: Math.max(2, sl.geometryKeyframes.length),
          firstSeenSec: sl.activeRange.startTimeSec,
          lastSeenSec: sl.activeRange.endTimeSec,
        },
        supportedByRenderer: true,
      });
    }
  }

  // 3. Text & persistent title overlays
  if (bp.persistentTitle) {
    const pt = bp.persistentTitle;
    elements.push({
      elementId: "el-persistent-title",
      sceneIds: sceneIdsForRange(pt.startTimeSec, pt.endTimeSec),
      role: "text",
      visibleRange: { startTimeSec: pt.startTimeSec, endTimeSec: pt.endTimeSec },
      zIndex: 14,
      baseBox: { x: pt.xNorm, y: pt.yNorm, widthNorm: 0.7, heightNorm: 0.16, rotationDeg: 0 },
      opacity: 1,
      keyframes: [
        {
          timeSec: pt.startTimeSec,
          x: pt.xNorm,
          y: pt.yNorm,
          scaleX: 1,
          scaleY: 1,
          rotationDeg: 0,
          opacity: 1,
          easing: "ease-out-cubic",
        },
      ],
      entryAnimation: defaultAnim("fade", pt.startTimeSec, pt.startTimeSec + pt.revealDurationSec),
      exitAnimation: defaultAnim("fade", pt.endTimeSec - 0.2, pt.endTimeSec),
      textSpec: {
        content: [pt.primaryText, pt.secondaryLine].filter(Boolean).join(" "),
        fontFamily: pt.fontCategory,
        fontWeight: 600,
        fontSizeNorm: 0.055,
        color: pt.color,
        alignment: "center",
        source: "placeholder",
      },
      confidence: 0.8,
      evidence: {
        detector: "cv_collage",
        observedFrames: 4,
        firstSeenSec: pt.startTimeSec,
        lastSeenSec: pt.endTimeSec,
      },
      supportedByRenderer: true,
    });
  }

  for (let i = 0; i < (bp.extractedTextOverlays ?? []).length; i++) {
    const txt = bp.extractedTextOverlays![i];
    elements.push({
      elementId: `el-text-${i + 1}`,
      sceneIds: sceneIdsForRange(txt.startTimeSec, txt.endTimeSec),
      role: "text",
      visibleRange: { startTimeSec: txt.startTimeSec, endTimeSec: txt.endTimeSec },
      zIndex: 14,
      baseBox: {
        x: txt.xNorm,
        y: txt.yNorm,
        widthNorm: txt.widthNorm,
        heightNorm: txt.heightNorm,
        rotationDeg: 0,
      },
      opacity: txt.opacity,
      keyframes: [
        {
          timeSec: txt.startTimeSec,
          x: txt.xNorm,
          y: txt.yNorm,
          scaleX: 1,
          scaleY: 1,
          rotationDeg: 0,
          opacity: txt.opacity,
          easing: "ease-out-cubic",
        },
      ],
      entryAnimation: defaultAnim("fade", txt.startTimeSec, Math.min(txt.endTimeSec, txt.startTimeSec + 0.25)),
      exitAnimation: defaultAnim("fade", Math.max(txt.startTimeSec, txt.endTimeSec - 0.2), txt.endTimeSec),
      textSpec: {
        content: txt.text,
        fontFamily: txt.fontCategory,
        fontWeight: 600,
        fontSizeNorm: txt.fontSizeNorm,
        color: txt.color,
        alignment: txt.alignment,
        source: "placeholder",
      },
      confidence: 0.78,
      evidence: {
        detector: "cv_split",
        observedFrames: 2,
        firstSeenSec: txt.startTimeSec,
        lastSeenSec: txt.endTimeSec,
      },
      supportedByRenderer: true,
    });
  }

  // 4. Procedural overlays (intro bars, HUDs)
  for (let i = 0; i < (bp.proceduralOverlays ?? []).length; i++) {
    const ov = bp.proceduralOverlays![i];
    elements.push({
      elementId: `el-proc-${ov.kind}-${i + 1}`,
      sceneIds: sceneIdsForRange(ov.startTimeSec, ov.endTimeSec),
      role: "shape",
      visibleRange: { startTimeSec: ov.startTimeSec, endTimeSec: ov.endTimeSec },
      zIndex: ov.zIndex,
      baseBox: { x: 0.5, y: 0.5, widthNorm: 1, heightNorm: 1, rotationDeg: 0 },
      opacity: 1,
      keyframes: [
        {
          timeSec: ov.startTimeSec,
          x: 0.5,
          y: 0.5,
          scaleX: 1,
          scaleY: 1,
          rotationDeg: 0,
          opacity: 1,
          easing: "linear",
        },
      ],
      entryAnimation: defaultAnim("none", ov.startTimeSec, ov.startTimeSec + 0.1),
      exitAnimation: defaultAnim("none", ov.endTimeSec - 0.1, ov.endTimeSec),
      shapeSpec: {
        primitive: "procedural",
        proceduralKind: ov.kind,
      },
      confidence: 0.85,
      evidence: {
        detector: "procedural",
        observedFrames: 3,
        firstSeenSec: ov.startTimeSec,
        lastSeenSec: ov.endTimeSec,
      },
      supportedByRenderer: true,
    });
  }

  // 5. Non-media tracked elements (shapes, UI chrome, text hints)
  for (const te of bp.trackedElements ?? []) {
    if (te.isReplaceableMedia) continue;
    elements.push({
      elementId: te.elementId,
      sceneIds: sceneIdsForRange(te.startTimeSec, te.endTimeSec),
      role: te.kind === "text" ? "text" : te.kind === "ui" ? "ui_chrome" : "shape",
      visibleRange: { startTimeSec: te.startTimeSec, endTimeSec: te.endTimeSec },
      zIndex: te.layerOrder,
      baseBox: {
        x: te.x,
        y: te.y,
        widthNorm: te.widthNorm,
        heightNorm: te.heightNorm,
        rotationDeg: te.rotationDeg,
      },
      opacity: te.opacity,
      keyframes: te.motionPath.map((mp) => ({
        timeSec: mp.timeSec,
        x: mp.x,
        y: mp.y,
        scaleX: mp.scaleX,
        scaleY: mp.scaleY,
        rotationDeg: mp.rotationDeg,
        opacity: mp.opacity,
        easing: mp.easing,
      })),
      entryAnimation: te.entryAnimation,
      exitAnimation: te.exitAnimation,
      mask: te.maskType ? { type: te.maskType } : undefined,
      shapeSpec:
        te.kind !== "text"
          ? { primitive: "rect", fillColor: te.dominantColor || "#FFFFFF" }
          : undefined,
      textSpec:
        te.kind === "text"
          ? {
              content: te.textHint || "",
              fontFamily: bp.typography.fontCategory,
              fontWeight: 600,
              fontSizeNorm: 0.04,
              color: te.dominantColor || bp.typography.textColor,
              alignment: "center",
              source: "placeholder",
            }
          : undefined,
      confidence: te.confidence,
      evidence: {
        detector: "cv_track",
        observedFrames: Math.max(1, te.motionPath.length),
        firstSeenSec: te.startTimeSec,
        lastSeenSec: te.endTimeSec,
        uncertainReasons: te.unsupportedReason ? [te.unsupportedReason] : undefined,
      },
      supportedByRenderer: te.supported,
    });
  }

  // Derive replaceable mediaSlots strictly 1:1 from elements where role === "media_slot"
  const mediaSlots: CanonicalBlueprintMediaSlot[] = elements
    .filter((el) => el.role === "media_slot" && el.mediaSlot)
    .map((el) => ({
      slotId: el.mediaSlot!.slotId,
      elementId: el.elementId,
      slotIndex: el.mediaSlot!.slotIndex,
      startTimeSec: el.visibleRange.startTimeSec,
      endTimeSec: el.visibleRange.endTimeSec,
      preferredOrientation: el.mediaSlot!.preferredOrientation,
    }));

  const filterPreset = bp.stylePalette.isMonochrome
    ? "monochrome"
    : bp.stylePalette.isVintage
      ? "vintage-film"
      : bp.stylePalette.isPastel
        ? "soft-pastel"
        : bp.stylePalette.isDarkCinematic
          ? "cinematic"
          : "golden-glow";

  const srcW = bp.sourceWidth ?? sourceWidth;
  const srcH = bp.sourceHeight ?? sourceHeight;
  const cropBox = bp.detectedContentRegion?.contentBox ?? {
    xNorm: 0,
    yNorm: 0,
    widthNorm: 1,
    heightNorm: 1,
  };
  const contentWidth = Math.max(16, Math.round(srcW * cropBox.widthNorm));
  const contentHeight = Math.max(16, Math.round(srcH * cropBox.heightNorm));

  return {
    version: "2.0",
    blueprintId: bp.blueprintId,
    source: {
      width: srcW,
      height: srcH,
      contentWidth,
      contentHeight,
      aspectRatio: bp.aspectRatio,
      durationSec: bp.referenceDurationSec,
      fps: bp.temporalPrecision?.sourceFps ?? null,
      isVariableFrameRate: Boolean(bp.temporalPrecision?.isVariableFrameRate),
      precisionMode: bp.temporalPrecision?.precisionMode ?? "estimated",
      contentCropBox: cropBox,
      excludedRegions: bp.detectedContentRegion?.excludedRegions ?? [],
    },
    palette: {
      backgroundColor: bp.stylePalette.backgroundColor,
      isDark: bp.stylePalette.isDarkCinematic,
      dominantColors: bp.stylePalette.dominantColors,
      filterPreset,
    },
    audio: {
      bpm: bp.suggestedBpm,
      beatMarkersSec: bp.beatMarkersSec,
    },
    scenes: bp.scenes.map((s) => ({
      sceneId: s.id,
      startTimeSec: s.startTimeSec,
      endTimeSec: s.endTimeSec,
      transitionIn: s.transitionIn,
      confidence: s.transitionConfidence,
    })),
    elements,
    mediaSlots,
  };
}
