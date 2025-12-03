/**
 * Script to check migration state and see what Drizzle expects vs what's in DB
 */
import { config } from "dotenv";
import postgres from "postgres";
import { readFileSync } from "fs";
import { join } from "path";
import { createHash } from "crypto";

// Load environment variables
config({ path: [".env.local", ".env"] });

async function main() {
  if (!process.env.DATABASE_URL) {
    throw new Error("DATABASE_URL environment variable is not set");
  }

  const client = postgres(process.env.DATABASE_URL, { prepare: false });

  try {
    console.log("🔍 Checking migration state...\n");

    // Read journal
    const journalPath = join(process.cwd(), "drizzle", "meta", "_journal.json");
    const journal = JSON.parse(readFileSync(journalPath, "utf-8"));

    console.log("📋 Migrations in journal:");
    for (const entry of journal.entries) {
      const sqlPath = join(process.cwd(), "drizzle", `${entry.tag}.sql`);
      const sqlContent = readFileSync(sqlPath, "utf-8");
      // Drizzle uses the first 16 chars of SHA256 hash
      const hash = createHash("sha256").update(sqlContent).digest("hex").substring(0, 16);

      console.log(`\n  ${entry.tag}:`);
      console.log(`    Tag: ${entry.tag}`);
      console.log(`    Calculated hash: ${hash}`);

      // Check what's in DB
      const dbEntry = await client`
        SELECT hash, created_at FROM "__drizzle_migrations" WHERE hash = ${entry.tag} OR hash = ${hash};
      `;

      if (dbEntry.length > 0) {
        console.log(`    ✅ Found in DB: ${dbEntry[0].hash}`);
      } else {
        console.log(`    ❌ NOT in DB`);
      }
    }

    // Show all DB entries
    const allDbEntries = await client`
      SELECT hash, created_at FROM "__drizzle_migrations" ORDER BY created_at;
    `;

    console.log(`\n📊 All entries in __drizzle_migrations table:`);
    allDbEntries.forEach((m: any) => {
      console.log(`  - ${m.hash} (applied at ${new Date(Number(m.created_at)).toISOString()})`);
    });

  } catch (error) {
    console.error("❌ Failed:", error);
    throw error;
  } finally {
    await client.end();
  }
}

main().catch((error) => {
  console.error("Fatal error:", error);
  process.exit(1);
});
