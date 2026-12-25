import { cookies } from "next/headers";
import { NextResponse } from "next/server";
import { appOrigin, googleConfigured, normalizeEmail, upsertGoogleUser } from "@/lib/auth";
import { createUserSession } from "@/lib/session";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const origin = appOrigin(request);
  const fail = (reason: string) => NextResponse.redirect(`${origin}/?connexion=${reason}`);

  try {
    if (!googleConfigured()) return fail("google-indisponible");

    const url = new URL(request.url);
    const code = url.searchParams.get("code");
    const state = url.searchParams.get("state");
    const jar = await cookies();
    const expected = jar.get("be_oauth")?.value;
    jar.set("be_oauth", "", { path: "/", maxAge: 0 });
    if (!code || !state || !expected || state !== expected) return fail("google-refuse");

    const redirectUri = `${origin}/api/auth/google/callback`;
    const tokenResponse = await fetch("https://oauth2.googleapis.com/token", {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({
        code,
        client_id: process.env.GOOGLE_CLIENT_ID!.trim(),
        client_secret: process.env.GOOGLE_CLIENT_SECRET!.trim(),
        redirect_uri: redirectUri,
        grant_type: "authorization_code",
      }),
    });
    const token = (await tokenResponse.json()) as { access_token?: string };
    if (!tokenResponse.ok || !token.access_token) return fail("google-refuse");

    const profileResponse = await fetch("https://www.googleapis.com/oauth2/v3/userinfo", {
      headers: { Authorization: `Bearer ${token.access_token}` },
    });
    const profile = (await profileResponse.json()) as {
      sub?: string;
      email?: string;
      email_verified?: boolean;
      name?: string;
    };
    if (!profileResponse.ok || !profile.sub || !profile.email || profile.email_verified === false) {
      return fail("google-refuse");
    }

    const user = await upsertGoogleUser({
      googleSub: profile.sub,
      email: normalizeEmail(profile.email),
      name: profile.name ?? null,
    });
    if (user.disabled) return fail("compte-desactive");
    await createUserSession(user.id, request);
    return NextResponse.redirect(`${origin}/?connexion=ok`);
  } catch {
    return fail("google-refuse");
  }
}
