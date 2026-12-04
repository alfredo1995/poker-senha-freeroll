import { MetadataRoute } from "next";

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "SENHA FREEROLL POKER",
    short_name: "Senha Freeroll",
    description: "Senhas e horários de freerolls de poker em tempo real. GGPoker, ACR, WPT, PokerStars, 888poker, PartyPoker e mais.",
    start_url: "/",
    scope: "/",
    display: "standalone",
    orientation: "portrait",
    background_color: "#0b0f14",
    theme_color: "#0b0f14",
    lang: "pt-BR",
    icons: [
      {
        src: "/icon-192x192.png",
        sizes: "192x192",
        type: "image/png",
        purpose: "any",
      },
      {
        src: "/icon-512x512.png",
        sizes: "512x512",
        type: "image/png",
        purpose: "any",
      },
      {
        src: "/icon-maskable-512x512.png",
        sizes: "512x512",
        type: "image/png",
        purpose: "maskable",
      },
    ],
    categories: ["sports", "games"],
    screenshots: [
      {
        src: "/screenshot-narrow.png",
        sizes: "390x844",
        type: "image/png",
        form_factor: "narrow",
      },
    ],
    shortcuts: [
      {
        name: "Hoje",
        short_name: "Hoje",
        description: "Ver freerolls de hoje",
        url: "/?filter=today",
        icons: [{ src: "/icons/icon-192.png", sizes: "192x192" }],
      },
      {
        name: "Próximos",
        short_name: "Próximos",
        description: "Ver freerolls agendados",
        url: "/?filter=upcoming",
        icons: [{ src: "/icons/icon-192.png", sizes: "192x192" }],
      },
      {
        name: "Com Senha",
        short_name: "Com Senha",
        description: "Ver freerolls com senha disponível",
        url: "/?filter=password",
        icons: [{ src: "/icons/icon-192.png", sizes: "192x192" }],
      },
    ],
    related_applications: [],
    prefer_related_applications: false,
  };
}