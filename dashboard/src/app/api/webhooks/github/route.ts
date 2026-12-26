import crypto from "crypto";
import { NextRequest, NextResponse } from "next/server";
import { hashToken, verifyWebhookSignature } from "@/lib/crypto";
import { ensureSchema, getDb } from "@/lib/db";
import { runDeployment } from "@/lib/worker-engine";
import { apiError, handleRouteError } from "../../_lib/helpers";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

export async function POST(req: NextRequest) {
  try {
    await ensureSchema();
    const rawBody = await req.text();
    const signature = req.headers.get("x-hub-signature-256");
    const deliveryId = req.headers.get("x-github-delivery")?.trim() || crypto.randomUUID();
    const eventType = req.headers.get("x-github-event")?.trim() || "unknown";

    if (!verifyWebhookSignature(rawBody, signature)) {
      return apiError("INVALID_SIGNATURE", "Webhook HMAC-SHA256 signature verification failed.", 401);
    }

    const payloadSha = hashToken(rawBody);
    const sql = getDb();

    let payload: Record<string, unknown>;
    try {
      payload = JSON.parse(rawBody) as Record<string, unknown>;
    } catch {
      return apiError("INVALID_JSON", "Webhook body must be valid JSON.", 400);
    }

    const repoObj = payload.repository as { full_name?: string } | undefined;
    const repoFullName = repoObj?.full_name ? String(repoObj.full_name) : null;

    // Claim delivery_id atomically BEFORE running any build so concurrent retries cannot race.
    const claimed = (await sql`
      INSERT INTO webhook_deliveries (delivery_id, event_type, repo_full_name, payload_sha256, outcome)
      VALUES (${deliveryId}, ${eventType}, ${repoFullName}, ${payloadSha}, 'PROCESSING')
      ON CONFLICT (delivery_id) DO NOTHING
      RETURNING delivery_id
    `) as { delivery_id: string }[];

    if (claimed.length === 0) {
      const existing = (await sql`
        SELECT outcome FROM webhook_deliveries WHERE delivery_id = ${deliveryId} LIMIT 1
      `) as { outcome: string }[];
      return NextResponse.json({
        ok: true,
        duplicate: true,
        deliveryId,
        outcome: existing[0]?.outcome ?? "DUPLICATE",
      });
    }

    const recordDelivery = async (outcome: string) => {
      await sql`
        UPDATE webhook_deliveries
        SET outcome = ${outcome}
        WHERE delivery_id = ${deliveryId}
      `;
    };

    if (eventType === "ping") {
      await recordDelivery("PING_OK");
      return NextResponse.json({ ok: true, outcome: "PING_OK" });
    }

    if (eventType !== "push") {
      await recordDelivery(`IGNORED_EVENT_${eventType.toUpperCase()}`);
      return NextResponse.json({ ok: true, outcome: `IGNORED_EVENT_${eventType.toUpperCase()}` });
    }

    // Ignore deleted branches
    if (payload.deleted === true) {
      await recordDelivery("IGNORED_DELETED_BRANCH");
      return NextResponse.json({ ok: true, outcome: "IGNORED_DELETED_BRANCH" });
    }

    const ref = String(payload.ref ?? "");
    // Ignore tags and non-branch refs
    if (!ref.startsWith("refs/heads/")) {
      await recordDelivery("IGNORED_NON_BRANCH_REF");
      return NextResponse.json({ ok: true, outcome: "IGNORED_NON_BRANCH_REF" });
    }

    const branch = ref.slice("refs/heads/".length);
    const headCommit = payload.head_commit as { id?: string; message?: string } | undefined;
    const commitSha = headCommit?.id ? String(headCommit.id).slice(0, 40) : null;
    const commitMessage = headCommit?.message ? String(headCommit.message).split("\n")[0].slice(0, 500) : "";

    // Ignore commits containing [skip ci] or [ci skip]
    if (/\[(skip ci|ci skip)\]/i.test(commitMessage)) {
      await recordDelivery("IGNORED_SKIP_CI");
      return NextResponse.json({ ok: true, outcome: "IGNORED_SKIP_CI" });
    }

    if (!repoFullName) {
      await recordDelivery("IGNORED_MISSING_REPO");
      return NextResponse.json({ ok: true, outcome: "IGNORED_MISSING_REPO" });
    }

    const projects = (await sql`
      SELECT id, default_branch, auto_deploy
      FROM projects
      WHERE LOWER(repo_full_name) = LOWER(${repoFullName})
    `) as { id: string; default_branch: string; auto_deploy: boolean }[];

    if (projects.length === 0) {
      await recordDelivery("NO_MATCHING_PROJECT");
      return NextResponse.json({ ok: true, outcome: "NO_MATCHING_PROJECT" });
    }

    const triggeredIds: string[] = [];
    for (const proj of projects) {
      if (!proj.auto_deploy) continue;
      if (proj.default_branch !== branch) continue;

      const seqRows = (await sql`
        SELECT COALESCE(MAX(seq), 0) + 1 AS next_seq
        FROM deployments WHERE project_id = ${proj.id}::uuid
      `) as { next_seq: number | string }[];
      const nextSeq = Number(seqRows[0]?.next_seq ?? 1);
      const deploymentId = crypto.randomUUID();

      await sql`
        INSERT INTO deployments (
          id, project_id, seq, status, trigger_source, branch, commit_sha, commit_message
        )
        VALUES (
          ${deploymentId}::uuid, ${proj.id}::uuid, ${nextSeq}, 'QUEUED',
          'GITHUB_PUSH', ${branch}, ${commitSha}, ${commitMessage}
        )
      `;
      await runDeployment(deploymentId);
      triggeredIds.push(deploymentId);
    }

    const outcome = triggeredIds.length > 0 ? "DEPLOYMENTS_TRIGGERED" : "IGNORED_AUTO_DEPLOY_OR_BRANCH";
    await recordDelivery(outcome);

    return NextResponse.json({ ok: true, outcome, deploymentIds: triggeredIds }, { status: 202 });
  } catch (err) {
    return handleRouteError(err, "Failed to process GitHub webhook");
  }
}
