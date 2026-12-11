"use client";

import Image from "next/image";
import { isPublicTournament, selectAgenda, type DateFilter, type EntryFilter } from "@/lib/agenda";
import { ROOM_BANNERS as roomBanners, getStartDisplay } from "@/lib/agenda-display";
import { AgendaFilters } from "@/app/agenda-filters";
import { use, useEffect, useMemo, useRef, useState } from "react";
import { notFound } from "next/navigation";
import {
  getPasswordAvailabilityInfo,
  getTournamentStatus,
  isFreebuy,
} from "@/lib/tournament-status";
import type { FreerollTournament, PokerRoom } from "@/lib/types";
import { POKER_ROOMS } from "@/lib/types";
import { translate, type Lang } from "@/lib/i18n";

const LANG_LABELS: Record<Lang, string> = {
  pt: "Português",
  en: "English",
  es: "Español",
};

const roomLabels: Record<PokerRoom, string> = {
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
  PPPoker: "PPPoker",
};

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

type Props = {
  params: Promise<{ room: string }>;
};

export default function RoomPage({ params }: Props) {
  const [tournaments, setTournaments] = useState<FreerollTournament[]>([]);
  const [now, setNow] = useState(() => new Date());
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [lang, setLang] = useState<Lang>("pt");
  const [langOpen, setLangOpen] = useState(false);
  const [statusFilter, setStatusFilter] = useState<DateFilter>("all");
  const [passwordFilter, setPasswordFilter] = useState<EntryFilter | null>(null);
  const langRef = useRef<HTMLDivElement>(null);
  const t = (key: string) => translate(lang, key);

  useEffect(() => {
    const timer = window.setInterval(() => setNow(new Date()), 30_000);
    return () => window.clearInterval(timer);
  }, []);

  useEffect(() => {
    try {
      const storedLang = window.localStorage.getItem("freeroll:lang");
      if (storedLang === "pt" || storedLang === "en" || storedLang === "es") setLang(storedLang);
    } catch {
      // ignore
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

  const { room: roomParam } = use(params);
  const room = roomParam as PokerRoom;

  // POKER_ROOMS doesn't include PPPoker, but PokerRoom type does
  const ALL_ROOMS = [...POKER_ROOMS, "PPPoker"] as const;
  if (!ALL_ROOMS.includes(room)) {
    notFound();
  }

  useEffect(() => {
    async function load() {
      setLoading(true);
      setError("");
      try {
        const response = await fetch(`/api/tournaments?room=${encodeURIComponent(room)}`, {
          cache: "no-store",
        });
        const result = await response.json();
        if (!response.ok) throw new Error(result.error ?? t("loadError"));
        setTournaments(result.tournaments ?? []);
      } catch (loadError) {
        setError(loadError instanceof Error ? loadError.message : t("loadError"));
      } finally {
        setLoading(false);
      }
    }
    void load();
  }, [room, lang]);

  const roomTournaments = useMemo(
    () => tournaments.filter((tournament) => tournament.room === room && isPublicTournament(tournament, now)),
    [now, tournaments, room],
  );
  const { visible: visibleTournaments, counts } = useMemo(
    () => selectAgenda(roomTournaments, now, statusFilter, passwordFilter),
    [now, roomTournaments, statusFilter, passwordFilter],
  );

  return (
    <main className="page-shell">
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
            <h1 id="schedule-title">{roomLabels[room]} — {t("title")}</h1>
          </div>
        </div>

        <div className="filters-toolbar">
          <div className="filter-controls">
            <details className="room-picker">
              <summary className="filter">
                {t("allRooms")} <span>{roomTournaments.length}</span>
                <span className="room-picker-chevron" aria-hidden="true">v</span>
              </summary>
              <div className="room-picker-menu" aria-label="Salas de poker">
                <label className="room-option">
                  <input type="checkbox" checked={true} onChange={() => {}} disabled />
                  <span>{roomLabels[room]}</span><span className="room-option-count">{roomTournaments.length}</span>
                </label>
              </div>
            </details>

            <AgendaFilters
              date={statusFilter}
              entry={passwordFilter}
              counts={counts}
              onDate={setStatusFilter}
              onEntry={setPasswordFilter}
              t={t}
            />
          </div>
        </div>

        {error && (
          <div className="notice error-notice" role="alert">
            <strong>{t("loadError")}</strong>
            <span>{error}</span>
            <span>{t("checkEnv")}</span>
          </div>
        )}

        {loading ? (
          <div className="empty-state"><span className="loader" />{t("loadingSchedule")}</div>
        ) : visibleTournaments.length === 0 ? (
          <div className="empty-state">
            <span className="empty-icon">♠</span>
            <strong>{t("noToday")}</strong>
            <span>{t("tryRefreshOrRoom")}</span>
          </div>
        ) : (
          <div className="tournament-grid">
            {visibleTournaments.map((tournament) => {
              const start = getStartDisplay(tournament);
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
                      dateTime={tournament.startAt ?? tournament.scheduleDate ?? undefined}
                      aria-label={`${start.weekday}, ${start.date}, às ${start.time}, horário de Brasília`}
                    >
                      <span className="schedule-icon" aria-hidden="true">◷</span>
                      <span className="schedule-date-group">
                        <span className="schedule-weekday">{start.weekday}</span>
                        <span className="schedule-date">{start.date.replace(".", "")}</span>
                      </span>
                      <span className="schedule-time-group">
                        <span className="schedule-time">{start.time ?? t("unknownTime")}</span>
                        {start.time && <span className="timezone">BRT</span>}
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
    </main>
  );
}
