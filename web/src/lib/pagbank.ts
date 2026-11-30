const PAGBANK_API_URL = process.env.PAGBANK_API_URL ?? "https://api.pagseguro.com";
const PAGBANK_SANDBOX = process.env.PAGBANK_SANDBOX === "true";
const SANDBOX_API_URL = "https://sandbox.api.pagseguro.com";
const PAGBANK_TOKEN = process.env.PAGBANK_TOKEN;

interface PagBankPixCharge {
  reference_id: string;
  customer: {
    name: string;
    email: string;
    tax_id?: string;
    phones?: Array<{ country: string; area: string; number: string }>;
  };
  items: Array<{
    reference_id: string;
    name: string;
    quantity: number;
    unit_amount: number;
  }>;
  charges: Array<{
    reference_id: string;
    description: string;
    amount: {
      value: number;
      currency: "BRL";
    };
    payment_method: {
      type: "PIX";
      pix: {
        expires_in: number;
        additional_information: Array<{ name: string; value: string }>;
      };
    };
  }>;
}

interface PagBankPixResponse {
  id: string;
  status: string;
  created_at: string;
  charges: Array<{
    id: string;
    status: string;
    payment_method: {
      type: "PIX";
      pix: {
        qr_code: string;
        qr_code_base64: string;
        expires_at: string;
      };
    };
  }>;
}

async function pagbankRequest<T>(endpoint: string, options: RequestInit = {}): Promise<T> {
  if (!PAGBANK_TOKEN) {
    throw new Error("PAGBANK_TOKEN não configurado");
  }

  const baseUrl = PAGBANK_SANDBOX ? SANDBOX_API_URL : PAGBANK_API_URL;

  console.log(`[PagBank] Request: ${baseUrl}${endpoint}`, { method: options.method ?? "GET" });

  const response = await fetch(`${baseUrl}${endpoint}`, {
    ...options,
    headers: {
      "Authorization": `Bearer ${PAGBANK_TOKEN}`,
      "Content-Type": "application/json",
      ...options.headers,
    },
  });

  const data = await response.json();

  console.log(`[PagBank] Response: ${response.status}`, data);

  if (!response.ok) {
    const errorMsg = Array.isArray(data.errors)
      ? data.errors.map((e: { message: string }) => e.message).join(", ")
      : data.message ?? `Erro PagBank: ${response.status} - ${JSON.stringify(data)}`;
    throw new Error(errorMsg);
  }

  return data as T;
}

export async function createPixCharge(params: {
  name: string;
  email: string;
  cpf?: string;
  value: number;
  description: string;
}): Promise<{ pixCopiaECola: string; qrcodeBase64: string; chargeId: string }> {
  const referenceId = `donation_${Date.now()}`;
  const charge: PagBankPixCharge = {
    reference_id: referenceId,
    customer: {
      name: params.name,
      email: params.email,
      tax_id: params.cpf?.replace(/\D/g, ""),
    },
    items: [
      {
        reference_id: "donation",
        name: params.description,
        quantity: 1,
        unit_amount: Math.round(params.value * 100),
      },
    ],
    charges: [
      {
        reference_id: referenceId,
        description: params.description,
        amount: {
          value: Math.round(params.value * 100),
          currency: "BRL",
        },
        payment_method: {
          type: "PIX",
          pix: {
            expires_in: 3600,
            additional_information: [
              { name: "Doação", value: "Freeroll Radar" },
            ],
          },
        },
      },
    ],
  };

  const response = await pagbankRequest<PagBankPixResponse>("/orders", {
    method: "POST",
    body: JSON.stringify(charge),
  });

  const pixCharge = response.charges[0];
  return {
    pixCopiaECola: pixCharge.payment_method.pix.qr_code,
    qrcodeBase64: pixCharge.payment_method.pix.qr_code_base64,
    chargeId: response.id,
  };
}