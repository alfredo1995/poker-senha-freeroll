const LIVEPIX_API_URL = process.env.LIVEPIX_API_URL ?? "https://api.livepix.gg";
const LIVEPIX_CLIENT_ID = process.env.LIVEPIX_CLIENT_ID;
const LIVEPIX_CLIENT_SECRET = process.env.LIVEPIX_CLIENT_SECRET;

interface LivePixToken {
  access_token: string;
  expires_at: number;
  token_type: string;
  scope: string;
}

let cachedToken: LivePixToken | null = null;

async function getAccessToken(): Promise<string> {
  if (cachedToken && Date.now() < cachedToken.expires_at - 60_000) {
    return cachedToken.access_token;
  }

  if (!LIVEPIX_CLIENT_ID || !LIVEPIX_CLIENT_SECRET) {
    throw new Error("LIVEPIX_CLIENT_ID e LIVEPIX_CLIENT_SECRET não configurados");
  }

  const auth = Buffer.from(`${LIVEPIX_CLIENT_ID}:${LIVEPIX_CLIENT_SECRET}`).toString("base64");

  const response = await fetch(`${LIVEPIX_API_URL}/oauth/token`, {
    method: "POST",
    headers: {
      "Authorization": `Basic ${auth}`,
      "Content-Type": "application/x-www-form-urlencoded",
      "Accept": "application/json",
    },
    body: new URLSearchParams({
      grant_type: "client_credentials",
      scope: "pix.read pix.write webhook.read webhook.write",
    }),
  });

  const data = await response.json();

  if (!response.ok) {
    throw new Error(data.error_description ?? data.message ?? `Erro LivePix auth: ${response.status}`);
  }

  cachedToken = {
    access_token: data.access_token,
    expires_at: Date.now() + (data.expires_in ?? 3600) * 1000,
    token_type: data.token_type ?? "Bearer",
    scope: data.scope ?? "",
  };

  return cachedToken.access_token;
}

async function livePixRequest<T>(endpoint: string, options: RequestInit = {}): Promise<T> {
  const token = await getAccessToken();

  const response = await fetch(`${LIVEPIX_API_URL}${endpoint}`, {
    ...options,
    headers: {
      "Authorization": `Bearer ${token}`,
      "Content-Type": "application/json",
      "Accept": "application/json",
      ...options.headers,
    },
  });

  const data = await response.json();

  if (!response.ok) {
    const errorMsg = data.message ?? data.error ?? `Erro LivePix: ${response.status} - ${JSON.stringify(data)}`;
    throw new Error(errorMsg);
  }

  return data as T;
}

export interface LivePixChargeRequest {
  amount: number;
  description: string;
  payer: {
    name: string;
    email: string;
    document?: string;
  };
  external_id?: string;
  expires_in?: number;
}

export interface LivePixChargeResponse {
  id: string;
  status: string;
  amount: number;
  description: string;
  pix_code: string;
  pix_qr_code: string;
  pix_qr_code_base64: string;
  expires_at: string;
  created_at: string;
  payer: {
    name: string;
    email: string;
    document?: string;
  };
}

export async function createPixCharge(params: {
  name: string;
  email: string;
  cpf?: string;
  value: number;
  description: string;
}): Promise<{ chargeId: string; pixCopiaECola: string; qrcodeBase64: string }> {
  const chargeRequest: LivePixChargeRequest = {
    amount: Math.round(params.value * 100),
    description: params.description,
    payer: {
      name: params.name,
      email: params.email,
      document: params.cpf?.replace(/\D/g, ""),
    },
    external_id: `donation_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`,
    expires_in: 3600,
  };

  const response = await livePixRequest<LivePixChargeResponse>("/v1/pix/charges", {
    method: "POST",
    body: JSON.stringify(chargeRequest),
  });

  return {
    chargeId: response.id,
    pixCopiaECola: response.pix_code,
    qrcodeBase64: response.pix_qr_code_base64,
  };
}

export async function getCharge(chargeId: string): Promise<LivePixChargeResponse> {
  return livePixRequest<LivePixChargeResponse>(`/v1/pix/charges/${chargeId}`);
}

export interface LivePixWebhookEvent {
  event: string;
  data: LivePixChargeResponse;
  timestamp: string;
}

import { createHmac, timingSafeEqual } from "node:crypto";

export function verifyWebhookSignature(payload: string, signature: string): boolean {
  const expectedSignature = createHmac("sha256", LIVEPIX_CLIENT_SECRET ?? "")
    .update(payload)
    .digest("hex");
  return timingSafeEqual(Buffer.from(signature), Buffer.from(expectedSignature));
}