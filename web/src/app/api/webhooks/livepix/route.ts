import { NextResponse } from "next/server";
import { verifyWebhookSignature, type LivePixWebhookEvent } from "@/lib/livepix";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  try {
    const payload = await request.text();
    const signature = request.headers.get("x-livepix-signature") ?? "";

    if (!verifyWebhookSignature(payload, signature)) {
      console.warn("LivePix webhook: assinatura inválida");
      return NextResponse.json({ error: "Assinatura inválida" }, { status: 401 });
    }

    const event: LivePixWebhookEvent = JSON.parse(payload);

    console.log(`[LivePix Webhook] Event: ${event.event}`, {
      chargeId: event.data.id,
      status: event.data.status,
      amount: event.data.amount,
    });

    if (event.event === "pix.charge.paid" || event.event === "pix.charge.completed") {
      console.log(`[LivePix] Pagamento confirmado: ${event.data.id} - R$ ${(event.data.amount / 100).toFixed(2)}`);
    }

    return NextResponse.json({ received: true });
  } catch (error) {
    console.error("Erro no webhook LivePix:", error);
    return NextResponse.json(
      { error: error instanceof Error ? error.message : "Erro ao processar webhook" },
      { status: 500 }
    );
  }
}

export async function GET() {
  return NextResponse.json({
    message: "LivePix webhook endpoint. Configure no painel LivePix: https://api.livepix.gg/webhooks",
    events: ["pix.charge.created", "pix.charge.paid", "pix.charge.expired", "pix.charge.cancelled"],
  });
}