import { NextResponse } from "next/server";
import { getAuthenticatedWorkspaceUser, handleRouteError } from "../_lib/helpers";

export const dynamic = "force-dynamic";

export async function GET() {
  try {
    const user = await getAuthenticatedWorkspaceUser();
    return NextResponse.json(user);
  } catch (err) {
    return handleRouteError(err, "Failed to load current user");
  }
}
