/**
 * Check migration status and fix tracking
 */
import { config } from "dotenv";
import postgres from "postgres";

config({ path: [".env.local", ".env"] });

async function main() {
  if (!process.env.DATABASE_URL) {
    throw new Error("DATABASE_URL environment variable is not set");
  }

  const client = postgres(process.env.DATABASE_URL, { prepare: false });

  try {
    console.log("🔍 Checking migration status...\n");

    // Check what's in the database
    const dbMigrations = await client`
      SELECT hash, created_at FROM "__drizzle_migrations" ORDER BY created_at;
    `;

    console.log("📊 Migrations in database:");
    dbMigrations.forEach((m: any) => {
      console.log(`  - ${m.hash}`);
    });

    // Check if role column exists
    const roleColumnCheck = await client`
      SELECT column_name
      FROM information_schema.columns
      WHERE table_name = 'user_vendors'
      AND column_name = 'role'
    `;

    console.log("\n🔍 Checking for 'role' column in user_vendors:");
    if (roleColumnCheck.length > 0) {
      console.log("  ✅ Column 'role' exists");
    } else {
      console.log("  ❌ Column 'role' does NOT exist");
      console.log("\n📝 Need to apply migration 0008_charming_charles_xavier");
    }

    // Check journal entries
    const { readFileSync } = await import("fs");
    const { join } = await import("path");
    const journalPath = join(process.cwd(), "drizzle", "meta", "_journal.json");
    const journal = JSON.parse(readFileSync(journalPath, "utf-8"));

    console.log("\n📋 Migrations in journal:");
    journal.entries.forEach((entry: any) => {
      const inDb = dbMigrations.some((m: any) => m.hash === entry.tag);
      console.log(`  ${inDb ? "✅" : "❌"} ${entry.tag}`);
    });

  } catch (error: any) {
    console.error("❌ Error:", error.message);
  } finally {
    await client.end();
  }
}

main();
