import { randomUUID } from "node:crypto";
import { PutObjectCommand } from "@aws-sdk/client-s3";
import { getSignedUrl } from "@aws-sdk/s3-request-presigner";
import { NextResponse } from "next/server";
import { getCurrentUser } from "../../../../lib/auth";
import { db } from "../../../../lib/db";
import { jsonError, readJson, sameOrigin } from "../../../../lib/http";
import { getR2Bucket, getR2Client } from "../../../../lib/storage";

export const runtime = "nodejs";

const documentTypes = new Set(["store_photo", "cac", "identity"]);
const imageTypes = new Set(["image/jpeg", "image/png", "image/webp"]);
const documentMimeTypes = new Set([...imageTypes, "application/pdf"]);

export async function POST(request) {
  if (!sameOrigin(request)) return jsonError("Request origin is not allowed.", 403);
  try {
    const user = await getCurrentUser();
    if (!user) return jsonError("Sign in to upload files.", 401);
    const body = await readJson(request);
    const purpose = body?.purpose;
    const contentType = body?.contentType;
    const fileSize = Number(body?.fileSize);

    if (!["verification", "product_image"].includes(purpose)) {
      return jsonError("Choose a valid upload purpose.", 400);
    }
    if (
      !Number.isSafeInteger(fileSize) ||
      fileSize <= 0 ||
      fileSize > 10 * 1024 * 1024
    ) {
      return jsonError("Each file must be 10 MB or smaller.", 400);
    }
    if (
      purpose === "verification" &&
      (!documentTypes.has(body?.documentType) || !documentMimeTypes.has(contentType))
    ) {
      return jsonError("Verification files must be a photo, CAC document, or identity card.", 400);
    }
    if (purpose === "product_image" && !imageTypes.has(contentType)) {
      return jsonError("Product photos must be JPG, PNG, or WebP images.", 400);
    }

    const r2 = getR2Client();
    const bucket = getR2Bucket();
    if (!r2 || !bucket) {
      return jsonError("Private file storage is not configured. Set the R2 credentials and bucket.", 503);
    }

    const sellerResult = await db.query(
      "SELECT id FROM sellers WHERE owner_user_id = $1",
      [user.id],
    );
    const seller = sellerResult.rows[0];
    if (!seller) return jsonError("Submit your seller application before uploading files.", 409);

    const isDocument = purpose === "verification";
    if (isDocument) {
      if (!documentTypes.has(body.documentType)) {
        return jsonError("Choose a store photo, CAC document, or identity card.", 400);
      }
      const count = await db.query(
        `SELECT count(*)::int AS count FROM seller_verification_documents
         WHERE seller_id = $1 AND document_type = $2`,
        [seller.id, body.documentType],
      );
      if (count.rows[0].count >= 3) {
        return jsonError("You have reached the upload limit for this document type.", 429);
      }
    } else {
      const count = await db.query(
        "SELECT count(*)::int AS count FROM seller_product_uploads WHERE seller_id = $1 AND product_id IS NULL",
        [seller.id],
      );
      if (count.rows[0].count >= 24) {
        return jsonError("Remove or use existing product photos before uploading more.", 429);
      }
    }

    const ext = {
      "image/jpeg": "jpg",
      "image/png": "png",
      "image/webp": "webp",
      "application/pdf": "pdf",
    }[contentType];
    const key = `${user.id}/${seller.id}/${purpose}/${randomUUID()}.${ext}`;
    const command = new PutObjectCommand({
      Bucket: bucket,
      Key: key,
      ContentType: contentType,
      ContentLength: fileSize,
    });
    const uploadUrl = await getSignedUrl(r2, command, { expiresIn: 300 });

    if (isDocument) {
      await db.query(
        `INSERT INTO seller_verification_documents
         (seller_id, owner_user_id, document_type, object_key, content_type, file_size_bytes)
         VALUES ($1, $2, $3, $4, $5, $6)`,
        [seller.id, user.id, body.documentType, key, contentType, fileSize],
      );
    } else {
      await db.query(
        `INSERT INTO seller_product_uploads
         (seller_id, owner_user_id, object_key, content_type, file_size_bytes)
         VALUES ($1, $2, $3, $4, $5)`,
        [seller.id, user.id, key, contentType, fileSize],
      );
    }

    return NextResponse.json({ uploadUrl, key }, { status: 201 });
  } catch (error) {
    console.error("Private file upload URL creation failed.", error?.code || "unknown");
    return jsonError("Could not prepare your file upload.", 500);
  }
}
