/**
 * Script to manually apply only the new migrations (0003 and 0004)
 * Use this when the migration system is having issues with existing tables
 */
import { config } from "dotenv";
import postgres from "postgres";
import { readFileSync } from "fs";
import { join } from "path";

// Load environment variables
config({ path: [".env.local", ".env"] });

async function main() {
  if (!process.env.DATABASE_URL) {
    throw new Error("DATABASE_URL environment variable is not set");
  }

  const client = postgres(process.env.DATABASE_URL, { prepare: false });
  const migrationsDir = join(process.cwd(), "drizzle");

  try {
    console.log("🔄 Applying new migrations (0003 and 0004)...");

    // Check if user_vendors table already exists
    const tableCheck = await client`
      SELECT EXISTS (
        SELECT FROM information_schema.tables
        WHERE table_schema = 'public'
        AND table_name = 'user_vendors'
      );
    `;

    if (tableCheck[0].exists) {
      console.log("  ⏭️  user_vendors table already exists, checking for unique constraint...");

      // Check if unique constraint exists
      const constraintCheck = await client`
        SELECT EXISTS (
          SELECT FROM pg_constraint
          WHERE conname = 'user_vendors_user_id_vendor_id_unique'
        );
      `;

      if (constraintCheck[0].exists) {
        console.log("  ✅ Unique constraint already exists");
        console.log("\n✅ All migrations are already applied!");
        return;
      } else {
        console.log("  📝 Applying migration 0004 (unique constraint)...");
        const migration004 = readFileSync(
          join(migrationsDir, "0004_lush_silver_surfer.sql"),
          "utf-8"
        );
        const statements = migration004
          .split("--> statement-breakpoint")
          .map((s) => s.trim())
          .filter((s) => s.length > 0 && !s.startsWith("--"));

        for (const statement of statements) {
          const trimmed = statement.trim();
          if (trimmed) {
            await client.unsafe(trimmed);
          }
        }
        console.log("  ✅ Migration 0004 applied");
      }
    } else {
      console.log("  📝 Applying migration 0003 (user_vendors table)...");
      const migration003 = readFileSync(
        join(migrationsDir, "0003_clear_psylocke.sql"),
        "utf-8"
      );
      const statements = migration003
        .split("--> statement-breakpoint")
        .map((s) => s.trim())
        .filter((s) => s.length > 0 && !s.startsWith("--"));

      for (const statement of statements) {
        const trimmed = statement.trim();
        if (trimmed) {
          await client.unsafe(trimmed);
        }
      }
      console.log("  ✅ Migration 0003 applied");

      console.log("  📝 Applying migration 0004 (unique constraint)...");
      const migration004 = readFileSync(
        join(migrationsDir, "0004_lush_silver_surfer.sql"),
        "utf-8"
      );
      const statements004 = migration004
        .split("--> statement-breakpoint")
        .map((s) => s.trim())
        .filter((s) => s.length > 0 && !s.startsWith("--"));

      for (const statement of statements004) {
        const trimmed = statement.trim();
        if (trimmed) {
          await client.unsafe(trimmed);
        }
      }
      console.log("  ✅ Migration 0004 applied");
    }

    console.log("\n✅ New migrations applied successfully!");
  } catch (error: any) {
    if (error.code === "42P07" || error.message?.includes("already exists")) {
      console.log("  ⚠️  Table or constraint already exists, skipping...");
    } else {
      console.error("❌ Failed to apply migrations:", error);
      throw error;
    }
  } finally {
    await client.end();
  }
}

main().catch((error) => {
  console.error("Fatal error:", error);
  process.exit(1);
});
