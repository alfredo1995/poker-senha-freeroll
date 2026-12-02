"use client";

import { useState, useEffect, useRef, useCallback } from "react";
import Image from "next/image";

const DONATION_AMOUNTS = [5, 10, 20, 50, 100] as const;

type DonationState =
  | { status: "idle" }
  | { status: "loading" }
  | { status: "success"; pixPayload: string; qrCode: string; expiresAt: string; value: number }
  | { status: "error"; message: string };

export function DonationModal({ isOpen, onClose }: { isOpen: boolean; onClose: () => void }) {
  const [state, setState] = useState<DonationState>({ status: "idle" });
  const [selectedAmount, setSelectedAmount] = useState<number>(10);
  const [email, setEmail] = useState("");
  const [name, setName] = useState("");
  const [phone, setPhone] = useState("");
  const [cpf, setCpf] = useState("");
  const countdownRef = useRef<NodeJS.Timeout | null>(null);
  const [timeLeft, setTimeLeft] = useState(0);

  const clearCountdown = useCallback(() => {
    if (countdownRef.current) {
      clearInterval(countdownRef.current);
      countdownRef.current = null;
    }
  }, []);

  useEffect(() => {
    if (!isOpen) {
      setState({ status: "idle" });
      setEmail("");
      setName("");
      setPhone("");
      setCpf("");
      clearCountdown();
    }
  }, [isOpen, clearCountdown]);

  useEffect(() => {
    if (state.status === "success") {
      const expiresAt = new Date(state.expiresAt).getTime();
      const updateTimeLeft = () => {
        const now = Date.now();
        const diff = Math.max(0, Math.floor((expiresAt - now) / 1000));
        setTimeLeft(diff);
        if (diff <= 0) clearCountdown();
      };
      updateTimeLeft();
      countdownRef.current = setInterval(updateTimeLeft, 1000);
    }
    return clearCountdown;
  }, [state, clearCountdown]);

  const formatTime = (seconds: number) => {
    const m = Math.floor(seconds / 60);
    const s = seconds % 60;
    return `${m}:${s.toString().padStart(2, "0")}`;
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setState({ status: "loading" });

    try {
      const response = await fetch("/api/donations", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ amount: selectedAmount, email, name, phone: phone || undefined, cpf }),
      });

      const data = await response.json();

      if (!response.ok) {
        throw new Error(data.error ?? "Erro ao criar cobrança");
      }

      setState({
        status: "success",
        pixPayload: data.pixCopiaECola,
        qrCode: data.qrcodeBase64,
        expiresAt: data.expiresAt ?? new Date(Date.now() + 24 * 60 * 60_000).toISOString(),
        value: data.value,
      });
    } catch (error) {
      setState({ status: "error", message: error instanceof Error ? error.message : "Erro desconhecido" });
    }
  };

  const copyPixCode = async () => {
    if (state.status === "success") {
      await navigator.clipboard.writeText(state.pixPayload);
      alert("Código PIX copiado! Cole no seu app bancário.");
    }
  };

  if (!isOpen) return null;

  return (
    <div className="modal-overlay" onClick={onClose} role="dialog" aria-modal="true" aria-labelledby="donation-title">
      <div className="modal-content" onClick={(e) => e.stopPropagation()}>
        <button className="modal-close" onClick={onClose} aria-label="Fechar">
          ×
        </button>

        {state.status === "idle" && (
          <form onSubmit={handleSubmit}>
            <h2 id="donation-title">Apoie o Freeroll Radar</h2>
            <p className="modal-description">
              Sua doação mantém o servidor rodando e os freerolls atualizados. Obrigado!
            </p>

            <div className="amount-buttons">
              {DONATION_AMOUNTS.map((amount) => (
                <button
                  key={amount}
                  type="button"
                  className={`amount-btn ${selectedAmount === amount ? "selected" : ""}`}
                  onClick={() => setSelectedAmount(amount)}
                >
                  R$ {amount}
                </button>
              ))}
            </div>

            <div className="form-group">
              <label htmlFor="email">Email *</label>
              <input
                id="email"
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="seu@email.com"
                required
              />
            </div>

            <div className="form-group">
              <label htmlFor="name">Nome *</label>
              <input
                id="name"
                type="text"
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="Seu nome completo"
                required
              />
            </div>

            <div className="form-group">
              <label htmlFor="phone">WhatsApp (opcional)</label>
              <input
                id="phone"
                type="tel"
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                placeholder="(31) 99999-9999"
              />
            </div>

            <div className="form-group">
              <label htmlFor="cpf">CPF *</label>
              <input
                id="cpf"
                type="text"
                value={cpf}
                onChange={(e) => setCpf(e.target.value)}
                placeholder="000.000.000-00"
                maxLength={14}
                required
              />
            </div>

            <button type="submit" className="btn-primary" disabled={false}>
              Gerar PIX de R$ {selectedAmount.toFixed(2)}
            </button>
          </form>
        )}

        {state.status === "success" && (
          <div className="success-state">
            <h3>PIX Gerado com Sucesso!</h3>
            <p className="pix-value">Valor: <strong>R$ {state.value.toFixed(2)}</strong></p>
            <p className="pix-expires">Expira em: <strong>{formatTime(timeLeft)}</strong></p>

            <div className="qr-code-container">
              <Image
                src={`data:image/png;base64,${state.qrCode}`}
                alt="QR Code PIX"
                width={256}
                height={256}
                className="qr-code"
              />
            </div>

            <div className="pix-copy">
              <p>Ou copie o código PIX:</p>
              <textarea
                readOnly
                value={state.pixPayload}
                className="pix-code"
                rows={3}
              />
              <button type="button" className="btn-secondary" onClick={copyPixCode}>
                Copiar Código
              </button>
            </div>

            <p className="pix-instructions">
              1. Abra o app do seu banco<br />
              2. Escolha "PIX Copia e Cola"<br />
              3. Cole o código acima e confirme
            </p>

            <button type="button" className="btn-primary" onClick={() => setState({ status: "idle" })}>
              Nova Doação
            </button>
          </div>
        )}

        {state.status === "error" && (
          <div className="error-state">
            <h3>Erro ao Gerar PIX</h3>
            <p>{state.message}</p>
            <button type="button" className="btn-primary" onClick={() => setState({ status: "idle" })}>
              Tentar Novamente
            </button>
          </div>
        )}
      </div>
    </div>
  );
}