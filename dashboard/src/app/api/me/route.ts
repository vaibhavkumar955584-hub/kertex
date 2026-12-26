import { NextResponse } from "next/server";
import { ensureSchema, ensureWorkspaceUser } from "@/lib/db";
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
    const workspaceUser = await ensureWorkspaceUser();
    return NextResponse.json({ ...workspaceUser, authenticated: false });
  } catch (err) {
    return handleRouteError(err, "Failed to load current user");
  }
}
