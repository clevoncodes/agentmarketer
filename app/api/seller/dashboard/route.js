import { GetObjectCommand } from "@aws-sdk/client-s3";
import { getSignedUrl } from "@aws-sdk/s3-request-presigner";
import { NextResponse } from "next/server";
import { getCurrentUser } from "../../../../lib/auth";
import { db } from "../../../../lib/db";
import { jsonError } from "../../../../lib/http";
import { getR2Bucket, getR2Client } from "../../../../lib/storage";

export const runtime = "nodejs";

export async function GET() {
  try {
    const user = await getCurrentUser();
    if (!user) return jsonError("Sign in to access your seller dashboard.", 401);
    const sellerResult = await db.query("SELECT * FROM sellers WHERE owner_user_id = $1", [
      user.id,
    ]);
    const seller = sellerResult.rows[0];
    if (!seller) return NextResponse.json({ seller: null, documents: [], products: [] });

    const [documents, products, orders, stats] = await Promise.all([
      db.query(
        `SELECT id, document_type, status, review_note, created_at
         FROM seller_verification_documents WHERE seller_id = $1
         ORDER BY created_at DESC`,
        [seller.id],
      ),
      db.query(
        `SELECT id, name, description, category, item_condition, list_price_ngn,
                minimum_price_ngn, stock_quantity, minimum_order_quantity, status,
                image_keys, delivery_options, location, brand, sku, lead_time_days,
                returns_accepted, created_at, updated_at
         FROM products WHERE seller_id = $1 ORDER BY created_at DESC`,
        [seller.id],
      ),
      db.query(
        `SELECT id, quantity, total_amount_ngn, status, created_at
         FROM orders WHERE seller_id = $1 ORDER BY created_at DESC LIMIT 20`,
        [seller.id],
      ),
      db.query(
        `SELECT
          (SELECT count(*)::int FROM products WHERE seller_id = $1) AS total_products,
          (SELECT count(*)::int FROM orders
           WHERE seller_id = $1
             AND status IN ('pending_payment', 'paid', 'processing')) AS active_orders,
          (SELECT COALESCE(sum(total_amount_ngn), 0)::numeric(12, 2)
           FROM orders
           WHERE seller_id = $1
             AND status IN ('paid', 'processing', 'fulfilled')) AS paid_sales`,
        [seller.id],
      ),
    ]);

    const r2 = getR2Client();
    const bucket = getR2Bucket();
    const sellerProducts = await Promise.all(
      products.rows.map(async ({ image_keys, ...product }) => ({
        ...product,
        imageUrls:
          r2 && bucket
            ? await Promise.all(
                image_keys.map((key) =>
                  getSignedUrl(
                    r2,
                    new GetObjectCommand({ Bucket: bucket, Key: key }),
                    { expiresIn: 300 },
                  ),
                ),
              )
            : [],
      })),
    );

    return NextResponse.json({
      seller,
      documents: documents.rows,
      products: sellerProducts,
      orders: orders.rows,
      stats: stats.rows[0],
    });
  } catch (error) {
    console.error("Could not load seller dashboard.", error?.code || "unknown");
    return jsonError("Could not load your seller dashboard.", 500);
  }
}
