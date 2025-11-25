/**
 * Drizzle ORM migration script (recommended method)
 * Uses Drizzle ORM's migrate() function to apply migrations
 *
 * Reference: https://orm.drizzle.team/docs/migrations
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

  console.log("🔄 Running Drizzle ORM migrations...\n");

  const client = postgres(process.env.DATABASE_URL, { prepare: false });
  const db = drizzle(client);

  try {
    await migrate(db, { migrationsFolder: "./drizzle" });
    console.log("✅ Migrations completed successfully!\n");
  } catch (error: any) {
    // Drizzle's migrate() function will only apply pending migrations
    // If it fails, it's likely because of a real error, not "already exists"
    console.error("❌ Migration failed:", error.message);
    console.error("\n💡 Tip: If you see 'already exists' errors, the migration tracking");
    console.error("   may be out of sync. Check with: npx tsx scripts/check-migration-status.ts\n");
    throw error;
  } finally {
    await client.end();
  }
}

main().catch((error) => {
  console.error("Fatal error:", error);
  process.exit(1);
});
