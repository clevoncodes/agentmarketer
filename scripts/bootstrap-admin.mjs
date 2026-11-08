import bcrypt from "bcryptjs";
import { db } from "../lib/db.js";

const emailArgumentIndex = process.argv.indexOf("--email");
const email = emailArgumentIndex >= 0
  ? process.argv[emailArgumentIndex + 1]?.trim().toLowerCase()
  : "";

if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
  console.error("Usage: npm run db:bootstrap-admin -- --email registered-admin@example.com");
  process.exitCode = 1;
} else if (!process.env.ADMIN_BOOTSTRAP_PASSWORD) {
  console.error("Set ADMIN_BOOTSTRAP_PASSWORD in .env to confirm control of the registered account.");
  process.exitCode = 1;
} else {
  try {
    const user = await db.query(
      "SELECT id, password_hash FROM users WHERE lower(email) = $1",
      [email],
    );
    if (!user.rowCount) {
      console.error("No account has that email. Create the account before bootstrapping admin access.");
      process.exitCode = 1;
    } else if (
      !user.rows[0].password_hash ||
      !(await bcrypt.compare(process.env.ADMIN_BOOTSTRAP_PASSWORD, user.rows[0].password_hash))
    ) {
      console.error("The bootstrap password does not match that account.");
      process.exitCode = 1;
    } else {
      await db.query(
        `INSERT INTO user_roles (user_id, role) VALUES ($1, 'chief')
         ON CONFLICT (user_id, role) DO NOTHING`,
        [user.rows[0].id],
      );
      console.log("Initial chief admin access is enabled for the registered account.");
    }
  } catch (error) {
    console.error("Could not bootstrap admin access.");
    const code = error && typeof error === "object" && "code" in error ? ` (code ${error.code})` : "";
    console.error(`Database error${code}`);
    process.exitCode = 1;
  } finally {
    await db.end();
  }
}
