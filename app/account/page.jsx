"use client";

import Link from "next/link";
import { useEffect, useState } from "react";

async function postJson(url, body) {
  const response = await fetch(url, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  const data = await response.json();
  if (!response.ok) throw new Error(data.error || "Something went wrong.");
  return data;
}

export default function AccountPage() {
  const [user, setUser] = useState(null);
  const [mode, setMode] = useState("register");
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");

  async function loadUser() {
    try {
      const response = await fetch("/api/auth/me");
      const result = await response.json();
      if (!response.ok) throw new Error(result.error);
      setUser(result.user);
    } catch (err) {
      setError(err.message || "Could not load your account.");
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    loadUser();
  }, []);

  async function submitAccount(event) {
    event.preventDefault();
    setBusy(true);
    setError("");
    setMessage("");
    const form = new FormData(event.currentTarget);
    const body = Object.fromEntries(form.entries());
    try {
      await postJson(`/api/auth/${mode === "register" ? "register" : "login"}`, body);
      await loadUser();
      setMessage(mode === "register" ? "Your account is ready." : "Welcome back.");
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }

  async function requestAdmin(event) {
    event.preventDefault();
    setBusy(true);
    setError("");
    setMessage("");
    const form = event.currentTarget;
    const reason = new FormData(form).get("reason");
    try {
      await postJson("/api/auth/admin-request", { reason });
      setMessage("Your admin access request was submitted for review.");
      form.reset();
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }

  async function signOut() {
    try {
      await postJson("/api/auth/logout", {});
      setUser(null);
      setMessage("You have signed out.");
    } catch (err) {
      setError(err.message);
    }
  }

  return (
    <main className="dashboard-shell">
      <header className="dashboard-topbar">
        <Link className="dashboard-brand" href="/">Oja<span>.</span></Link>
        <Link href="/">Back to marketplace</Link>
      </header>
      <section className="account-card">
        <p className="dashboard-eyebrow">YOUR OJA ACCOUNT</p>
        {loading ? <p>Loading account…</p> : user ? (
          <>
            <h1>Good to have you, {user.name}.</h1>
            <p className="dashboard-muted">{user.email}</p>
            {message && <p className="form-success" role="status">{message}</p>}
            {error && <p className="form-error" role="alert">{error}</p>}
            <div className="dashboard-link-grid">
              <Link className="dashboard-link-card" href="/buyer"><strong>Buyer dashboard</strong><span>Track your orders and bargaining conversations</span></Link>
              <Link className="dashboard-link-card" href="/seller"><strong>Seller dashboard</strong><span>Apply to sell, manage listings and orders</span></Link>
              {(user.roles.includes("admin") || user.roles.includes("chief")) && <Link className="dashboard-link-card" href="/admin"><strong>Admin dashboard</strong><span>Review sellers, admin requests and disputes</span></Link>}
            </div>
            {!user.roles.includes("admin") && !user.roles.includes("chief") && (
              <form className="dashboard-form compact-form" onSubmit={requestAdmin}>
                <h2>Request admin access</h2>
                <p className="dashboard-muted">Requests are reviewed by an existing administrator.</p>
                <label>Why do you need admin access?
                  <textarea name="reason" minLength="20" maxLength="1200" required rows="4" />
                </label>
                <button className="dashboard-button" disabled={busy}>Submit request</button>
              </form>
            )}
            <button className="dashboard-text-button" type="button" onClick={signOut}>Sign out</button>
          </>
        ) : (
          <>
            <h1>{mode === "register" ? "Create your account" : "Welcome back"}</h1>
            <p className="dashboard-muted">Use one account for buying, selling and marketplace operations.</p>
            <form className="dashboard-form" onSubmit={submitAccount}>
              {mode === "register" && <label>Your name<input name="name" autoComplete="name" minLength="2" maxLength="120" required /></label>}
              <label>Email<input name="email" type="email" autoComplete="email" maxLength="254" required /></label>
              <label>Password<input name="password" type="password" autoComplete={mode === "register" ? "new-password" : "current-password"} minLength={mode === "register" ? 12 : undefined} maxLength="128" required />{mode === "register" && <small>Use at least 12 characters.</small>}</label>
              {error && <p className="form-error" role="alert">{error}</p>}
              <button className="dashboard-button" disabled={busy}>{busy ? "Please wait…" : mode === "register" ? "Create account" : "Sign in"}</button>
            </form>
            <button className="dashboard-text-button" type="button" onClick={() => { setMode(mode === "register" ? "login" : "register"); setError(""); }}>
              {mode === "register" ? "Already have an account? Sign in" : "New to Oja? Create an account"}
            </button>
          </>
        )}
      </section>
    </main>
  );
}
