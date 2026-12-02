"use client";

import Link from "next/link";
import { useEffect, useState } from "react";

const documentFields = [
  { type: "store_photo", label: "Photo of you at your store", accept: "image/jpeg,image/png,image/webp", help: "A clear photo showing you at your place of business." },
  { type: "cac", label: "CAC registration document", accept: "image/jpeg,image/png,image/webp,application/pdf", help: "Upload your CAC certificate or registration document." },
  { type: "identity", label: "Government-issued identity card", accept: "image/jpeg,image/png,image/webp,application/pdf", help: "Upload a clear image or PDF of your ID." },
];

const conditionLabels = {
  new: "New",
  like_new: "Like new",
  good: "Good",
  fair: "Fair",
};

async function requestJson(url, options = {}) {
  const response = await fetch(url, options);
  const result = await response.json();
  if (!response.ok) throw new Error(result.error || "Something went wrong.");
  return result;
}

export default function SellerDashboard() {
  const [user, setUser] = useState(null);
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");

  async function loadDashboard() {
    try {
      const account = await requestJson("/api/auth/me");
      setUser(account.user);
      if (!account.user) {
        setData(null);
        setError("");
        return;
      }
      const dashboard = await requestJson("/api/seller/dashboard");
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

  async function submitApplication(event) {
    event.preventDefault();
    setBusy(true);
    setError("");
    setMessage("");
    const form = event.currentTarget;
    const values = Object.fromEntries(new FormData(form).entries());
    try {
      await requestJson("/api/seller/application", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(values),
      });
      form.reset();
      await loadDashboard();
      setMessage("Store profile saved. Upload your verification documents below.");
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }

  async function uploadFile(file, purpose, documentType) {
    if (!file) return;
    const { uploadUrl, key } = await requestJson("/api/seller/upload-url", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        purpose,
        documentType,
        contentType: file.type,
        fileSize: file.size,
      }),
    });
    const response = await fetch(uploadUrl, {
      method: "PUT",
      headers: { "Content-Type": file.type },
      body: file,
    });
    if (!response.ok) throw new Error("Private upload failed. Try the upload again.");
    return key;
  }

  async function uploadDocument(event, type) {
    const file = event.currentTarget.files?.[0];
    event.currentTarget.value = "";
    if (!file) return;
    setBusy(true);
    setError("");
    setMessage("");
    try {
      await uploadFile(file, "verification", type);
      await loadDashboard();
      setMessage("Private document uploaded.");
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }

  async function submitVerification() {
    setBusy(true);
    setError("");
    setMessage("");
    try {
      await requestJson("/api/seller/submit", { method: "POST" });
      await loadDashboard();
      setMessage("Your application is in the verification queue.");
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }

  async function createProduct(event) {
    event.preventDefault();
    setBusy(true);
    setError("");
    setMessage("");
    const form = event.currentTarget;
    const formData = new FormData(form);
    const files = formData.getAll("photos").filter((file) => file instanceof File && file.size);
    try {
      if (!files.length) throw new Error("Add at least one actual item photo.");
      if (files.length > 8) throw new Error("Add no more than 8 photos.");
      const imageKeys = [];
      for (const file of files) imageKeys.push(await uploadFile(file, "product_image"));
      const deliveryOptions = formData.getAll("deliveryOptions");
      const payload = {
        name: formData.get("name"),
        description: formData.get("description"),
        category: formData.get("category"),
        condition: formData.get("condition"),
        price: formData.get("price"),
        minimumPrice: formData.get("minimumPrice"),
        stock: formData.get("stock"),
        minimumOrder: formData.get("minimumOrder"),
        imageKeys,
        deliveryOptions,
        location: formData.get("location"),
        brand: formData.get("brand"),
        sku: formData.get("sku"),
        leadTimeDays: formData.get("leadTimeDays"),
        returnsAccepted: formData.get("returnsAccepted") === "on",
      };
      await requestJson("/api/seller/products", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      form.reset();
      await loadDashboard();
      setMessage("Your product listing has been saved.");
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }

  if (loading) {
    return <main className="dashboard-shell"><p className="dashboard-loading">Loading seller dashboard…</p></main>;
  }

  return (
    <main className="dashboard-shell">
      <header className="dashboard-topbar">
        <Link className="dashboard-brand" href="/">Oja<span>.</span></Link>
        <nav><Link href="/">Marketplace</Link><Link href="/account">Account</Link></nav>
      </header>
      <section className="dashboard-heading">
        <p className="dashboard-eyebrow">FOR THE PEOPLE WHO MAKE THE MARKET</p>
        <h1>Seller dashboard</h1>
        <p>Set up your shop, get verified and list the real goods you have in stock.</p>
      </section>

      {error && <p className="form-error dashboard-alert" role="alert">{error}</p>}
      {message && <p className="form-success dashboard-alert" role="status">{message}</p>}
      {!user ? (
        <section className="dashboard-panel">
          <h2>Sign in to get started</h2>
          <p>Create an Oja account first, then complete your seller application.</p>
          <Link className="dashboard-button inline-button" href="/account">Create account or sign in</Link>
        </section>
      ) : !data?.seller ? (
        <section className="dashboard-panel">
          <h2>Tell us about your shop</h2>
          <form className="dashboard-form dashboard-form-grid" onSubmit={submitApplication}>
            <label>Store name<input name="shopName" minLength="2" maxLength="120" required /></label>
            <label>Business type<select name="businessType" required><option value="">Choose one</option><option value="individual">Individual / sole trader</option><option value="registered_business">CAC-registered business</option></select></label>
            <label>Contact phone<input name="phone" type="tel" autoComplete="tel" maxLength="32" required /></label>
            <label>Market or city location<input name="marketLocation" placeholder="e.g. Balogun Market, Lagos" maxLength="160" required /></label>
            <label className="full-field">Business address (optional)<input name="businessAddress" maxLength="300" /></label>
            <label className="full-field">About your shop<textarea name="description" rows="4" maxLength="1200" placeholder="What do you sell and what should customers know about your business?" /></label>
            <button className="dashboard-button full-field" disabled={busy}>{busy ? "Saving…" : "Save shop details"}</button>
          </form>
        </section>
      ) : (
        <>
          <section className="dashboard-panel seller-status-panel">
            <div>
              <p className="dashboard-eyebrow">YOUR SHOP</p>
              <h2>{data.seller.display_name}</h2>
              <p>{data.seller.market_location} · {data.seller.contact_phone}</p>
            </div>
            <span className={`status-pill status-${data.seller.status}`}>{data.seller.status.replaceAll("_", " ")}</span>
            {data.seller.rejection_reason && <p className="form-error full-field"><strong>Review notes:</strong> {data.seller.rejection_reason}</p>}
          </section>

          <section className="admin-stats-grid seller-stats-grid">
            {[
              ["Items listed", data.stats.total_products],
              ["Active orders", data.stats.active_orders],
              ["Paid sales", `₦${Number(data.stats.paid_sales).toLocaleString("en-NG")}`],
            ].map(([label, value]) => (
              <article className="admin-stat" key={label}><span>{label}</span><strong>{value}</strong></article>
            ))}
          </section>

          {data.seller.status !== "approved" && (
            <section className="dashboard-panel">
              <div className="panel-title-row"><div><p className="dashboard-eyebrow">SELLER VERIFICATION</p><h2>Documents we need</h2></div><span className="private-badge">Private review only</span></div>
              <p className="dashboard-muted">Your documents are stored in a private bucket. Only authorized Oja admins can open them. Upload one of each item, then submit for review.</p>
              <div className="verification-grid">
                {documentFields.map((field) => {
                  const latest = data.documents.find((document) => document.document_type === field.type);
                  return <div className="verification-card" key={field.type}>
                    <strong>{field.label}</strong><p>{field.help}</p>
                    {latest && <span className={`status-pill status-${latest.status}`}>{latest.status}</span>}
                    {latest?.review_note && <p className="form-error">{latest.review_note}</p>}
                    <label className="file-pick">Choose file<input type="file" accept={field.accept} onChange={(event) => uploadDocument(event, field.type)} disabled={busy} /></label>
                  </div>;
                })}
              </div>
              {data.seller.status === "rejected" && <button className="dashboard-button" type="button" onClick={submitVerification} disabled={busy}>Resubmit application</button>}
              {data.seller.status === "pending" && data.seller.application_submitted_at && <p className="dashboard-muted">Your application is waiting for an admin review.</p>}
              {data.seller.status === "pending" && !data.seller.application_submitted_at && <button className="dashboard-button" type="button" onClick={submitVerification} disabled={busy}>Submit for verification</button>}
            </section>
          )}

          <section className="dashboard-panel">
            <p className="dashboard-eyebrow">YOUR INVENTORY</p>
            <h2>List an item for sale</h2>
            <p className="dashboard-muted">Use your own photos of the actual item. Your minimum price is private and is never shown to buyers.</p>
            <form className="dashboard-form dashboard-form-grid" onSubmit={createProduct}>
              <label>Item name<input name="name" maxLength="160" required /></label>
              <label>Category<input name="category" maxLength="80" placeholder="e.g. Fashion, Food, Home" required /></label>
              <label className="full-field">Description<textarea name="description" rows="5" minLength="20" maxLength="5000" placeholder="Describe the item, size, materials, what is included and any useful details." required /></label>
              <label>Condition<select name="condition" required><option value="new">New</option><option value="like_new">Like new</option><option value="good">Good</option><option value="fair">Fair</option></select></label>
              <label>Listing price (₦)<input name="price" type="number" min="1" step="1" required /></label>
              <label>Private minimum price (₦)<input name="minimumPrice" type="number" min="1" step="1" required /><small>Only used to cap bargaining offers.</small></label>
              <label>Available stock<input name="stock" type="number" min="1" step="1" required /></label>
              <label>Minimum order quantity<input name="minimumOrder" type="number" min="1" step="1" defaultValue="1" required /></label>
              <label>Brand (optional)<input name="brand" maxLength="120" /></label>
              <label>SKU / item code (optional)<input name="sku" maxLength="80" /></label>
              <label>Pickup or delivery location<input name="location" maxLength="160" placeholder="Town / city" /></label>
              <label>Dispatch lead time (days)<input name="leadTimeDays" type="number" min="0" step="1" placeholder="0" /></label>
              <fieldset className="full-field delivery-options"><legend>How can buyers receive it? Choose all that apply.</legend>
                <label><input type="checkbox" name="deliveryOptions" value="pickup" /> Pickup</label>
                <label><input type="checkbox" name="deliveryOptions" value="local_delivery" /> Local delivery</label>
                <label><input type="checkbox" name="deliveryOptions" value="nationwide_shipping" /> Nationwide shipping</label>
              </fieldset>
              <label className="check-label full-field"><input name="returnsAccepted" type="checkbox" /> I accept returns (set the details in your shop policy)</label>
              <label className="full-field">Actual item photos (JPG, PNG or WebP; up to 8, 10 MB each)<input name="photos" type="file" accept="image/jpeg,image/png,image/webp" multiple required /></label>
              <button className="dashboard-button full-field" disabled={busy}>{busy ? "Saving securely…" : "Save item listing"}</button>
            </form>
          </section>

          <section className="dashboard-panel">
            <div className="panel-title-row"><div><p className="dashboard-eyebrow">SHOP CATALOG</p><h2>Your listings <span className="count-badge">{data.products.length}</span></h2></div></div>
            {data.products.length ? <div className="listing-table">
              {data.products.map((product) => <article className="listing-row" key={product.id}>
                {product.imageUrls?.[0] && <img className="listing-thumbnail" src={product.imageUrls[0]} alt="" />}
                <div><strong>{product.name}</strong><span>{product.category} · {conditionLabels[product.item_condition] || product.item_condition}</span></div>
                <div><strong>₦{Number(product.list_price_ngn).toLocaleString("en-NG")}</strong><span>{product.stock_quantity} in stock</span></div>
                <span className={`status-pill status-${product.status}`}>{product.status.replaceAll("_", " ")}</span>
              </article>)}
            </div> : <p className="dashboard-muted">You have not listed an item yet.</p>}
          </section>

          <section className="dashboard-panel">
            <p className="dashboard-eyebrow">RECENT ORDERS</p><h2>Orders</h2>
            {data.orders?.length ? <div className="listing-table">
              {data.orders.map((order) => <article className="listing-row" key={order.id}>
                <div><strong>Order {order.id.slice(0, 8)}</strong><span>{new Date(order.created_at).toLocaleDateString()}</span></div>
                <div><strong>₦{Number(order.total_amount_ngn).toLocaleString("en-NG")}</strong><span>Qty {order.quantity}</span></div>
                <span className={`status-pill status-${order.status}`}>{order.status.replaceAll("_", " ")}</span>
              </article>)}
            </div> : <p className="dashboard-muted">New orders will appear here.</p>}
          </section>
        </>
      )}
      <footer className="dashboard-footer">Need help? <a href="mailto:hello@oja.market">Contact Oja support</a></footer>
    </main>
  );
}
