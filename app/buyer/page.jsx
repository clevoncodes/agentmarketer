"use client";

import Link from "next/link";
import { useEffect, useState } from "react";

async function requestJson(url) {
  const response = await fetch(url);
  const result = await response.json();
  if (!response.ok) throw new Error(result.error || "Something went wrong.");
  return result;
}

function formatNaira(amount) {
  return `₦${Number(amount || 0).toLocaleString("en-NG")}`;
}

function formatDate(date) {
  return new Date(date).toLocaleDateString("en-NG", {
    year: "numeric",
    month: "short",
    day: "numeric",
  });
}

export default function BuyerDashboard() {
  const [user, setUser] = useState(null);
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  useEffect(() => {
    async function loadDashboard() {
      try {
        const account = await requestJson("/api/auth/me");
        setUser(account.user);
        if (!account.user) return;
        setData(await requestJson("/api/buyer/dashboard"));
      } catch (err) {
        setError(err.message);
      } finally {
        setLoading(false);
      }
    }
    loadDashboard();
  }, []);

  if (loading) {
    return <main className="dashboard-shell"><p className="dashboard-loading">Loading buyer dashboard…</p></main>;
  }

  return (
    <main className="dashboard-shell">
      <header className="dashboard-topbar">
        <Link className="dashboard-brand" href="/">Oja<span>.</span></Link>
        <nav><Link href="/">Marketplace</Link><Link href="/seller">Seller dashboard</Link><Link href="/account">Account</Link></nav>
      </header>
      <section className="dashboard-heading">
        <p className="dashboard-eyebrow">YOUR MARKETPLACE ACTIVITY</p>
        <h1>Buyer dashboard</h1>
        <p>Keep track of your orders and conversations with local sellers.</p>
      </section>

      {error && <p className="form-error dashboard-alert" role="alert">{error}</p>}
      {!user ? (
        <section className="dashboard-panel">
          <h2>Sign in to see your activity</h2>
          <p>Orders and bargaining sessions linked to your account will appear here.</p>
          <Link className="dashboard-button inline-button" href="/account">Create account or sign in</Link>
        </section>
      ) : data && (
        <>
          <section className="admin-stats-grid">
            {[
              ["Total orders", data.stats.total_orders],
              ["Active orders", data.stats.active_orders],
              ["Active bargaining", data.stats.active_negotiations],
              ["Paid total", formatNaira(data.stats.paid_total)],
            ].map(([label, value]) => (
              <article className="admin-stat" key={label}><span>{label}</span><strong>{value}</strong></article>
            ))}
          </section>

          <section className="dashboard-panel">
            <div className="panel-title-row">
              <div><p className="dashboard-eyebrow">PURCHASE HISTORY</p><h2>Your orders <span className="count-badge">{data.orders.length}</span></h2></div>
              <Link className="dashboard-button inline-button" href="/">Browse marketplace</Link>
            </div>
            {data.orders.length ? <div className="listing-table">
              {data.orders.map((order) => (
                <article className="listing-row" key={order.id}>
                  <div><strong>{order.product_name}</strong><span>From {order.seller_name} · {formatDate(order.created_at)}</span></div>
                  <div><strong>{formatNaira(order.total_amount_ngn)}</strong><span>Quantity {order.quantity}</span></div>
                  <span className={`status-pill status-${order.status}`}>{order.status.replaceAll("_", " ")}</span>
                </article>
              ))}
            </div> : <p className="dashboard-muted">Your orders will appear here when you make a purchase.</p>}
          </section>

          <section className="dashboard-panel">
            <p className="dashboard-eyebrow">BARGAINING HISTORY</p>
            <h2>Your conversations <span className="count-badge">{data.negotiations.length}</span></h2>
            {data.negotiations.length ? <div className="listing-table">
              {data.negotiations.map((session) => (
                <article className="listing-row" key={session.id}>
                  <div><strong>{session.product_name}</strong><span>With {session.seller_name} · {formatDate(session.updated_at)}</span></div>
                  <div><strong>{session.agreed_price_ngn ? formatNaira(session.agreed_price_ngn) : "No agreed price"}</strong>
                    <span>{session.offer_amount_ngn ? `Latest offer ${formatNaira(session.offer_amount_ngn)}` : session.quoted_amount_ngn ? `Latest quote ${formatNaira(session.quoted_amount_ngn)}` : "No offer recorded"}</span>
                  </div>
                  <span className={`status-pill status-${session.status}`}>{session.status.replaceAll("_", " ")}</span>
                </article>
              ))}
            </div> : <p className="dashboard-muted">Your bargaining conversations will appear here.</p>}
          </section>
        </>
      )}
      <footer className="dashboard-footer">Need help? <a href="mailto:hello@oja.market">Contact Oja support</a></footer>
    </main>
  );
}
