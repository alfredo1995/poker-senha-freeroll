import type { Metadata } from "next";
import "./globals.css";

const siteUrl = process.env.NEXT_PUBLIC_SITE_URL;
const pageTitle = "Senha freeroll poker hoje | Freeroll Radar";
const pageDescription =
  "Encontre senha de freeroll de poker, horários e torneios grátis de GGPoker, ACR, WPT, PokerStars, 888poker e PartyPoker. Alertas no Telegram.";
const canIndex = process.env.VERCEL_ENV === "production";

export const metadata: Metadata = {
  metadataBase: siteUrl ? new URL(siteUrl) : undefined,
  title: {
    default: pageTitle,
    template: "%s | Freeroll Radar",
  },
  description: pageDescription,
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
  alternates: siteUrl ? { canonical: "/" } : undefined,
  openGraph: {
    type: "website",
    locale: "pt_BR",
    siteName: "Freeroll Radar",
    title: pageTitle,
    description: pageDescription,
    ...(siteUrl ? { url: siteUrl } : {}),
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
