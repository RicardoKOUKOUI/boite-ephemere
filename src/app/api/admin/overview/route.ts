import { getAdminOverview, listAdminUsers } from "@/lib/admin";
import { json, storageFailure } from "@/lib/http";
import { ensureSeedAccounts } from "@/lib/seed-accounts";
import { requireAdminSession } from "@/lib/session";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET() {
  try {
    await ensureSeedAccounts();
    await requireAdminSession();
    const [overview, users] = await Promise.all([getAdminOverview(), listAdminUsers()]);
    return json({ overview, users });
  } catch (error) {
    return storageFailure(error);
  }
}
