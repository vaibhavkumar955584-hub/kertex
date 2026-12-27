import { NextRequest, NextResponse } from "next/server";
import { getSessionUser } from "@/lib/session";
import { listGitHubReposForOwner } from "@/lib/worker-engine";
import { apiError, handleRouteError } from "../_lib/helpers";

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  try {
    const sessionUser = await getSessionUser();
    const githubOwner = sessionUser?.githubId != null ? sessionUser.login : "";
    const owner =
      req.nextUrl.searchParams.get("owner")?.trim() ||
      githubOwner ||
      process.env.GITHUB_DEFAULT_OWNER?.trim() ||
      "";

    if (!owner) {
      // Zero fake repos: return empty list cleanly until owner is specified or GitHub is connected.
      return NextResponse.json([]);
    }

    const repos = await listGitHubReposForOwner(owner);
    return NextResponse.json(repos);
  } catch (err) {
    const msg = err instanceof Error ? err.message : "";
    if (msg.toLowerCase().includes("rate limit") || msg.includes("429")) {
      return apiError(
        "GITHUB_RATE_LIMIT",
        "GitHub API rate limit reached. Try again shortly or paste a repository URL directly.",
        429,
      );
    }
    return handleRouteError(err, "Failed to fetch GitHub repositories");
  }
}
