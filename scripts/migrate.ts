/**
 * Migration script for production deployments (e.g., Vercel)
 * Uses Drizzle ORM's built-in migrate function with simplified error handling
 */
import { config } from "dotenv";
import { drizzle } from "drizzle-orm/postgres-js";
import { migrate } from "drizzle-orm/postgres-js/migrator";
import postgres from "postgres";

// Load environment variables
config({ path: [".env.local", ".env"] });

async function main() {
  if (!process.env.DATABASE_URL) {
    throw new Error("DATABASE_URL environment variable is not set");
  }

  console.log("🔄 Running database migrations...");

  // Create connection for migrations
  const migrationClient = postgres(process.env.DATABASE_URL, {
    max: 1,
    onnotice: () => {}, // Suppress notices during migration
  });

  try {
    const db = drizzle(migrationClient);

    // Run migrations from the drizzle folder (as specified in drizzle.config.ts)
    await migrate(db, { migrationsFolder: "./drizzle" });

    console.log("✅ Migrations completed successfully!");
  } catch (error) {
    console.error("❌ Migration failed:", error);
    throw error;
  } finally {
    await migrationClient.end();
  }
}

main().catch((error) => {
  console.error("Fatal error during migration:", error);
  process.exit(1);
});
