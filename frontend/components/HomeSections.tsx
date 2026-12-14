import Link from "next/link";
import {
  ArrowRight,
  Award,
  Baby,
  Cake,
  Camera,
  CheckCircle2,
  Clock,
  Film,
  Flame,
  Heart,
  LayoutTemplate,
  Lock,
  MessageSquareHeart,
  Mic,
  ShieldCheck,
  Smile,
  Sparkles,
  Sun,
  TrendingUp,
  Users,
  Wand2,
} from "lucide-react";
import type { Category } from "@/types/template";

const CATEGORY_ICONS: Record<string, React.ComponentType<{ className?: string }>> = {
  cake: Cake,
  heart: Heart,
  sparkles: Sparkles,
  camera: Camera,
  users: Users,
  film: Film,
  baby: Baby,
  award: Award,
  sun: Sun,
  smile: Smile,
  flame: Flame,
  wand: Wand2,
};

export function CreationOptionsSection() {
  const options = [
    {
      title: "Tell Us What You Want",
      subtitle: "Voice or text",
      description:
        "Describe your occasion in everyday words, just like talking to a friendly videographer.",
      href: "/create?method=describe",
      cta: "Try Guided Description",
      badge: "Planned AI · Preview Flow",
      accentBg: "bg-[#EBC6D4]/35",
      icon: Mic,
    },
    {
      title: "Choose a Template",
      subtitle: "Ready-made styles",
      description:
        "Pick a warm, thoughtfully paced story style for birthdays, weddings, or family albums.",
      href: "/create?method=template",
      cta: "Browse Templates",
      badge: "Available Now",
      accentBg: "bg-[#CBD8EE]/45",
      icon: LayoutTemplate,
    },
    {
      title: "Explore Trending Styles",
      subtitle: "Modern short reels",
      description:
        "Discover crisp, music-ready vertical stories inspired by popular celebration formats.",
      href: "/create?method=trending",
      cta: "View Trending Styles",
      badge: "Available Now",
      accentBg: "bg-[#D8C9ED]/45",
      icon: TrendingUp,
    },
  ];

  return (
    <section className="py-16 sm:py-20" aria-labelledby="creation-options-heading">
      <div className="mx-auto max-w-6xl px-4 sm:px-6 lg:px-8">
        <div className="max-w-2xl">
          <h2
            id="creation-options-heading"
            className="font-editorial text-3xl font-semibold text-[#302536] sm:text-4xl"
          >
            Three easy ways to start
          </h2>
          <p className="mt-3 text-lg text-[#5B4B63]">
            Pick whichever feels most comfortable today. No timelines or
            confusing menus.
          </p>
        </div>

        <div className="mt-10 grid gap-6 md:grid-cols-3">
          {options.map((option) => {
            const Icon = option.icon;
            return (
              <article
                key={option.title}
                className="flex flex-col justify-between rounded-3xl border border-[#E6DDD0] bg-white p-7 shadow-xs transition-shadow hover:shadow-md"
              >
                <div>
                  <div className="flex items-center justify-between gap-2">
                    <span
                      className={`flex h-12 w-12 items-center justify-center rounded-2xl ${option.accentBg} text-[#692D50]`}
                    >
                      <Icon className="h-6 w-6" aria-hidden="true" />
                    </span>
                    <span className="rounded-full border border-[#E6DDD0] bg-[#FAF6EF] px-3 py-1 text-xs font-semibold text-[#302536]">
                      {option.badge}
                    </span>
                  </div>

                  <p className="mt-5 text-sm font-semibold tracking-wide text-[#692D50] uppercase">
                    {option.subtitle}
                  </p>
                  <h3 className="font-editorial mt-1 text-2xl font-semibold text-[#302536]">
                    {option.title}
                  </h3>
                  <p className="mt-3 text-base leading-relaxed text-[#5B4B63]">
                    {option.description}
                  </p>
                </div>

                <Link
                  href={option.href}
                  className="mt-7 inline-flex min-h-[48px] items-center justify-between rounded-xl border border-[#692D50]/25 bg-[#FAF6EF] px-5 py-3 text-base font-semibold text-[#692D50] transition-colors hover:bg-[#692D50] hover:text-white"
                >
                  <span>{option.cta}</span>
                  <ArrowRight className="h-5 w-5" aria-hidden="true" />
                </Link>
              </article>
            );
          })}
        </div>
      </div>
    </section>
  );
}

export function OccasionCategoriesSection({
  categories,
  error,
}: {
  categories: Category[];
  error?: string | null;
}) {
  return (
    <section
      id="occasions"
      className="border-y border-[#E6DDD0] bg-white py-16 sm:py-20"
      aria-labelledby="occasions-heading"
    >
      <div className="mx-auto max-w-6xl px-4 sm:px-6 lg:px-8">
        <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
          <div className="max-w-2xl">
            <h2
              id="occasions-heading"
              className="font-editorial text-3xl font-semibold text-[#302536] sm:text-4xl"
            >
              Made for every milestone
            </h2>
            <p className="mt-3 text-lg text-[#5B4B63]">
              Choose an occasion to see matching story styles and photo tips.
            </p>
          </div>
          <Link
            href="/create?method=template"
            className="inline-flex min-h-[48px] items-center gap-2 rounded-xl px-4 text-base font-semibold text-[#692D50] underline underline-offset-4 hover:opacity-80"
          >
            <span>See all occasions</span>
            <ArrowRight className="h-4 w-4" aria-hidden="true" />
          </Link>
        </div>

        {error ? (
          <div
            role="alert"
            className="mt-8 rounded-2xl border border-[#E6DDD0] bg-[#FAF6EF] p-6 text-base text-[#302536]"
          >
            <p className="font-semibold">Unable to load occasion categories right now.</p>
            <p className="mt-1 text-[#5B4B63]">
              Make sure the local backend server is running at{" "}
              <code className="rounded bg-white px-2 py-0.5 text-sm">
                http://localhost:8000
              </code>
              , then refresh this page. You can still{" "}
              <Link href="/create" className="font-semibold text-[#692D50] underline">
                open the creation flow
              </Link>
              .
            </p>
          </div>
        ) : (
          <div className="mt-10 grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
            {categories.map((category) => {
              const Icon = CATEGORY_ICONS[category.icon] ?? Sparkles;
              return (
                <Link
                  key={category.id}
                  href={`/create?method=template&occasion=${encodeURIComponent(category.id)}`}
                  className="group flex flex-col justify-between rounded-3xl border border-[#E6DDD0] bg-[#FAF6EF] p-6 transition-all hover:border-[#692D50]/40 hover:bg-white hover:shadow-md"
                >
                  <div>
                    <div className="flex items-center justify-between">
                      <span
                        className="flex h-12 w-12 items-center justify-center rounded-2xl text-[#302536]"
                        style={{ backgroundColor: category.accent_color }}
                      >
                        <Icon className="h-6 w-6" aria-hidden="true" />
                      </span>
                      <span className="text-sm font-medium text-[#5B4B63] group-hover:text-[#692D50]">
                        Select →
                      </span>
                    </div>

                    <h3 className="font-editorial mt-5 text-2xl font-semibold text-[#302536]">
                      {category.name}
                    </h3>
                    <p className="mt-1 text-sm font-semibold text-[#692D50]">
                      {category.tagline}
                    </p>
                    <p className="mt-2.5 text-base leading-relaxed text-[#5B4B63]">
                      {category.description}
                    </p>
                  </div>

                  {category.sample_occasions.length > 0 && (
                    <div className="mt-5 flex flex-wrap gap-2">
                      {category.sample_occasions.slice(0, 2).map((tag) => (
                        <span
                          key={tag}
                          className="rounded-full border border-[#E6DDD0] bg-white px-3 py-1 text-xs font-medium text-[#5B4B63]"
                        >
                          {tag}
                        </span>
                      ))}
                    </div>
                  )}
                </Link>
              );
            })}
          </div>
        )}
      </div>
    </section>
  );
}

export function HowItWorksSection() {
  const steps = [
    {
      number: "1",
      title: "Speak or choose a template",
      description:
        "Pick an occasion and a warm story style—or in upcoming phases, simply describe what you want.",
      status: "Template selection live",
    },
    {
      number: "2",
      title: "Add your photos and clips",
      description:
        "Select photos straight from your computer or phone. Reorder or remove them anytime.",
      status: "Local photo picker live",
    },
    {
      number: "3",
      title: "Personalize your video",
      description:
        "Preview your video right away and use simple Quick Edit controls for music, speed, and messages.",
      status: "Live preview & Quick Edit",
    },
    {
      number: "4",
      title: "Download and share",
      description:
        "Export a real MP4 video right on your device to share with family or keep forever.",
      status: "Local MP4 export live",
    },
  ];

  return (
    <section
      id="how-it-works"
      className="py-16 sm:py-20"
      aria-labelledby="how-it-works-heading"
    >
      <div className="mx-auto max-w-6xl px-4 sm:px-6 lg:px-8">
        <div className="max-w-2xl">
          <h2
            id="how-it-works-heading"
            className="font-editorial text-3xl font-semibold text-[#302536] sm:text-4xl"
          >
            How it works, step by step
          </h2>
          <p className="mt-3 text-lg text-[#5B4B63]">
            One clear step at a time, designed so anyone in the family can
            follow along with confidence.
          </p>
        </div>

        <div className="mt-10 grid gap-6 sm:grid-cols-2 lg:grid-cols-4">
          {steps.map((step) => (
            <div
              key={step.number}
              className="flex flex-col justify-between rounded-3xl border border-[#E6DDD0] bg-white p-6"
            >
              <div>
                <div className="flex h-11 w-11 items-center justify-center rounded-full bg-[#692D50] font-editorial text-xl font-semibold text-white">
                  {step.number}
                </div>
                <h3 className="font-editorial mt-5 text-xl font-semibold text-[#302536]">
                  {step.title}
                </h3>
                <p className="mt-2.5 text-base leading-relaxed text-[#5B4B63]">
                  {step.description}
                </p>
              </div>
              <p className="mt-5 border-t border-[#E6DDD0] pt-3 text-xs font-semibold text-[#692D50]">
                {step.status}
              </p>
            </div>
          ))}
        </div>
      </div>
    </section>
  );
}

export function KeyFeaturesSection() {
  const features = [
    {
      title: "Made for everyone",
      description:
        "Large readable text, 48px+ touch buttons, and everyday English—no confusing editing jargon.",
      implemented: true,
      icon: Users,
    },
    {
      title: "Private on-device media",
      description:
        "Your personal photos stay in browser memory and are never uploaded to servers in Phase 1.",
      implemented: true,
      icon: Lock,
    },
    {
      title: "Flexible photo templates",
      description:
        "Have 5 photos instead of 15? Our adaptive engine adjusts timing, layouts, and collages automatically.",
      implemented: true,
      icon: LayoutTemplate,
    },
    {
      title: "Voice & text editing",
      description:
        "Ask for simple changes like “make the opening faster” or “add Happy Birthday Mom” in plain words.",
      implemented: false,
      detail: "Planned in Phase 3",
      icon: MessageSquareHeart,
    },
    {
      title: "Guided photography",
      description:
        "Step-by-step pose and framing tips tailored to each occasion—always optional and easy to skip.",
      implemented: true,
      icon: Camera,
    },
    {
      title: "Curated & local MP4 export",
      description:
        "Preview your movie in real time and save an MP4 video directly on your device without server uploads.",
      implemented: true,
      icon: Sparkles,
    },
  ];

  return (
    <section
      className="border-t border-[#E6DDD0] bg-white py-16 sm:py-20"
      aria-labelledby="features-heading"
    >
      <div className="mx-auto max-w-6xl px-4 sm:px-6 lg:px-8">
        <div className="max-w-2xl">
          <h2
            id="features-heading"
            className="font-editorial text-3xl font-semibold text-[#302536] sm:text-4xl"
          >
            Thoughtful features, honest progress
          </h2>
          <p className="mt-3 text-lg text-[#5B4B63]">
            We clearly mark what works today in Phase 1 and what we are building
            next.
          </p>
        </div>

        <div className="mt-10 grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
          {features.map((feature) => {
            const Icon = feature.icon;
            return (
              <div
                key={feature.title}
                className="rounded-3xl border border-[#E6DDD0] bg-[#FAF6EF] p-6"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="flex h-11 w-11 items-center justify-center rounded-2xl bg-white text-[#692D50] shadow-xs">
                    <Icon className="h-5 w-5" aria-hidden="true" />
                  </span>
                  {feature.implemented ? (
                    <span className="inline-flex items-center gap-1.5 rounded-full bg-[#CBD8EE]/60 px-3 py-1 text-xs font-semibold text-[#302536]">
                      <CheckCircle2 className="h-3.5 w-3.5 text-[#692D50]" aria-hidden="true" />
                      Active Now
                    </span>
                  ) : (
                    <span className="inline-flex items-center gap-1.5 rounded-full border border-[#E6DDD0] bg-white px-3 py-1 text-xs font-semibold text-[#5B4B63]">
                      <Clock className="h-3.5 w-3.5" aria-hidden="true" />
                      {feature.detail}
                    </span>
                  )}
                </div>

                <h3 className="font-editorial mt-5 text-xl font-semibold text-[#302536]">
                  {feature.title}
                </h3>
                <p className="mt-2 text-base leading-relaxed text-[#5B4B63]">
                  {feature.description}
                </p>
              </div>
            );
          })}
        </div>
      </div>
    </section>
  );
}

export function PrivacySection() {
  return (
    <section className="py-16 sm:py-20" aria-labelledby="privacy-heading">
      <div className="mx-auto max-w-4xl px-4 sm:px-6 lg:px-8">
        <div className="rounded-3xl border border-[#E6DDD0] bg-white p-8 shadow-sm sm:p-12">
          <div className="flex flex-col gap-6 sm:flex-row sm:items-start">
            <div className="flex h-14 w-14 shrink-0 items-center justify-center rounded-2xl bg-[#EBC6D4]/50 text-[#692D50]">
              <ShieldCheck className="h-7 w-7" aria-hidden="true" />
            </div>

            <div>
              <h2
                id="privacy-heading"
                className="font-editorial text-3xl font-semibold text-[#302536]"
              >
                Your family memories stay yours
              </h2>
              <p className="mt-3 text-lg leading-relaxed text-[#5B4B63]">
                In this initial Phase 1 release, every photo you select remains
                right inside your browser memory on your own device.
              </p>

              <ul className="mt-5 space-y-2.5 text-base text-[#302536]">
                <li className="flex items-start gap-2.5">
                  <CheckCircle2
                    className="mt-1 h-5 w-5 shrink-0 text-[#692D50]"
                    aria-hidden="true"
                  />
                  <span>No personal photos are uploaded to our backend servers.</span>
                </li>
                <li className="flex items-start gap-2.5">
                  <CheckCircle2
                    className="mt-1 h-5 w-5 shrink-0 text-[#692D50]"
                    aria-hidden="true"
                  />
                  <span>No login or account creation required to try the flow.</span>
                </li>
                <li className="flex items-start gap-2.5">
                  <CheckCircle2
                    className="mt-1 h-5 w-5 shrink-0 text-[#692D50]"
                    aria-hidden="true"
                  />
                  <span>
                    One-click <strong>Clear Session</strong> removes all selected
                    photos and frees memory immediately.
                  </span>
                </li>
              </ul>

              <div className="mt-8">
                <Link
                  href="/create"
                  className="inline-flex min-h-[52px] items-center gap-2 rounded-2xl bg-[#692D50] px-7 py-3 text-lg font-semibold text-white transition-colors hover:bg-[#53223F]"
                >
                  <span>Start Privately Now</span>
                  <ArrowRight className="h-5 w-5" aria-hidden="true" />
                </Link>
              </div>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
