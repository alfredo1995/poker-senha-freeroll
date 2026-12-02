const ASAAS_API_URL = process.env.ASAAS_API_URL ?? "https://api.asaas.com/v3";
const ASAAS_ACCESS_TOKEN = process.env.ASAAS_ACCESS_TOKEN ?? "$aact_prod_000MzkwODA2MWY2OGM3MWRlMDU2NWM3MzJlNzZmNGZhZGY6OjU1YjMwZmMxLThjZDktNDdjMC05NGMzLWFiYjQzY2Y5NWQwZjo6JGFhY2hfMTlmMzFkYzgtNDhjMy00YjY0LWIxZGYtODVjZjg3OWE0Y2Mw";

export interface AsaasCustomer {
  name: string;
  email: string;
  phone?: string;
  cpfCnpj?: string;
  postalCode?: string;
  addressNumber?: string;
  addressComplement?: string;
}

export interface AsaasPixCharge {
  customer: string;
  billingType: "PIX";
  value: number;
  dueDate: string;
  description: string;
  externalReference?: string;
}

export interface AsaasPixResponse {
  id: string;
  customer: string;
  value: number;
  billingType: "PIX";
  status: string;
  dueDate: string;
  description: string;
  pixTransaction: {
    payload: string;
    qrCode: string;
    expiresAt: string;
  };
}

export interface AsaasCheckoutResponse {
  id: string;
  url: string;
  status: string;
  value: number;
  billingType: "PIX" | "CREDIT_CARD" | "BOLETO";
  description: string;
  returnUrl: string;
}

export interface AsaasCustomerResponse {
  id: string;
  name: string;
  email: string;
  phone?: string;
  cpfCnpj?: string;
}

async function asaasRequest<T>(endpoint: string, options: RequestInit = {}): Promise<T> {
  if (!ASAAS_ACCESS_TOKEN) {
    throw new Error("ASAAS_ACCESS_TOKEN não configurado");
  }

  const response = await fetch(`${ASAAS_API_URL}${endpoint}`, {
    ...options,
    headers: {
      "Content-Type": "application/json",
      "access_token": ASAAS_ACCESS_TOKEN,
      ...options.headers,
    },
  });

  const data = await response.json();

  if (!response.ok) {
    throw new Error(data.errors?.[0]?.description ?? `Erro Asaas: ${response.status}`);
  }

  return data as T;
}

export async function findOrCreateCustomer(customer: AsaasCustomer): Promise<string> {
  const existing = await asaasRequest<AsaasCustomerResponse[]>(
    `/customers?email=${encodeURIComponent(customer.email)}`
  );

  if (existing.length > 0) {
    return existing[0].id;
  }

  const created = await asaasRequest<AsaasCustomerResponse>("/customers", {
    method: "POST",
    body: JSON.stringify(customer),
  });

  return created.id;
}

export async function createPixCharge(charge: AsaasPixCharge): Promise<AsaasPixResponse> {
  const payment = await asaasRequest<AsaasPixResponse>("/payments", {
    method: "POST",
    body: JSON.stringify(charge),
  });

  // Asaas may return pixTransaction as null on creation; fetch the PIX payload explicitly
  if (!payment.pixTransaction || !payment.pixTransaction.payload) {
    // Try the dedicated PIX endpoint with visualizar=true to force generation
    const pixResponse = await fetch(
      `${ASAAS_API_URL}/payments/${payment.id}/pix?visualizar=true`,
      {
        headers: {
          "Content-Type": "application/json",
          "access_token": ASAAS_ACCESS_TOKEN ?? "",
        },
      }
    );

    if (pixResponse.ok) {
      const pixText = await pixResponse.text();
      if (pixText) {
        try {
          const pix = JSON.parse(pixText);
          payment.pixTransaction = {
            payload: pix.payload,
            qrCode: pix.qrCode,
            expiresAt: pix.expiresAt,
          };
        } catch {
          // empty or invalid JSON, ignore
        }
      }
    }

    // If still no pixTransaction, try getPixCharge which may include it
    if (!payment.pixTransaction || !payment.pixTransaction.payload) {
      const fullCharge = await getPixCharge(payment.id);
      if (fullCharge.pixTransaction) {
        payment.pixTransaction = fullCharge.pixTransaction;
      }
    }

    // Last resort: if payment has no pixTransaction at all, throw a clear error
    if (!payment.pixTransaction || !payment.pixTransaction.payload) {
      throw new Error(
        `Asaas não retornou payload PIX para a cobrança ${payment.id} (status: ${payment.status})`
      );
    }
  }

  return payment;
}

export async function getPixCharge(id: string): Promise<AsaasPixResponse> {
  return asaasRequest<AsaasPixResponse>(`/payments/${id}`);
}

export async function deletePixCharge(id: string): Promise<void> {
  await asaasRequest<void>(`/payments/${id}`, { method: "DELETE" });
}

export async function createCheckout(params: {
  customer: string;
  billingType: "PIX" | "CREDIT_CARD" | "BOLETO";
  value: number;
  description: string;
  returnUrl: string;
  externalReference?: string;
}): Promise<AsaasCheckoutResponse> {
  return asaasRequest<AsaasCheckoutResponse>("/checkouts", {
    method: "POST",
    body: JSON.stringify(params),
  });
}