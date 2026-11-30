import { NextResponse } from "next/server";
import { createPixCharge, findOrCreateCustomer } from "@/lib/asaas";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const DONATION_AMOUNTS = [5, 10, 20, 50, 100] as const;

export async function POST(request: Request) {
  try {
    const body = await request.json();
    const { amount, email, name, phone, cpf } = body;

    if (!amount || !DONATION_AMOUNTS.includes(amount)) {
      return NextResponse.json(
        { error: "Valor inválido. Use: 5, 10, 20, 50 ou 100" },
        { status: 400 }
      );
    }

    if (!email || !name) {
      return NextResponse.json(
        { error: "Email e nome são obrigatórios" },
        { status: 400 }
      );
    }

    const customerId = await findOrCreateCustomer({
      name,
      email,
      phone,
      cpfCnpj: cpf,
    });

    const charge = await createPixCharge({
      customer: customerId,
      billingType: "PIX",
      value: amount,
      dueDate: new Date(Date.now() + 24 * 60 * 60 * 1000).toISOString().split("T")[0],
      description: `Doação ao Freeroll Radar - R$ ${amount.toFixed(2)}`,
      externalReference: `donation_${Date.now()}`,
    });

    return NextResponse.json({
      id: charge.id,
      pixPayload: charge.pixTransaction.payload,
      qrCode: charge.pixTransaction.qrCode,
      expiresAt: charge.pixTransaction.expiresAt,
      value: charge.value,
    });
  } catch (error) {
    console.error("Erro ao criar doação PIX:", error);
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