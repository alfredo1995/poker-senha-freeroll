import { NextResponse } from "next/server";
import { findOrCreateCustomer, createPixCharge } from "@/lib/asaas";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const DONATION_AMOUNTS = [5, 10, 20, 50, 100] as const;

function tomorrowDateSaoPaulo(): string {
  const now = new Date();
  const saoPaulo = new Date(
    now.toLocaleString("en-US", { timeZone: "America/Sao_Paulo" }),
  );
  saoPaulo.setDate(saoPaulo.getDate() + 1);
  const y = saoPaulo.getFullYear();
  const m = String(saoPaulo.getMonth() + 1).padStart(2, "0");
  const d = String(saoPaulo.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

export async function POST(request: Request) {
  try {
    const body = await request.json();
    const { amount, email, name, cpf } = body;

    const numericAmount = Number(amount);
    const isFixedAmount = DONATION_AMOUNTS.includes(numericAmount as (typeof DONATION_AMOUNTS)[number]);
    const isValidCustomAmount =
      Number.isFinite(numericAmount) && numericAmount >= 1 && numericAmount <= 10000;

    if (!amount || (!isFixedAmount && !isValidCustomAmount)) {
      return NextResponse.json(
        { error: "Valor inválido. Use um valor entre R$ 1 e R$ 10.000." },
        { status: 400 }
      );
    }

    if (!email || !name) {
      return NextResponse.json(
        { error: "Email e nome são obrigatórios" },
        { status: 400 }
      );
    }

    const cpfDigits = typeof cpf === "string" ? cpf.replace(/\D/g, "") : "";
    if (cpfDigits.length !== 11) {
      return NextResponse.json(
        { error: "CPF é obrigatório e deve ter 11 dígitos." },
        { status: 400 }
      );
    }

    // Cadastra (ou reutiliza) o cliente no Asaas pelo e-mail
    const customerId = await findOrCreateCustomer({
      name,
      email,
      cpfCnpj: cpfDigits,
    });

    // Cria a cobrança PIX com vencimento em 1 dia (horário de Brasília)
    const charge = await createPixCharge({
      customer: customerId,
      billingType: "PIX",
      value: numericAmount,
      dueDate: tomorrowDateSaoPaulo(),
      description: `Doação ao Freeroll Radar - R$ ${numericAmount.toFixed(2)}`,
      externalReference: `donation_${Date.now()}_${Math.random()
        .toString(36)
        .slice(2, 8)}`,
    });

    return NextResponse.json({
      chargeId: charge.id,
      pixCopiaECola: charge.pixTransaction.payload,
      qrcodeBase64: charge.pixTransaction.qrCode,
      value: charge.value,
    });
  } catch (error) {
    console.error("Erro ao criar cobrança PIX:", error);
    return NextResponse.json(
      { error: error instanceof Error ? error.message : "Erro ao processar doação" },
      { status: 500 }
    );
  }
}

export async function GET() {
  return NextResponse.json({
    amounts: DONATION_AMOUNTS,
    message: "Use POST para criar uma cobrança PIX",
  });
}