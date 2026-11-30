const EFI_API_URL = process.env.EFI_API_URL ?? "https://api.gerencianet.com.br/v2";
const EFI_SANDBOX = process.env.EFI_SANDBOX === "true";
const SANDBOX_API_URL = "https://api-sandbox.gerencianet.com.br/v2";
const EFI_CLIENT_ID = process.env.EFI_CLIENT_ID;
const EFI_CLIENT_SECRET = process.env.EFI_CLIENT_SECRET;
const EFI_CERT_PATH = process.env.EFI_CERT_PATH;

let accessToken: { token: string; expiresAt: number } | null = null;

export interface EfiCustomer {
  name: string;
  email: string;
  phone?: string;
  cpf?: string;
}

export interface EfiPixCharge {
  calendario: {
    expiracao: number;
  };
  devedor: {
    cpf?: string;
    nome: string;
  };
  valor: {
    original: string;
  };
  chave: string;
  solicitacaoPagador?: string;
}

export interface EfiPixResponse {
  loc: {
    id: number;
    tipoCob: string;
    criacao: string;
    loc: string;
    status: string;
  };
  status: string;
  txid: string;
  pixCopiaECola: string;
  qrcode: string;
  qrcodeBase64: string;
}

export interface EfiChargeResponse {
  charge_id: string;
  link: string;
  status: string;
  total: number;
}

async function getEfiToken(): Promise<string> {
  if (accessToken && Date.now() < accessToken.expiresAt - 60_000) {
    return accessToken.token;
  }

  if (!EFI_CLIENT_ID || !EFI_CLIENT_SECRET) {
    throw new Error("EFI_CLIENT_ID e EFI_CLIENT_SECRET não configurados");
  }

  const baseUrl = EFI_SANDBOX ? SANDBOX_API_URL : EFI_API_URL;
  const auth = Buffer.from(`${EFI_CLIENT_ID}:${EFI_CLIENT_SECRET}`).toString("base64");

  const response = await fetch(`${baseUrl}/auth/token`, {
    method: "POST",
    headers: {
      "Authorization": `Basic ${auth}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({ grant_type: "client_credentials" }),
  });

  const data = await response.json();

  if (!response.ok) {
    throw new Error(data.error_description ?? `Erro EFI auth: ${response.status}`);
  }

  accessToken = {
    token: data.access_token,
    expiresAt: Date.now() + (data.expires_in ?? 3600) * 1000,
  };

  return accessToken.token;
}

async function efiRequest<T>(endpoint: string, options: RequestInit = {}): Promise<T> {
  const token = await getEfiToken();
  const baseUrl = EFI_SANDBOX ? SANDBOX_API_URL : EFI_API_URL;

  console.log(`[EFI] Request: ${baseUrl}${endpoint}`, { method: options.method ?? "GET" });

  const response = await fetch(`${baseUrl}${endpoint}`, {
    ...options,
    headers: {
      "Authorization": `Bearer ${token}`,
      "Content-Type": "application/json",
      ...options.headers,
    },
  });

  const data = await response.json();

  console.log(`[EFI] Response: ${response.status}`, data);

  if (!response.ok) {
    const errorMsg = Array.isArray(data.errors)
      ? data.errors.map((e: { message: string }) => e.message).join(", ")
      : data.error_description ?? `Erro EFI: ${response.status} - ${JSON.stringify(data)}`;
    throw new Error(errorMsg);
  }

  return data as T;
}

export async function createPixCharge(params: {
  cpf?: string;
  name: string;
  email: string;
  value: number;
  description: string;
  pixKey: string;
  returnUrl?: string;
}): Promise<{ pixCopiaECola: string; qrcode: string; qrcodeBase64: string; txid: string; chargeId: string }> {
  const charge: EfiPixCharge = {
    calendario: {
      expiracao: 3600,
    },
    devedor: {
      cpf: params.cpf?.replace(/\D/g, "") || undefined,
      nome: params.name,
    },
    valor: {
      original: params.value.toFixed(2),
    },
    chave: params.pixKey,
    solicitacaoPagador: params.description,
  };

  const response = await efiRequest<{ txid: string; loc: { id: number } }>("/cob", {
    method: "POST",
    body: JSON.stringify(charge),
  });

  const qrcodeResponse = await efiRequest<EfiPixResponse>(`/cob/${response.txid}/qrcode`);

  return {
    pixCopiaECola: qrcodeResponse.pixCopiaECola,
    qrcode: qrcodeResponse.qrcode,
    qrcodeBase64: qrcodeResponse.qrcodeBase64,
    txid: response.txid,
    chargeId: response.loc.id.toString(),
  };
}

export async function getPixCharge(txid: string): Promise<EfiPixResponse> {
  return efiRequest<EfiPixResponse>(`/cob/${txid}`);
}

export async function createCharge(params: {
  items: Array<{ name: string; value: number; amount: number }>;
  shipping?: { name: string; value: number };
  metadata?: {
    custom_id?: string;
    notification_url?: string;
  };
}): Promise<EfiChargeResponse> {
  const charge = {
    items: params.items,
    shipping: params.shipping,
    metadata: params.metadata,
  };

  return efiRequest<EfiChargeResponse>("/charge", {
    method: "POST",
    body: JSON.stringify(charge),
  });
}