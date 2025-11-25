/**
 * Script to fix migration hashes - replace tags with actual content hashes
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
    console.log("🔧 Fixing migration hashes...\n");

    // Read journal
    const journalPath = join(process.cwd(), "drizzle", "meta", "_journal.json");
    const journal = JSON.parse(readFileSync(journalPath, "utf-8"));

    for (const entry of journal.entries) {
      const sqlPath = join(process.cwd(), "drizzle", `${entry.tag}.sql`);
      const sqlContent = readFileSync(sqlPath, "utf-8");
      // Drizzle uses the first 16 chars of SHA256 hash
      const hash = createHash("sha256").update(sqlContent).digest("hex").substring(0, 16);

      // Check if entry with tag exists
      const tagEntry = await client`
        SELECT hash FROM "__drizzle_migrations" WHERE hash = ${entry.tag};
      `;

      if (tagEntry.length > 0) {
        // Check if hash entry already exists
        const hashEntry = await client`
          SELECT hash FROM "__drizzle_migrations" WHERE hash = ${hash};
        `;

        if (hashEntry.length > 0) {
          // Hash already exists, just delete the tag entry
          await client`
            DELETE FROM "__drizzle_migrations" WHERE hash = ${entry.tag};
          `;
          console.log(`  ✅ Removed duplicate tag entry: ${entry.tag} (hash ${hash} already exists)`);
        } else {
          // Update tag to hash
          await client`
            UPDATE "__drizzle_migrations"
            SET hash = ${hash}
            WHERE hash = ${entry.tag};
          `;
          console.log(`  ✅ Updated ${entry.tag} → ${hash}`);
        }
      } else {
        // Check if hash already exists
        const hashEntry = await client`
          SELECT hash FROM "__drizzle_migrations" WHERE hash = ${hash};
        `;

        if (hashEntry.length === 0) {
          // Insert new entry with hash
          await client`
            INSERT INTO "__drizzle_migrations" (hash, created_at)
            VALUES (${hash}, ${entry.when});
          `;
          console.log(`  ✅ Inserted new entry: ${hash} for ${entry.tag}`);
        } else {
          console.log(`  ⏭️  Hash ${hash} already exists for ${entry.tag}`);
        }
      }
    }

    // Show final state
    const allEntries = await client`
      SELECT hash, created_at FROM "__drizzle_migrations" ORDER BY created_at;
    `;

    console.log(`\n📊 Final migration state:`);
    allEntries.forEach((m: any) => {
      console.log(`  - ${m.hash} (applied at ${new Date(Number(m.created_at)).toISOString()})`);
    });

    console.log("\n✅ Migration hashes fixed!");
    console.log("\n💡 You can now run: npm run db:migrate");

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
