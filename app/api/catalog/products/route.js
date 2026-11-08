import { GetObjectCommand } from "@aws-sdk/client-s3";
import { getSignedUrl } from "@aws-sdk/s3-request-presigner";
import { NextResponse } from "next/server";
import { db } from "../../../../lib/db";
import { jsonError } from "../../../../lib/http";
import { getR2Bucket, getR2Client } from "../../../../lib/storage";

export const runtime = "nodejs";

export async function GET() {
  try {
    const result = await db.query(
      `SELECT p.id, p.name, p.category, p.list_price_ngn, p.image_keys,
              s.display_name AS seller_name
       FROM products p
       JOIN sellers s ON s.id = p.seller_id
       WHERE p.status = 'active' AND s.status = 'approved'
       ORDER BY p.created_at DESC LIMIT 100`,
    );
    const r2 = getR2Client();
    const bucket = getR2Bucket();
    const products = await Promise.all(
      result.rows.map(async (product) => {
        let image = null;
        if (r2 && bucket && product.image_keys?.[0]) {
          image = await getSignedUrl(
            r2,
            new GetObjectCommand({ Bucket: bucket, Key: product.image_keys[0] }),
            { expiresIn: 1800 },
          );
        }
        return {
          id: product.id,
          name: product.name,
          category: product.category,
          seller: product.seller_name,
          price: Number(product.list_price_ngn),
          compareAt: Number(product.list_price_ngn),
          rating: "New",
          reviews: 0,
          badge: "OJA SELLER",
          discount: 0,
          isSellerListing: true,
          image,
        };
      }),
    );
    return NextResponse.json({ products });
  } catch (error) {
    console.error("Could not load approved seller products.", error?.code || "unknown");
    return jsonError("Seller listings are temporarily unavailable.", 503);
  }
}
