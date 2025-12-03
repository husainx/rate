/**
 * Script to check if there are any pending migrations in production
 */
import { config } from "dotenv";
import postgres from "postgres";
import { readFileSync } from "fs";
import { join } from "path";

// Load environment variables from production
config({ path: [".env.local.production", ".env.local", ".env"] });

async function main() {
  if (!process.env.DATABASE_URL) {
    throw new Error("DATABASE_URL environment variable is not set");
  }

  console.log("🔍 Checking for pending migrations...\n");

  const client = postgres(process.env.DATABASE_URL, {
    max: 1,
  });

  try {
    // Get all migrations from journal
    const journalPath = join(process.cwd(), "drizzle", "meta", "_journal.json");
    const journal = JSON.parse(readFileSync(journalPath, "utf-8"));

    console.log(`📋 Total migrations in journal: ${journal.entries.length}\n`);

    // Get applied migrations from database
    const appliedMigrations = await client`
      SELECT hash, created_at
      FROM "__drizzle_migrations"
      ORDER BY created_at;
    `;

    const appliedHashes = new Set(appliedMigrations.map((m: any) => m.hash));

    console.log(`✅ Applied migrations in database: ${appliedMigrations.length}\n`);

    // Find pending migrations
    const pending: Array<{ tag: string; when: number }> = [];
    const applied: Array<{ tag: string; when: number }> = [];

    for (const entry of journal.entries) {
      if (appliedHashes.has(entry.tag)) {
        applied.push({ tag: entry.tag, when: entry.when });
      } else {
        pending.push({ tag: entry.tag, when: entry.when });
      }
    }

    // Display applied migrations
    if (applied.length > 0) {
      console.log("✅ Applied migrations:");
      applied.forEach((m) => {
        const dbEntry = appliedMigrations.find((am: any) => am.hash === m.tag);
        const date = dbEntry ? new Date(Number(dbEntry.created_at)).toISOString() : "unknown";
        console.log(`   ✓ ${m.tag} (applied: ${date})`);
      });
      console.log();
    }

    // Display pending migrations
    if (pending.length > 0) {
      console.log(`⚠️  Pending migrations (${pending.length}):`);
      pending.forEach((m) => {
        const date = new Date(m.when).toISOString();
        console.log(`   ❌ ${m.tag} (created: ${date})`);
      });
      console.log();
      console.log("💡 To apply pending migrations, run:");
      console.log("   npm run db:migrate:prod");
      console.log();
    } else {
      console.log("✅ All migrations are up to date! No pending migrations.\n");
    }

    // Summary
    console.log("📊 Summary:");
    console.log(`   Total migrations: ${journal.entries.length}`);
    console.log(`   Applied: ${applied.length}`);
    console.log(`   Pending: ${pending.length}`);

  } catch (error: any) {
    console.error("❌ Error checking migrations:", error.message);
    throw error;
  } finally {
    await client.end();
  }
}

main().catch((error) => {
  console.error("Fatal error:", error);
  process.exit(1);
});



