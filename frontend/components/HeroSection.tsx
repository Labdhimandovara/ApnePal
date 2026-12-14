import Link from "next/link";
import { ArrowRight, Cake, Camera, Film, Heart, ShieldCheck } from "lucide-react";

export function HeroSection() {
  return (
    <section className="relative overflow-hidden border-b border-[#E6DDD0] bg-[#FAF6EF] py-14 sm:py-20 lg:py-24">
      <div className="mx-auto grid max-w-6xl items-center gap-12 px-4 sm:px-6 lg:grid-cols-12 lg:gap-10 lg:px-8">
        {/* Left column: clear, warm editorial copy */}
        <div className="lg:col-span-6">
          <div className="inline-flex items-center gap-2 rounded-full border border-[#E6DDD0] bg-white px-4 py-2 text-sm font-medium text-[#302536] shadow-xs">
            <ShieldCheck className="h-4 w-4 text-[#692D50]" aria-hidden="true" />
            <span>Private by design · Photos stay on your device</span>
          </div>

          <h1 className="font-editorial mt-6 text-4xl leading-[1.15] font-semibold tracking-tight text-[#302536] sm:text-5xl lg:text-[3.4rem]">
            From Memories to Movies in Minutes.
          </h1>

          <p className="mt-6 max-w-xl text-lg leading-relaxed text-[#5B4B63] sm:text-xl">
            Turn your favourite photos and clips into beautiful videos. Just
            speak, choose and create — no editing skills needed.
          </p>

          <div className="mt-9 flex flex-col gap-4 sm:flex-row sm:items-center">
            <Link
              href="/create"
              className="inline-flex min-h-[54px] items-center justify-center gap-2.5 rounded-2xl bg-[#692D50] px-8 py-3.5 text-lg font-semibold text-white shadow-sm transition-colors hover:bg-[#53223F]"
            >
              <span>Create My Video</span>
              <ArrowRight className="h-5 w-5" aria-hidden="true" />
            </Link>

            <Link
              href="/discover"
              className="inline-flex min-h-[54px] items-center justify-center rounded-2xl border-2 border-[#692D50]/30 bg-white px-7 py-3.5 text-lg font-semibold text-[#692D50] transition-colors hover:border-[#692D50] hover:bg-[#EBC6D4]/20"
            >
              Explore Templates
            </Link>
          </div>

          <p className="mt-5 text-sm text-[#5B4B63]">
            No account required · Large, easy buttons · Made for everyone
          </p>
        </div>

        {/* Right column: tactile keepsake film-album composition */}
        <div className="lg:col-span-6" aria-hidden="true">
          <div className="relative mx-auto max-w-lg rounded-3xl border border-[#E6DDD0] bg-white p-5 shadow-md sm:p-7">
            {/* Subtle film strip header */}
            <div className="mb-5 flex items-center justify-between border-b border-[#E6DDD0] pb-3">
              <div className="flex items-center gap-2 text-sm font-medium text-[#5B4B63]">
                <Film className="h-4 w-4 text-[#692D50]" />
                <span>Personal Keepsake Preview</span>
              </div>
              <span className="rounded-full bg-[#FAF6EF] px-3 py-1 text-xs font-medium text-[#302536]">
                3 Stories
              </span>
            </div>

            {/* Three tasteful memory frames: Family, Birthday, Wedding */}
            <div className="grid grid-cols-2 gap-4">
              {/* Large left frame: Family Memories */}
              <div className="col-span-2 rounded-2xl border border-[#E6DDD0] bg-[#CBD8EE]/45 p-5 sm:col-span-1 sm:row-span-2 sm:flex sm:flex-col sm:justify-between">
                <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-white text-[#692D50] shadow-xs">
                  <Camera className="h-5 w-5" />
                </div>
                <div className="mt-8 rounded-xl bg-white/90 p-4">
                  <p className="text-xs font-semibold tracking-wider text-[#692D50] uppercase">
                    Family Memories
                  </p>
                  <p className="font-editorial mt-1 text-xl font-semibold text-[#302536]">
                    Sunday Reunion
                  </p>
                  <p className="mt-1 text-sm text-[#5B4B63]">
                    Gentle piano · 12 photos
                  </p>
                </div>
              </div>

              {/* Top right frame: Birthday */}
              <div className="rounded-2xl border border-[#E6DDD0] bg-[#EBC6D4]/50 p-4">
                <div className="flex items-center justify-between">
                  <span className="flex h-9 w-9 items-center justify-center rounded-lg bg-white text-[#692D50]">
                    <Cake className="h-4 w-4" />
                  </span>
                  <span className="rounded-full bg-white/80 px-2.5 py-0.5 text-xs font-medium text-[#302536]">
                    0:38
                  </span>
                </div>
                <p className="font-editorial mt-4 text-lg font-semibold text-[#302536]">
                  Birthday Wishes
                </p>
                <p className="text-sm text-[#5B4B63]">Warm &amp; joyful</p>
              </div>

              {/* Bottom right frame: Wedding */}
              <div className="rounded-2xl border border-[#E6DDD0] bg-[#D8C9ED]/50 p-4">
                <div className="flex items-center justify-between">
                  <span className="flex h-9 w-9 items-center justify-center rounded-lg bg-white text-[#692D50]">
                    <Heart className="h-4 w-4" />
                  </span>
                  <span className="rounded-full bg-white/80 px-2.5 py-0.5 text-xs font-medium text-[#302536]">
                    0:55
                  </span>
                </div>
                <p className="font-editorial mt-4 text-lg font-semibold text-[#302536]">
                  Wedding Story
                </p>
                <p className="text-sm text-[#5B4B63]">Timeless cinema</p>
              </div>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
