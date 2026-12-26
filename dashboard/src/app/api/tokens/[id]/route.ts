import { NextRequest, NextResponse } from "next/server";
import { ensureSchema, getDb, isUuid } from "@/lib/db";
import { apiError, getAuthenticatedWorkspaceUser, handleRouteError } from "../../_lib/helpers";

export const dynamic = "force-dynamic";

export async function DELETE(
  _req: NextRequest,
  context: { params: Promise<{ id: string }> },
) {
  try {
    await ensureSchema();
    const { id } = await context.params;
    if (!isUuid(id)) {
      return apiError("TOKEN_NOT_FOUND", `Token '${id}' was not found.`, 404);
    }

    const user = await getAuthenticatedWorkspaceUser();
    const sql = getDb();

    const updated = (await sql`
      UPDATE cli_tokens
      SET revoked_at = CURRENT_TIMESTAMP
      WHERE id = ${id}::uuid AND user_id = ${user.id}::uuid AND revoked_at IS NULL
      RETURNING id
    `) as { id: string }[];

    if (updated.length === 0) {
      return apiError("TOKEN_NOT_FOUND", `Token '${id}' was not found or already revoked.`, 404);
    }

    return new NextResponse(null, { status: 204 });
  } catch (err) {
    return handleRouteError(err, "Failed to revoke CLI token");
  }
}
