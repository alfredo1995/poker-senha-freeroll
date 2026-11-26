import type { Metadata } from "next";
import { SITE_URL } from "@/lib/site";
import "./globals.css";

const pageTitle = "Senha freeroll poker hoje | Freeroll Radar";
const pageDescription =
  "Encontre senha de freeroll de poker, horários e torneios grátis de GGPoker, ACR, WPT, PokerStars, 888poker e PartyPoker.";
const canIndex = process.env.VERCEL_ENV === "production";

export const metadata: Metadata = {
  metadataBase: new URL(SITE_URL),
  title: {
    default: pageTitle,
    template: "%s | Senha Freeroll de Poker",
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
  ],
  alternates: { canonical: "/" },
  openGraph: {
    type: "website",
    locale: "pt_BR",
    siteName: "Senha Freeroll de Poker",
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
  return (
    <html lang="pt-BR">
      <body>{children}</body>
    </html>
  );
}
