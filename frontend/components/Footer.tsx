import Link from "next/link";
import { ShieldCheck } from "lucide-react";

export function Footer() {
  return (
    <footer className="border-t border-[#E6DDD0] bg-white">
      <div className="mx-auto max-w-6xl px-4 py-10 sm:px-6 lg:px-8">
        <div className="flex flex-col justify-between gap-8 md:flex-row md:items-center">
          <div>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src="/apne-pal-logo.webp"
              alt="अपने Pal"
              className="h-12 w-auto object-contain"
            />
            <p className="mt-1 text-sm font-medium text-[#692D50]">
              From Memories to Movies in Minutes.
            </p>
            <div className="mt-3 inline-flex items-center gap-2 rounded-full border border-[#E6DDD0] bg-[#FAF6EF] px-3.5 py-1.5 text-xs font-medium text-[#302536]">
              <ShieldCheck className="h-4 w-4 text-[#692D50]" aria-hidden="true" />
              <span>Photos &amp; videos stay on your device</span>
            </div>
          </div>

          <nav aria-label="Footer navigation" className="flex flex-wrap gap-6 text-base">
            <Link
              href="/"
              className="inline-flex min-h-[44px] items-center text-[#5B4B63] underline-offset-4 hover:text-[#692D50] hover:underline"
            >
              Home
            </Link>
            <Link
              href="/discover"
              className="inline-flex min-h-[44px] items-center text-[#5B4B63] underline-offset-4 hover:text-[#692D50] hover:underline"
            >
              Explore
            </Link>
            <Link
              href="/create"
              className="inline-flex min-h-[44px] items-center text-[#5B4B63] underline-offset-4 hover:text-[#692D50] hover:underline"
            >
              Create Video
            </Link>
          </nav>
        </div>

        <div className="mt-8 border-t border-[#E6DDD0] pt-5 text-xs text-[#5B4B63]">
          © {new Date().getFullYear()} अपने Pal · From Memories to Movies in Minutes.
        </div>
      </div>
    </footer>
  );
}
