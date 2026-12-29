import { Navbar } from "@/components/Navbar";
import { Footer } from "@/components/Footer";
import { CreationWizard } from "@/features/create/CreationWizard";
import type { CreationMethod } from "@/types/template";

interface CreatePageProps {
  searchParams: Promise<{
    method?: string;
    occasion?: string;
    template?: string;
  }>;
}

export default async function CreatePage({ searchParams }: CreatePageProps) {
  const params = await searchParams;
  const rawMethod = params.method;
  const initialMethod: CreationMethod | undefined =
    rawMethod === "template" ||
    rawMethod === "describe" ||
    rawMethod === "trending" ||
    rawMethod === "reference"
      ? rawMethod
      : undefined;

  return (
    <div className="flex min-h-screen flex-col">
      <Navbar />
      <main id="main-content" className="flex-1">
        <CreationWizard
          initialMethod={initialMethod}
          initialOccasion={params.occasion}
          initialTemplateId={params.template}
        />
      </main>
      <Footer />
    </div>
  );
}
