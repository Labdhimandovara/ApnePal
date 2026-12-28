"use client";

import Link from "next/link";

export function Navbar() {
  return (
    <header className="sticky top-0 z-40 border-b border-[#E6DDD0] bg-[#FAF6EF]/95 backdrop-blur-sm">
      <div className="mx-auto flex max-w-7xl items-center justify-between gap-2 px-3 py-2 sm:px-6 sm:py-2.5 lg:px-8">
        {/* Brand Logo */}
        <Link
          href="/"
          className="flex min-h-[40px] items-center gap-2 rounded-xl px-1 transition-opacity hover:opacity-85"
        >
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src="/igedits-icon.png"
            alt="igedits_ai"
            className="h-8 w-8 rounded-lg bg-black object-cover sm:h-9 sm:w-9"
          />
          <span className="text-base font-bold tracking-tight text-[#392C49] sm:text-lg">
            igedits_ai
          </span>
        </Link>

        {/* Clean English-only Navigation */}
        <nav aria-label="Primary navigation" className="flex items-center gap-2">
          <Link
            href="/discover"
            className="inline-flex min-h-[40px] items-center rounded-full bg-[#E8DFF3]/70 px-4 text-sm font-semibold text-[#392C49] transition-colors hover:bg-[#70518F] hover:text-white"
          >
            Explore
          </Link>
        </nav>
      </div>
    </header>
  );
}
