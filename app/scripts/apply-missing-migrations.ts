/**
 * Script to manually apply missing migrations to production
 */
import { config } from "dotenv";
import postgres from "postgres";
import { readFileSync } from "fs";
import { join } from "path";

// Load environment variables from production
config({ path: [".env.local.production", ".env.local", ".env"] });

const missingMigrations = [
  "0003_stormy_thing",
  "0004_dizzy_loners",
  "0005_flawless_redwing",
  "0006_young_vargas",
];

async function applyMigration(client: postgres.Sql, migrationTag: string, migrationWhen: number): Promise<boolean> {
  const migrationsDir = join(process.cwd(), "drizzle");
  const migrationFile = join(migrationsDir, `${migrationTag}.sql`);

  try {
    const migrationContent = readFileSync(migrationFile, "utf-8");
    const statements = migrationContent
      .split("--> statement-breakpoint")
      .map((s) => s.trim())
      .filter((s) => s.length > 0 && !s.startsWith("--"));

    console.log(`\n📝 Applying ${migrationTag} (${statements.length} statements)...`);

    for (let i = 0; i < statements.length; i++) {
      const statement = statements[i].trim();
      if (statement) {
        try {
          await client.unsafe(statement);
          console.log(`   ✓ Statement ${i + 1}/${statements.length} applied`);
        } catch (error: any) {
          // Check if it's an "already exists" error
          const errorCode = error?.code || error?.cause?.code;
          const errorMessage = error?.message || error?.cause?.message || "";

          const alreadyExistsCodes = ["42P07", "42P16", "42710", "42P10"];
          const isAlreadyExists = alreadyExistsCodes.includes(errorCode) ||
            /already exists|duplicate/i.test(errorMessage);

          if (isAlreadyExists) {
            console.log(`   ⚠️  Statement ${i + 1}/${statements.length} skipped (already exists)`);
            continue;
          } else {
            console.error(`   ❌ Statement ${i + 1}/${statements.length} failed:`, errorMessage);
            throw error;
          }
        }
      }
    }

    // Mark migration as applied
    const existing = await client`
      SELECT hash FROM "__drizzle_migrations" WHERE hash = ${migrationTag};
    `;

    if (existing.length === 0) {
      await client`
        INSERT INTO "__drizzle_migrations" (hash, created_at)
        VALUES (${migrationTag}, ${migrationWhen});
      `;
      console.log(`   ✅ Migration ${migrationTag} marked as applied`);
    } else {
      console.log(`   ℹ️  Migration ${migrationTag} already marked as applied`);
    }

    return true;
  } catch (error: any) {
    if (error.code === "ENOENT") {
      console.error(`   ❌ Migration file not found: ${migrationTag}`);
      return false;
    }
    throw error;
  }
}

async function main() {
  if (!process.env.DATABASE_URL) {
    throw new Error("DATABASE_URL environment variable is not set");
  }

  console.log("🔄 Applying missing migrations to production...\n");

  const client = postgres(process.env.DATABASE_URL, {
    max: 1,
  });

  try {
    // Get migration timestamps from journal
    const journalPath = join(process.cwd(), "drizzle", "meta", "_journal.json");
    const journal = JSON.parse(readFileSync(journalPath, "utf-8"));
    const migrationMap = new Map(
      journal.entries.map((entry: any) => [entry.tag, entry.when])
    );

    for (const migrationTag of missingMigrations) {
      const migrationWhen = migrationMap.get(migrationTag);
      if (!migrationWhen) {
        console.error(`⚠️  Migration ${migrationTag} not found in journal`);
        continue;
      }

      // Check if already applied
      const existing = await client`
        SELECT hash FROM "__drizzle_migrations" WHERE hash = ${migrationTag};
      `;

      if (existing.length > 0) {
        console.log(`⏭️  Skipping ${migrationTag} (already applied)`);
        continue;
      }

      await applyMigration(client, migrationTag, migrationWhen);
    }

    console.log("\n✅ All missing migrations applied successfully!");
  } catch (error: any) {
    console.error("\n❌ Error applying migrations:", error.message);
    throw error;
  } finally {
    await client.end();
  }
}

main().catch((error) => {
  console.error("Fatal error:", error);
  process.exit(1);
});



