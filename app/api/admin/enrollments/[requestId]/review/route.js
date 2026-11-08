import { NextResponse } from "next/server";
import { getCurrentUser, hasRole } from "../../../../../../lib/auth";
import { db } from "../../../../../../lib/db";
import { jsonError, readJson, sameOrigin } from "../../../../../../lib/http";

export const runtime = "nodejs";

export async function POST(request, context) {
  if (!sameOrigin(request)) return jsonError("Request origin is not allowed.", 403);
  try {
    const user = await getCurrentUser();
    if (!user) return jsonError("Sign in to review admin requests.", 401);
    if (!hasRole(user, "admin") && !hasRole(user, "chief")) {
      return jsonError("You do not have permission to review admin requests.", 403);
    }
    const { requestId } = await context.params;
    if (!/^[0-9a-f-]{36}$/i.test(requestId)) return jsonError("Invalid admin request.", 400);
    const body = await readJson(request);
    const decision = body?.decision;
    const note = typeof body?.note === "string" ? body.note.trim() : "";
    if (!["approve", "reject"].includes(decision)) return jsonError("Choose approve or reject.", 400);
    if (decision === "reject" && note.length > 1000) return jsonError("Review note is too long.", 400);

    const client = await db.connect();
    try {
      await client.query("BEGIN");
      const result = await client.query(
        `SELECT id, user_id FROM admin_enrollment_requests
         WHERE id = $1 AND status = 'pending' FOR UPDATE`,
        [requestId],
      );
      const enrollment = result.rows[0];
      if (!enrollment) {
        await client.query("ROLLBACK");
        return jsonError("This request is no longer pending.", 409);
      }
      const status = decision === "approve" ? "approved" : "rejected";
      await client.query(
        `UPDATE admin_enrollment_requests
         SET status = $2, review_note = $3, reviewed_by_user_id = $4, reviewed_at = now()
         WHERE id = $1`,
        [requestId, status, note || null, user.id],
      );
      if (decision === "approve") {
        await client.query(
          `INSERT INTO user_roles (user_id, role) VALUES ($1, 'admin')
           ON CONFLICT (user_id, role) DO NOTHING`,
          [enrollment.user_id],
        );
      }
      await client.query(
        `INSERT INTO audit_logs (actor_user_id, action, entity_type, entity_id, changes)
         VALUES ($1, $2, 'admin_enrollment_request', $3, $4::jsonb)`,
        [user.id, `admin_enrollment.${status}`, requestId, JSON.stringify({ note: note || null })],
      );
      await client.query("COMMIT");
      return NextResponse.json({ ok: true });
    } catch (error) {
      await client.query("ROLLBACK");
      console.error("Admin enrollment review failed.", error?.code || "unknown");
      return jsonError("Could not save the admin enrollment decision.", 500);
    } finally {
      client.release();
    }
  } catch (error) {
    console.error("Admin enrollment review failed.", error?.code || "unknown");
    return jsonError("Could not review this admin request.", 500);
  }
}
