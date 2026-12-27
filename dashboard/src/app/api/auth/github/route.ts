import crypto from "crypto";
import { NextResponse } from "next/server";
import { apiError } from "../../_lib/helpers";

export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  const clientId = process.env.GITHUB_APP_CLIENT_ID?.trim();
  const clientSecret = process.env.GITHUB_APP_CLIENT_SECRET?.trim();
  if (!clientId || !clientSecret) {
    const accept = req.headers.get("accept") || "";
    if (accept.includes("text/html")) {
      const origin = new URL(req.url).origin;
      return NextResponse.redirect(`${origin}/login?error=github_not_configured`);
    }
    return apiError(
      "GITHUB_OAUTH_NOT_CONFIGURED",
      "GitHub OAuth is not configured yet on this deployment. Add GITHUB_APP_CLIENT_ID and GITHUB_APP_CLIENT_SECRET in Vercel.",
      503,
    );
  }

  const state = crypto.randomBytes(24).toString("base64url");
  const origin = new URL(req.url).origin;
  const callbackUrl =
    process.env.GITHUB_CALLBACK_URL?.trim() || `${origin}/api/auth/github/callback`;

  const authorizeUrl =
    `https://github.com/login/oauth/authorize` +
    `?client_id=${encodeURIComponent(clientId)}` +
    `&redirect_uri=${encodeURIComponent(callbackUrl)}` +
    `&state=${encodeURIComponent(state)}` +
    `&scope=${encodeURIComponent("read:user user:email")}`;

  const res = NextResponse.redirect(authorizeUrl);
  res.cookies.set("kertex_oauth_state", state, {
    httpOnly: true,
    secure: origin.startsWith("https://"),
    sameSite: "lax",
    path: "/api/auth/github/callback",
    maxAge: 600,
  });
  return res;
}
