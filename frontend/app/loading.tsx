export default function LoadingPage() {
  return (
    <div className="flex min-h-screen flex-col items-center justify-center bg-[#FAF6EF] px-4 text-center">
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img
        src="/apne-pal-logo.webp"
        alt="अपने Pal"
        className="h-16 w-auto object-contain"
      />
      <p className="mt-2 text-sm font-medium text-[#692D50]">
        From Memories to Movies in Minutes.
      </p>
    </div>
  );
}
