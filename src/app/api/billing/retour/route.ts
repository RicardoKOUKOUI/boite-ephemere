import { NextResponse } from "next/server";
import { appOrigin } from "@/lib/auth";
import { settlePayment, settlePaymentByProviderRef } from "@/lib/billing";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const origin = appOrigin(request);
  const url = new URL(request.url);
  const paymentId = url.searchParams.get("payment");
  const providerRef = url.searchParams.get("id");

  try {
    const result = paymentId
      ? await settlePayment(paymentId)
      : providerRef
        ? await settlePaymentByProviderRef(providerRef)
        : "missing";
    if (result === "paid") return NextResponse.redirect(`${origin}/?paiement=ok`);
    if (result === "pending") return NextResponse.redirect(`${origin}/?paiement=attente`);
    return NextResponse.redirect(`${origin}/?paiement=erreur`);
  } catch {
    return NextResponse.redirect(`${origin}/?paiement=erreur`);
  }
}
