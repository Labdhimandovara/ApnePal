import Link from "next/link";
import { Navbar } from "@/components/Navbar";
import { Footer } from "@/components/Footer";

export default function NotFoundPage() {
  return (
    <div className="flex min-h-screen flex-col bg-[#FAF6EF]">
      <Navbar />
      <main
        id="main-content"
        className="mx-auto flex max-w-xl flex-1 flex-col items-center justify-center px-4 py-20 text-center"
      >
        <p className="text-sm font-semibold text-[#692D50]">अपने Pal</p>
        <h1 className="font-editorial mt-2 text-3xl font-semibold text-[#302536] sm:text-4xl">
          We couldn&apos;t find that page
        </h1>
        <p className="mt-3 text-base text-[#5B4B63]">
          Your memories stay private on your device. Let&apos;s head back home
          to create a video.
        </p>
        <Link
          href="/"
          className="mt-6 inline-flex min-h-[48px] items-center rounded-2xl bg-[#692D50] px-6 text-base font-semibold text-white hover:bg-[#53223F]"
        >
          Back to Home
        </Link>
      </main>
      <Footer />
    </div>
  );
}
