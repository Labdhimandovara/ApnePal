"use client";

import { useMemo, useRef } from "react";
import { Film, ImagePlus, Plus, Trash2, Upload } from "lucide-react";
import type { CreativeStyleBlueprint } from "@/types/referenceBlueprint";
import type { LocalMediaItem } from "@/types/template";

export interface DetectedReferenceSlot {
  slotId: string;
  slotIndex: number;
  label: string;
  mediaType: "image" | "video" | "any";
  startTimeSec: number;
  endTimeSec: number;
}

export function getDetectedSlotsFromBlueprint(
  blueprint: CreativeStyleBlueprint
): DetectedReferenceSlot[] {
  if (blueprint.layoutLockedSlots && blueprint.layoutLockedSlots.length > 0) {
    return blueprint.layoutLockedSlots.map((slot, idx) => {
      const isVideo = Boolean(slot.isVideoSlot || slot.mediaType === "video");
      return {
        slotId: slot.slotId,
        slotIndex: idx,
        label: isVideo ? `Clip ${idx + 1}` : `Photo ${idx + 1}`,
        mediaType: isVideo ? "video" : "image",
        startTimeSec: slot.activeRange.startTimeSec,
        endTimeSec: slot.activeRange.endTimeSec,
      };
    });
  }

  return blueprint.scenes.map((scene, idx) => ({
    slotId: scene.id,
    slotIndex: idx,
    label: `Photo ${idx + 1}`,
    mediaType: "any",
    startTimeSec: scene.startTimeSec,
    endTimeSec: scene.endTimeSec,
  }));
}

interface ReferenceSlotFillerProps {
  blueprint: CreativeStyleBlueprint;
  photos: LocalMediaItem[];
  slotMediaMap: Record<string, string>;
  onUploadBulk: (files: FileList | null) => void;
  onUploadForSlot: (slotId: string, files: FileList | null) => void;
  onClearSlot: (slotId: string) => void;
}

export function ReferenceSlotFiller({
  blueprint,
  photos,
  slotMediaMap,
  onUploadBulk,
  onUploadForSlot,
  onClearSlot,
}: ReferenceSlotFillerProps) {
  const bulkInputRef = useRef<HTMLInputElement | null>(null);
  const slotInputRefs = useRef<Record<string, HTMLInputElement | null>>({});

  const slots = useMemo(
    () => getDetectedSlotsFromBlueprint(blueprint),
    [blueprint]
  );

  const mediaById = useMemo(
    () => new Map(photos.map((p) => [p.id, p])),
    [photos]
  );

  const filledCount = slots.filter((s) => {
    const mid = slotMediaMap[s.slotId];
    return Boolean(mid && mediaById.has(mid));
  }).length;

  return (
    <div
      data-testid="reference-slot-filler"
      className="rounded-3xl border border-[#B9A5D2]/60 bg-white p-4 shadow-xs sm:p-5"
    >
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="font-editorial text-xl font-semibold text-[#392C49]">
            Detected Reference Slots
          </h2>
          <p className="text-xs text-[#5B4B63] sm:text-sm">
            {filledCount} of {slots.length} slots filled · Selecting photos or
            videos updates the preview immediately
          </p>
        </div>

        <div>
          <input
            ref={bulkInputRef}
            id="reference-bulk-media-upload"
            type="file"
            accept="image/*,video/*,.mp4,.mov,.webm"
            multiple
            className="sr-only"
            onChange={(e) => {
              onUploadBulk(e.target.files);
              if (bulkInputRef.current) bulkInputRef.current.value = "";
            }}
          />
          <label
            htmlFor="reference-bulk-media-upload"
            className="inline-flex min-h-[42px] cursor-pointer items-center gap-2 rounded-2xl bg-[#70518F] px-4 py-2 text-sm font-semibold text-white transition-colors hover:bg-[#392C49]"
          >
            <Upload className="h-4 w-4" aria-hidden="true" />
            <span>Add Photos &amp; Videos</span>
          </label>
        </div>
      </div>

      <div className="mt-4 grid grid-cols-2 gap-2.5 sm:grid-cols-3">
        {slots.map((slot) => {
          const assignedId = slotMediaMap[slot.slotId];
          const assignedItem = assignedId ? mediaById.get(assignedId) : undefined;
          const inputId = `slot-upload-${slot.slotId}`;

          return (
            <div
              key={slot.slotId}
              className="flex flex-col justify-between rounded-2xl border border-[#E6DDD0] bg-[#FAF6EF] p-2.5"
            >
              <div className="flex items-center justify-between gap-1.5">
                <span className="inline-flex items-center gap-1 text-xs font-semibold text-[#392C49]">
                  {slot.mediaType === "video" ? (
                    <Film className="h-3.5 w-3.5 text-[#70518F]" aria-hidden="true" />
                  ) : (
                    <ImagePlus className="h-3.5 w-3.5 text-[#70518F]" aria-hidden="true" />
                  )}
                  {slot.label}
                </span>
                <span className="text-[11px] text-[#5B4B63]">
                  {slot.startTimeSec.toFixed(1)}s–{slot.endTimeSec.toFixed(1)}s
                </span>
              </div>

              <div className="my-2">
                {assignedItem ? (
                  <div className="relative aspect-square w-full overflow-hidden rounded-xl bg-black/5">
                    {assignedItem.mediaType === "video" &&
                    !assignedItem.thumbnailUrl ? (
                      <div className="flex h-full w-full items-center justify-center bg-[#392C49] text-xs font-semibold text-white">
                        Video
                      </div>
                    ) : (
                      /* eslint-disable-next-line @next/next/no-img-element */
                      <img
                        src={assignedItem.thumbnailUrl || assignedItem.previewUrl}
                        alt={assignedItem.name}
                        className="h-full w-full object-cover"
                      />
                    )}
                    <button
                      type="button"
                      aria-label={`Clear ${slot.label}`}
                      onClick={() => onClearSlot(slot.slotId)}
                      className="absolute right-1.5 top-1.5 inline-flex h-6 w-6 items-center justify-center rounded-full bg-black/65 text-white hover:bg-black"
                    >
                      <Trash2 className="h-3 w-3" aria-hidden="true" />
                    </button>
                  </div>
                ) : (
                  <div className="flex aspect-square w-full flex-col items-center justify-center rounded-xl border border-dashed border-[#B9A5D2] bg-[#E8DFF3]/30 px-2 text-center">
                    <span className="text-xs font-semibold text-[#392C49]">
                      Placeholder
                    </span>
                    <span className="mt-0.5 text-[11px] text-[#5B4B63]">
                      {slot.mediaType === "video" ? "Video slot" : "Photo slot"}
                    </span>
                  </div>
                )}
              </div>

              <div>
                <input
                  ref={(el) => {
                    slotInputRefs.current[slot.slotId] = el;
                  }}
                  id={inputId}
                  type="file"
                  accept="image/*,video/*,.mp4,.mov,.webm"
                  className="sr-only"
                  onChange={(e) => {
                    onUploadForSlot(slot.slotId, e.target.files);
                    const input = slotInputRefs.current[slot.slotId];
                    if (input) input.value = "";
                  }}
                />
                <label
                  htmlFor={inputId}
                  className="inline-flex min-h-[34px] w-full cursor-pointer items-center justify-center gap-1 rounded-xl border border-[#B9A5D2] bg-white px-2.5 text-xs font-semibold text-[#392C49] transition-colors hover:border-[#70518F] hover:bg-[#E8DFF3]/40"
                >
                  <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>{assignedItem ? "Replace" : "Choose"}</span>
                </label>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
