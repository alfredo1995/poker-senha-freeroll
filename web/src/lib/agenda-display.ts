import type { FreerollTournament, PokerRoom } from "./types";

export const ROOM_BANNERS: Partial<Record<PokerRoom, string>> = {
  GGPoker: "/rooms/banners/ggpoker.png",
  ACR: "/rooms/banners/acr.webp",
  WPT: "/rooms/banners/wpt.webp",
  PokerStars: "/rooms/banners/pokerstars.webp",
  "888poker": "/rooms/banners/888poker.webp",
  PartyPoker: "/rooms/banners/partypoker.webp",
  CoinPoker: "/rooms/banners/coinpoker.webp",
  KKPoker: "/rooms/banners/kkpoker.jpg",
  PokerKing: "/rooms/banners/pokerking.png",
  BetOnline: "/rooms/banners/betonline.jpg",
  ChampionPoker: "/rooms/banners/championpoker.png",
  RedStar: "/rooms/banners/redstar.png",
  Suprema: "/rooms/banners/suprema.png",
  JackPoker: "/rooms/banners/jackpoker.webp",
  Ignition: "/rooms/banners/ignition.webp",
  YaPoker: "/rooms/banners/yapoker.webp",
};

const weekdayFormatter = new Intl.DateTimeFormat("pt-BR", {
  timeZone: "America/Sao_Paulo",
  weekday: "long",
});
const dateFormatter = new Intl.DateTimeFormat("pt-BR", {
  timeZone: "America/Sao_Paulo",
  day: "2-digit",
  month: "short",
});
const timeFormatter = new Intl.DateTimeFormat("pt-BR", {
  timeZone: "America/Sao_Paulo",
  hour: "2-digit",
  minute: "2-digit",
  hourCycle: "h23",
});

export function getStartDisplay({ startAt, scheduleDate }: Pick<FreerollTournament, "startAt" | "scheduleDate">) {
  if (startAt) {
    const start = new Date(startAt);
    if (Number.isFinite(start.getTime())) {
      return {
        weekday: weekdayFormatter.format(start),
        date: dateFormatter.format(start),
        time: timeFormatter.format(start),
      };
    }
  }
  if (scheduleDate) {
    return {
      weekday: "",
      date: scheduleDate,
      time: null,
    };
  }
  return { weekday: "", date: "", time: null };
}

