"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import type { FreerollTournament, PokerRoom } from "@/lib/types";
import { POKER_ROOMS } from "@/lib/types";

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

function formatStart(value: string) {
  return new Intl.DateTimeFormat("pt-BR", {
    timeZone: "America/Sao_Paulo",
    weekday: "short",
    day: "2-digit",
    month: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
  }).format(new Date(value));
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
        : "Não informada";
  return <span className="password-pending">{label}</span>;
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
        <a className="brand" href="/" aria-label="Freeroll Radar início">
          <span className="brand-mark">♠</span>
          <span>Freeroll<span className="brand-accent">Radar</span></span>
        </a>
        <span className="live-indicator"><i /> Atualização automática</span>
      </header>

      <section className="hero">
        <div className="hero-copy">
          <p className="eyebrow">AGENDA DE TORNEIOS GRÁTIS</p>
          <h1>Senha de freeroll<br /><span>poker grátis hoje.</span></h1>
          <p className="hero-description">
            Encontre poker senha freeroll, horários e torneios grátis nas principais salas.
            As senhas aparecem quando publicadas; confirme os detalhes no lobby antes de jogar.
          </p>
        </div>
        <div className="hero-card">
          <span className="hero-card-icon">♧</span>
          <span className="hero-card-label">SALAS MONITORADAS</span>
          <strong>06</strong>
          <span className="hero-card-foot">GGPoker · ACR · WPT · PS · 888 · Party</span>
        </div>
      </section>

      <section className="schedule" aria-labelledby="schedule-title">
        <div className="section-heading">
          <div>
            <p className="eyebrow">ENCONTRE SEU JOGO</p>
            <h2 id="schedule-title">Próximos torneios</h2>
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
            {visibleTournaments.map((tournament) => (
              <article className="tournament-card" key={tournament.id}>
                <div className="card-top">
                  <span className={`room-badge room-${tournament.room.toLowerCase()}`}>
                    {roomLabels[tournament.room]}
                  </span>
                  {tournament.guaranteedUsd !== null && (
                    <span className="prize">
                      <span>PRÊMIO</span>
                      US$ {tournament.guaranteedUsd.toLocaleString("pt-BR")}
                    </span>
                  )}
                </div>
                <h3>{tournament.name}</h3>
                <div className="tournament-time">
                  <span className="clock-icon">◷</span>
                  {formatStart(tournament.startAt)} <span className="timezone">BRT</span>
                </div>
                <div className="password-row">
                  <span className="password-label">SENHA</span>
                  <Password tournament={tournament} />
                </div>
                <footer className="card-footer">
                  <a href={tournament.sourceUrl} target="_blank" rel="noreferrer">
                    Fonte: {tournament.sourceName} ↗
                  </a>
                  <span>Atualizado {formatUpdated(tournament.updatedAt)}</span>
                </footer>
              </article>
            ))}
          </div>
        )}
      </section>

      <section className="seo-content" aria-labelledby="password-guide-title">
        <p className="eyebrow">GUIA RÁPIDO</p>
        <h2 id="password-guide-title">Como encontrar senha de freeroll de poker?</h2>
        <p>
          Escolha uma sala e confira os próximos torneios freeroll, o horário de Brasília
          e a senha quando estiver disponível. Alguns organizadores divulgam a senha
          perto do início; nesses casos, a agenda mostra que ela ainda está pendente.
        </p>
        <p>
          Acompanhe freerolls de GGPoker, ACR, WPT Global, PokerStars, 888poker e
          PartyPoker. As informações vêm de fontes públicas e podem mudar, então confirme
          a senha, as regras e o horário no lobby oficial da sala antes de se registrar.
        </p>
      </section>

      <footer className="page-footer">
        Senhas e horários podem mudar. Confirme as informações diretamente na sala de poker.
      </footer>
    </main>
  );
}
