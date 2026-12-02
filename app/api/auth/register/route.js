import { randomUUID } from "node:crypto";
import bcrypt from "bcryptjs";
import { NextResponse } from "next/server";
import { createSession } from "../../../../lib/auth";
import { db } from "../../../../lib/db";
import { jsonError, readJson, sameOrigin } from "../../../../lib/http";

export const runtime = "nodejs";

export async function POST(request) {
  if (!sameOrigin(request)) return jsonError("Request origin is not allowed.", 403);
  const body = await readJson(request);
  const name = typeof body?.name === "string" ? body.name.trim() : "";
  const email = typeof body?.email === "string" ? body.email.trim().toLowerCase() : "";
  const password = typeof body?.password === "string" ? body.password : "";

  if (name.length < 2 || name.length > 120) {
    return jsonError("Enter a name between 2 and 120 characters.", 400);
  }
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || email.length > 254) {
    return jsonError("Enter a valid email address.", 400);
  }
  if (password.length < 12 || password.length > 128) {
    return jsonError("Password must be at least 12 characters.", 400);
  }

  const client = await db.connect();
  try {
    const userId = randomUUID();
    const passwordHash = await bcrypt.hash(password, 12);
    await client.query("BEGIN");
    await client.query(
      `INSERT INTO users (id, auth_provider, auth_provider_user_id, email, display_name, password_hash)
       VALUES ($1, 'local', $2, $3, $4, $5)`,
      [userId, userId, email, name, passwordHash],
    );
    await client.query("INSERT INTO user_roles (user_id, role) VALUES ($1, 'buyer')", [
      userId,
    ]);
    await client.query("COMMIT");
    await createSession(userId);
    return NextResponse.json({ user: { id: userId, name, email, roles: ["buyer"] } }, { status: 201 });
  } catch (error) {
    await client.query("ROLLBACK");
    if (error?.code === "23505") return jsonError("An account with that email already exists.", 409);
    console.error("Account registration failed.", error?.code || "unknown");
    return jsonError("Could not create your account. Please try again.", 500);
  } finally {
    client.release();
  }
}
