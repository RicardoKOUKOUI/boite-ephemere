import { googleConfigured } from "@/lib/auth";
import { fedapayConfigured } from "@/lib/billing";
import { json, storageFailure } from "@/lib/http";
import { getCurrentUser } from "@/lib/session";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET() {
  try {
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
