import { storageMode } from "@/lib/db";
import { pingMailTm } from "@/lib/email/mailtm";
import { json } from "@/lib/http";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET() {
  const provider = await pingMailTm();
  return json({
    ok: provider.ok,
    provider: "mailtm",
    domain: provider.domain ?? null,
    storage: storageMode(),
  });
}
