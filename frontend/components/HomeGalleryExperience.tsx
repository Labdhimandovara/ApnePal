"use client";

import React, { useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { ArrowRight, Play, Plus, Square, Volume2, VolumeX } from "lucide-react";
import type { Template } from "@/types/template";
import { isPublishedTemplate } from "@/lib/api";

export type CreativeCategoryId =
  | "for-you"
  | "cinematic"
  | "aesthetic"
  | "vintage"
  | "fast-cuts"
  | "photo-collage"
  | "short-films";

const CREATIVE_CATEGORIES: Array<{ id: CreativeCategoryId; label: string }> = [
  { id: "for-you", label: "All" },
  { id: "cinematic", label: "Cinematic" },
  { id: "aesthetic", label: "Aesthetic" },
  { id: "vintage", label: "Retro" },
  { id: "fast-cuts", label: "Fast Cuts" },
  { id: "photo-collage", label: "Collage" },
  { id: "short-films", label: "Short Films" },
];

export function classifyCreativeCategories(tpl: Template): CreativeCategoryId[] {
  const text = `${tpl.id} ${tpl.name} ${tpl.mood} ${tpl.description}`.toLowerCase();
  const cats: CreativeCategoryId[] = ["for-you"];
  if (
    text.includes("cinematic") ||
    text.includes("reelora") ||
    text.includes("beyond-the-frame") ||
    text.includes("now-streaming") ||
    text.includes("orbit")
  ) {
    cats.push("cinematic");
  }
  if (
    text.includes("sunlit") ||
    text.includes("beige") ||
    text.includes("noir") ||
    text.includes("memoir") ||
    text.includes("dearly") ||
    text.includes("a-letter") ||
    text.includes("vows") ||
    text.includes("elan")
  ) {
    cats.push("aesthetic");
  }
  if (
    text.includes("vintage") ||
    text.includes("film") ||
    text.includes("rewind") ||
    text.includes("press-play") ||
    text.includes("retro") ||
    text.includes("polaroid") ||
    text.includes("chronicle") ||
    text.includes("snapstory")
  ) {
    cats.push("vintage");
  }
  if (
    text.includes("flash") ||
    text.includes("fast") ||
    text.includes("rolling") ||
    text.includes("year-in-grid") ||
    text.includes("camera-rewind") ||
    text.includes("dump")
  ) {
    cats.push("fast-cuts");
  }
  if (
    text.includes("collage") ||
    text.includes("mosaic") ||
    text.includes("heart") ||
    text.includes("milestory") ||
    text.includes("counting-memories") ||
    text.includes("grid") ||
    text.includes("scrapbook")
  ) {
    cats.push("photo-collage");
  }
  if ((tpl.suggested_duration_sec ?? 15) >= 15) {
    cats.push("short-films");
  }
  return cats;
}

interface TemplateCardItemProps {
  tpl: Template;
  isPlaying: boolean;
  isMuted: boolean;
  onStartPreview: () => void;
  onStopPreview: () => void;
  onToggleMute: () => void;
}

function TemplateCardItem({
  tpl,
  isPlaying,
  isMuted,
  onStartPreview,
  onStopPreview,
  onToggleMute,
}: TemplateCardItemProps) {
  const cardRef = useRef<HTMLDivElement | null>(null);
  const videoRef = useRef<HTMLVideoElement | null>(null);

  useEffect(() => {
    const el = cardRef.current;
    if (!el || typeof IntersectionObserver === "undefined") return;
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries[0] && !entries[0].isIntersecting && isPlaying) {
          onStopPreview();
        }
      },
      { threshold: 0.15 }
    );
    observer.observe(el);
    return () => observer.disconnect();
  }, [isPlaying, onStopPreview]);

  useEffect(() => {
    const v = videoRef.current;
    if (!v) return;
    v.muted = isMuted;
    if (isPlaying) {
      v.play().catch(() => {});
    } else {
      v.pause();
    }
  }, [isPlaying, isMuted]);

  return (
    <article
      ref={cardRef}
      onMouseEnter={onStartPreview}
      onMouseLeave={onStopPreview}
      className="group flex flex-col overflow-hidden rounded-2xl bg-white/80 transition-transform duration-300 hover:-translate-y-0.5"
    >
      <div
        onClick={() => (isPlaying ? onStopPreview() : onStartPreview())}
        className="relative aspect-[9/16] w-full cursor-pointer overflow-hidden rounded-2xl bg-[#E8DFF3]/40"
      >
        {isPlaying && tpl.preview_video_url ? (
          <video
            ref={videoRef}
            src={tpl.preview_video_url}
            poster={tpl.preview_asset}
            autoPlay
            loop
            muted={isMuted}
            playsInline
            preload="none"
            className="h-full w-full object-cover"
          />
        ) : (
          /* eslint-disable-next-line @next/next/no-img-element */
          <img
            src={tpl.preview_asset}
            alt={`${tpl.name} template preview`}
            loading="lazy"
            className="h-full w-full object-cover transition-transform duration-500 group-hover:scale-[1.02]"
          />
        )}

        <div className="absolute right-2 bottom-2 flex items-center gap-1">
          {isPlaying && (
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                onToggleMute();
              }}
              aria-label={isMuted ? `Unmute ${tpl.name}` : `Mute ${tpl.name}`}
              className="inline-flex h-8 w-8 items-center justify-center rounded-full bg-white/85 text-[#392C49] backdrop-blur-xs hover:bg-white"
            >
              {isMuted ? (
                <VolumeX className="h-3.5 w-3.5 text-[#70518F]" />
              ) : (
                <Volume2 className="h-3.5 w-3.5 text-[#70518F]" />
              )}
            </button>
          )}
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              isPlaying ? onStopPreview() : onStartPreview();
            }}
            aria-label={
              isPlaying ? `Pause ${tpl.name}` : `Preview ${tpl.name}`
            }
            className="inline-flex h-8 w-8 items-center justify-center rounded-full bg-white/85 text-[#392C49] backdrop-blur-xs hover:bg-white"
          >
            {isPlaying ? (
              <Square className="h-3 w-3 fill-current text-[#70518F]" />
            ) : (
              <Play className="ml-0.5 h-3 w-3 fill-current text-[#70518F]" />
            )}
          </button>
        </div>
      </div>

      <div className="flex items-center justify-between gap-2 px-1.5 pt-2.5 pb-1">
        <div className="min-w-0">
          <h2 className="font-editorial truncate text-sm font-semibold text-[#392C49] sm:text-base">
            {tpl.name}
          </h2>
          <p className="text-xs text-[#70518F]">{tpl.suggested_duration_sec}s</p>
        </div>

        <Link
          href={`/create?method=template&occasion=custom&template=${encodeURIComponent(tpl.id)}`}
          className="inline-flex min-h-[36px] shrink-0 items-center gap-1 rounded-xl bg-[#E8DFF3]/80 px-3 text-xs font-semibold text-[#392C49] transition-colors hover:bg-[#70518F] hover:text-white"
        >
          <span>Use Style</span>
          <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
        </Link>
      </div>
    </article>
  );
}

interface HomeGalleryExperienceProps {
  templates: Template[];
}

export function HomeGalleryExperience({ templates }: HomeGalleryExperienceProps) {
  const [activeCategory, setActiveCategory] =
    useState<CreativeCategoryId>("for-you");
  const [activePreviewId, setActivePreviewId] = useState<string | null>(null);
  const [isMuted, setIsMuted] = useState(true);

  const visibleTemplates = useMemo(() => {
    const published = templates.filter(isPublishedTemplate);
    if (activeCategory === "for-you") return published;
    const filtered = published.filter((t) =>
      classifyCreativeCategories(t).includes(activeCategory)
    );
    return filtered.length > 0 ? filtered : published;
  }, [templates, activeCategory]);

  return (
    <div className="bg-[#FAF6EF] pb-16">
      {/* Compact Hero */}
      <section className="mx-auto max-w-7xl px-3 pt-4 pb-4 text-center sm:px-6 sm:pt-6 sm:pb-5 lg:px-8">
        <h1 className="font-editorial text-2xl font-semibold tracking-tight text-[#392C49] sm:text-4xl">
          Make memories move.
        </h1>
        <p className="mx-auto mt-1.5 max-w-xl text-sm text-[#392C49]/80 sm:mt-2 sm:text-base">
          Your photos. Your moments. Beautiful films.
        </p>

        <div className="mt-3 flex flex-wrap items-center justify-center gap-2.5 sm:mt-4">
          <Link
            href="/create"
            className="inline-flex min-h-[44px] items-center justify-center gap-2 rounded-2xl bg-[#70518F] px-6 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-[#392C49]"
          >
            <Plus className="h-4 w-4" aria-hidden="true" />
            <span>Create a Video</span>
          </Link>
          <Link
            href="/create?method=reference"
            className="inline-flex min-h-[44px] items-center justify-center gap-2 rounded-2xl border border-[#B9A5D2] bg-white px-5 py-2.5 text-sm font-semibold text-[#392C49] transition-colors hover:border-[#70518F] hover:bg-[#E8DFF3]/50"
          >
            <span>Recreate from Reference</span>
          </Link>
        </div>
      </section>

      {/* Creative Categories & Visual Gallery */}
      <section
        aria-label="Template styles"
        className="mx-auto max-w-7xl px-3 sm:px-6 lg:px-8"
      >
        <div className="no-scrollbar mb-4 flex flex-nowrap items-center justify-start gap-2 overflow-x-auto pb-1 sm:mb-5 sm:flex-wrap sm:justify-center sm:overflow-visible sm:pb-0">
          {CREATIVE_CATEGORIES.map((cat) => {
            const active = activeCategory === cat.id;
            return (
              <button
                key={cat.id}
                type="button"
                onClick={() => setActiveCategory(cat.id)}
                className={`min-h-[36px] shrink-0 rounded-full px-3.5 py-1 text-xs font-semibold transition-colors sm:text-sm ${
                  active
                    ? "bg-[#392C49] text-white"
                    : "bg-[#E8DFF3]/70 text-[#392C49] hover:bg-[#E8DFF3]"
                }`}
              >
                {cat.label}
              </button>
            );
          })}
        </div>

        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 sm:gap-4 lg:grid-cols-4 xl:grid-cols-5">
          {visibleTemplates.map((tpl) => (
            <TemplateCardItem
              key={tpl.id}
              tpl={tpl}
              isPlaying={activePreviewId === tpl.id}
              isMuted={isMuted}
              onStartPreview={() => setActivePreviewId(tpl.id)}
              onStopPreview={() =>
                setActivePreviewId((cur) => (cur === tpl.id ? null : cur))
              }
              onToggleMute={() => setIsMuted((m) => !m)}
            />
          ))}
        </div>
      </section>
    </div>
  );
}
