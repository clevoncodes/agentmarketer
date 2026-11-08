"use client";

import Link from "next/link";
import { useEffect, useState } from "react";

async function requestJson(url, options = {}) {
  const response = await fetch(url, options);
  const result = await response.json();
  if (!response.ok) throw new Error(result.error || "Something went wrong.");
  return result;
}

export default function AdminDashboard() {
  const [user, setUser] = useState(null);
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [busyId, setBusyId] = useState("");
  const [notes, setNotes] = useState({});
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");

  async function loadDashboard() {
    try {
      const account = await requestJson("/api/auth/me");
      setUser(account.user);
      if (
        !account.user ||
        (!account.user.roles.includes("admin") && !account.user.roles.includes("chief"))
      ) {
        setData(null);
        setError("");
        return;
      }
      const dashboard = await requestJson("/api/admin/dashboard");
      setData(dashboard);
      setError("");
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    loadDashboard();
  }, []);

  async function postDecision(url, body, method = "POST") {
    setBusyId(url);
    setError("");
    setMessage("");
    try {
      await requestJson(url, {
        method,
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
      setMessage("Decision saved and added to the audit log.");
      await loadDashboard();
    } catch (err) {
      setError(err.message);
    } finally {
      setBusyId("");
    }
  }

  if (loading) return <main className="dashboard-shell"><p className="dashboard-loading">Loading admin dashboard…</p></main>;

  return (
    <main className="dashboard-shell">
      <header className="dashboard-topbar">
        <Link className="dashboard-brand" href="/">Oja<span>.</span></Link>
        <nav><Link href="/">Marketplace</Link><Link href="/seller">Seller dashboard</Link><Link href="/account">Account</Link></nav>
      </header>
      <section className="dashboard-heading">
        <p className="dashboard-eyebrow">MARKETPLACE OPERATIONS</p>
        <h1>Admin dashboard</h1>
        <p>Verify sellers, review admin access and resolve marketplace disputes.</p>
      </section>
      {error && <p className="form-error dashboard-alert" role="alert">{error}</p>}
      {message && <p className="form-success dashboard-alert" role="status">{message}</p>}
      {!user ? (
        <section className="dashboard-panel"><h2>Admin sign-in required</h2><p>Sign in with an enrolled admin account to continue.</p><Link className="dashboard-button inline-button" href="/account">Sign in</Link></section>
      ) : !user.roles.includes("admin") && !user.roles.includes("chief") ? (
        <section className="dashboard-panel"><h2>Access restricted</h2><p>Your account is not enrolled as an administrator. Submit a request from your account page.</p><Link className="dashboard-button inline-button" href="/account">Go to account</Link></section>
      ) : data && (
        <>
          <section className="admin-stats-grid">
            {[["Pending sellers", data.stats.pending_sellers], ["Admin requests", data.stats.pending_admins], ["Open disputes", data.stats.open_disputes], ["Active orders", data.stats.active_orders]].map(([label, count]) => <article className="admin-stat" key={label}><span>{label}</span><strong>{count}</strong></article>)}
          </section>

          <section className="dashboard-panel">
            <div className="panel-title-row"><div><p className="dashboard-eyebrow">SELLER ONBOARDING</p><h2>Applications to review <span className="count-badge">{data.sellers.length}</span></h2></div></div>
            {!data.storageConfigured && <p className="form-error">Private R2 storage is not configured. You can see the application queue, but documents cannot be opened or approved until the storage credentials are set.</p>}
            {data.sellers.length ? <div className="admin-card-list">
              {data.sellers.map((seller) => (
                <article className="review-card" key={seller.id}>
                  <div className="review-card-heading"><div><p className="dashboard-eyebrow">{seller.business_type === "registered_business" ? "CAC-REGISTERED BUSINESS" : "INDIVIDUAL / SOLE TRADER"}</p><h3>{seller.display_name}</h3><span>{seller.owner_name} · {seller.email}</span></div><span className="status-pill status-pending">{seller.status}</span></div>
                  <div className="review-details">
                    <p><strong>Phone:</strong> {seller.contact_phone}</p>
                    <p><strong>Market / city:</strong> {seller.market_location}</p>
                    {seller.business_address && <p><strong>Address:</strong> {seller.business_address}</p>}
                    {seller.description && <p><strong>About:</strong> {seller.description}</p>}
                  </div>
                  <div className="document-review-grid">
                    {["store_photo", "cac", "identity"].map((type) => {
                      const doc = seller.documents.find((item) => item.type === type);
                      const label = { store_photo: "Photo at store", cac: "CAC document", identity: "Identity card" }[type];
                      return <div className="document-tile" key={type}>
                        <strong>{label}</strong>
                        {doc ? doc.url ? <a href={doc.url} target="_blank" rel="noreferrer">Open private file ↗</a> : <span>Private storage is unavailable</span> : <span>Not uploaded</span>}
                        {doc && <small>{doc.contentType} · {(Number(doc.fileSizeBytes) / 1024 / 1024).toFixed(2)} MB · {doc.status}</small>}
                      </div>;
                    })}
                  </div>
                  <label className="review-note-label">Rejection note (required to reject)<textarea rows="2" maxLength="1000" value={notes[`seller-${seller.id}`] || ""} onChange={(event) => setNotes({ ...notes, [`seller-${seller.id}`]: event.target.value })} /></label>
                  <div className="review-actions">
                    <button className="dashboard-button" disabled={Boolean(busyId)} onClick={() => postDecision(`/api/admin/sellers/${seller.id}/review`, { decision: "approve" })}>Approve seller</button>
                    <button className="dashboard-button button-danger" disabled={Boolean(busyId) || (notes[`seller-${seller.id}`] || "").trim().length < 5} onClick={() => postDecision(`/api/admin/sellers/${seller.id}/review`, { decision: "reject", note: notes[`seller-${seller.id}`] || "" })}>Reject application</button>
                  </div>
                </article>
              ))}
            </div> : <p className="dashboard-muted">No seller applications are waiting for review.</p>}
          </section>

          <section className="dashboard-panel">
            <p className="dashboard-eyebrow">ACCESS CONTROL</p><h2>Admin enrollment requests <span className="count-badge">{data.adminRequests.length}</span></h2>
            {data.adminRequests.length ? <div className="admin-card-list">
              {data.adminRequests.map((item) => <article className="review-card" key={item.id}>
                <div className="review-card-heading"><div><h3>{item.display_name}</h3><span>{item.email}</span></div><span className="status-pill status-pending">pending</span></div>
                <p className="request-reason">{item.reason}</p>
                <div className="review-actions">
                  <button className="dashboard-button" disabled={Boolean(busyId)} onClick={() => postDecision(`/api/admin/enrollments/${item.id}/review`, { decision: "approve" })}>Approve admin access</button>
                  <button className="dashboard-button button-danger" disabled={Boolean(busyId)} onClick={() => postDecision(`/api/admin/enrollments/${item.id}/review`, { decision: "reject" })}>Reject request</button>
                </div>
              </article>)}
            </div> : <p className="dashboard-muted">No admin enrollment requests are waiting for review.</p>}
          </section>

          <section className="dashboard-panel">
            <p className="dashboard-eyebrow">CUSTOMER CARE</p><h2>Open disputes <span className="count-badge">{data.disputes.length}</span></h2>
            {data.disputes.length ? <div className="admin-card-list">
              {data.disputes.map((dispute) => <article className="review-card" key={dispute.id}>
                <div className="review-card-heading"><div><p className="dashboard-eyebrow">ORDER {dispute.order_id.slice(0, 8)}</p><h3>{dispute.product_name}</h3><span>Buyer: {dispute.buyer_name || "Guest"} · Seller: {dispute.seller_name}</span></div><span className={`status-pill status-${dispute.status}`}>{dispute.status}</span></div>
                <div className="review-details"><p><strong>Reason:</strong> {dispute.reason}</p>{dispute.description && <p>{dispute.description}</p>}<p><strong>Order amount:</strong> ₦{Number(dispute.total_amount_ngn).toLocaleString("en-NG")}</p></div>
                <label className="review-note-label">Decision note<textarea rows="3" maxLength="2000" value={notes[`dispute-${dispute.id}`] || ""} onChange={(event) => setNotes({ ...notes, [`dispute-${dispute.id}`]: event.target.value })} placeholder="Summarize what was reviewed and the decision." /></label>
                <div className="review-actions">
                  <button className="dashboard-button button-secondary" disabled={Boolean(busyId)} onClick={() => postDecision(`/api/admin/disputes/${dispute.id}`, { status: "investigating", resolution: notes[`dispute-${dispute.id}`] || "" }, "PATCH")}>Mark investigating</button>
                  <button className="dashboard-button" disabled={Boolean(busyId) || (notes[`dispute-${dispute.id}`] || "").trim().length < 5} onClick={() => postDecision(`/api/admin/disputes/${dispute.id}`, { status: "resolved", resolution: notes[`dispute-${dispute.id}`] || "" }, "PATCH")}>Resolve dispute</button>
                  <button className="dashboard-button button-danger" disabled={Boolean(busyId) || (notes[`dispute-${dispute.id}`] || "").trim().length < 5} onClick={() => postDecision(`/api/admin/disputes/${dispute.id}`, { status: "rejected", resolution: notes[`dispute-${dispute.id}`] || "" }, "PATCH")}>Reject claim</button>
                </div>
              </article>)}
            </div> : <p className="dashboard-muted">There are no open disputes.</p>}
          </section>
        </>
      )}
      <footer className="dashboard-footer">Admin decisions are permission-checked and recorded in the audit log.</footer>
    </main>
  );
}
