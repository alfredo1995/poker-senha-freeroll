"use client";

import Image from "next/image";
import { useCallback, useEffect, useMemo, useState } from "react";
import type { FreerollTournament, PokerRoom } from "@/lib/types";
import { POKER_ROOMS } from "@/lib/types";

const LIVEPIX_DONATION_URL =
  "https://widget.livepix.gg/embed/15b92809-708f-45ca-bc93-56d4ef7f22b0";
const TELEGRAM_BOT_URL = "https://t.me/SenhaFreerollPokerBot";

type ApiResponse = {
  tournaments?: FreerollTournament[];
  sourceOutcomes?: { source: string; records: number; error?: string }[];
  persistenceEnabled?: boolean;
  error?: string;
};

const roomLabels: Record<PokerRoom, string> = {
  GGPoker: "GGPoker",
  ACR: "ACR",
  WPT: "WPT Global",
  PokerStars: "PokerStars",
  "888poker": "888poker",
  PartyPoker: "PartyPoker",
};

const roomLogos: Record<PokerRoom, string> = {
  GGPoker: "ggpoker.webp",
  ACR: "acr.jpg",
  WPT: "wpt.png",
  PokerStars: "pokerstars.png",
  "888poker": "888poker.png",
  PartyPoker: "partypoker.png",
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

function formatUpdated(value: string) {
  return new Intl.DateTimeFormat("pt-BR", {
    timeZone: "America/Sao_Paulo",
    hour: "2-digit",
    minute: "2-digit",
  }).format(new Date(value));
}

function Password({ tournament }: { tournament: FreerollTournament }) {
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

  const label =
    tournament.passwordStatus === "pending"
      ? "Aguardando publicação"
      : tournament.passwordStatus === "none"
        ? "Sem senha"
        : "Confira no lobby";
  return (
    <span className={`password-pending password-${tournament.passwordStatus}`}>
      {label}
    </span>
  );
}

export default function Home() {
  const [tournaments, setTournaments] = useState<FreerollTournament[]>([]);
  const [selectedRoom, setSelectedRoom] = useState<PokerRoom | "Todas">("Todas");
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState("");
  const [sourceWarnings, setSourceWarnings] = useState<string[]>([]);
  const [persistenceEnabled, setPersistenceEnabled] = useState(true);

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
      setSourceWarnings(
        (result.sourceOutcomes ?? [])
          .filter((outcome) => outcome.error)
          .map((outcome) => new URL(outcome.source).hostname),
      );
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

  const visibleTournaments = useMemo(
    () =>
      selectedRoom === "Todas"
        ? tournaments
        : tournaments.filter((tournament) => tournament.room === selectedRoom),
    [selectedRoom, tournaments],
  );

  return (
    <main className="page-shell">
      <header className="topbar">
        <a className="brand" href="/" aria-label="Senha Freeroll de Poker - início">
          <span className="brand-mark">♠</span>
          <span>Senha Freeroll de Poker</span>
        </a>
      </header>

      <section className="schedule" aria-labelledby="schedule-title">
        <div className="section-heading">
          <div>
            <p className="eyebrow">ENCONTRE SEU JOGO</p>
            <h1 id="schedule-title">Próximos torneios</h1>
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

        <nav className="room-filters" aria-label="Filtrar por sala">
          <button
            className={selectedRoom === "Todas" ? "filter active" : "filter"}
            onClick={() => setSelectedRoom("Todas")}
          >
            Todas <span>{tournaments.length}</span>
          </button>
          {POKER_ROOMS.map((room) => (
            <button
              className={selectedRoom === room ? "filter active" : "filter"}
              key={room}
              onClick={() => setSelectedRoom(room)}
            >
              {roomLabels[room]}
            </button>
          ))}
        </nav>

        {error && (
          <div className="notice error-notice" role="alert">
            <strong>Não foi possível carregar a agenda.</strong>
            <span>{error}</span>
            <span>Confira as variáveis de ambiente e o schema do Supabase.</span>
          </div>
        )}
        {sourceWarnings.length > 0 && (
          <div className="notice warning-notice" role="status">
            Algumas fontes estão indisponíveis: {sourceWarnings.join(", ")}. Os dados salvos
            continuam visíveis.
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
            <strong>Nenhum torneio encontrado</strong>
            <span>Tente atualizar ou escolha outra sala.</span>
          </div>
        ) : (
          <div className="tournament-grid">
            {visibleTournaments.map((tournament) => {
              const start = getStartDisplay(tournament.startAt);
              const roomClass = tournament.room.toLowerCase();

              return (
                <article className={`tournament-card tournament-${roomClass}`} key={tournament.id}>
                  <div className="card-brand">
                    <span className={`room-icon room-icon-${roomClass}`} aria-hidden="true">
                      <Image
                        className="room-logo"
                        src={`/rooms/${roomLogos[tournament.room]}`}
                        alt=""
                        width={112}
                        height={112}
                      />
                    </span>
                    <span>{roomLabels[tournament.room]}</span>
                  </div>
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
                      <Password tournament={tournament} />
                    </div>
                  </div>
                  <footer className="card-footer">
                    <span>Atualizado {formatUpdated(tournament.updatedAt)}</span>
                  </footer>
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
            Se a agenda de freerolls é útil para você, contribua pelo LivePix ou conheça
            o bot do projeto no Telegram.
          </p>
        </div>
        <div className="support-actions">
          <a
            className="support-action support-action-primary"
            href={LIVEPIX_DONATION_URL}
            target="_blank"
            rel="noopener noreferrer"
          >
            <span>Apoiar pelo LivePix</span>
            <span aria-hidden="true">↗</span>
          </a>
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
    </main>
  );
}
