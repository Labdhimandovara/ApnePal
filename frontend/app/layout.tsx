import type { Metadata } from "next";
import { LanguageProvider } from "@/context/LanguageContext";
import { ProjectSessionProvider } from "@/context/ProjectSessionContext";
import "./globals.css";

export const metadata: Metadata = {
  title: "अपने Pal — From Memories to Movies in Minutes",
  description:
    "अपने Pal is a warm, privacy-first personal video director that turns your favourite photos and clips into meaningful keepsakes—no editing skills needed.",
  openGraph: {
    title: "अपने Pal — From Memories to Movies in Minutes",
    description:
      "Turn your favourite photos and clips into emotional, cinematic videos in minutes—privately on your device.",
    type: "website",
  },
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en">
      <head>
        <link rel="preconnect" href="https://fonts.googleapis.com" />
        <link
          rel="preconnect"
          href="https://fonts.gstatic.com"
          crossOrigin="anonymous"
        />
        <link
          rel="stylesheet"
          href="https://fonts.googleapis.com/css2?family=DM+Sans:wght@400;500;600;700&family=Noto+Serif+Devanagari:wght@500;600;700&family=Playfair+Display:wght@500;600;700&display=swap"
        />
      </head>
      <body className="min-h-screen bg-[#FAF6EF] text-[#302536] antialiased">
        <a
          href="#main-content"
          className="sr-only focus:not-sr-only focus:fixed focus:top-4 focus:left-4 focus:z-50 focus:rounded-xl focus:bg-[#692D50] focus:px-5 focus:py-3 focus:text-white focus:shadow-lg"
        >
          Skip to main content
        </a>
        <LanguageProvider>
          <ProjectSessionProvider>{children}</ProjectSessionProvider>
        </LanguageProvider>
      </body>
    </html>
  );
}
