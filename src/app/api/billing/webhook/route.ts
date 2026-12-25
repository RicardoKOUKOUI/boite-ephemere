import { settlePayment, settlePaymentByProviderRef } from "@/lib/billing";
import { json } from "@/lib/http";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  try {
    const body = (await request.json().catch(() => ({}))) as {
      id?: number | string;
      entity?: { id?: number | string };
      data?: { id?: number | string };
      custom_metadata?: { paymentId?: string };
    };
    const paymentId = body.custom_metadata?.paymentId;
    const providerRef = String(body.id ?? body.entity?.id ?? body.data?.id ?? "");
    const result = paymentId
      ? await settlePayment(paymentId)
      : providerRef
        ? await settlePaymentByProviderRef(providerRef)
        : "missing";
    return json({ ok: result === "paid", status: result });
  } catch {
    return json({ ok: false }, 500);
  }
}
