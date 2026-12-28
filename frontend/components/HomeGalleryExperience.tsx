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
      className="group relative aspect-[9/16] w-full overflow-hidden rounded-lg bg-[#1B1420] sm:rounded-xl"
    >
      <div
        onClick={() => (isPlaying ? onStopPreview() : onStartPreview())}
        className="h-full w-full cursor-pointer"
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
            className="h-full w-full object-cover transition-transform duration-500 group-hover:scale-[1.03]"
          />
        )}
      </div>

      {/* Top-right compact preview / mute controls (Instagram Reels style) */}
      <div className="absolute top-1.5 right-1.5 flex items-center gap-1 sm:top-2 sm:right-2">
        {isPlaying && (
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              onToggleMute();
            }}
            aria-label={isMuted ? `Unmute ${tpl.name}` : `Mute ${tpl.name}`}
            className="inline-flex h-6 w-6 items-center justify-center rounded-full bg-black/50 text-white backdrop-blur-xs hover:bg-black/75 sm:h-7 sm:w-7"
          >
            {isMuted ? (
              <VolumeX className="h-3 w-3" />
            ) : (
              <Volume2 className="h-3 w-3" />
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
          className="inline-flex h-6 w-6 items-center justify-center rounded-full bg-black/50 text-white backdrop-blur-xs hover:bg-black/75 sm:h-7 sm:w-7"
        >
          {isPlaying ? (
            <Square className="h-2.5 w-2.5 fill-current" />
          ) : (
            <Play className="ml-0.5 h-2.5 w-2.5 fill-current" />
          )}
        </button>
      </div>

      {/* Bottom Instagram-style overlay: minimal title + Use Style */}
      <div className="pointer-events-none absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/80 via-black/30 to-transparent px-1.5 pt-7 pb-1.5 sm:px-2.5 sm:pb-2.5">
        <div className="flex items-end justify-between gap-1">
          <div className="min-w-0">
            <h2 className="truncate text-[11px] leading-tight font-semibold text-white sm:text-xs">
              {tpl.name}
            </h2>
            <p className="text-[10px] text-white/75 sm:text-[11px]">
              {tpl.suggested_duration_sec}s
            </p>
          </div>

          <Link
            href={`/create?method=template&occasion=custom&template=${encodeURIComponent(tpl.id)}`}
            aria-label={`Use Style ${tpl.name}`}
            className="pointer-events-auto inline-flex h-6 shrink-0 items-center gap-0.5 rounded-full bg-white/95 px-2 text-[10px] font-semibold text-[#392C49] shadow-xs transition-colors hover:bg-[#70518F] hover:text-white sm:h-7 sm:px-2.5 sm:text-xs"
          >
            <span className="sm:hidden">Use</span>
            <span className="hidden sm:inline">Use Style</span>
            <ArrowRight className="h-2.5 w-2.5 sm:h-3 sm:w-3" aria-hidden="true" />
          </Link>
        </div>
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
    // Keep trending / top recommended templates at the very top (first 3 visible on mobile)
    const prioritized = [...published].sort(
      (a, b) => Number(Boolean(b.is_trending)) - Number(Boolean(a.is_trending))
    );
    if (activeCategory === "for-you") return prioritized;
    const filtered = prioritized.filter((t) =>
      classifyCreativeCategories(t).includes(activeCategory)
    );
    return filtered.length > 0 ? filtered : prioritized;
  }, [templates, activeCategory]);

  return (
    <div className="bg-[#FAF6EF] pb-12">
      {/* Compact Instagram-style top bar so 3 trending reels sit right at the top on mobile */}
      <section className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-2 px-2.5 pt-2.5 pb-2 sm:px-6 sm:pt-4 sm:pb-3 lg:px-8">
        <h1 className="font-editorial text-lg font-semibold tracking-tight text-[#392C49] sm:text-2xl">
          Make memories move.
        </h1>

        <div className="flex items-center gap-1.5 sm:gap-2">
          <Link
            href="/create"
            className="inline-flex h-9 items-center justify-center gap-1.5 rounded-full bg-[#70518F] px-3.5 text-xs font-semibold text-white transition-colors hover:bg-[#392C49] sm:h-10 sm:px-5 sm:text-sm"
          >
            <Plus className="h-3.5 w-3.5 sm:h-4 sm:w-4" aria-hidden="true" />
            <span>Create a Video</span>
          </Link>
          <Link
            href="/create?method=reference"
            className="inline-flex h-9 items-center justify-center rounded-full border border-[#B9A5D2] bg-white px-3 text-xs font-semibold text-[#392C49] transition-colors hover:border-[#70518F] hover:bg-[#E8DFF3]/50 sm:h-10 sm:px-4 sm:text-sm"
          >
            <span className="sm:hidden">Reference</span>
            <span className="hidden sm:inline">From Reference</span>
          </Link>
        </div>
      </section>

      {/* Swipeable Category Bar + 3-Column Instagram Profile / Reels Grid */}
      <section
        aria-label="Template styles"
        className="mx-auto max-w-7xl px-1.5 sm:px-6 lg:px-8"
      >
        <div className="no-scrollbar mb-2.5 flex flex-nowrap items-center justify-start gap-1.5 overflow-x-auto px-1 pb-1 sm:mb-4 sm:gap-2 sm:px-0">
          {CREATIVE_CATEGORIES.map((cat) => {
            const active = activeCategory === cat.id;
            return (
              <button
                key={cat.id}
                type="button"
                onClick={() => setActiveCategory(cat.id)}
                className={`h-8 shrink-0 rounded-full px-3 text-xs font-semibold transition-colors sm:h-9 sm:px-3.5 sm:text-sm ${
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

        <div className="grid grid-cols-3 gap-1 sm:gap-2.5 md:grid-cols-4 lg:grid-cols-5 xl:grid-cols-6">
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
