"use client";

import React, { useMemo, useRef, useState } from "react";
import { CheckCircle2, FileVideo, Layers, Save } from "lucide-react";
import { VideoPreviewPlayer } from "@/features/editor/VideoPreviewPlayer";
import { refineReconstructionIteratively } from "@/features/reference-recreation/fidelityEvaluator";
import { sharedReferenceAnalysisEngine } from "@/features/reference-recreation/referenceAnalysisEngine";
import {
  revokeReferenceAttachment,
  validateReferenceFiles,
  type ReferenceAttachment,
} from "@/features/reference-recreation/referenceValidation";
import { getSampleMediaForTemplate } from "@/features/templates/flagshipSamples";
import {
  composeAutomaticStyle,
  DynamicStyleRegistry,
} from "@/features/trend-discovery/dynamicStyleRegistry";
import type {
  CreativeStyleBlueprint,
  ReferenceFidelityReport,
} from "@/types/referenceBlueprint";
import type { Template } from "@/types/template";

interface ReferenceInspectorPanelProps {
  templates: Template[];
}

export function ReferenceInspectorPanel({
  templates,
}: ReferenceInspectorPanelProps) {
  const fileRef = useRef<HTMLInputElement | null>(null);
  const [registry] = useState(() => new DynamicStyleRegistry(templates));
  const [attachment, setAttachment] = useState<ReferenceAttachment | null>(
    null
  );
  const [blueprint, setBlueprint] = useState<CreativeStyleBlueprint | null>(
    null
  );
  const [fidelity, setFidelity] = useState<ReferenceFidelityReport | null>(null);
  const [analyzing, setAnalyzing] = useState(false);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);

  const sampleBundle = useMemo(
    () =>
      getSampleMediaForTemplate(
        "counting-memories",
        "/templates/counting-memories/cover.jpg"
      ),
    []
  );

  const compiled = useMemo(() => {
    if (!blueprint) return null;
    return refineReconstructionIteratively({
      blueprint,
      mediaIds: sampleBundle.items.map((i) => i.id),
      occasionId: "custom",
      preferences: {
        keepTransitions: true,
        keepSpeed: true,
        keepColors: true,
        keepLayout: true,
      },
    });
  }, [blueprint, sampleBundle.items]);

  const handleUpload = async (files: FileList | null) => {
    if (!files || files.length === 0) return;
    const check = validateReferenceFiles(files);
    if (!check.valid) {
      setStatusMsg(check.error ?? "Invalid reference file.");
      return;
    }

    revokeReferenceAttachment(attachment);
    const urls = check.acceptedFiles.map((f) => URL.createObjectURL(f));
    const nextAttachment: ReferenceAttachment = {
      id: `insp-${Date.now()}`,
      sourceType: check.sourceType,
      files: check.acceptedFiles,
      previewUrls: urls,
      label: check.acceptedFiles[0].name,
    };
    setAttachment(nextAttachment);
    setAnalyzing(true);
    setStatusMsg("Running multi-resolution CV & layer extraction...");

    try {
      const bp = await sharedReferenceAnalysisEngine.analyzeAttachment(
        nextAttachment
      );
      const refined = refineReconstructionIteratively({
        blueprint: bp,
        mediaIds: sampleBundle.items.map((i) => i.id),
      });
      setBlueprint(bp);
      setFidelity(refined.report);
      setStatusMsg(
        `Extracted ${bp.scenes.length} scenes, ${bp.extractedLayers?.length ?? 0} layers.`
      );
    } catch {
      setStatusMsg("Analysis failed on that reference file.");
    } finally {
      setAnalyzing(false);
    }
  };

  const handleSaveToRegistry = () => {
    if (!blueprint) return;
    const style = composeAutomaticStyle(
      {
        id: `insp-style-${Date.now()}`,
        title: `Reference ${blueprint.visualMood} (${blueprint.scenes.length}s)`,
        description: blueprint.summaryText,
        sourceType: "local_video",
        observedDate: new Date().toISOString().slice(0, 10),
        occasions: ["birthday", "anniversary", "family-memories", "custom"],
        mood: blueprint.visualMood,
        openingMotion: blueprint.motionPrimitives[0] ?? "ken-burns",
        middleMotion: blueprint.motionPrimitives[1] ?? "ken-burns",
        highlightMotion: "soft-focus-reveal",
        endingMotion: "slow-zoom-out",
        layoutPattern: blueprint.layoutPatterns[0] ?? "fullscreen",
        durationSec: blueprint.recommendedOutputDurationSec,
      },
      "needs_review"
    );
    style.blueprint = blueprint;
    registry.registerDraft(style);
    setStatusMsg(
      `Saved corrected blueprint "${style.name}" to DynamicStyleRegistry (status: needs_review).`
    );
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col justify-between gap-4 rounded-3xl border border-[#E6DDD0] bg-white p-6 sm:flex-row sm:items-center">
        <div>
          <h2 className="font-editorial text-2xl font-semibold text-[#302536]">
            Developer Reference Inspector
          </h2>
          <p className="mt-1 text-sm text-[#5B4B63]">
            Compare original reference playback side-by-side with the
            reconstructed multi-layer composition, inspect keyframes &amp; masks,
            and save corrected blueprints.
          </p>
        </div>
        <div>
          <input
            ref={fileRef}
            type="file"
            accept="video/mp4,video/webm,video/quicktime,image/jpeg,image/png,image/webp"
            multiple
            className="sr-only"
            onChange={(e) => handleUpload(e.target.files)}
          />
          <button
            type="button"
            onClick={() => fileRef.current?.click()}
            disabled={analyzing}
            className="inline-flex min-h-[48px] items-center gap-2 rounded-2xl bg-[#692D50] px-5 text-sm font-semibold text-white"
          >
            <FileVideo className="h-4 w-4" />
            <span>{analyzing ? "Analyzing..." : "Load Reference Video"}</span>
          </button>
        </div>
      </div>

      {statusMsg && (
        <div
          role="status"
          className="rounded-2xl border border-[#D8C9ED] bg-[#D8C9ED]/25 px-4 py-3 text-sm font-medium text-[#302536]"
        >
          {statusMsg}
        </div>
      )}

      {blueprint && compiled && (
        <>
          {/* Side-by-Side Original vs Reconstructed */}
          <div className="grid gap-6 lg:grid-cols-2">
            <div className="rounded-3xl border border-[#E6DDD0] bg-white p-5">
              <h3 className="font-editorial mb-3 text-lg font-semibold text-[#302536]">
                Original Reference ({attachment?.label})
              </h3>
              {attachment?.sourceType === "screenshots" ? (
                /* eslint-disable-next-line @next/next/no-img-element */
                <img
                  src={attachment.previewUrls[0]}
                  alt="Reference screenshot"
                  className="max-h-[460px] w-full rounded-2xl object-contain bg-[#FAF6EF]"
                />
              ) : (
                <video
                  src={attachment?.previewUrls[0]}
                  controls
                  muted
                  playsInline
                  className="max-h-[460px] w-full rounded-2xl bg-black"
                />
              )}
            </div>

            <div className="rounded-3xl border border-[#E6DDD0] bg-white p-5">
              <h3 className="font-editorial mb-3 text-lg font-semibold text-[#302536]">
                Reconstructed Multi-Layer Preview
              </h3>
              <VideoPreviewPlayer
                timeline={compiled.timeline}
                imageSources={sampleBundle.imageSources}
              />
            </div>
          </div>

          {/* Structural Fidelity Report */}
          {fidelity && (
            <div className="rounded-3xl border border-[#E6DDD0] bg-white p-6 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h3 className="font-editorial text-xl font-semibold text-[#302536]">
                  Structural Fidelity Evaluation
                </h3>
                <button
                  type="button"
                  onClick={handleSaveToRegistry}
                  className="inline-flex min-h-[44px] items-center gap-2 rounded-xl bg-[#692D50] px-4 text-xs font-semibold text-white"
                >
                  <Save className="h-4 w-4" />
                  <span>Save to Style Registry</span>
                </button>
              </div>
              <div className="grid gap-3 sm:grid-cols-4 text-xs">
                <div className="rounded-2xl bg-[#FAF6EF] p-3">
                  <p className="text-[#5B4B63]">Max Timing Offset</p>
                  <p className="text-lg font-bold text-[#302536]">
                    {fidelity.sceneTimingDeviationSec}s
                  </p>
                </div>
                <div className="rounded-2xl bg-[#FAF6EF] p-3">
                  <p className="text-[#5B4B63]">Layer Geometry</p>
                  <p className="text-lg font-bold text-[#302536]">
                    {Math.round(fidelity.layerGeometryScore * 100)}%
                  </p>
                </div>
                <div className="rounded-2xl bg-[#FAF6EF] p-3">
                  <p className="text-[#5B4B63]">Mask Progression</p>
                  <p className="text-lg font-bold text-[#302536]">
                    {Math.round(fidelity.maskProgressionScore * 100)}%
                  </p>
                </div>
                <div className="rounded-2xl bg-[#FAF6EF] p-3">
                  <p className="text-[#5B4B63]">Motion Trajectories</p>
                  <p className="text-lg font-bold text-[#302536]">
                    {Math.round(fidelity.motionTrajectoryScore * 100)}%
                  </p>
                </div>
              </div>
              {fidelity.deviations.length > 0 && (
                <ul className="list-disc pl-5 text-xs text-[#5B4B63]">
                  {fidelity.deviations.map((d, i) => (
                    <li key={i}>{d}</li>
                  ))}
                </ul>
              )}
            </div>
          )}

          {/* Extracted Scenes, Layers & Mask Geometry */}
          <div className="rounded-3xl border border-[#E6DDD0] bg-white p-6 space-y-4">
            <h3 className="flex items-center gap-2 font-editorial text-xl font-semibold text-[#302536]">
              <Layers className="h-5 w-5 text-[#692D50]" />
              <span>
                Extracted Scenes ({blueprint.scenes.length}) &amp; Layers (
                {blueprint.extractedLayers?.length ?? 0})
              </span>
            </h3>
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
              {blueprint.scenes.map((sc, idx) => (
                <div
                  key={sc.id}
                  className="rounded-2xl border border-[#E6DDD0] bg-[#FAF6EF] p-3.5 text-xs space-y-1"
                >
                  <div className="flex items-center justify-between font-semibold text-[#302536]">
                    <span>
                      Scene {idx + 1} ({sc.startTimeSec}s → {sc.endTimeSec}s)
                    </span>
                    <CheckCircle2 className="h-3.5 w-3.5 text-[#692D50]" />
                  </div>
                  <p className="text-[#5B4B63]">
                    Transition: {sc.transitionIn} ({Math.round(sc.transitionConfidence * 100)}%)
                  </p>
                  <p className="text-[#5B4B63]">
                    Motion: {sc.motionType} · Layout: {sc.layoutPattern}
                  </p>
                </div>
              ))}
            </div>
          </div>
        </>
      )}
    </div>
  );
}
