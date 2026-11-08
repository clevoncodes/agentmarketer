import { getCurrentUser } from "../../../../lib/auth";
import { db } from "../../../../lib/db";
import { jsonError, readJson, sameOrigin } from "../../../../lib/http";
import { NextResponse } from "next/server";

export const runtime = "nodejs";

export async function POST(request) {
  if (!sameOrigin(request)) return jsonError("Request origin is not allowed.", 403);
  try {
    const user = await getCurrentUser();
    if (!user) return jsonError("Sign in to request admin access.", 401);
    if (user.roles.includes("admin") || user.roles.includes("chief")) {
      return jsonError("Your account already has admin access.", 409);
    }

    const body = await readJson(request);
    const reason = typeof body?.reason === "string" ? body.reason.trim() : "";
    if (reason.length < 20 || reason.length > 1200) {
      return jsonError("Explain why you need admin access (20–1,200 characters).", 400);
    }

    const result = await db.query(
      `INSERT INTO admin_enrollment_requests (user_id, reason)
       VALUES ($1, $2)
       ON CONFLICT (user_id) WHERE status = 'pending' DO NOTHING
       RETURNING id, status, created_at`,
      [user.id, reason],
    );
    if (!result.rowCount) return jsonError("You already have a pending admin request.", 409);
    return NextResponse.json({ request: result.rows[0] }, { status: 201 });
  } catch (error) {
    console.error("Admin access request failed.", error?.code || "unknown");
    return jsonError("Could not submit your admin request.", 500);
  }
}
