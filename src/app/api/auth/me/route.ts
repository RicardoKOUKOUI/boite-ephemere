import { googleConfigured } from "@/lib/auth";
import { fedapayConfigured } from "@/lib/billing";
import { json, storageFailure } from "@/lib/http";
import { ensureSeedAccounts } from "@/lib/seed-accounts";
import { getCurrentUser } from "@/lib/session";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET() {
  try {
    await ensureSeedAccounts();
    const user = await getCurrentUser();
    return json({
      user,
      google: googleConfigured(),
      payments: fedapayConfigured(),
    });
  } catch (error) {
    return storageFailure(error);
  }
}
