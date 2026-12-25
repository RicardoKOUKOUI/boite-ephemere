import { randomUUID } from "node:crypto";
import { findUserById, isProActive } from "./auth";
import { sql } from "./db";
import { PRO_PLANS, type ProPlanId } from "./plans";

type PaymentRow = {
  id: string;
  user_id: string;
  session_id: string | null;
  provider: string;
  provider_ref: string | null;
  plan: string;
  amount: number;
  currency: string;
  status: string;
};

function fedapayBase(): string {
  return process.env.FEDAPAY_ENV === "live"
    ? "https://api.fedapay.com/v1"
    : "https://sandbox-api.fedapay.com/v1";
}

export function fedapayConfigured(): boolean {
  return Boolean(process.env.FEDAPAY_SECRET_KEY?.trim());
}

async function fedapayFetch<T>(path: string, init?: RequestInit): Promise<T> {
  const key = process.env.FEDAPAY_SECRET_KEY?.trim();
  if (!key) throw new Error("FEDAPAY_SECRET_KEY manquant");
  const response = await fetch(`${fedapayBase()}${path}`, {
    ...init,
    headers: {
      Authorization: `Bearer ${key}`,
      "Content-Type": "application/json",
      Accept: "application/json",
      ...(init?.headers ?? {}),
    },
    cache: "no-store",
    signal: AbortSignal.timeout(15_000),
  });
  const data = (await response.json().catch(() => ({}))) as T & { message?: string };
  if (!response.ok) {
    throw new Error(data.message || "Le paiement FedaPay a échoué");
  }
  return data;
}

export async function createCheckout(input: {
  userId: string;
  sessionId: string;
  email: string;
  name?: string | null;
  plan: ProPlanId;
  origin: string;
}): Promise<{ paymentId: string; url: string }> {
  if (!fedapayConfigured()) {
    throw new Error("PAYMENT_NOT_CONFIGURED");
  }

  const plan = PRO_PLANS[input.plan];
  const paymentId = randomUUID();
  await sql(
    `insert into payments (id, user_id, session_id, provider, plan, amount, currency, status)
     values ($1, $2, $3, 'fedapay', $4, $5, 'XOF', 'pending')`,
    [paymentId, input.userId, input.sessionId, plan.id, plan.amountXof],
  );

  const created = await fedapayFetch<{ id?: number; v1?: { id?: number } }>("/transactions", {
    method: "POST",
    body: JSON.stringify({
      description: `${plan.label} Boîte Éphémère`,
      amount: plan.amountXof,
      currency: { iso: "XOF" },
      callback_url: `${input.origin}/api/billing/retour?payment=${paymentId}`,
      custom_metadata: { paymentId, userId: input.userId, plan: plan.id },
      customer: {
        email: input.email,
        firstname: input.name?.split(" ")[0] || "Client",
        lastname: input.name?.split(" ").slice(1).join(" ") || "Boite",
      },
    }),
  });

  const transactionId = created.id ?? created.v1?.id;
  if (!transactionId) throw new Error("Transaction FedaPay introuvable");

  await sql("update payments set provider_ref = $1 where id = $2", [
    String(transactionId),
    paymentId,
  ]);

  const token = await fedapayFetch<{ token?: string; url?: string; v1?: { token?: string; url?: string } }>(
    `/transactions/${transactionId}/token`,
    { method: "POST" },
  );
  const url = token.url ?? token.v1?.url;
  if (!url) throw new Error("Lien de paiement FedaPay introuvable");
  return { paymentId, url };
}

async function activatePro(userId: string, planId: ProPlanId): Promise<void> {
  const user = await findUserById(userId);
  if (!user) return;
  const plan = PRO_PLANS[planId];
  const now = Date.now();
  const currentExpiry = user.plan_expires_at ? new Date(user.plan_expires_at).getTime() : 0;
  const start = isProActive(user) && currentExpiry > now ? currentExpiry : now;
  const expires = new Date(start + plan.days * 24 * 60 * 60 * 1000).toISOString();
  await sql("update users set plan = 'pro', plan_expires_at = $1 where id = $2", [expires, userId]);
  await sql("update sessions set plan = 'pro' where user_id = $1", [userId]);
}

export async function settlePayment(paymentId: string): Promise<"paid" | "pending" | "missing"> {
  const rows = await sql<PaymentRow>("select * from payments where id = $1", [paymentId]);
  const payment = rows[0];
  if (!payment) return "missing";
  if (payment.status === "paid") return "paid";
  if (!payment.provider_ref || !fedapayConfigured()) return "pending";

  const remote = await fedapayFetch<{
    status?: string;
    v1?: { status?: string };
    transaction?: { status?: string };
  }>(`/transactions/${payment.provider_ref}`);
  const status = remote.status ?? remote.v1?.status ?? remote.transaction?.status ?? "";
  if (status !== "approved" && status !== "transferred") return "pending";

  await sql(
    "update payments set status = 'paid', paid_at = now() where id = $1 and status <> 'paid'",
    [payment.id],
  );
  if (payment.plan === "pro-mensuel" || payment.plan === "pro-annuel") {
    await activatePro(payment.user_id, payment.plan);
  }
  return "paid";
}

export async function settlePaymentByProviderRef(providerRef: string): Promise<"paid" | "pending" | "missing"> {
  const rows = await sql<{ id: string }>(
    "select id from payments where provider = 'fedapay' and provider_ref = $1",
    [providerRef],
  );
  if (!rows[0]) return "missing";
  return settlePayment(rows[0].id);
}
