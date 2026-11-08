import { HeadObjectCommand } from "@aws-sdk/client-s3";
import { NextResponse } from "next/server";
import { getCurrentUser, hasRole } from "../../../../../../lib/auth";
import { db } from "../../../../../../lib/db";
import { jsonError, readJson, sameOrigin } from "../../../../../../lib/http";
import { getR2Bucket, getR2Client } from "../../../../../../lib/storage";

export const runtime = "nodejs";

const requiredDocuments = new Set(["store_photo", "cac", "identity"]);

export async function POST(request, context) {
  if (!sameOrigin(request)) return jsonError("Request origin is not allowed.", 403);
  try {
    const user = await getCurrentUser();
    if (!user) return jsonError("Sign in to review applications.", 401);
    if (!hasRole(user, "admin") && !hasRole(user, "chief")) {
      return jsonError("You do not have permission to review applications.", 403);
    }
    const { sellerId } = await context.params;
    if (!/^[0-9a-f-]{36}$/i.test(sellerId)) return jsonError("Invalid seller application.", 400);
    const body = await readJson(request);
    const decision = body?.decision;
    const note = typeof body?.note === "string" ? body.note.trim() : "";
    if (!["approve", "reject"].includes(decision)) {
      return jsonError("Choose approve or reject.", 400);
    }
    if (decision === "reject" && (note.length < 5 || note.length > 1000)) {
      return jsonError("Add a rejection reason between 5 and 1,000 characters.", 400);
    }

    const client = await db.connect();
    try {
      await client.query("BEGIN");
      const sellerResult = await client.query(
        "SELECT id, owner_user_id, status, application_submitted_at FROM sellers WHERE id = $1 FOR UPDATE",
        [sellerId],
      );
      const seller = sellerResult.rows[0];
      if (!seller || seller.status !== "pending" || !seller.application_submitted_at) {
        await client.query("ROLLBACK");
        return jsonError("This application is no longer awaiting review.", 409);
      }

      const documents = await client.query(
        `SELECT DISTINCT ON (document_type) id, document_type, object_key, content_type, file_size_bytes
         FROM seller_verification_documents
         WHERE seller_id = $1
         ORDER BY document_type, created_at DESC`,
        [sellerId],
      );

      if (decision === "approve") {
        const documentTypes = new Set(documents.rows.map((document) => document.document_type));
        if ([...requiredDocuments].some((type) => !documentTypes.has(type))) {
          await client.query("ROLLBACK");
          return jsonError("The seller must upload a store photo, CAC document, and identity card.", 409);
        }
        const r2 = getR2Client();
        const bucket = getR2Bucket();
        if (!r2 || !bucket) {
          await client.query("ROLLBACK");
          return jsonError("Private file storage is not configured; documents cannot be verified.", 503);
        }
        await Promise.all(
          documents.rows.map((document) =>
            r2.send(new HeadObjectCommand({ Bucket: bucket, Key: document.object_key })),
          ),
        );
        await client.query(
          `UPDATE sellers SET status = 'approved', rejection_reason = NULL, updated_at = now()
           WHERE id = $1`,
          [sellerId],
        );
        await client.query(
          `UPDATE seller_verification_documents
           SET status = 'approved', review_note = NULL, reviewed_by_user_id = $2, reviewed_at = now()
           WHERE id = ANY($1::uuid[])`,
          [documents.rows.map((document) => document.id), user.id],
        );
        await client.query(
          `INSERT INTO user_roles (user_id, role) VALUES ($1, 'seller')
           ON CONFLICT (user_id, role) DO NOTHING`,
          [seller.owner_user_id],
        );
        await client.query(
          `UPDATE products SET status = 'active', updated_at = now()
           WHERE seller_id = $1 AND status = 'draft' AND stock_quantity > 0
             AND jsonb_array_length(image_keys) > 0`,
          [sellerId],
        );
      } else {
        await client.query(
          `UPDATE sellers SET status = 'rejected', rejection_reason = $2, updated_at = now()
           WHERE id = $1`,
          [sellerId, note],
        );
        await client.query(
          `UPDATE seller_verification_documents
           SET status = 'rejected', review_note = $2, reviewed_by_user_id = $3, reviewed_at = now()
           WHERE seller_id = $1`,
          [sellerId, note, user.id],
        );
      }

      await client.query(
        `INSERT INTO audit_logs (actor_user_id, action, entity_type, entity_id, changes)
         VALUES ($1, $2, 'seller', $3, $4::jsonb)`,
        [
          user.id,
          decision === "approve" ? "seller.approved" : "seller.rejected",
          sellerId,
          JSON.stringify({ note: decision === "reject" ? note : null }),
        ],
      );
      await client.query("COMMIT");
      return NextResponse.json({ ok: true });
    } catch (error) {
      await client.query("ROLLBACK");
      console.error("Seller application review failed.", error?.code || "unknown");
      return jsonError(
        error?.$metadata?.httpStatusCode === 404
          ? "One or more submitted documents are missing from private storage."
          : "Could not save this review decision.",
        error?.$metadata?.httpStatusCode === 404 ? 409 : 500,
      );
    } finally {
      client.release();
    }
  } catch (error) {
    console.error("Seller application review failed.", error?.code || "unknown");
    return jsonError("Could not review this seller application.", 500);
  }
}
