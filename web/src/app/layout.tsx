import type { Metadata, Viewport } from "next";
import { SITE_URL } from "@/lib/site";
import "./globals.css";

export const viewport: Viewport = {
  themeColor: "#0b0f14",
  width: "device-width",
  initialScale: 1,
};

const pageTitle = "SENHA FREEROLL POKER";
const pageDescription =
  "Encontre senhas e horários de freerolls de GGPoker, ACR, WPT, PokerStars, 888poker, PartyPoker, ChampionPoker, KKPoker, PokerKing, Ignition, YaPoker, BetOnline e Tiger Poker.";
const canIndex = process.env.VERCEL_ENV === "production";

export const metadata: Metadata = {
  metadataBase: new URL(SITE_URL),
  manifest: "/manifest.webmanifest",
  icons: { icon: "/favicon.svg", shortcut: "/favicon.svg", apple: "/favicon.svg" },
  title: {
    default: pageTitle,
    template: "%s | SENHA FREEROLL POKER",
  },
  description: pageDescription,
  verification: {
    google: "Ydek8cdGbWUKBS03DiOfvS1qKZNMOXevSCsKV5ofZ8A",
  },
  keywords: [
    "senha freeroll poker",
    "senha de freeroll hoje",
    "poker senha freeroll",
    "senhas de poker grátis",
    "torneios freeroll",
    "senha freeroll GGPoker",
    "senha freeroll ACR",
    "senha freeroll PokerStars",
    "senha freeroll KKPoker",
    "senha freeroll PokerKing",
    "senha freeroll ChampionPoker",
    "senha freeroll Ignition",
    "senha freeroll YaPoker",
    "senha freeroll BetOnline",
    "senha freeroll Tiger Poker",
  ],
  alternates: { canonical: "/" },
  openGraph: {
    type: "website",
    locale: "pt_BR",
    siteName: "SENHA FREEROLL POKER",
    title: pageTitle,
    description: pageDescription,
    url: SITE_URL,
  },
  twitter: {
    card: "summary",
    title: pageTitle,
    description: pageDescription,
  },
  robots: {
    index: canIndex,
    follow: true,
    googleBot: {
      index: canIndex,
      follow: true,
      "max-image-preview": "large",
      "max-snippet": -1,
      "max-video-preview": -1,
    },
  },
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  const siteJsonLd = {
    "@context": "https://schema.org",
    "@type": "WebSite",
    name: "SENHA FREEROLL POKER",
    url: SITE_URL,
    description: pageDescription,
    potentialAction: {
      "@type": "SearchAction",
      target: `${SITE_URL}/?q={search_term_string}`,
      "query-input": "required name=search_term_string",
    },
  };

  return (
    <html lang="pt-BR">
      <body>
        <script
          type="application/ld+json"
          dangerouslySetInnerHTML={{ __html: JSON.stringify(siteJsonLd) }}
        />
        {children}
      </body>
    </html>
  );
}
