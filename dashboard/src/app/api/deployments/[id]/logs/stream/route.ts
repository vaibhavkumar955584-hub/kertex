import { NextRequest } from "next/server";
import { ensureSchema, getDb, isUuid } from "@/lib/db";
import { apiError, getAuthenticatedWorkspaceUser, handleRouteError } from "../../../../_lib/helpers";

export const dynamic = "force-dynamic";

export async function GET(
  _req: NextRequest,
  context: { params: Promise<{ id: string }> },
) {
  try {
    await ensureSchema();
    const { id } = await context.params;
    if (!isUuid(id)) {
      return apiError("DEPLOYMENT_NOT_FOUND", `Deployment '${id}' was not found.`, 404);
    }

    const user = await getAuthenticatedWorkspaceUser();
    const sql = getDb();

    const depRows = (await sql`
      SELECT d.id, d.status
      FROM deployments d
      JOIN projects p ON p.id = d.project_id
      WHERE d.id = ${id}::uuid AND p.user_id = ${user.id}::uuid
      LIMIT 1
    `) as { id: string; status: string }[];

    if (depRows.length === 0) {
      return apiError("DEPLOYMENT_NOT_FOUND", `Deployment '${id}' was not found.`, 404);
    }

    const logRows = (await sql`
      SELECT line_number, stream, message
      FROM build_logs
      WHERE deployment_id = ${id}::uuid
      ORDER BY line_number ASC
    `) as { line_number: number; stream: string; message: string }[];

    const status = depRows[0].status;
    const encoder = new TextEncoder();

    const stream = new ReadableStream({
      start(controller) {
        for (const row of logRows) {
          const payload = JSON.stringify({
            lineNumber: row.line_number,
            stream: row.stream,
            message: row.message,
          });
          controller.enqueue(encoder.encode(`event: log\ndata: ${payload}\n\n`));
        }
        controller.enqueue(
          encoder.encode(`event: done\ndata: ${JSON.stringify({ status })}\n\n`),
        );
        controller.close();
      },
    });

    return new Response(stream, {
      status: 200,
      headers: {
        "Content-Type": "text/event-stream; charset=utf-8",
        "Cache-Control": "no-cache, no-transform",
        Connection: "keep-alive",
      },
    });
  } catch (err) {
    return handleRouteError(err, "Failed to stream deployment logs");
  }
}
