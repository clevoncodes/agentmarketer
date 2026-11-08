import { readdir, readFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import pg from "pg";

const { Client } = pg;
const connectionString = process.env.NEONDB;

if (!connectionString) {
  console.error("NEONDB is not set. Add the Neon connection URL to .env.");
  process.exit(1);
}

if (!/^postgres(?:ql)?:\/\//i.test(connectionString)) {
  console.error("NEONDB must be a PostgreSQL connection URL.");
  process.exit(1);
}

const secureConnectionUrl = new URL(connectionString);
secureConnectionUrl.searchParams.set("sslmode", "verify-full");

const client = new Client({
  connectionString: secureConnectionUrl.toString(),
  ssl: { rejectUnauthorized: true },
  connectionTimeoutMillis: 10000,
});

function reportDatabaseError(message, error) {
  const code =
    error && typeof error === "object" && "code" in error && typeof error.code === "string"
      ? ` (code ${error.code})`
      : "";
  console.error(`${message}${code}`);
}

try {
  await client.connect();
  await client.query(`
    CREATE TABLE IF NOT EXISTS schema_migrations (
      version TEXT PRIMARY KEY,
      applied_at TIMESTAMPTZ NOT NULL DEFAULT now()
    )
  `);

  const migrationDirectory = new URL("../db/migrations/", import.meta.url);
  const migrationFiles = (await readdir(migrationDirectory))
    .filter((name) => /^\d+_[a-z0-9_]+\.sql$/.test(name))
    .sort();

  for (const migrationFile of migrationFiles) {
    const migrationVersion = migrationFile.replace(/\.sql$/, "");
    const migrationPath = new URL(migrationFile, migrationDirectory);
    const migrationSql = await readFile(fileURLToPath(migrationPath), "utf8");
    await client.query("BEGIN");
    try {
      await client.query("SELECT pg_advisory_xact_lock(hashtext($1))", ["oja-schema-migrations"]);
      const { rowCount } = await client.query(
        "SELECT version FROM schema_migrations WHERE version = $1",
        [migrationVersion],
      );

      if (rowCount) {
        await client.query("COMMIT");
        console.log(`Database migration ${migrationVersion} is already applied.`);
      } else {
        await client.query(migrationSql);
        await client.query("INSERT INTO schema_migrations (version) VALUES ($1)", [
          migrationVersion,
        ]);
        await client.query("COMMIT");
        console.log(`Applied database migration ${migrationVersion}.`);
      }
    } catch (error) {
      await client.query("ROLLBACK");
      throw error;
    }
  }
} catch (error) {
  console.error("Database migration failed. Check Neon connectivity and database permissions.");
  reportDatabaseError("Database error", error);
  process.exitCode = 1;
} finally {
  try {
    await client.end();
  } catch (error) {
    reportDatabaseError("Could not close the database connection", error);
    process.exitCode = 1;
  }
}
