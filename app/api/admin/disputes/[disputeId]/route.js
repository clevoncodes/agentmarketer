import { NextResponse } from "next/server";
import { getCurrentUser, hasRole } from "../../../../../lib/auth";
import { db } from "../../../../../lib/db";
import { jsonError, readJson, sameOrigin } from "../../../../../lib/http";

export const runtime = "nodejs";

export async function PATCH(request, context) {
  if (!sameOrigin(request)) return jsonError("Request origin is not allowed.", 403);
  try {
    const user = await getCurrentUser();
    if (!user) return jsonError("Sign in to manage disputes.", 401);
    if (!hasRole(user, "admin") && !hasRole(user, "chief")) {
      return jsonError("You do not have permission to manage disputes.", 403);
    }
    const { disputeId } = await context.params;
    if (!/^[0-9a-f-]{36}$/i.test(disputeId)) return jsonError("Invalid dispute.", 400);
    const body = await readJson(request);
    const status = body?.status;
    const resolution = typeof body?.resolution === "string" ? body.resolution.trim() : "";
    if (!["investigating", "resolved", "rejected"].includes(status)) {
      return jsonError("Choose a valid dispute decision.", 400);
    }
    if (["resolved", "rejected"].includes(status) && (resolution.length < 5 || resolution.length > 2000)) {
      return jsonError("Add a resolution between 5 and 2,000 characters.", 400);
    }

    const client = await db.connect();
    try {
      await client.query("BEGIN");
      const current = await client.query(
        "SELECT id, status FROM disputes WHERE id = $1 FOR UPDATE",
        [disputeId],
      );
      if (!current.rowCount) {
        await client.query("ROLLBACK");
        return jsonError("Dispute not found.", 404);
      }
      if (!["open", "investigating"].includes(current.rows[0].status)) {
        await client.query("ROLLBACK");
        return jsonError("This dispute has already been closed.", 409);
      }
      await client.query(
        `UPDATE disputes SET status = $2, resolution = $3, resolved_by_user_id = $4,
                resolved_at = CASE WHEN $2 IN ('resolved', 'rejected') THEN now() ELSE NULL END,
                updated_at = now()
         WHERE id = $1`,
        [disputeId, status, resolution || null, user.id],
      );
      await client.query(
        `INSERT INTO audit_logs (actor_user_id, action, entity_type, entity_id, changes)
         VALUES ($1, $2, 'dispute', $3, $4::jsonb)`,
        [user.id, `dispute.${status}`, disputeId, JSON.stringify({ resolution: resolution || null })],
      );
      await client.query("COMMIT");
      return NextResponse.json({ ok: true });
    } catch (error) {
      await client.query("ROLLBACK");
      console.error("Dispute update failed.", error?.code || "unknown");
      return jsonError("Could not save the dispute decision.", 500);
    } finally {
      client.release();
    }
  } catch (error) {
    console.error("Dispute update failed.", error?.code || "unknown");
    return jsonError("Could not update this dispute.", 500);
  }
}
