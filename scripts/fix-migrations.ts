/**
 * Script to fix migration tracking by marking existing migrations as applied
 * Use this when migrations have been applied manually or the tracking table is out of sync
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

  try {
    console.log("🔧 Fixing migration tracking...");

    // Ensure migrations table exists with proper structure
    await client.unsafe(`
      CREATE TABLE IF NOT EXISTS "__drizzle_migrations" (
        id SERIAL PRIMARY KEY,
        hash text NOT NULL,
        created_at bigint
      );
    `);

    // Add unique constraint if it doesn't exist
    try {
      await client.unsafe(`
        ALTER TABLE "__drizzle_migrations"
        ADD CONSTRAINT "__drizzle_migrations_hash_unique" UNIQUE (hash);
      `);
      console.log("  ✅ Added unique constraint to hash column");
    } catch (error: any) {
      if (error.code === '42P07' || error.message?.includes('already exists')) {
        console.log("  ⏭️  Unique constraint already exists");
      } else {
        throw error;
      }
    }

    // Read the journal to get all migration entries
    const journalPath = join(process.cwd(), "drizzle", "meta", "_journal.json");
    const journal = JSON.parse(readFileSync(journalPath, "utf-8"));

    console.log(`\n📋 Found ${journal.entries.length} migrations in journal:`);

    // Mark each migration as applied (only if not already marked)
    for (const entry of journal.entries) {
      // Check if already exists
      const existing = await client`
        SELECT hash FROM "__drizzle_migrations" WHERE hash = ${entry.tag};
      `;

      if (existing.length > 0) {
        console.log(`  ⏭️  Already tracked: ${entry.tag}`);
      } else {
        await client`
          INSERT INTO "__drizzle_migrations" (hash, created_at)
          VALUES (${entry.tag}, ${entry.when});
        `;
        console.log(`  ✅ Marked as applied: ${entry.tag}`);
      }
    }

    // Show current state
    const applied = await client`
      SELECT hash, created_at FROM "__drizzle_migrations" ORDER BY created_at;
    `;

    console.log(`\n📊 Current migration state:`);
    applied.forEach((m: any) => {
      console.log(`  - ${m.hash} (applied at ${new Date(Number(m.created_at)).toISOString()})`);
    });

    console.log("\n✅ Migration tracking fixed!");
    console.log("\n💡 You can now run: npm run db:migrate");
  } catch (error) {
    console.error("❌ Failed to fix migrations:", error);
    throw error;
  } finally {
    await client.end();
  }
}

main().catch((error) => {
  console.error("Fatal error:", error);
  process.exit(1);
});
