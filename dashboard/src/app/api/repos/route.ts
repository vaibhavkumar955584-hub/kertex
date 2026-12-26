import { NextRequest, NextResponse } from "next/server";
import { listGitHubReposForOwner } from "@/lib/worker-engine";
import { handleRouteError } from "../_lib/helpers";

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  try {
    const owner =
      req.nextUrl.searchParams.get("owner")?.trim() ||
      process.env.GITHUB_DEFAULT_OWNER?.trim() ||
      "";

    if (!owner) {
      // Zero fake repos: return empty list cleanly until owner is specified or OAuth configured.
      return NextResponse.json([]);
    }

    const repos = await listGitHubReposForOwner(owner);
    return NextResponse.json(repos);
  } catch (err) {
    return handleRouteError(err, "Failed to fetch GitHub repositories");
  }
}
