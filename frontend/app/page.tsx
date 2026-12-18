import { Navbar } from "@/components/Navbar";
import { HomeGalleryExperience } from "@/components/HomeGalleryExperience";
import { Footer } from "@/components/Footer";
import { fetchTemplates } from "@/lib/api";
import templatesData from "@/data/templates.json";
import type { Template } from "@/types/template";

export default async function HomePage() {
  const bundled = templatesData as unknown as Template[];
  let templates: Template[] = bundled;

  try {
    const remote = await fetchTemplates();
    if (remote.length > 0) {
      const seen = new Set(bundled.map((b) => b.id));
      templates = [...bundled, ...remote.filter((r) => !seen.has(r.id))];
    }
  } catch {
    templates = bundled;
  }

  return (
    <div className="flex min-h-screen flex-col">
      <Navbar />
      <main id="main-content" className="flex-1">
        <HomeGalleryExperience templates={templates} />
      </main>
      <Footer />
    </div>
  );
}
