import { Pool } from "pg";

const connectionString = process.env.NEONDB || process.env.DATABASE_URL;

if (!connectionString) {
  throw new Error("NEONDB or DATABASE_URL must be configured.");
}

const secureConnectionUrl = new URL(connectionString);
secureConnectionUrl.searchParams.set("sslmode", "verify-full");

const globalForDb = globalThis;

export const db =
  globalForDb.ojaDatabase ||
  new Pool({
    connectionString: secureConnectionUrl.toString(),
    ssl: { rejectUnauthorized: true },
    max: 10,
    connectionTimeoutMillis: 10000,
  });

if (process.env.NODE_ENV !== "production") {
  globalForDb.ojaDatabase = db;
}
