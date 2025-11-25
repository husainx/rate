/**
 * Apply migration 0008_charming_charles_xavier manually
 * This adds the role column to user_vendors table
 */
import { config } from "dotenv";
import postgres from "postgres";
import { readFileSync } from "fs";
import { join } from "path";

config({ path: [".env.local", ".env"] });

async function main() {
  if (!process.env.DATABASE_URL) {
    throw new Error("DATABASE_URL environment variable is not set");
  }

  const client = postgres(process.env.DATABASE_URL, { prepare: false });

  try {
    console.log("🔄 Applying migration 0008_charming_charles_xavier...\n");

    // Check if column already exists
    const checkResult = await client`
      SELECT column_name
      FROM information_schema.columns
      WHERE table_name = 'user_vendors'
      AND column_name = 'role'
    `;

    if (checkResult.length > 0) {
      console.log("✅ Column 'role' already exists in user_vendors table");
    } else {
      // Read and apply migration
      const migrationPath = join(process.cwd(), "drizzle", "0008_charming_charles_xavier.sql");
      const migrationSQL = readFileSync(migrationPath, "utf-8");

      console.log("📝 Executing migration SQL...");
      await client.unsafe(migrationSQL);
      console.log("✅ Migration SQL executed successfully");
    }

    // Mark migration as applied in tracking table
    const migrationTag = "0008_charming_charles_xavier";
    const existing = await client`
      SELECT hash FROM "__drizzle_migrations" WHERE hash = ${migrationTag};
    `;

    if (existing.length === 0) {
      const journalPath = join(process.cwd(), "drizzle", "meta", "_journal.json");
      const journal = JSON.parse(readFileSync(journalPath, "utf-8"));
      const entry = journal.entries.find((e: any) => e.tag === migrationTag);
      const migrationWhen = entry?.when || Date.now();

      // Check if hash column has unique constraint, if not use simple insert with error handling
      try {
        await client`
          INSERT INTO "__drizzle_migrations" (hash, created_at)
          VALUES (${migrationTag}, ${migrationWhen})
        `;
        console.log("✅ Migration marked as applied in tracking table");
      } catch (insertError: any) {
        // If it's a duplicate key error, that's fine
        if (insertError.code === "23505" || insertError.message?.includes("duplicate")) {
          console.log("✅ Migration already marked as applied");
        } else {
          throw insertError;
        }
      }
    } else {
      console.log("✅ Migration already marked as applied");
    }

    console.log("\n✅ Migration 0008 completed successfully!");
  } catch (error: any) {
    if (error.code === "42701") {
      // Column already exists
      console.log("✅ Column 'role' already exists");

      // Still mark as applied
      const migrationTag = "0008_charming_charles_xavier";
      const existing = await client`
        SELECT hash FROM "__drizzle_migrations" WHERE hash = ${migrationTag};
      `;
      if (existing.length === 0) {
        const { readFileSync } = await import("fs");
        const journalPath = join(process.cwd(), "drizzle", "meta", "_journal.json");
        const journal = JSON.parse(readFileSync(journalPath, "utf-8"));
        const entry = journal.entries.find((e: any) => e.tag === migrationTag);
        const migrationWhen = entry?.when || Date.now();

        try {
          await client`
            INSERT INTO "__drizzle_migrations" (hash, created_at)
            VALUES (${migrationTag}, ${migrationWhen})
          `;
          console.log("✅ Migration marked as applied");
        } catch (insertError: any) {
          if (insertError.code === "23505" || insertError.message?.includes("duplicate")) {
            console.log("✅ Migration already marked as applied");
          } else {
            throw insertError;
          }
        }
      }
    } else {
      console.error("❌ Error:", error);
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
