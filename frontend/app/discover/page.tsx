import { Navbar } from "@/components/Navbar";
import { Footer } from "@/components/Footer";
import { DiscoveryBoard } from "@/features/discover/DiscoveryBoard";
import { fetchTemplates } from "@/lib/api";
import type { Template } from "@/types/template";

export default async function DiscoverPage() {
  let templates: Template[] = [];
  let loadError: string | null = null;

  try {
    templates = await fetchTemplates();
  } catch {
    loadError = "Unable to load templates from http://127.0.0.1:8000.";
  }

  return (
    <div className="flex min-h-screen flex-col">
      <Navbar />
      <main id="main-content" className="flex-1">
        {loadError ? (
          <div className="mx-auto max-w-3xl px-4 py-16 text-center">
            <p className="font-editorial text-2xl font-semibold text-[#302536]">
              Template gallery temporarily unavailable
            </p>
            <p className="mt-2 text-base text-[#5B4B63]">{loadError}</p>
          </div>
        ) : (
          <DiscoveryBoard templates={templates} />
        )}
      </main>
      <Footer />
    </div>
  );
}
