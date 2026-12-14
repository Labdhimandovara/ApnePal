import { Navbar } from "@/components/Navbar";
import { Footer } from "@/components/Footer";
import { DiscoveryBoard } from "@/features/discover/DiscoveryBoard";
import { fetchTemplates } from "@/lib/api";
import fallbackTemplates from "@/data/templates.json";
import type { Template } from "@/types/template";

export const dynamic = "force-dynamic";

export default async function DiscoverPage() {
  let templates: Template[] = [];

  try {
    templates = await fetchTemplates();
  } catch {
    templates = fallbackTemplates as Template[];
  }

  if (templates.length === 0) {
    templates = fallbackTemplates as Template[];
  }

  return (
    <div className="flex min-h-screen flex-col">
      <Navbar />
      <main id="main-content" className="flex-1">
        <DiscoveryBoard templates={templates} />
      </main>
      <Footer />
    </div>
  );
}
