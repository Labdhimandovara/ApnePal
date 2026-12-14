"use client";

import Link from "next/link";
import { Navbar } from "@/components/Navbar";

export default function GlobalErrorPage({
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  return (
    <div className="flex min-h-screen flex-col bg-[#FAF6EF]">
      <Navbar />
      <main
        id="main-content"
        className="mx-auto flex max-w-xl flex-1 flex-col items-center justify-center px-4 py-20 text-center"
      >
        <p className="text-sm font-semibold text-[#692D50]">अपने Pal</p>
        <h1 className="font-editorial mt-2 text-3xl font-semibold text-[#302536]">
          Something went wrong
        </h1>
        <p className="mt-3 text-base text-[#5B4B63]">
          Your photos remain safely on your device. Please try again or return
          home.
        </p>
        <div className="mt-6 flex flex-wrap justify-center gap-3">
          <button
            type="button"
            onClick={reset}
            className="inline-flex min-h-[48px] items-center rounded-2xl bg-[#692D50] px-6 text-base font-semibold text-white"
          >
            Try Again
          </button>
          <Link
            href="/"
            className="inline-flex min-h-[48px] items-center rounded-2xl border border-[#E6DDD0] bg-white px-6 text-base font-semibold text-[#302536]"
          >
            Back to Home
          </Link>
        </div>
      </main>
    </div>
  );
}
