import { randomUUID } from "node:crypto";
import { NextResponse } from "next/server";
import { getCurrentUser } from "../../../../lib/auth";
import { db } from "../../../../lib/db";
import { jsonError, readJson, sameOrigin } from "../../../../lib/http";

export const runtime = "nodejs";

export async function GET() {
  try {
    const user = await getCurrentUser();
    if (!user) return jsonError("Sign in to access your seller dashboard.", 401);
    const result = await db.query(
      "SELECT * FROM sellers WHERE owner_user_id = $1",
      [user.id],
    );
    return NextResponse.json({ seller: result.rows[0] || null });
  } catch (error) {
    console.error("Could not load seller application.", error?.code || "unknown");
    return jsonError("Could not load your seller application.", 500);
  }
}

export async function POST(request) {
  if (!sameOrigin(request)) return jsonError("Request origin is not allowed.", 403);
  try {
    const user = await getCurrentUser();
    if (!user) return jsonError("Sign in to apply as a seller.", 401);
    const body = await readJson(request);
    const shopName = typeof body?.shopName === "string" ? body.shopName.trim() : "";
    const businessType = body?.businessType;
    const phone = typeof body?.phone === "string" ? body.phone.trim() : "";
    const marketLocation =
      typeof body?.marketLocation === "string" ? body.marketLocation.trim() : "";
    const businessAddress =
      typeof body?.businessAddress === "string" ? body.businessAddress.trim() : "";
    const description =
      typeof body?.description === "string" ? body.description.trim() : "";

    if (shopName.length < 2 || shopName.length > 120) {
      return jsonError("Store name must be between 2 and 120 characters.", 400);
    }
    if (!["individual", "registered_business"].includes(businessType)) {
      return jsonError("Choose an individual or registered business.", 400);
    }
    if (phone.length < 7 || phone.length > 32 || !/^[+()\d\s-]+$/.test(phone)) {
      return jsonError("Enter a valid contact phone number.", 400);
    }
    if (marketLocation.length < 2 || marketLocation.length > 160) {
      return jsonError("Enter your market or city location.", 400);
    }
    if (businessAddress.length > 300 || description.length > 1200) {
      return jsonError("Business details are too long.", 400);
    }

    const existing = await db.query("SELECT id, status FROM sellers WHERE owner_user_id = $1", [
      user.id,
    ]);
    if (existing.rowCount) {
      return NextResponse.json({ seller: existing.rows[0] }, { status: 200 });
    }

    const slug = `${shopName.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 60) || "store"}-${randomUUID().slice(0, 8)}`;
    const result = await db.query(
      `INSERT INTO sellers
         (owner_user_id, display_name, slug, description, contact_phone, business_type,
          market_location, business_address, status)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, 'pending')
       RETURNING id, display_name, status, market_location`,
      [
        user.id,
        shopName,
        slug,
        description || null,
        phone,
        businessType,
        marketLocation,
        businessAddress || null,
      ],
    );
    return NextResponse.json({ seller: result.rows[0] }, { status: 201 });
  } catch (error) {
    console.error("Seller application submission failed.", error?.code || "unknown");
    return jsonError("Could not submit your seller application.", 500);
  }
}
