export type Lang = "pt" | "en" | "es";

type Dict = Record<string, string>;

const pt: Dict = {
  brand: "SENHA FREEROLL POKER",
  eyebrow: "ENCONTRE SEU JOGO",
  title: "Senhas no nosso cronograma diário de freerolls de poker",
  refresh: "Atualizar agora",
  refreshing: "Buscando...",
  search: "Buscar torneio ou sala...",
  favorites: "Favoritos",
  allRooms: "Todas",
  rooms: "salas",
  today: "Hoje",
  lateRegistration: "Registro tardio",
  upcoming: "Agendado",
  all: "Todos",
  withPassword: "Com senha",
  support: "Se a agenda de freerolls é útil para você, contribua via PIX",
  donate: "Apoiar via PIX",
};

const en: Dict = {
  brand: "FREEROLL PASSWORD POKER",
  eyebrow: "FIND YOUR GAME",
  title: "Passwords in our daily freeroll poker schedule",
  refresh: "Refresh now",
  refreshing: "Loading...",
  search: "Search tournament or room...",
  favorites: "Favorites",
  allRooms: "All",
  rooms: "rooms",
  today: "Today",
  lateRegistration: "Late registration",
  upcoming: "Scheduled",
  all: "All",
  withPassword: "With password",
  support: "If the freeroll schedule is useful to you, support via PIX",
  donate: "Support via PIX",
};

const es: Dict = {
  brand: "CONTRASEÑA FREEROLL POKER",
  eyebrow: "ENCUENTRA TU JUEGO",
  title: "Contraseñas en nuestro calendario diario de freerolls de poker",
  refresh: "Actualizar ahora",
  refreshing: "Buscando...",
  search: "Buscar torneo o sala...",
  favorites: "Favoritos",
  allRooms: "Todas",
  rooms: "salas",
  today: "Hoy",
  lateRegistration: "Registro tardío",
  upcoming: "Programado",
  all: "Todos",
  withPassword: "Con contraseña",
  support: "Si el calendario de freerolls te es útil, contribuye vía PIX",
  donate: "Apoyar vía PIX",
};

const DICTS: Record<Lang, Dict> = { pt, en, es };

export function translate(lang: Lang, key: string): string {
  return DICTS[lang]?.[key] ?? DICTS.pt[key] ?? key;
}