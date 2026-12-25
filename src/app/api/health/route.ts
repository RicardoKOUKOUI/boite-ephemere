import { storageMode } from "@/lib/db";
import { pingGuerrilla } from "@/lib/email/guerrilla";
import { pingMailTm } from "@/lib/email/mailtm";
import { json } from "@/lib/http";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET() {
  const mailtm = await pingMailTm();
  const guerrilla = mailtm.ok ? false : await pingGuerrilla();
  return json({
    ok: mailtm.ok || guerrilla,
    provider: mailtm.ok ? "mailtm" : guerrilla ? "guerrilla" : "mailtm",
    domain: mailtm.domain ?? null,
    fallback: guerrilla,
    storage: storageMode(),
  });
}
