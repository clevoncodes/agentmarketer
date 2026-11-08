import { NextResponse } from "next/server";
import { destroySession } from "../../../../lib/auth";
import { jsonError, sameOrigin } from "../../../../lib/http";

export const runtime = "nodejs";

export async function POST(request) {
  if (!sameOrigin(request)) return jsonError("Request origin is not allowed.", 403);
  try {
    await destroySession();
    return NextResponse.json({ ok: true });
  } catch (error) {
    console.error("Account sign-out failed.", error?.code || "unknown");
    return jsonError("Could not sign out. Please try again.", 500);
  }
}
