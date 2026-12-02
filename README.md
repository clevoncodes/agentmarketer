deploy

## Database setup

The project uses Neon PostgreSQL. Put the Neon connection URL in the ignored
`.env` file as `NEONDB=...`, then apply the initial schema with:

```sh
npm run db:migrate
```

The migration is transactional and tracked in `schema_migrations`; rerunning it
does not recreate or overwrite existing tables. The schema provides the
foundation for accounts and roles, sellers, products, bargaining sessions and
messages, orders, payments, disputes, platform settings, and admin audit logs.

## Buyer, seller, and admin dashboards

The app includes email/password accounts, a buyer dashboard, a seller dashboard, and a role-protected admin dashboard. They use the existing Neon PostgreSQL database; no additional service or payment integration is needed to view dashboard data.

- Visit `/account` to create an account or sign in.
- Visit `/buyer` to review orders, active order totals, paid totals, and bargaining sessions associated with your account.
- Visit `/seller` to apply, upload a store photo, CAC document and identity card, then list items with photos, condition, description, price, stock, delivery options and other details.
- Visit `/admin` to review seller documents and applications, accept or reject admin enrollment requests, and investigate or resolve disputes.
- Buyer data is scoped to the signed-in account; seller ownership and admin roles are checked in the API. Admin decisions are recorded in `audit_logs`.

The database is already configured through `NEONDB` (or `DATABASE_URL`). Neon requires a project/account and connection URL. Buyer and admin dashboard reads do not need file storage. Seller identity and product-photo uploads require the separately configured private R2 bucket described below.

### Configure private uploads

Seller verification documents and product photos are uploaded to a **private Cloudflare R2 bucket** using short-lived signed URLs. Create an R2 bucket with public access disabled, create an R2 API token restricted to that bucket, and put these values in the ignored `.env` file (see `.env.example`):

```text
R2_ACCOUNT_ID=...
R2_ACCESS_KEY_ID=...
R2_SECRET_ACCESS_KEY=...
R2_BUCKET_NAME=...
```

Configure the bucket's CORS policy to allow `PUT` from your local app origin and deployed app origin, with the `Content-Type` request header. Do not enable public bucket access.

Documents are limited to 10 MB per file. Seller documents are only presented to admins through five-minute signed download links. The application cannot accept uploads or approve sellers until the R2 settings are configured.

### Apply dashboard database changes

`npm run db:migrate` applies pending SQL migrations transactionally and records them in `schema_migrations`. This applies the dashboard fields and tables to the configured Neon database.

### Bootstrap the first admin

Register the intended admin account at `/account`, then run this once from the project directory:

```sh
npm run db:bootstrap-admin -- --email admin@example.com
```

The command only grants the `chief` role to an existing account matching the supplied email. Do not expose the database connection string or commit `.env` files. Enrolled admins can approve or reject future admin requests from `/admin`.

For the first-admin bootstrap, temporarily set `ADMIN_BOOTSTRAP_PASSWORD` in `.env` to that account's password. The command checks the password hash before granting elevated access; remove the temporary variable after it succeeds.

### Before public production launch

Configure an email verification and password-reset provider, plus shared rate limiting for registration and other account endpoints. Sign-in is limited to 10 failed attempts per email in a 15-minute window. This MVP's local-password accounts do not yet verify email ownership or send password-reset messages. Keep the R2 bucket private, review local data-protection obligations for identity documents, and define retention/deletion rules before collecting real identity documents.
