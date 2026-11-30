import { NextResponse } from "next/server";
import { createCheckout, findOrCreateCustomer } from "@/lib/asaas";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const DONATION_AMOUNTS = [5, 10, 20, 50, 100] as const;

function getBaseUrl(request: Request): string {
  const host = request.headers.get("host") ?? "";
  const protocol = host.includes("localhost") ? "http" : "https";
  return `${protocol}://${host}`;
}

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

    const baseUrl = getBaseUrl(request);
    const checkout = await createCheckout({
      customer: customerId,
      billingType: "PIX",
      value: amount,
      description: `Doação ao Freeroll Radar - R$ ${amount.toFixed(2)}`,
      returnUrl: `${baseUrl}/?donation=success`,
      externalReference: `donation_${Date.now()}`,
    });

    return NextResponse.json({
      id: checkout.id,
      checkoutUrl: checkout.url,
      value: checkout.value,
    });
  } catch (error) {
    console.error("Erro ao criar checkout de doação:", error);
    return NextResponse.json(
      { error: error instanceof Error ? error.message : "Erro ao processar doação" },
      { status: 500 }
    );
  }
}

export async function GET() {
  return NextResponse.json({
    amounts: DONATION_AMOUNTS,
    message: "Use POST para criar um checkout de doação",
  });
}