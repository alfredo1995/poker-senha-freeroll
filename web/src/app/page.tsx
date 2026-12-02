"use client";

import Image from "next/image";
import { useCallback, useEffect, useMemo, useState } from "react";
import {
  getPasswordAvailabilityInfo,
  getTournamentStatus,
  hasPasswordBeforeStart,
  isTournamentActiveOrUpcoming,
} from "@/lib/tournament-status";
import type { FreerollTournament, PokerRoom } from "@/lib/types";
import { POKER_ROOMS } from "@/lib/types";

const TELEGRAM_BOT_URL = "https://t.me/SenhaFreerollPokerBot";
type GridPokerRoom = (typeof POKER_ROOMS)[number];
type GridTournament = Omit<FreerollTournament, "room"> & { room: GridPokerRoom };

type ApiResponse = {
  tournaments?: FreerollTournament[];
  persistenceEnabled?: boolean;
  error?: string;
};

type StatusFilter = "late_registration" | "today" | "upcoming";
type PasswordFilter = "all" | "available" | "pending" | "none";

// TigerGaming removed from the public grid.
const GRID_ROOMS = POKER_ROOMS.filter((room) => room !== "TigerGaming");

const DONATION_AMOUNTS = [5, 10, 20, 50, 100] as const;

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
};

const roomBanners: Partial<Record<GridPokerRoom, string>> = {
  GGPoker: "/rooms/banners/ggpoker.webp",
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
}: {
  tournament: FreerollTournament;
  now: Date;
}) {
  const [copied, setCopied] = useState(false);

  if (tournament.passwordStatus === "available" && tournament.password) {
    async function copyPassword() {
      try {
        await navigator.clipboard.writeText(tournament.password!);
        setCopied(true);
        window.setTimeout(() => setCopied(false), 1500);
      } catch (error) {
        console.error("Não foi possível copiar a senha:", error);
      }
    }

    return (
      <button className="password-value" onClick={copyPassword} title="Copiar senha">
        <code>{tournament.password}</code>
        <span>{copied ? "Copiada" : "Copiar"}</span>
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
const [now, setNow] = useState(() => new Date());
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState("");
  const [persistenceEnabled, setPersistenceEnabled] = useState(true);
  const [donationLoading, setDonationLoading] = useState(false);
  const [donationError, setDonationError] = useState("");
  const [donationModal, setDonationModal] = useState<{ open: boolean; step: "form" | "pix"; data?: { pixCopiaECola: string; qrcodeBase64: string; value: number } }>({ open: false, step: "form" });

  const loadTournaments = useCallback(async (refresh = false) => {
    if (refresh) setRefreshing(true);
    else setLoading(true);
    setError("");

    try {
      const response = await fetch(
        refresh ? "/api/tournaments?refresh=1" : "/api/tournaments",
        { cache: "no-store" },
      );
      const result = (await response.json()) as ApiResponse;
      if (!response.ok) throw new Error(result.error ?? "Não foi possível carregar os torneios.");
      setTournaments(result.tournaments ?? []);
      setPersistenceEnabled(result.persistenceEnabled !== false);
    } catch (loadError) {
      setError(loadError instanceof Error ? loadError.message : "Erro ao carregar torneios.");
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
        throw new Error(data.error ?? "Erro ao criar cobrança PIX");
      }

      navigator.clipboard.writeText(data.pixCopiaECola);
      alert(`PIX copiado para a área de transferência!\n\nUse o código "PIX Copia e Cola" no seu app do banco.\n\nValor: R$ ${data.value.toFixed(2)}`);
    } catch (error) {
      setDonationLoading(false);
      alert(error instanceof Error ? error.message : "Erro ao processar doação");
    } finally {
      setDonationLoading(false);
    }
  };

  const openDonation = () => {
    setDonationError("");
    setDonationModal({ open: true, step: "form" });
  };
  const closeDonation = () => {
    setDonationError("");
    setDonationModal({ open: false, step: "form" });
  };

  const handleDonationSubmit = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    setDonationError("");
    const formData = new FormData(e.currentTarget);
    const email = formData.get("email") as string;
    const name = formData.get("name") as string;
    const amount = Number(formData.get("amount"));
    const cpfDigits = String(formData.get("cpf") ?? "").replace(/\D/g, "");

    if (!email || !name || !amount) return;

    if (cpfDigits.length !== 11) {
      setDonationError("CPF é obrigatório e deve ter 11 dígitos.");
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
        throw new Error(data.error ?? "Erro ao criar cobrança PIX");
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
    alert("PIX Copia e Cola copiado!");
  };

  const roomTournaments = useMemo(
    () =>
      tournaments.filter((tournament): tournament is GridTournament => {
        if (!GRID_ROOMS.some((room) => room === tournament.room)) return false;
        if (!hasPasswordBeforeStart(tournament)) return false;
        if (!isTournamentActiveOrUpcoming(tournament.startAt, now)) return false;
        return selectedRooms.length === 0 || selectedRooms.includes(tournament.room);
      }),
    [now, selectedRooms, tournaments],
  );
  const roomCounts = useMemo(
    () => Object.fromEntries(GRID_ROOMS.map((room) => [room, tournaments.filter((tournament) => tournament.room === room).length])) as Record<GridPokerRoom, number>,
    [tournaments],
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
  const withPasswordCount = roomTournaments.filter(
    (t) => t.passwordStatus === "available" && Boolean(t.password),
  ).length;
  const awaitingPasswordCount = roomTournaments.filter(
    (t) => t.passwordStatus === "pending" || t.passwordStatus === "unknown",
  ).length;
  const noPasswordCount = roomTournaments.filter(
    (t) => t.passwordStatus === "none",
  ).length;

  const visibleTournaments = useMemo(() => {
    return roomTournaments.filter((tournament) => {
      const { status } = getTournamentStatus(tournament.startAt, now);
      if (statusFilter === "late_registration" && status !== "late_registration") {
        return false;
      }
      if (statusFilter !== "late_registration") {
        const tournamentDay = getBrazilDay(tournament.startAt);
        if (statusFilter === "today") {
          if (status === "late_registration" || tournamentDay !== today) return false;
        } else if (tournamentDay <= today) {
          return false;
        }
      }
      if (passwordFilter === "available") {
        return tournament.passwordStatus === "available" && Boolean(tournament.password);
      }
      if (passwordFilter === "pending") {
        return tournament.passwordStatus === "pending" || tournament.passwordStatus === "unknown";
      }
      if (passwordFilter === "none") {
        return tournament.passwordStatus === "none";
      }
      return true;
    });
  }, [now, roomTournaments, statusFilter, passwordFilter, today]);

  return (
    <main className="page-shell">
      <header className="topbar">
        <a className="brand" href="/" aria-label="SENHA FREEROLL POKER - início">
          <span className="brand-mark">♠</span>
          <span>SENHA FREEROLL POKER</span>
        </a>
      </header>

      <section className="schedule" aria-labelledby="schedule-title">
        <div className="section-heading">
          <div>
            <p className="eyebrow">ENCONTRE SEU JOGO</p>
            <h1 id="schedule-title">Senhas no nosso cronograma diário de freerolls de poker</h1>
          </div>
          <button
            className="refresh-button"
            onClick={() => void loadTournaments(true)}
            disabled={loading || refreshing}
          >
            <span className={refreshing ? "refresh-icon spinning" : "refresh-icon"}>↻</span>
            {refreshing ? "Buscando..." : "Atualizar agora"}
          </button>
        </div>

        <div className="filters-toolbar">
          <div className="filter-controls">
            <details className="room-picker">
              <summary className={selectedRooms.length === 0 ? "filter active" : "filter"}>
                {selectedRooms.length === 0 ? "Todas" : `${selectedRooms.length} salas`}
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
                  <span>Todas</span><span className="room-option-count">{tournaments.length}</span>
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
                onClick={() => setStatusFilter("today")}
              >
                Hoje <span>{todayCount}</span>
              </button>
              <button
                className={
                  statusFilter === "late_registration"
                    ? "status-filter status-filter-late active"
                    : "status-filter status-filter-late"
                }
                onClick={() => setStatusFilter("late_registration")}
              >
                <span className="live-dot" aria-hidden="true" />
                Registro tardio <span>{lateRegCount}</span>
              </button>
              <button
                className={statusFilter === "upcoming" ? "status-filter active" : "status-filter"}
                onClick={() => setStatusFilter("upcoming")}
              >
                Próximos <span>{upcomingCount}</span>
              </button>
            </div>

            <div className="status-filters password-filters" role="group" aria-label="Filtrar por senha">
              <button
                className={passwordFilter === "all" ? "status-filter active" : "status-filter"}
                onClick={() => setPasswordFilter("all")}
              >
                Todos <span>{roomTournaments.length}</span>
              </button>
              <button
                className={passwordFilter === "available" ? "status-filter active" : "status-filter"}
                onClick={() => setPasswordFilter("available")}
              >
                Com senha <span>{withPasswordCount}</span>
              </button>
              <button
                className={passwordFilter === "pending" ? "status-filter active" : "status-filter"}
                onClick={() => setPasswordFilter("pending")}
              >
                Aguardando <span>{awaitingPasswordCount}</span>
              </button>
              <button
                className={passwordFilter === "none" ? "status-filter active" : "status-filter"}
                onClick={() => setPasswordFilter("none")}
              >
                Sem senha <span>{noPasswordCount}</span>
              </button>
            </div>
          </div>
        </div>

        {error && (
          <div className="notice error-notice" role="alert">
            <strong>Não foi possível carregar a agenda.</strong>
            <span>{error}</span>
            <span>Confira as variáveis de ambiente e o schema do Supabase.</span>
          </div>
        )}
        {!persistenceEnabled && (
          <div className="notice warning-notice" role="status">
            Exibição temporária direto das fontes públicas. Configure o Supabase para salvar
            a agenda; os alertas do Telegram ainda precisam ser ativados.
          </div>
        )}

        {loading ? (
          <div className="empty-state"><span className="loader" />Carregando agenda...</div>
        ) : visibleTournaments.length === 0 ? (
          <div className="empty-state">
            <span className="empty-icon">♠</span>
            <strong>
              {statusFilter === "late_registration"
                ? "Nenhum torneio em registro tardio no momento"
                : statusFilter === "today"
                  ? "Nenhum torneio para hoje"
                  : "Nenhum torneio para os próximos dias"}
            </strong>
            <span>
              {statusFilter === "late_registration"
                ? "Confira Hoje ou Próximos para ver outros torneios."
                : "Tente atualizar ou escolha outra sala."}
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
                      <span className="prize-label">PRÊMIO</span>
                      <strong>
                        {tournament.guaranteedUsd !== null
                          ? `US$ ${tournament.guaranteedUsd.toLocaleString("pt-BR")}`
                          : "Freeroll"}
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
                        <span className="password-label">SENHA</span>
                        <Password tournament={tournament} now={now} />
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
          <p className="eyebrow">APOIE O PROJETO</p>
<h2 id="support-title">Ajude o radar a continuar no ar</h2>
          <p>
            Se a agenda de freerolls é útil para você, contribua via PIX ou conheça
            o bot do projeto no Telegram.
          </p>
        </div>
        <div className="support-actions">
          <button
            className="support-action support-action-primary"
            onClick={openDonation}
            disabled={donationLoading}
          >
            <span>{donationLoading ? "Abrindo..." : "Apoiar via PIX"}</span>
            <span aria-hidden="true">💙</span>
          </button>
          <a
            className="support-action"
            href={TELEGRAM_BOT_URL}
            target="_blank"
            rel="noopener noreferrer"
          >
            <span>Abrir bot no Telegram</span>
            <span aria-hidden="true">↗</span>
          </a>
        </div>
      </section>

      <footer className="page-footer">
        Senhas e horários podem mudar. Confirme as informações diretamente na sala de poker.
        <span className="developer-credit">
          Desenvolvido por <strong>Alfredo Gomes Pereira de Oliveira</strong>
          <a
            href="https://wa.me/5531975038835"
            target="_blank"
            rel="noopener noreferrer"
          >
            WhatsApp: +55 (31) 97503-8835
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
            <h3 style={{margin: '0 0 1rem', fontSize: '1.25rem'}}>Apoiar via PIX</h3>
            <form onSubmit={handleDonationSubmit}>
              <div style={{marginBottom: '1rem'}}>
                <label style={{display: 'block', marginBottom: '0.25rem', fontWeight: 500}}>Email *</label>
                <input name="email" type="email" required placeholder="seu@email.com" style={{width: '100%', padding: '0.75rem', border: '1px solid #ddd', borderRadius: '8px', boxSizing: 'border-box'}} />
              </div>
              <div style={{marginBottom: '1rem'}}>
                <label style={{display: 'block', marginBottom: '0.25rem', fontWeight: 500}}>Nome completo *</label>
                <input name="name" type="text" required placeholder="Seu nome" style={{width: '100%', padding: '0.75rem', border: '1px solid #ddd', borderRadius: '8px', boxSizing: 'border-box'}} />
              </div>
              <div style={{marginBottom: '1rem'}}>
                <label style={{display: 'block', marginBottom: '0.25rem', fontWeight: 500}}>CPF *</label>
                <input name="cpf" type="text" required placeholder="000.000.000-00" maxLength={14} style={{width: '100%', padding: '0.75rem', border: '1px solid #ddd', borderRadius: '8px', boxSizing: 'border-box'}} />
              </div>
              {donationError && (
                <p style={{color: '#c0392b', fontSize: '0.875rem', margin: '0 0 1rem'}} role="alert">{donationError}</p>
              )}
              <div style={{marginBottom: '1rem'}}>
                <label style={{display: 'block', marginBottom: '0.25rem', fontWeight: 500}}>Valor (R$) *</label>
                <select name="amount" required style={{width: '100%', padding: '0.75rem', border: '1px solid #ddd', borderRadius: '8px', boxSizing: 'border-box'}}>
                  {DONATION_AMOUNTS.map((amt) => (
                    <option key={amt} value={amt}>R$ {amt.toFixed(2)}</option>
                  ))}
                </select>
              </div>
              <div style={{display: 'flex', gap: '0.5rem', marginTop: '0.5rem'}}>
                <button type="submit" disabled={donationLoading} style={{flex: 1, padding: '0.75rem', background: '#0066cc', color: '#fff', border: 'none', borderRadius: '8px', cursor: donationLoading ? 'not-allowed' : 'pointer', opacity: donationLoading ? 0.7 : 1}}>
                  {donationLoading ? "Gerando PIX..." : "Gerar PIX"}
                </button>
                <button type="button" onClick={closeDonation} style={{flex: 1, padding: '0.75rem', background: '#f0f0f0', color: '#333', border: 'none', borderRadius: '8px', cursor: 'pointer'}}>
                  Cancelar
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
            <h3 style={{margin: '0 0 1rem', fontSize: '1.25rem'}}>PIX Gerado</h3>
            <p style={{marginBottom: '1rem'}}>Valor: <strong>R$ {donationModal.data.value.toFixed(2)}</strong></p>
            <div style={{textAlign: 'center', marginBottom: '1rem'}}>
              <img src={`data:image/png;base64,${donationModal.data.qrcodeBase64}`} alt="QR Code PIX" style={{maxWidth: '200px', width: '100%', borderRadius: '8px'}} />
            </div>
            <div style={{marginBottom: '1rem'}}>
              <textarea readOnly value={donationModal.data.pixCopiaECola} rows={4} style={{width: '100%', padding: '0.75rem', border: '1px solid #ddd', borderRadius: '8px', boxSizing: 'border-box', fontFamily: 'monospace', fontSize: '0.75rem', resize: 'none'}} />
              <button onClick={() => copyPix(donationModal.data!.pixCopiaECola)} style={{width: '100%', marginTop: '0.5rem', padding: '0.75rem', background: '#0066cc', color: '#fff', border: 'none', borderRadius: '8px', cursor: 'pointer'}}>Copiar PIX</button>
            </div>
            <p style={{fontSize: '0.875rem', color: '#666', marginBottom: '1rem', textAlign: 'center'}}>Abra o app do banco, escolha "PIX Copia e Cola" e cole o código acima.</p>
            <button onClick={closeDonation} style={{width: '100%', padding: '0.75rem', background: '#f0f0f0', color: '#333', border: 'none', borderRadius: '8px', cursor: 'pointer'}}>Fechar</button>
          </div>
        </div>
      )}

    </main>
  );
}
