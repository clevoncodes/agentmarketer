import { createHash } from "node:crypto";
import bcrypt from "bcryptjs";
import { NextResponse } from "next/server";
import { createSession } from "../../../../lib/auth";
import { db } from "../../../../lib/db";
import { jsonError, readJson, sameOrigin } from "../../../../lib/http";

export const runtime = "nodejs";

export async function POST(request) {
  if (!sameOrigin(request)) return jsonError("Request origin is not allowed.", 403);
  const body = await readJson(request);
  const email = typeof body?.email === "string" ? body.email.trim().toLowerCase() : "";
  const password = typeof body?.password === "string" ? body.password : "";
  if (!email || !password || email.length > 254 || password.length > 128) {
    return jsonError("Enter your email and password.", 400);
  }

  try {
    const emailHash = createHash("sha256").update(email).digest("hex");
    const limit = await db.query(
      "SELECT blocked_until FROM auth_login_limits WHERE email_hash = $1",
      [emailHash],
    );
    if (limit.rows[0]?.blocked_until && new Date(limit.rows[0].blocked_until) > new Date()) {
      return jsonError("Too many sign-in attempts. Try again in 15 minutes.", 429);
    }

    const result = await db.query(
      "SELECT id, display_name, email, password_hash FROM users WHERE lower(email) = $1",
      [email],
    );
    const user = result.rows[0];
    if (!user?.password_hash || !(await bcrypt.compare(password, user.password_hash))) {
      const client = await db.connect();
      try {
        await client.query("BEGIN");
        await client.query(
          `INSERT INTO auth_login_limits (email_hash, failed_attempts, window_started_at)
           VALUES ($1, 0, now()) ON CONFLICT (email_hash) DO NOTHING`,
          [emailHash],
        );
        const current = await client.query(
          "SELECT failed_attempts, window_started_at FROM auth_login_limits WHERE email_hash = $1 FOR UPDATE",
          [emailHash],
        );
        const row = current.rows[0];
        const windowExpired =
          Date.now() - new Date(row.window_started_at).getTime() >= 15 * 60 * 1000;
        const attempts = windowExpired ? 1 : row.failed_attempts + 1;
        await client.query(
          `UPDATE auth_login_limits
           SET failed_attempts = $2, window_started_at = $3,
               blocked_until = CASE WHEN $2 >= 10 THEN now() + interval '15 minutes' ELSE NULL END,
               updated_at = now()
           WHERE email_hash = $1`,
          [emailHash, attempts, windowExpired ? new Date() : row.window_started_at],
        );
        await client.query("COMMIT");
        if (attempts >= 10) {
          return jsonError("Too many sign-in attempts. Try again in 15 minutes.", 429);
        }
      } catch (error) {
        await client.query("ROLLBACK");
        throw error;
      } finally {
        client.release();
      }
      return jsonError("Email or password is incorrect.", 401);
    }

    await db.query("DELETE FROM auth_login_limits WHERE email_hash = $1", [emailHash]);
    await createSession(user.id);
    const roleResult = await db.query("SELECT role FROM user_roles WHERE user_id = $1", [
      user.id,
    ]);
    return NextResponse.json({
      user: {
        id: user.id,
        name: user.display_name,
        email: user.email,
        roles: roleResult.rows.map((row) => row.role),
      },
    });
  } catch (error) {
    console.error("Account sign-in failed.", error?.code || "unknown");
    return jsonError("Could not sign in right now. Please try again.", 500);
  }
}
