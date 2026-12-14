import { Navbar } from "@/components/Navbar";
import { Footer } from "@/components/Footer";
import { TemplateStudio } from "@/features/studio/TemplateStudio";

export default function StudioPage() {
  const isDevelopment = process.env.NODE_ENV !== "production";

  return (
    <div className="flex min-h-screen flex-col">
      <Navbar />
      <main id="main-content" className="flex-1">
        {isDevelopment ? (
          <TemplateStudio />
        ) : (
          <div className="mx-auto max-w-2xl px-4 py-20 text-center">
            <h1 className="font-editorial text-3xl font-semibold text-[#302536]">
              Template Studio Unavailable
            </h1>
            <p className="mt-3 text-base text-[#5B4B63]">
              The developer Template Studio is only enabled in local
              development environments.
            </p>
          </div>
        )}
      </main>
      <Footer />
    </div>
  );
}
