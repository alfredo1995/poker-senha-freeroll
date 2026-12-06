"use client";

import React, { useEffect, useState } from "react";
import { translate, type Lang } from "@/lib/i18n";

const LANG_LABELS: Record<Lang, string> = {
  pt: "Português",
  en: "English",
  es: "Español",
};

type Source = {
  id: string;
  name: string;
  relevance_score: number;
  success_count: number;
  extraction_count: number;
  valid_password_count: number;
  failure_count: number;
  last_success_at: string | null;
  last_failure_at: string | null;
  quarantine_until: string | null;
  score: number;
  next_check_at: string | null;
  enabled: boolean;
  pattern: string;
  recent_feedback: Array<{
    run_at: string;
    http_status: number | null;
    success: boolean;
    new_documents: number;
    extractions: number;
    valid_passwords: number;
    pattern: string | null;
    hour_of_day: number | null;
    notes: string | null;
  }>;
};

type Summary = {
  totalSources: number;
  enabledSources: number;
  quarantinedSources: number;
  totalExtractions: number;
  totalValidPasswords: number;
  totalFailures: number;
};

type ScanRun = {
  sources_failed: number;
  created_at: string;
  collected: number;
  daily_tournaments_sent: number;
};

type ApiResponse = {
  sources: Source[];
  summary: Summary;
  recent_scans: ScanRun[];
  cron_error: string | null;
};

export default function ObservabilityPage() {
  const [data, setData] = useState<ApiResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [lang, setLang] = useState<Lang>("pt");
  const [langOpen, setLangOpen] = useState(false);
  const langRef = React.useRef<HTMLDivElement>(null);
  const t = (key: string) => translate(lang, key);

  useEffect(() => {
    async function load() {
      setLoading(true);
      setError("");
      try {
        const response = await fetch("/observability/api", { cache: "no-store" });
        const result = await response.json();
        if (!response.ok) throw new Error(result.error ?? "Erro ao carregar observabilidade");
        setData(result);
      } catch (loadError) {
        setError(loadError instanceof Error ? loadError.message : "Erro ao carregar observabilidade");
      } finally {
        setLoading(false);
      }
    }
    void load();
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

  const formatDate = (dateStr: string | null) => {
    if (!dateStr) return "—";
    const date = new Date(dateStr);
    return date.toLocaleString("pt-BR", { timeZone: "America/Sao_Paulo" });
  };

  const formatRelative = (dateStr: string | null) => {
    if (!dateStr) return "—";
    const diff = Date.now() - new Date(dateStr).getTime();
    const mins = Math.floor(diff / 60000);
    const hours = Math.floor(diff / 3600000);
    const days = Math.floor(diff / 86400000);
    if (mins < 1) return "agora";
    if (mins < 60) return `${mins} min atrás`;
    if (hours < 24) return `${hours} h atrás`;
    return `${days} d atrás`;
  };

  if (loading) {
    return (
      <main className="page-shell" style={{ padding: "2rem", textAlign: "center" }}>
        <div className="empty-state"><span className="loader" />Carregando observabilidade...</div>
      </main>
    );
  }

  if (error) {
    return (
      <main className="page-shell" style={{ padding: "2rem", textAlign: "center" }}>
        <div className="notice error-notice" role="alert">
          <strong>Erro ao carregar</strong>
          <span>{error}</span>
        </div>
      </main>
    );
  }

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

      <section className="schedule" style={{ padding: "1.5rem" }}>
        <div className="section-heading">
          <div>
            <p className="eyebrow">OBSERVABILIDADE</p>
            <h1 id="schedule-title">Painel de Fontes e Scans</h1>
          </div>
        </div>

        <div className="summary-cards" style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(180px, 1fr))", gap: "1rem", marginBottom: "2rem" }}>
          <div className="summary-card" style={{ background: "#1f2937", border: "1px solid #374151", borderRadius: "12px", padding: "1rem" }}>
            <div style={{ fontSize: "0.75rem", color: "#9ca3af", textTransform: "uppercase", marginBottom: "0.25rem" }}>Total de Fontes</div>
            <div style={{ fontSize: "2rem", fontWeight: 700, color: "#e5e7eb" }}>{data?.summary.totalSources ?? 0}</div>
          </div>
          <div className="summary-card" style={{ background: "#1f2937", border: "1px solid #374151", borderRadius: "12px", padding: "1rem" }}>
            <div style={{ fontSize: "0.75rem", color: "#9ca3af", textTransform: "uppercase", marginBottom: "0.25rem" }}>Fontes Ativas</div>
            <div style={{ fontSize: "2rem", fontWeight: 700, color: "#4ade80" }}>{data?.summary.enabledSources ?? 0}</div>
          </div>
          <div className="summary-card" style={{ background: "#1f2937", border: "1px solid #374151", borderRadius: "12px", padding: "1rem" }}>
            <div style={{ fontSize: "0.75rem", color: "#9ca3af", textTransform: "uppercase", marginBottom: "0.25rem" }}>Em Quarentena</div>
            <div style={{ fontSize: "2rem", fontWeight: 700, color: "#fbbf24" }}>{data?.summary.quarantinedSources ?? 0}</div>
          </div>
          <div className="summary-card" style={{ background: "#1f2937", border: "1px solid #374151", borderRadius: "12px", padding: "1rem" }}>
            <div style={{ fontSize: "0.75rem", color: "#9ca3af", textTransform: "uppercase", marginBottom: "0.25rem" }}>Extrações Totais</div>
            <div style={{ fontSize: "2rem", fontWeight: 700, color: "#60a5fa" }}>{data?.summary.totalExtractions ?? 0}</div>
          </div>
          <div className="summary-card" style={{ background: "#1f2937", border: "1px solid #374151", borderRadius: "12px", padding: "1rem" }}>
            <div style={{ fontSize: "0.75rem", color: "#9ca3af", textTransform: "uppercase", marginBottom: "0.25rem" }}>Senhas Válidas</div>
            <div style={{ fontSize: "2rem", fontWeight: 700, color: "#34d399" }}>{data?.summary.totalValidPasswords ?? 0}</div>
          </div>
          <div className="summary-card" style={{ background: "#1f2937", border: "1px solid #374151", borderRadius: "12px", padding: "1rem" }}>
            <div style={{ fontSize: "0.75rem", color: "#9ca3af", textTransform: "uppercase", marginBottom: "0.25rem" }}>Falhas Totais</div>
            <div style={{ fontSize: "2rem", fontWeight: 700, color: "#f87171" }}>{data?.summary.totalFailures ?? 0}</div>
          </div>
        </div>

        <div className="recent-scans" style={{ marginBottom: "2rem" }}>
          <h2 style={{ marginBottom: "1rem", fontSize: "1.25rem" }}>Scans Recentes</h2>
          <div style={{ overflowX: "auto" }}>
            <table style={{ width: "100%", borderCollapse: "collapse", fontSize: "0.875rem" }}>
              <thead>
                <tr style={{ textAlign: "left", borderBottom: "1px solid #374151" }}>
                  <th style={{ padding: "0.75rem", color: "#9ca3af" }}>Timestamp</th>
                  <th style={{ padding: "0.75rem", color: "#9ca3af" }}>Coletados</th>
                  <th style={{ padding: "0.75rem", color: "#9ca3af" }}>Enviados</th>
                  <th style={{ padding: "0.75rem", color: "#9ca3af" }}>Sources Failed</th>
                </tr>
              </thead>
              <tbody>
                {data?.recent_scans?.map((scan, i) => (
                  <tr key={i} style={{ borderBottom: "1px solid #1f2937" }}>
                    <td style={{ padding: "0.75rem" }}>{formatDate(scan.created_at)} ({formatRelative(scan.created_at)})</td>
                    <td style={{ padding: "0.75rem" }}>{scan.collected}</td>
                    <td style={{ padding: "0.75rem" }}>{scan.daily_tournaments_sent}</td>
                    <td style={{ padding: "0.75rem", color: scan.sources_failed > 0 ? "#f87171" : "#4ade80", fontWeight: 600 }}>{scan.sources_failed}</td>
                  </tr>
                ))}
                {(!data?.recent_scans || data.recent_scans.length === 0) && (
                  <tr>
                    <td colSpan={4} style={{ padding: "1rem", textAlign: "center", color: "#9ca3af" }}>Nenhum scan recente</td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </div>

        <div className="sources-table">
          <h2 style={{ marginBottom: "1rem", fontSize: "1.25rem" }}>Fontes (Discovery Engine)</h2>
          <div style={{ overflowX: "auto" }}>
            <table style={{ width: "100%", borderCollapse: "collapse", fontSize: "0.8rem" }}>
              <thead>
                <tr style={{ textAlign: "left", borderBottom: "1px solid #374151" }}>
                  <th style={{ padding: "0.5rem" }}>Fonte</th>
                  <th style={{ padding: "0.5rem" }}>Score</th>
                  <th style={{ padding: "0.5rem" }}>Sucessos</th>
                  <th style={{ padding: "0.5rem" }}>Falhas</th>
                  <th style={{ padding: "0.5rem" }}>Extrações</th>
                  <th style={{ padding: "0.5rem" }}>Senhas Válidas</th>
                  <th style={{ padding: "0.5rem" }}>Último Sucesso</th>
                  <th style={{ padding: "0.5rem" }}>Última Falha</th>
                  <th style={{ padding: "0.5rem" }}>Quarentena</th>
                  <th style={{ padding: "0.5rem" }}>Próximo Check</th>
                  <th style={{ padding: "0.5rem" }}>Ativa</th>
                </tr>
              </thead>
              <tbody>
                {data?.sources?.map((source) => {
                  const isQuarantined = source.quarantine_until && new Date(source.quarantine_until) > new Date();
                  return (
                    <tr key={source.id} style={{ borderBottom: "1px solid #1f2937" }}>
                      <td style={{ padding: "0.5rem", fontWeight: 600 }}>{source.name} <span style={{ color: "#9ca3af", fontWeight: 400, fontSize: "0.7rem" }}>({source.id})</span></td>
                      <td style={{ padding: "0.5rem", fontWeight: 600, color: source.score >= 0.7 ? "#4ade80" : source.score >= 0.4 ? "#fbbf24" : "#f87171" }}>{source.score.toFixed(2)}</td>
                      <td style={{ padding: "0.5rem" }}>{source.success_count}</td>
                      <td style={{ padding: "0.5rem", color: source.failure_count > 0 ? "#f87171" : "inherit" }}>{source.failure_count}</td>
                      <td style={{ padding: "0.5rem" }}>{source.extraction_count}</td>
                      <td style={{ padding: "0.5rem", color: "#34d399" }}>{source.valid_password_count}</td>
                      <td style={{ padding: "0.5rem", fontSize: "0.7rem" }}>{formatRelative(source.last_success_at)}</td>
                      <td style={{ padding: "0.5rem", fontSize: "0.7rem", color: source.last_failure_at ? "#f87171" : "inherit" }}>{formatRelative(source.last_failure_at)}</td>
                      <td style={{ padding: "0.5rem" }}>
                        {isQuarantined ? (
                          <span style={{ color: "#fbbf24", fontSize: "0.7rem" }}>{formatRelative(source.quarantine_until)}</span>
                        ) : (
                          <span style={{ color: "#4ade80", fontSize: "0.7rem" }}>—</span>
                        )}
                      </td>
                      <td style={{ padding: "0.5rem", fontSize: "0.7rem" }}>{source.next_check_at ? formatRelative(source.next_check_at) : "—"}</td>
                      <td style={{ padding: "0.5rem" }}>
                        <span style={{
                          display: "inline-block",
                          width: "8px",
                          height: "8px",
                          borderRadius: "50%",
                          background: source.enabled ? "#4ade80" : "#f87171",
                        }} />
                      </td>
                    </tr>
                  );
                })}
                {(!data?.sources || data.sources.length === 0) && (
                  <tr>
                    <td colSpan={11} style={{ padding: "1rem", textAlign: "center", color: "#9ca3af" }}>Nenhuma fonte encontrada</td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </div>
      </section>

      <footer className="page-footer" style={{ padding: "1rem 1.5rem", textAlign: "center", borderTop: "1px solid #1f2937" }}>
        Observabilidade — Senhas e horários podem mudar. Confirme as informações diretamente na sala de poker.
      </footer>
    </main>
  );
}