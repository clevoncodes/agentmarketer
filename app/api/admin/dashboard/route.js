import { GetObjectCommand } from "@aws-sdk/client-s3";
import { getSignedUrl } from "@aws-sdk/s3-request-presigner";
import { NextResponse } from "next/server";
import { getCurrentUser, hasRole } from "../../../../lib/auth";
import { db } from "../../../../lib/db";
import { jsonError } from "../../../../lib/http";
import { getR2Bucket, getR2Client } from "../../../../lib/storage";

export const runtime = "nodejs";

export async function GET() {
  try {
    const user = await getCurrentUser();
    if (!user) return jsonError("Sign in to access the admin dashboard.", 401);
    if (!hasRole(user, "admin") && !hasRole(user, "chief")) {
      return jsonError("You do not have permission to access the admin dashboard.", 403);
    }

    const [sellerResult, adminResult, disputeResult, statsResult] = await Promise.all([
      db.query(
        `SELECT s.id, s.display_name, s.description, s.contact_phone, s.business_type,
                s.market_location, s.business_address, s.status, s.rejection_reason,
                s.created_at, u.email, u.display_name AS owner_name,
                COALESCE(
                  json_agg(json_build_object(
                    'id', d.id, 'type', d.document_type, 'status', d.status,
                    'contentType', d.content_type, 'fileSizeBytes', d.file_size_bytes,
                    'createdAt', d.created_at, 'objectKey', d.object_key
                  ) ORDER BY d.created_at DESC) FILTER (WHERE d.id IS NOT NULL),
                  '[]'::json
                ) AS documents
         FROM sellers s
         JOIN users u ON u.id = s.owner_user_id
         LEFT JOIN seller_verification_documents d ON d.seller_id = s.id
         WHERE s.status = 'pending' AND s.application_submitted_at IS NOT NULL
         GROUP BY s.id, u.id
         ORDER BY s.created_at DESC LIMIT 50`,
      ),
      db.query(
        `SELECT r.id, r.user_id, r.reason, r.created_at, u.display_name, u.email
         FROM admin_enrollment_requests r
         JOIN users u ON u.id = r.user_id
         WHERE r.status = 'pending'
         ORDER BY r.created_at ASC LIMIT 50`,
      ),
      db.query(
        `SELECT d.id, d.order_id, d.opened_by_user_id, d.reason, d.description,
                d.status, d.created_at, d.resolution, o.seller_id, o.product_id,
                o.total_amount_ngn, buyer.display_name AS buyer_name,
                seller.display_name AS seller_name, p.name AS product_name
         FROM disputes d
         JOIN orders o ON o.id = d.order_id
         LEFT JOIN users buyer ON buyer.id = d.opened_by_user_id
         JOIN sellers seller ON seller.id = o.seller_id
         JOIN products p ON p.id = o.product_id
         WHERE d.status IN ('open', 'investigating')
         ORDER BY d.created_at ASC LIMIT 100`,
      ),
      db.query(
        `SELECT
          (SELECT count(*)::int FROM sellers WHERE status = 'pending') AS pending_sellers,
          (SELECT count(*)::int FROM admin_enrollment_requests WHERE status = 'pending') AS pending_admins,
          (SELECT count(*)::int FROM disputes WHERE status IN ('open', 'investigating')) AS open_disputes,
          (SELECT count(*)::int FROM orders WHERE status IN ('pending_payment', 'paid', 'processing')) AS active_orders`,
      ),
    ]);

    const r2 = getR2Client();
    const bucket = getR2Bucket();
    const sellers = await Promise.all(
      sellerResult.rows.map(async (seller) => ({
        ...seller,
        documents: await Promise.all(
          seller.documents.map(async ({ objectKey, ...document }) => {
            let url = null;
            if (r2 && bucket && objectKey) {
              url = await getSignedUrl(
                r2,
                new GetObjectCommand({ Bucket: bucket, Key: objectKey }),
                { expiresIn: 300 },
              );
            }
            return { ...document, url };
          }),
        ),
      })),
    );

    return NextResponse.json({
      sellers,
      adminRequests: adminResult.rows,
      disputes: disputeResult.rows,
      stats: statsResult.rows[0],
      storageConfigured: Boolean(r2 && bucket),
    });
  } catch (error) {
    console.error("Could not load admin dashboard.", error?.code || "unknown");
    return jsonError("Could not load the admin dashboard.", 500);
  }
}
