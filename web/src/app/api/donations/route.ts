import { NextResponse } from "next/server";
import { createPixCharge } from "@/lib/efi";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const DONATION_AMOUNTS = [5, 10, 20, 50, 100] as const;
const EFI_PIX_KEY = process.env.EFI_PIX_KEY ?? "senhafreeroll@gmail.com";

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

    const pix = await createPixCharge({
      cpf,
      name,
      email,
      phone,
      value: amount,
      description: `Doação ao Freeroll Radar - R$ ${amount.toFixed(2)}`,
      pixKey: EFI_PIX_KEY,
    });

    return NextResponse.json({
      txid: pix.txid,
      pixCopiaECola: pix.pixCopiaECola,
      qrcodeBase64: pix.qrcodeBase64,
      value: amount,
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