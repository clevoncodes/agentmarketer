import { HeadObjectCommand } from "@aws-sdk/client-s3";
import { NextResponse } from "next/server";
import { getCurrentUser } from "../../../../lib/auth";
import { db } from "../../../../lib/db";
import { jsonError, sameOrigin } from "../../../../lib/http";
import { getR2Bucket, getR2Client } from "../../../../lib/storage";

export const runtime = "nodejs";

const requiredTypes = ["store_photo", "cac", "identity"];

export async function POST(request) {
  if (!sameOrigin(request)) return jsonError("Request origin is not allowed.", 403);
  try {
    const user = await getCurrentUser();
    if (!user) return jsonError("Sign in to submit your application.", 401);
    const sellerResult = await db.query(
      "SELECT id, status FROM sellers WHERE owner_user_id = $1",
      [user.id],
    );
    const seller = sellerResult.rows[0];
    if (!seller) return jsonError("Create your seller application first.", 409);
    if (!["pending", "rejected"].includes(seller.status)) {
      return jsonError("This seller account cannot be resubmitted.", 409);
    }

    const result = await db.query(
      `SELECT DISTINCT ON (document_type) id, document_type, object_key
       FROM seller_verification_documents WHERE seller_id = $1
       ORDER BY document_type, created_at DESC`,
      [seller.id],
    );
    if (requiredTypes.some((type) => !result.rows.some((row) => row.document_type === type))) {
      return jsonError("Upload a store photo, CAC document, and identity card before submitting.", 409);
    }
    const r2 = getR2Client();
    const bucket = getR2Bucket();
    if (!r2 || !bucket) {
      return jsonError("Private file storage is not configured. Set the R2 credentials and bucket.", 503);
    }
    try {
      await Promise.all(
        result.rows.map((document) =>
          r2.send(new HeadObjectCommand({ Bucket: bucket, Key: document.object_key })),
        ),
      );
    } catch (error) {
      if (error?.$metadata?.httpStatusCode === 404) {
        return jsonError("One or more uploads are incomplete. Upload the missing file again.", 409);
      }
      throw error;
    }

    await db.query(
      `UPDATE sellers SET status = 'pending', rejection_reason = NULL,
              application_submitted_at = now(), updated_at = now()
       WHERE id = $1`,
      [seller.id],
    );
    return NextResponse.json({ ok: true });
  } catch (error) {
    console.error("Seller application submission failed.", error?.code || "unknown");
    return jsonError("Could not submit your seller application.", 500);
  }
}
