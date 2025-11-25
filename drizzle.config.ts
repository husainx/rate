import { defineConfig } from "drizzle-kit";
import { config } from "dotenv";

// Load environment variables
config({ path: [".env.local", ".env"] });

/**
 * Drizzle Kit configuration
 *
 * Reference: https://orm.drizzle.team/docs/drizzle-kit-generate
 *
 * Required fields:
 * - dialect: Database dialect (postgresql, mysql, sqlite, etc.)
 * - schema: Path to TypeScript schema file(s) or folder(s)
 *
 * Optional fields:
 * - out: Migrations output folder (default: ./drizzle)
 * - dbCredentials: Database connection details (needed for migrate/push commands)
 * - verbose: Enable verbose logging
 * - strict: Enable strict mode
 */
export default defineConfig({
  dialect: "postgresql",
  schema: "./src/lib/db/schema.ts",
  out: "./drizzle",
  dbCredentials: {
    url: process.env.DATABASE_URL!,
  },
  verbose: true,
  strict: true,
});
