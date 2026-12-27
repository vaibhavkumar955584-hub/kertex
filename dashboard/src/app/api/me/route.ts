import { NextResponse } from "next/server";
import { ensureSchema } from "@/lib/db";
import { getSessionUser } from "@/lib/session";
import { handleRouteError } from "../_lib/helpers";

export const dynamic = "force-dynamic";

export async function GET() {
  try {
    await ensureSchema();
    const sessionUser = await getSessionUser();
    if (sessionUser) {
      return NextResponse.json({ ...sessionUser, authenticated: true });
    }
    return NextResponse.json({ authenticated: false, user: null });
  } catch (err) {
    return handleRouteError(err, "Failed to load current user");
  }
}
