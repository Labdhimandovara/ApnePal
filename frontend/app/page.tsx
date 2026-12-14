import { Navbar } from "@/components/Navbar";
import { HomeVoiceExperience } from "@/components/HomeVoiceExperience";
import { Footer } from "@/components/Footer";
import { fetchTemplates } from "@/lib/api";
import type { Template } from "@/types/template";

export default async function HomePage() {
  let templates: Template[] = [];

  try {
    templates = await fetchTemplates();
  } catch {
    templates = [];
  }

  return (
    <div className="flex min-h-screen flex-col">
      <Navbar />
      <main id="main-content" className="flex-1">
        <HomeVoiceExperience templates={templates} />
      </main>
      <Footer />
    </div>
  );
}
