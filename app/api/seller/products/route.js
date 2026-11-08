import { HeadObjectCommand } from "@aws-sdk/client-s3";
import { NextResponse } from "next/server";
import { getCurrentUser } from "../../../../lib/auth";
import { db } from "../../../../lib/db";
import { jsonError, readJson, sameOrigin } from "../../../../lib/http";
import { getR2Bucket, getR2Client } from "../../../../lib/storage";

export const runtime = "nodejs";

const conditions = new Set(["new", "like_new", "good", "fair"]);
const deliveryMethods = new Set(["pickup", "local_delivery", "nationwide_shipping"]);

function validateProduct(body) {
  const name = typeof body?.name === "string" ? body.name.trim() : "";
  const description =
    typeof body?.description === "string" ? body.description.trim() : "";
  const category = typeof body?.category === "string" ? body.category.trim() : "";
  const condition = body?.condition;
  const price = Number(body?.price);
  const minimumPrice = Number(body?.minimumPrice);
  const stock = Number(body?.stock);
  const minimumOrder = Number(body?.minimumOrder);
  const imageKeys = body?.imageKeys;
  const deliveryOptions = body?.deliveryOptions;

  if (!name || name.length > 160) return "Product name is required (160 characters max).";
  if (description.length < 20 || description.length > 5000) {
    return "Description must be between 20 and 5,000 characters.";
  }
  if (!category || category.length > 80) return "Enter a product category.";
  if (!conditions.has(condition)) return "Choose the item's condition.";
  if (!Number.isFinite(price) || price <= 0 || price > 1000000000) {
    return "Enter a valid listing price.";
  }
  if (!Number.isFinite(minimumPrice) || minimumPrice <= 0 || minimumPrice > price) {
    return "Minimum price must be positive and no higher than the listing price.";
  }
  if (!Number.isInteger(stock) || stock < 0 || stock > 1000000) {
    return "Enter a valid stock quantity.";
  }
  if (!Number.isInteger(minimumOrder) || minimumOrder < 1 || minimumOrder > 1000000 || minimumOrder > stock) {
    return "Minimum order quantity must be at least one and no greater than stock.";
  }
  if (!Array.isArray(imageKeys) || imageKeys.length < 1 || imageKeys.length > 8) {
    return "Upload between 1 and 8 actual item photos.";
  }
  if (new Set(imageKeys).size !== imageKeys.length || imageKeys.some((key) => typeof key !== "string")) {
    return "Product photos are invalid.";
  }
  if (!Array.isArray(deliveryOptions) || deliveryOptions.length === 0 ||
      deliveryOptions.some((method) => !deliveryMethods.has(method))) {
    return "Choose at least one delivery or pickup option.";
  }
  return null;
}

export async function POST(request) {
  if (!sameOrigin(request)) return jsonError("Request origin is not allowed.", 403);
  try {
    const user = await getCurrentUser();
    if (!user) return jsonError("Sign in to list products.", 401);
    const body = await readJson(request);
    const validationError = validateProduct(body);
    if (validationError) return jsonError(validationError, 400);

    const sellerResult = await db.query(
      "SELECT id, status FROM sellers WHERE owner_user_id = $1",
      [user.id],
    );
    const seller = sellerResult.rows[0];
    if (!seller) return jsonError("Apply to become a seller before listing products.", 409);

    const uploads = await db.query(
      `SELECT object_key, content_type, file_size_bytes
       FROM seller_product_uploads
       WHERE owner_user_id = $1 AND seller_id = $2 AND product_id IS NULL
         AND object_key = ANY($3::text[])`,
      [user.id, seller.id, body.imageKeys],
    );
    if (uploads.rowCount !== body.imageKeys.length) {
      return jsonError("One or more product photos were not uploaded to your account.", 400);
    }

    const r2 = getR2Client();
    const bucket = getR2Bucket();
    if (!r2 || !bucket) {
      return jsonError("Private file storage is not configured. Set the R2 credentials and bucket.", 503);
    }
    await Promise.all(
      uploads.rows.map((upload) =>
        r2.send(new HeadObjectCommand({ Bucket: bucket, Key: upload.object_key })),
      ),
    );

    const isApproved = seller.status === "approved";
    const status = isApproved && Number(body.stock) > 0 ? "active" : "draft";
    const result = await db.query(
      `INSERT INTO products
         (seller_id, name, description, category, item_condition, list_price_ngn,
          minimum_price_ngn, stock_quantity, minimum_order_quantity, status, image_keys,
          delivery_options, location, brand, sku, lead_time_days, returns_accepted)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11::jsonb,
               $12::jsonb, $13, $14, $15, $16, $17)
       RETURNING id, name, status, created_at`,
      [
        seller.id,
        body.name.trim(),
        body.description.trim(),
        body.category.trim(),
        body.condition,
        body.price,
        body.minimumPrice,
        body.stock,
        body.minimumOrder,
        status,
        JSON.stringify(body.imageKeys),
        JSON.stringify(body.deliveryOptions),
        typeof body.location === "string" ? body.location.trim().slice(0, 160) || null : null,
        typeof body.brand === "string" ? body.brand.trim().slice(0, 120) || null : null,
        typeof body.sku === "string" ? body.sku.trim().slice(0, 80) || null : null,
        Number.isInteger(Number(body.leadTimeDays)) && Number(body.leadTimeDays) >= 0
          ? Number(body.leadTimeDays)
          : null,
        body.returnsAccepted === true,
      ],
    );
    await db.query(
      `UPDATE seller_product_uploads SET product_id = $1
       WHERE owner_user_id = $2 AND seller_id = $3 AND object_key = ANY($4::text[])`,
      [result.rows[0].id, user.id, seller.id, body.imageKeys],
    );
    return NextResponse.json({ product: result.rows[0] }, { status: 201 });
  } catch (error) {
    console.error("Product listing creation failed.", error?.code || "unknown");
    return jsonError("Could not save your product listing. Please try again.", 500);
  }
}
