import crypto from "crypto";
import { NextResponse } from "next/server";
import { apiError } from "../../_lib/helpers";

export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  const clientId = process.env.GOOGLE_CLIENT_ID?.trim();
  const clientSecret = process.env.GOOGLE_CLIENT_SECRET?.trim();
  if (!clientId || !clientSecret) {
    const accept = req.headers.get("accept") || "";
    if (accept.includes("text/html")) {
      const origin = new URL(req.url).origin;
      return NextResponse.redirect(`${origin}/login?error=google_not_configured`);
    }
    return apiError(
      "GOOGLE_OAUTH_NOT_CONFIGURED",
      "Google Sign-In is not configured yet. Add GOOGLE_CLIENT_ID and GOOGLE_CLIENT_SECRET in Vercel environment variables.",
      503,
    );
  }

  const state = crypto.randomBytes(24).toString("base64url");
  const origin = new URL(req.url).origin;
  const redirectUri =
    process.env.GOOGLE_CALLBACK_URL?.trim() || `${origin}/api/auth/google/callback`;

  const params = new URLSearchParams({
    client_id: clientId,
    redirect_uri: redirectUri,
    response_type: "code",
    scope: "openid email profile",
    state,
    prompt: "select_account",
  });

  const res = NextResponse.redirect(`https://accounts.google.com/o/oauth2/v2/auth?${params.toString()}`);
  res.cookies.set("kertex_google_state", state, {
    httpOnly: true,
    secure: origin.startsWith("https://"),
    sameSite: "lax",
    path: "/api/auth/google/callback",
    maxAge: 600,
  });
  return res;
}
