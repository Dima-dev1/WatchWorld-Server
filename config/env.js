import { randomBytes } from "crypto";

try {
  process.loadEnvFile();
} catch {
  // No .env file: the settings come from the host.
}

if (!process.env.SESSION_SECRET) {
  console.warn("SESSION_SECRET is not set: using a random one, so a restart logs everyone out.");
}

export const env = {
  port: process.env.PORT || 3000,
  sessionSecret: process.env.SESSION_SECRET || randomBytes(32).toString("hex"),
  adminEmail: process.env.ADMIN_EMAIL,
  adminPassword: process.env.ADMIN_PASSWORD,
  demoAdmin: process.env.DEMO_ADMIN !== "false",
  dbPath: process.env.DB_PATH || "data/watchworld.sqlite",
};

/** Public on purpose: this account can look at the admin panel and change nothing. */
export const DEMO = { email: "demo-admin@watchworld.com", password: "view-only-demo" };
