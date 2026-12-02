import { NextResponse } from "next/server";
import { getCurrentUser, hasRole } from "../../../../lib/auth";
import { db } from "../../../../lib/db";
import { jsonError } from "../../../../lib/http";

export const runtime = "nodejs";

export async function GET() {
  try {
    const user = await getCurrentUser();
    if (!user) return jsonError("Sign in to access your buyer dashboard.", 401);
    if (!hasRole(user, "buyer")) {
      return jsonError("You do not have permission to access the buyer dashboard.", 403);
    }

    const [orders, negotiations, stats] = await Promise.all([
      db.query(
        `SELECT o.id, o.quantity, o.total_amount_ngn, o.status, o.created_at,
                p.name AS product_name, s.display_name AS seller_name
         FROM orders o
         JOIN products p ON p.id = o.product_id
         JOIN sellers s ON s.id = o.seller_id
         WHERE o.buyer_user_id = $1
         ORDER BY o.created_at DESC LIMIT 50`,
        [user.id],
      ),
      db.query(
        `SELECT ns.id, ns.status, ns.agreed_price_ngn, ns.expires_at,
                ns.created_at, ns.updated_at, p.name AS product_name,
                s.display_name AS seller_name, latest.offer_amount_ngn,
                latest.quoted_amount_ngn
         FROM negotiation_sessions ns
         JOIN products p ON p.id = ns.product_id
         JOIN sellers s ON s.id = ns.seller_id
         LEFT JOIN LATERAL (
           SELECT offer_amount_ngn, quoted_amount_ngn
           FROM negotiation_messages
           WHERE session_id = ns.id
           ORDER BY created_at DESC LIMIT 1
         ) latest ON true
         WHERE ns.buyer_user_id = $1
         ORDER BY ns.updated_at DESC LIMIT 50`,
        [user.id],
      ),
      db.query(
        `SELECT
          (SELECT count(*)::int FROM orders WHERE buyer_user_id = $1) AS total_orders,
          (SELECT count(*)::int FROM orders
           WHERE buyer_user_id = $1
             AND status IN ('pending_payment', 'paid', 'processing')) AS active_orders,
          (SELECT count(*)::int FROM negotiation_sessions
           WHERE buyer_user_id = $1 AND status = 'active') AS active_negotiations,
          (SELECT COALESCE(sum(total_amount_ngn), 0)::numeric(12, 2)
           FROM orders
           WHERE buyer_user_id = $1
             AND status IN ('paid', 'processing', 'fulfilled')) AS paid_total`,
        [user.id],
      ),
    ]);

    return NextResponse.json({
      orders: orders.rows,
      negotiations: negotiations.rows,
      stats: stats.rows[0],
    });
  } catch (error) {
    console.error("Could not load buyer dashboard.", error?.code || "unknown");
    return jsonError("Could not load your buyer dashboard.", 500);
  }
}
