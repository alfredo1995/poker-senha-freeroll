"use client";

import Image from "next/image";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  getPasswordAvailabilityInfo,
  getTournamentStatus,
  hasPasswordOrOpenEntry,
  isFreebuy,
  isNoPasswordRequired,
  isRegionRestricted,
  isTournamentActiveOrUpcoming,
} from "@/lib/tournament-status";
import type { FreerollTournament, PokerRoom } from "@/lib/types";
import { POKER_ROOMS } from "@/lib/types";
import { translate, type Lang } from "@/lib/i18n";
import {
  parseTournamentCache,
  parseTournamentList,
  TOURNAMENTS_CACHE_KEY,
} from "@/lib/tournament-cache";

const TELEGRAM_BOT_URL = "https://t.me/SenhaFreerollPokerBot";

const LANG_LABELS: Record<Lang, string> = {
  pt: "Português",
  en: "English",
  es: "Español",
};
type GridPokerRoom = (typeof POKER_ROOMS)[number];
type GridTournament = Omit<FreerollTournament, "room"> & { room: GridPokerRoom };

type ApiResponse = {
  tournaments?: unknown;
  persistenceEnabled?: boolean;
  error?: string;
};

type StatusFilter = "late_registration" | "today" | "upcoming" | undefined;
type PasswordFilter = "all" | "available" | "none" | undefined;

// TigerGaming removed from the public grid.
const GRID_ROOMS = POKER_ROOMS.filter((room) => room !== "TigerGaming");

const DONATION_AMOUNTS = [5, 10, 20, 50, 100] as const;

function formatCacheTimestamp(value: string, lang: Lang) {
  const locale = lang === "pt" ? "pt-BR" : lang === "es" ? "es-ES" : "en-US";
  return new Intl.DateTimeFormat(locale, {
    dateStyle: "short",
    timeStyle: "short",
  }).format(new Date(value));
}

function readCachedTournamentList() {
  try {
    return parseTournamentCache(
      window.localStorage.getItem(TOURNAMENTS_CACHE_KEY),
    );
  } catch (storageError) {
    console.warn("Não foi possível ler o cache local da agenda:", storageError);
    return null;
  }
}

const roomLabels: Record<GridPokerRoom, string> = {
  GGPoker: "GGPoker",
  ACR: "ACR",
  WPT: "WPT Global",
  PokerStars: "PokerStars",
  "888poker": "888poker",
  PartyPoker: "PartyPoker",
  CoinPoker: "CoinPoker",
  RedStar: "RedStar",
  Suprema: "Suprema",
  "7K Poker": "7K Poker",
  ChampionPoker: "ChampionPoker",
  KKPoker: "KKPoker",
  PokerKing: "PokerKing",
  Ignition: "Ignition",
  YaPoker: "YaPoker",
  BetOnline: "BetOnline",
  TigerGaming: "Tiger Poker",
  JackPoker: "JackPoker",
};

const roomBanners: Partial<Record<GridPokerRoom, string>> = {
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

function getStartDisplay(value: string) {
  const start = new Date(value);
  return {
    weekday: weekdayFormatter.format(start),
    date: dateFormatter.format(start),
    time: timeFormatter.format(start),
  };
}

const brazilDayFormatter = new Intl.DateTimeFormat("en-CA", {
  timeZone: "America/Sao_Paulo",
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
});

function getBrazilDay(value: string | Date) {
  return brazilDayFormatter.format(value instanceof Date ? value : new Date(value));
}

function Password({
  tournament,
  now,
  t,
}: {
  tournament: FreerollTournament;
  now: Date;
  t: (key: string) => string;
}) {
  const [copied, setCopied] = useState(false);
  const password = tournament.password?.trim();

  if (password) {
    async function copyPassword() {
      try {
        await navigator.clipboard.writeText(password!);
        setCopied(true);
        window.setTimeout(() => setCopied(false), 1500);
      } catch (error) {
        console.error("Não foi possível copiar a senha:", error);
      }
    }

    return (
      <button className="password-value" onClick={copyPassword} title={t("copyPassword")}>
        <code>{password}</code>
        <span>{copied ? t("copied") : t("copy")}</span>
      </button>
    );
  }

  const availability = getPasswordAvailabilityInfo(tournament, now);
  return (
    <div className={`password-availability password-${tournament.passwordStatus}`}>
      <strong>{availability.primary}</strong>
      <span>{availability.detail}</span>
    </div>
  );
}

export default function Home() {
  const [tournaments, setTournaments] = useState<FreerollTournament[]>([]);
  const [selectedRooms, setSelectedRooms] = useState<PokerRoom[]>([]);
  const [statusFilter, setStatusFilter] = useState<StatusFilter>("today");
  const [passwordFilter, setPasswordFilter] = useState<PasswordFilter>("all");
  const [searchQuery, setSearchQuery] = useState("");
  const [favoritesOnly, setFavoritesOnly] = useState(false);
  const [favorites, setFavorites] = useState<string[]>([]);
  const [lang, setLang] = useState<Lang>("pt");
  const [langOpen, setLangOpen] = useState(false);
  const langRef = useRef<HTMLDivElement>(null);
const [now, setNow] = useState(() => new Date());
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState("");
  const [persistenceEnabled, setPersistenceEnabled] = useState(true);
  const [donationLoading, setDonationLoading] = useState(false);
  const [donationError, setDonationError] = useState("");
  const [donationModal, setDonationModal] = useState<{ open: boolean; step: "form" | "pix"; data?: { pixCopiaECola: string; qrcodeBase64: string; value: number } }>({ open: false, step: "form" });
  const [customAmount, setCustomAmount] = useState("");
  const [showCustom, setShowCustom] = useState(false);
  const [cacheFallbackUsed, setCacheFallbackUsed] = useState(false);
  const [cacheUpdatedAt, setCacheUpdatedAt] = useState<string | null>(null);

  const loadTournaments = useCallback(async (refresh = false) => {
    const cachedBeforeRequest = refresh ? null : readCachedTournamentList();

    if (cachedBeforeRequest) {
      setTournaments(cachedBeforeRequest.tournaments);
      setPersistenceEnabled(cachedBeforeRequest.persistenceEnabled);
      setCacheFallbackUsed(true);
      setCacheUpdatedAt(cachedBeforeRequest.updatedAt);
      setLoading(false);
      setRefreshing(true);
    } else if (refresh) {
      setRefreshing(true);
    } else {
      setLoading(true);
    }
    setError("");

    try {
      const response = await fetch(
        refresh ? "/api/tournaments?refresh=1" : "/api/tournaments",
        { cache: "no-store", signal: AbortSignal.timeout(10_000) },
      );
      const text = await response.text();
      let result: ApiResponse;
      try {
        const parsed: unknown = JSON.parse(text);
        if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
          throw new Error("Resposta JSON não é um objeto.");
        }
        result = parsed as ApiResponse;
      } catch {
        throw new Error(
          `API retornou resposta inválida (HTTP ${response.status})`,
        );
      }
      if (!response.ok) throw new Error(result.error ?? "Não foi possível carregar os torneios.");

      const currentTournaments = parseTournamentList(result.tournaments);
      if (!currentTournaments) {
        throw new Error("A API retornou uma lista de torneios inválida.");
      }

      const cached = cachedBeforeRequest ?? readCachedTournamentList();

      if (currentTournaments.length === 0 && cached) {
        setTournaments(cached.tournaments);
        setPersistenceEnabled(cached.persistenceEnabled);
        setCacheFallbackUsed(true);
        setCacheUpdatedAt(cached.updatedAt);
        return;
      }

      const persistenceEnabled = result.persistenceEnabled !== false;
      setTournaments(currentTournaments);
      setPersistenceEnabled(persistenceEnabled);
      setCacheFallbackUsed(false);

      if (currentTournaments.length === 0) {
        setCacheUpdatedAt(null);
        return;
      }

      const updatedAt = new Date().toISOString();
      setCacheUpdatedAt(updatedAt);
      try {
        window.localStorage.setItem(
          TOURNAMENTS_CACHE_KEY,
          JSON.stringify({
            tournaments: currentTournaments,
            updatedAt,
            persistenceEnabled,
          }),
        );
      } catch (storageError) {
        console.warn("Não foi possível salvar o cache local da agenda:", storageError);
      }
      return;
    } catch (loadError) {
      const cached = cachedBeforeRequest ?? readCachedTournamentList();

      if (cached) {
        setTournaments(cached.tournaments);
        setPersistenceEnabled(cached.persistenceEnabled);
        setCacheFallbackUsed(true);
        setCacheUpdatedAt(cached.updatedAt);
        setError("");
        return;
      }

      setCacheFallbackUsed(false);
      setCacheUpdatedAt(null);
      setError(
        loadError instanceof Error ? loadError.message : "Erro ao carregar torneios.",
      );
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  useEffect(() => {
    void loadTournaments();
  }, [loadTournaments]);

useEffect(() => {
    const timer = window.setInterval(() => setNow(new Date()), 30_000);
    return () => window.clearInterval(timer);
  }, []);

  useEffect(() => {
    if (window.location.hash === "#apoiar") {
      setDonationError("");
      setDonationModal({ open: true, step: "form" });
    }
  }, []);

  useEffect(() => {
    try {
      const stored = window.localStorage.getItem("freeroll:favorites");
      if (stored) setFavorites(JSON.parse(stored) as string[]);
      const storedLang = window.localStorage.getItem("freeroll:lang");
      if (storedLang === "pt" || storedLang === "en" || storedLang === "es") setLang(storedLang);
    } catch {
      // ignore corrupt storage
    }
  }, []);

  const changeLang = (next: Lang) => {
    setLang(next);
    try {
      window.localStorage.setItem("freeroll:lang", next);
    } catch {
      // ignore
    }
  };
  const t = (key: string) => translate(lang, key);

  useEffect(() => {
    try {
      window.localStorage.setItem("freeroll:favorites", JSON.stringify(favorites));
    } catch {
      // ignore quota errors
    }
  }, [favorites]);

  useEffect(() => {
    if ("serviceWorker" in navigator) {
      navigator.serviceWorker.register("/sw.js").catch(() => {});
    }
  }, []);

  useEffect(() => {
    if (!langOpen) return;
    const onClick = (event: MouseEvent) => {
      if (langRef.current && !langRef.current.contains(event.target as Node)) {
        setLangOpen(false);
      }
    };
    document.addEventListener("mousedown", onClick);
    return () => document.removeEventListener("mousedown", onClick);
  }, [langOpen]);

  const toggleFavorite = (id: string) => {
    setFavorites((current) =>
      current.includes(id) ? current.filter((item) => item !== id) : [...current, id],
    );
  };

  const handleDonation = async () => {
    const email = prompt("Digite seu email:");
    if (!email) return;

    const name = prompt("Digite seu nome completo:");
    if (!name) return;

    const amountStr = prompt(`Valor da doação (${DONATION_AMOUNTS.join(", ")}):`, "10");
    if (!amountStr) return;

    const amount = Number(amountStr);
    if (!DONATION_AMOUNTS.includes(amount as (typeof DONATION_AMOUNTS)[number])) {
      alert("Valor inválido. Use: 5, 10, 20, 50 ou 100");
      return;
    }

    setDonationLoading(true);
    try {
      const response = await fetch("/api/donations", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ amount, email, name }),
      });

      const data = await response.json();

      if (!response.ok) {
        throw new Error(data.error ?? t("donationErrorCreate"));
      }

      navigator.clipboard.writeText(data.pixCopiaECola);
      alert(`${t("pixCopiedDetail")} ${data.value.toFixed(2)}`);
    } catch (error) {
      setDonationLoading(false);
      alert(error instanceof Error ? error.message : t("donationErrorProcess"));
    } finally {
      setDonationLoading(false);
    }
  };

  const openDonation = () => {
    setDonationError("");
    setShowCustom(false);
    setCustomAmount("");
    setDonationModal({ open: true, step: "form" });
  };
  const closeDonation = () => {
    setDonationError("");
    setShowCustom(false);
    setCustomAmount("");
    setDonationModal({ open: false, step: "form" });
  };

  const handleDonationSubmit = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    setDonationError("");
    const formData = new FormData(e.currentTarget);
    const email = formData.get("email") as string;
    const name = formData.get("name") as string;
    const rawAmount = formData.get("amount");
    let amount: number;
    if (rawAmount === "custom") {
      amount = Number(String(formData.get("customAmount") ?? "").replace(",", "."));
      if (!Number.isFinite(amount) || amount <= 0 || amount > 10000) {
        setDonationError(t("invalidAmount"));
        return;
      }
    } else {
      amount = Number(rawAmount);
    }
    const cpfDigits = String(formData.get("cpf") ?? "").replace(/\D/g, "");

    if (!email || !name || !amount) return;

    if (cpfDigits.length !== 11) {
      setDonationError(t("cpfRequired"));
      return;
    }

    setDonationLoading(true);
      try {
        const response = await fetch("/api/donations", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ amount, email, name, cpf: cpfDigits }),
        });

        const data = await response.json();

        if (!response.ok) {
          throw new Error(data.error ?? t("donationErrorCreate"));
        }

      setDonationModal({ open: true, step: "pix", data: { pixCopiaECola: data.pixCopiaECola, qrcodeBase64: data.qrcodeBase64, value: data.value } });
    } catch (error) {
      setDonationError(error instanceof Error ? error.message : "Erro ao processar doação");
    } finally {
      setDonationLoading(false);
    }
  };

  const copyPix = (pix: string) => {
    navigator.clipboard.writeText(pix);
    alert(t("pixCopied"));
  };

  const roomTournaments = useMemo(
    () =>
      tournaments.filter((tournament): tournament is GridTournament => {
        if (!GRID_ROOMS.some((room) => room === tournament.room)) return false;
        if (isRegionRestricted(tournament)) return false;
        if (!isTournamentActiveOrUpcoming(tournament.startAt, now)) return false;
        return selectedRooms.length === 0 || selectedRooms.includes(tournament.room);
      }),
    [now, selectedRooms, tournaments],
  );
  const roomCounts = useMemo(
    () => Object.fromEntries(GRID_ROOMS.map((room) => [room, tournaments.filter((tournament) => tournament.room === room && !isRegionRestricted(tournament) && isTournamentActiveOrUpcoming(tournament.startAt, now)).length])) as Record<GridPokerRoom, number>,
    [now, tournaments],
  );
  const sortedRooms = useMemo(
    () => [...GRID_ROOMS].sort((a, b) => roomCounts[b] - roomCounts[a]),
    [roomCounts],
  );

  const lateRegCount = useMemo(
    () =>
      roomTournaments.filter(
        (tournament) =>
          getTournamentStatus(tournament.startAt, now).status === "late_registration",
      ).length,
    [now, roomTournaments],
  );

  const today = getBrazilDay(now);
  const todayCount = roomTournaments.filter((tournament) => {
    const status = getTournamentStatus(tournament.startAt, now).status;
    return status !== "late_registration" && getBrazilDay(tournament.startAt) === today;
  }).length;
  const upcomingCount = roomTournaments.filter(
    (tournament) => getBrazilDay(tournament.startAt) > today,
  ).length;
  const withPasswordCount = roomTournaments.filter(hasPasswordOrOpenEntry).length;
  const noPasswordCount = roomTournaments.filter(
    (t) => !Boolean(t.password?.trim()) && isNoPasswordRequired(t),
  ).length;

  const visibleTournaments = useMemo(() => {
    const query = searchQuery.trim().toLowerCase();
    return roomTournaments.filter((tournament) => {
      if (favoritesOnly && !favorites.includes(tournament.id)) return false;
      if (query) {
        const haystack = `${tournament.name} ${tournament.room}`.toLowerCase();
        if (!haystack.includes(query)) return false;
      }
      const { status } = getTournamentStatus(tournament.startAt, now);
      if (statusFilter === "late_registration" && status !== "late_registration") {
        return false;
      }
      if (statusFilter === "today") {
        if (status === "late_registration" || getBrazilDay(tournament.startAt) !== today) {
          return false;
        }
      } else if (statusFilter === "upcoming") {
        if (getBrazilDay(tournament.startAt) <= today) {
          return false;
        }
      }
      if (passwordFilter === "available") {
        return hasPasswordOrOpenEntry(tournament);
      }
      if (passwordFilter === "none") {
        return !Boolean(tournament.password?.trim()) && isNoPasswordRequired(tournament);
      }
      return true;
    });
  }, [now, roomTournaments, statusFilter, passwordFilter, today, searchQuery, favoritesOnly, favorites]);

  return (
<main className="page-shell">
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{
          __html: JSON.stringify({
            "@context": "https://schema.org",
            "@type": "ItemList",
            itemListElement: visibleTournaments.slice(0, 20).map((t, i) => ({
              "@type": "ListItem",
              position: i + 1,
              item: {
                "@type": "SportsEvent",
                name: t.name,
                startDate: t.startAt,
                eventStatus: "https://schema.org/EventScheduled",
                eventAttendanceMode: "https://schema.org/OnlineEventAttendanceMode",
                location: { "@type": "VirtualLocation", url: t.sourceUrl },
                organizer: { "@type": "Organization", name: t.room },
                offers: { "@type": "Offer", price: 0, priceCurrency: "USD" },
              },
            })),
          }),
        }}
      />
<header className="topbar" style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: "1rem" }}>
        <a className="brand" href="/" aria-label={`${t("brand")} - início`}>
          <img className="brand-mark" src="/icons/icon-192.png" alt="" aria-hidden="true" width="30" height="30" />
          <span>{t("brand")}</span>
        </a>
        <div ref={langRef} style={{ position: "relative", marginLeft: "auto" }}>
          <button
            type="button"
            onClick={() => setLangOpen((prev) => !prev)}
            aria-haspopup="listbox"
            aria-expanded={langOpen}
            style={{
              display: "inline-flex",
              alignItems: "center",
              gap: "0.45rem",
              padding: "0.45rem 0.7rem",
              background: "rgba(255,255,255,0.06)",
              border: "1px solid rgba(255,255,255,0.15)",
              borderRadius: "999px",
              color: "#e5e7eb",
              cursor: "pointer",
              fontSize: "0.85rem",
              fontWeight: 500,
            }}
          >
            <span aria-hidden="true">🌐</span>
            <span>{LANG_LABELS[lang]}</span>
            <span aria-hidden="true" style={{ fontSize: "0.7rem", opacity: 0.8 }}>▾</span>
          </button>
          {langOpen && (
            <div
              role="listbox"
              aria-label="Idioma"
              style={{
                position: "absolute",
                right: 0,
                marginTop: "0.4rem",
                background: "#111827",
                border: "1px solid #374151",
                borderRadius: "12px",
                padding: "0.25rem",
                minWidth: "170px",
                zIndex: 1100,
                boxShadow: "0 12px 32px rgba(0,0,0,0.45)",
              }}
            >
              {(["pt", "en", "es"] as Lang[]).map((code) => {
                const active = lang === code;
                return (
                  <button
                    key={code}
                    type="button"
                    role="option"
                    aria-selected={active}
                    onClick={() => {
                      changeLang(code);
                      setLangOpen(false);
                    }}
                    style={{
                      display: "block",
                      width: "100%",
                      textAlign: "left",
                      padding: "0.5rem 0.75rem",
                      borderRadius: "8px",
                      border: "none",
                      background: active ? "rgba(34,197,94,0.16)" : "transparent",
                      color: active ? "#4ade80" : "#e5e7eb",
                      cursor: "pointer",
                      fontWeight: active ? 600 : 400,
                      fontSize: "0.9rem",
                    }}
                  >
                    {LANG_LABELS[code]}
                  </button>
                );
              })}
            </div>
          )}
        </div>
      </header>

      <section className="schedule" aria-labelledby="schedule-title">
        <div className="section-heading">
          <div>
            <p className="eyebrow">{t("eyebrow")}</p>
            <h1 id="schedule-title">{t("title")}</h1>
          </div>
          <button
            className="refresh-button"
            onClick={() => void loadTournaments(true)}
            disabled={loading || refreshing}
          >
<span className={refreshing ? "refresh-icon spinning" : "refresh-icon"}>↻</span>
            {refreshing ? t("refreshing") : t("refresh")}
          </button>
        </div>

<div className="filters-toolbar">
          <div className="filter-controls">
            <input
              type="search"
              className="filter search-input"
              placeholder={t("search")}
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              aria-label={t("search")}
            />
            <button
              className={favoritesOnly ? "filter active" : "filter"}
              onClick={() => setFavoritesOnly((prev) => !prev)}
              aria-pressed={favoritesOnly}
            >
              ★ {t("favorites")} <span>{favorites.length}</span>
            </button>
            <details className="room-picker">
              <summary className={selectedRooms.length === 0 ? "filter active" : "filter"}>
{selectedRooms.length === 0 ? t("allRooms") : `${selectedRooms.length} ${t("rooms")}`}
                <span>{tournaments.length}</span>
                <span className="room-picker-chevron" aria-hidden="true">v</span>
              </summary>
              <div className="room-picker-menu" aria-label="Salas de poker">
                <label className="room-option">
                  <input
                    type="checkbox"
                    checked={selectedRooms.length === 0}
                    onChange={() => setSelectedRooms([])}
                  />
                  <span>{t("allRooms")}</span><span className="room-option-count">{tournaments.length}</span>
                </label>
                {sortedRooms.map((room) => (
                  <label className="room-option" key={room}>
                    <input
                      type="checkbox"
                      checked={selectedRooms.includes(room)}
                      onChange={() => setSelectedRooms((current) => {
                        if (current.length === 0) return [room];
                        const next = current.includes(room)
                          ? current.filter((selected) => selected !== room)
                          : [...current, room];
                        return next;
                      })}
                    />
                    <span>{roomLabels[room]}</span><span className="room-option-count">{roomCounts[room]}</span>
                  </label>
                ))}
              </div>
            </details>

<div className="status-filters" role="group" aria-label="Filtrar por status">
              <button
                className={statusFilter === "today" ? "status-filter active" : "status-filter"}
                onClick={() => setStatusFilter((prev) => (prev === "today" ? undefined : "today"))}
              >
                {t("today")} <span>{todayCount}</span>
              </button>
              <button
                className={
                  statusFilter === "late_registration"
                    ? "status-filter status-filter-late active"
                    : "status-filter status-filter-late"
                }
                onClick={() => setStatusFilter((prev) => (prev === "late_registration" ? undefined : "late_registration"))}
              >
                <span className="live-dot" aria-hidden="true" />
                {t("lateRegistration")} <span>{lateRegCount}</span>
              </button>
              <button
                className={statusFilter === "upcoming" ? "status-filter active" : "status-filter"}
                onClick={() => setStatusFilter((prev) => (prev === "upcoming" ? undefined : "upcoming"))}
              >
                {t("upcoming")} <span>{upcomingCount}</span>
              </button>
            </div>

            <div className="status-filters password-filters" role="group" aria-label="Filtrar por senha">
              <button
                className={passwordFilter === "available" ? "status-filter active" : "status-filter"}
                onClick={() => setPasswordFilter((prev) => (prev === "available" ? "all" : "available"))}
              >
                {t("withPassword")} <span>{withPasswordCount}</span>
              </button>
            </div>
          </div>
        </div>

        {error && (
          <div className="notice error-notice" role="alert">
            <strong>{t("loadError")}</strong>
            <span>{error}</span>
            <span>{t("checkEnv")}</span>
          </div>
        )}
        {cacheFallbackUsed && cacheUpdatedAt && (
          <div className="notice warning-notice" role="status">
            <span>{t("localCacheNotice")}</span>
            <time dateTime={cacheUpdatedAt}>
              {formatCacheTimestamp(cacheUpdatedAt, lang)}
            </time>
          </div>
        )}
        {!persistenceEnabled && !cacheFallbackUsed && (
          <div className="notice warning-notice" role="status">
            {t("fallbackNotice")}
          </div>
        )}

        {loading ? (
          <div className="empty-state"><span className="loader" />{t("loadingSchedule")}</div>
        ) : visibleTournaments.length === 0 ? (
          <div className="empty-state">
            <span className="empty-icon">♠</span>
            <strong>
              {statusFilter === "late_registration"
                ? t("noLateReg")
                : statusFilter === "today"
                ? t("noToday")
                : t("noUpcoming")}
            </strong>
            <span>
              {statusFilter === "late_registration"
                ? t("checkTodayOrUpcoming")
                : t("tryRefreshOrRoom")}
            </span>
          </div>
        ) : (
          <div className="tournament-grid">
            {visibleTournaments.map((tournament) => {
              const start = getStartDisplay(tournament.startAt);
              const roomClass = tournament.room.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
              const statusInfo = getTournamentStatus(tournament.startAt, now);

              return (
                <article
                  className={`tournament-card tournament-${roomClass} tournament-status-${statusInfo.status}`}
                  key={tournament.id}
                >
                  <div className={`card-banner${roomBanners[tournament.room] ? "" : " card-banner-fallback"}`}>
                    {roomBanners[tournament.room] ? (
                      <Image
                        className="card-banner-image"
                        src={roomBanners[tournament.room] as string}
                        alt={roomLabels[tournament.room]}
                        width={900}
                        height={340}
                        priority={false}
                      />
                    ) : (
                      <span className="card-banner-room-name">{roomLabels[tournament.room]}</span>
                    )}
                  </div>

                  <div className="card-body">
                    <button
                      type="button"
                      className="card-favorite"
                      onClick={() => toggleFavorite(tournament.id)}
                      aria-pressed={favorites.includes(tournament.id)}
                      aria-label={favorites.includes(tournament.id) ? "Remover dos favoritos" : "Adicionar aos favoritos"}
                      style={{ float: "right", background: "transparent", border: "none", cursor: "pointer", fontSize: "1.1rem", lineHeight: 1, padding: 0, color: favorites.includes(tournament.id) ? "#f5a623" : "#999" }}
                    >
                      {favorites.includes(tournament.id) ? "★" : "☆"}
                    </button>
                    {statusInfo.status !== "upcoming" && (
                      <div className="card-status-row">
                        <span className={`status-badge status-${statusInfo.status}`}>
                          <span className="live-dot" aria-hidden="true" />
                          {statusInfo.label}
                        </span>
                        {statusInfo.detail && (
                          <span className="status-detail">{statusInfo.detail}</span>
                        )}
                      </div>
                    )}

                    <h3>{tournament.name}</h3>

                    <div className="prize-panel">
                      <span className="prize-label">{isFreebuy(tournament) ? `Freebuy · ${t("prizeLabel")}` : t("prizeLabel")}</span>
                      <strong>
                        {tournament.guaranteedUsd !== null
                          ? `US$ ${tournament.guaranteedUsd.toLocaleString("pt-BR")}`
                          : t("prizeUnavailable")}
                      </strong>
                    </div>

                    <time
                      className="tournament-time"
                      dateTime={tournament.startAt}
                      aria-label={`${start.weekday}, ${start.date}, às ${start.time}, horário de Brasília`}
                    >
                      <span className="schedule-icon" aria-hidden="true">◷</span>
                      <span className="schedule-date-group">
                        <span className="schedule-weekday">{start.weekday}</span>
                        <span className="schedule-date">{start.date.replace(".", "")}</span>
                      </span>
                      <span className="schedule-time-group">
                        <span className="schedule-time">{start.time}</span>
                        <span className="timezone">BRT</span>
                      </span>
                    </time>

                      <div className="password-row">
                        <div className="password-content">
                          <span className="password-label">{t("passwordLabel")}</span>
                          <Password tournament={tournament} now={now} t={t} />
                        </div>
                      </div>
                  </div>
                </article>
              );
            })}
          </div>
        )}
      </section>

      <section className="support-section" aria-labelledby="support-title">
        <div className="support-copy">
          <p className="eyebrow">{t("supportProject")}</p>
          <h2 id="support-title">{t("helpRadar")}</h2>
          <p>{t("supportDescription")}</p>
        </div>
        <div className="support-actions">
          <button
            className="support-action support-action-primary"
            onClick={openDonation}
            disabled={donationLoading}
          >
            <span>{donationLoading ? t("generatingPix") : t("donate")}</span>
            <span aria-hidden="true">💙</span>
          </button>
          <a
            className="support-action"
            href={TELEGRAM_BOT_URL}
            target="_blank"
            rel="noopener noreferrer"
          >
            <span>{t("openTelegramBot")}</span>
            <span aria-hidden="true">↗</span>
          </a>
        </div>
      </section>

      <footer className="page-footer">
        {t("footerDisclaimer")}
        <span className="developer-credit">
          {t("developedBy")} <strong>Alfredo Gomes Pereira de Oliveira</strong> — 📧 alfredogpdo@gmail.com
          <a
            href="https://wa.me/5531975038835"
            target="_blank"
            rel="noopener noreferrer"
          >
            {t("whatsapp")} +55 (31) 97503-8835
          </a>
        </span>
      </footer>

      {donationModal.open && donationModal.step === "form" && (
        <div style={{
          position: 'fixed', top: 0, left: 0, right: 0, bottom: 0,
          background: 'rgba(0,0,0,0.6)', display: 'flex', alignItems: 'center', justifyContent: 'center',
          zIndex: 1000, padding: '1rem'
        }} onClick={closeDonation}>
          <div style={{
            background: '#fff', borderRadius: '12px', padding: '1.5rem', width: '100%', maxWidth: '400px',
            boxShadow: '0 20px 40px rgba(0,0,0,0.2)'
          }} onClick={(e) => e.stopPropagation()}>
            <h3 style={{margin: '0 0 1rem', fontSize: '1.25rem', color: '#111827'}}>{t("donate")}</h3>
            <form onSubmit={handleDonationSubmit}>
              <div style={{marginBottom: '1rem'}}>
                <label style={{display: 'block', marginBottom: '0.35rem', fontWeight: 600, color: '#1F2937'}}>{t("emailLabel")}</label>
                <input name="email" type="email" required placeholder="seu@email.com" style={{width: '100%', padding: '0.7rem 0.75rem', border: '1px solid #d1d5db', borderRadius: '8px', boxSizing: 'border-box', color: '#111827', background: '#fff', fontSize: '0.95rem'}} />
              </div>
              <div style={{marginBottom: '1rem'}}>
                <label style={{display: 'block', marginBottom: '0.35rem', fontWeight: 600, color: '#1F2937'}}>{t("nameLabel")}</label>
                <input name="name" type="text" required placeholder="Seu nome" style={{width: '100%', padding: '0.7rem 0.75rem', border: '1px solid #d1d5db', borderRadius: '8px', boxSizing: 'border-box', color: '#111827', background: '#fff', fontSize: '0.95rem'}} />
              </div>
              <div style={{marginBottom: '1rem'}}>
                <label style={{display: 'block', marginBottom: '0.35rem', fontWeight: 600, color: '#1F2937'}}>{t("cpfLabel")}</label>
                <input name="cpf" type="text" required placeholder="000.000.000-00" maxLength={14} style={{width: '100%', padding: '0.7rem 0.75rem', border: '1px solid #d1d5db', borderRadius: '8px', boxSizing: 'border-box', color: '#111827', background: '#fff', fontSize: '0.95rem'}} />
              </div>
              {donationError && (
                <p style={{color: '#b91c1c', fontSize: '0.875rem', margin: '0 0 1rem'}} role="alert">{donationError}</p>
              )}
              <div style={{marginBottom: '1rem'}}>
                <label style={{display: 'block', marginBottom: '0.35rem', fontWeight: 600, color: '#1F2937'}}>{t("amountLabel")}</label>
                <select name="amount" required defaultValue="10" onChange={(e) => setShowCustom(e.target.value === "custom")} style={{width: '100%', padding: '0.7rem 0.75rem', border: '1px solid #d1d5db', borderRadius: '8px', boxSizing: 'border-box', color: '#111827', background: '#fff', fontSize: '0.95rem'}}>
                  {DONATION_AMOUNTS.map((amt) => (
                    <option key={amt} value={amt}>{t("currencyPrefix")} {amt.toFixed(2)}</option>
                  ))}
                  <option value="custom">{t("customAmount")}</option>
                </select>
                {showCustom && (
                  <input
                    name="customAmount"
                    type="number"
                    inputMode="decimal"
                    min={1}
                    max={10000}
                    step="0.01"
                    required
                    placeholder="Ex.: 25.00"
                    value={customAmount}
                    onChange={(e) => setCustomAmount(e.target.value)}
                    style={{width: '100%', marginTop: '0.5rem', padding: '0.7rem 0.75rem', border: '1px solid #d1d5db', borderRadius: '8px', boxSizing: 'border-box', color: '#111827', background: '#fff', fontSize: '0.95rem'}}
                  />
                )}
              </div>
              <div style={{display: 'flex', gap: '0.5rem', marginTop: '0.5rem'}}>
                <button type="submit" disabled={donationLoading} style={{flex: 1, padding: '0.75rem', background: '#0066cc', color: '#fff', border: 'none', borderRadius: '8px', cursor: donationLoading ? 'not-allowed' : 'pointer', opacity: donationLoading ? 0.7 : 1, fontWeight: 600}}>
                  {donationLoading ? t("generatingPix") : t("generatePix")}
                </button>
                <button type="button" onClick={closeDonation} style={{flex: 1, padding: '0.75rem', background: '#f0f0f0', color: '#333', border: 'none', borderRadius: '8px', cursor: 'pointer', fontWeight: 600}}>
                  {t("cancel")}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {donationModal.open && donationModal.step === "pix" && donationModal.data && (
        <div style={{
          position: 'fixed', top: 0, left: 0, right: 0, bottom: 0,
          background: 'rgba(0,0,0,0.6)', display: 'flex', alignItems: 'center', justifyContent: 'center',
          zIndex: 1000, padding: '1rem'
        }} onClick={closeDonation}>
          <div style={{
            background: '#fff', borderRadius: '12px', padding: '1.5rem', width: '100%', maxWidth: '400px',
            boxShadow: '0 20px 40px rgba(0,0,0,0.2)'
          }} onClick={(e) => e.stopPropagation()}>
            <h3 style={{margin: '0 0 1rem', fontSize: '1.25rem'}}>{t("pixGenerated")}</h3>
            <p style={{marginBottom: '1rem'}}>{t("valueLabel")} <strong>{t("currencyPrefix")} {donationModal.data.value.toFixed(2)}</strong></p>
            <div style={{textAlign: 'center', marginBottom: '1rem'}}>
              <img src={`data:image/png;base64,${donationModal.data.qrcodeBase64}`} alt="QR Code PIX" style={{maxWidth: '200px', width: '100%', borderRadius: '8px'}} />
            </div>
            <div style={{marginBottom: '1rem'}}>
              <textarea readOnly value={donationModal.data.pixCopiaECola} rows={4} style={{width: '100%', padding: '0.75rem', border: '1px solid #ddd', borderRadius: '8px', boxSizing: 'border-box', fontFamily: 'monospace', fontSize: '0.75rem', resize: 'none'}} />
              <button onClick={() => copyPix(donationModal.data!.pixCopiaECola)} style={{width: '100%', marginTop: '0.5rem', padding: '0.75rem', background: '#0066cc', color: '#fff', border: 'none', borderRadius: '8px', cursor: 'pointer'}}>{t("copyPix")}</button>
            </div>
            <p style={{fontSize: '0.875rem', color: '#666', marginBottom: '1rem', textAlign: 'center'}}>{t("pixInstruction")}</p>
            <button onClick={closeDonation} style={{width: '100%', padding: '0.75rem', background: '#f0f0f0', color: '#333', border: 'none', borderRadius: '8px', cursor: 'pointer'}}>{t("close")}</button>
          </div>
        </div>
      )}

    </main>
  );
}
