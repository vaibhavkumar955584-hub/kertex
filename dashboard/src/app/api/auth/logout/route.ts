import { NextResponse } from "next/server";

export const dynamic = "force-dynamic";

export async function POST(req: Request) {
  const isSecure = new URL(req.url).origin.startsWith("https://");
  const res = new NextResponse(null, { status: 204 });
  res.cookies.set("kertex_session", "", {
    httpOnly: true,
    secure: isSecure,
    sameSite: "lax",
    path: "/",
    maxAge: 0,
  });
  res.cookies.set("kertex_csrf", "", {
    httpOnly: false,
    secure: isSecure,
    sameSite: "lax",
    path: "/",
    maxAge: 0,
  });
  return res;
}
