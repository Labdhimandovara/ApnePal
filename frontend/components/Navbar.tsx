"use client";

import { useState } from "react";
import Link from "next/link";
import { Globe, Menu, X } from "lucide-react";
import { useLanguage } from "@/context/LanguageContext";
import { useProjectSession } from "@/context/ProjectSessionContext";
import { LOCALE_OPTIONS, type SupportedLocale } from "@/lib/i18n";

export function Navbar() {
  const [mobileOpen, setMobileOpen] = useState(false);
  const { locale, setLocale, t } = useLanguage();
  const session = useProjectSession();

  const handleLocaleChange = (code: string) => {
    if (code === "en" || code === "hi") {
      setLocale(code as SupportedLocale);
    }
  };

  return (
    <header className="sticky top-0 z-40 border-b border-[#E6DDD0] bg-[#FAF6EF]/95 backdrop-blur-sm">
      <div className="mx-auto flex max-w-6xl items-center justify-between gap-2 px-3 py-2 sm:gap-4 sm:px-6 sm:py-3 lg:px-8">
        {/* Brand Logo */}
        <Link
          href="/"
          className="flex min-h-[44px] items-center gap-2 rounded-xl px-1 transition-opacity hover:opacity-85"
        >
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src="/igedits-icon.png"
            alt="igedits_ai"
            className="h-9 w-9 rounded-xl bg-black object-cover sm:h-10 sm:w-10"
          />
          <span className="text-lg font-bold tracking-tight text-[#392C49] sm:text-xl">
            igedits_ai
          </span>
        </Link>

        {/* Minimal Desktop Navigation: Explore, My Creation, Language */}
        <nav
          aria-label="Primary navigation"
          className="hidden items-center gap-2 md:flex"
        >
          <Link
            href="/discover"
            className="inline-flex min-h-[48px] items-center rounded-xl px-4 text-base font-medium text-[#392C49] transition-colors hover:bg-[#E8DFF3]/60"
          >
            {t.navExplore}
          </Link>
          <Link
            href="/create"
            className="inline-flex min-h-[48px] items-center rounded-xl bg-[#70518F] px-5 py-2.5 text-base font-semibold text-white shadow-sm transition-colors hover:bg-[#392C49]"
          >
            {session?.hasActiveProject ? t.navCurrentProject : "My Creation"}
          </Link>

          <div className="ml-2 flex items-center">
            <label htmlFor="language-select" className="sr-only">
              Select language
            </label>
            <div className="relative flex items-center">
              <Globe
                className="pointer-events-none absolute left-3 h-4 w-4 text-[#70518F]"
                aria-hidden="true"
              />
              <select
                id="language-select"
                value={locale}
                onChange={(e) => handleLocaleChange(e.target.value)}
                aria-label="Language selector"
                className="min-h-[48px] cursor-pointer rounded-xl border border-[#B9A5D2]/60 bg-white py-2 pr-3 pl-9 text-sm font-medium text-[#392C49] transition-colors hover:border-[#70518F]"
              >
                {LOCALE_OPTIONS.map((option) => (
                  <option key={option.code} value={option.code}>
                    {option.nativeLabel}
                  </option>
                ))}
              </select>
            </div>
          </div>
        </nav>

        {/* Mobile menu button */}
        <button
          type="button"
          onClick={() => setMobileOpen((prev) => !prev)}
          aria-expanded={mobileOpen}
          aria-controls="mobile-navigation"
          className="inline-flex min-h-[48px] items-center gap-2 rounded-xl border border-[#E6DDD0] bg-white px-4 text-base font-medium text-[#302536] md:hidden"
        >
          {mobileOpen ? (
            <>
              <X className="h-5 w-5" aria-hidden="true" />
              <span>Close</span>
            </>
          ) : (
            <>
              <Menu className="h-5 w-5" aria-hidden="true" />
              <span>Menu</span>
            </>
          )}
        </button>
      </div>

      {/* Mobile navigation drawer */}
      {mobileOpen && (
        <nav
          id="mobile-navigation"
          aria-label="Mobile navigation"
          className="border-t border-[#E6DDD0] bg-[#FAF6EF] px-4 py-4 md:hidden"
        >
          <div className="flex flex-col gap-2">
            <Link
              href="/"
              onClick={() => setMobileOpen(false)}
              className="inline-flex min-h-[48px] items-center rounded-xl px-4 text-base font-medium text-[#302536] hover:bg-[#EBC6D4]/30"
            >
              {t.navHome}
            </Link>
            <Link
              href="/discover"
              onClick={() => setMobileOpen(false)}
              className="inline-flex min-h-[48px] items-center rounded-xl px-4 text-base font-medium text-[#302536] hover:bg-[#EBC6D4]/30"
            >
              {t.navExplore}
            </Link>
            <Link
              href="/create"
              onClick={() => setMobileOpen(false)}
              className="inline-flex min-h-[48px] items-center rounded-xl bg-[#70518F] px-4 text-base font-semibold text-white hover:bg-[#392C49]"
            >
              {session?.hasActiveProject ? t.navCurrentProject : "My Creation"}
            </Link>
            <div className="mt-2 flex items-center gap-2">
              <Globe className="h-4 w-4 text-[#5B4B63]" aria-hidden="true" />
              <select
                value={locale}
                onChange={(e) => handleLocaleChange(e.target.value)}
                aria-label="Mobile language selector"
                className="min-h-[44px] flex-1 rounded-xl border border-[#E6DDD0] bg-white px-3 text-sm font-medium text-[#302536]"
              >
                {LOCALE_OPTIONS.map((option) => (
                  <option key={option.code} value={option.code}>
                    {option.nativeLabel}
                  </option>
                ))}
              </select>
            </div>
          </div>
        </nav>
      )}
    </header>
  );
}
