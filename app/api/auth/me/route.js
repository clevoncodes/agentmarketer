import { NextResponse } from "next/server";
import { getCurrentUser } from "../../../../lib/auth";
import { jsonError } from "../../../../lib/http";

export const runtime = "nodejs";

export async function GET() {
  try {
    const user = await getCurrentUser();
    return NextResponse.json({ user });
  } catch (error) {
    console.error("Could not load the current account.", error?.code || "unknown");
    return jsonError("Could not load your account.", 500);
  }
}
