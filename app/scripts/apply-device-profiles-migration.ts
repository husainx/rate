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

  console.log("🔄 Applying device profiles migration...\n");

  const client = postgres(process.env.DATABASE_URL, {
    max: 1,
  });

  try {
    const migrationFile = join(process.cwd(), "drizzle", "0009_add_device_profiles.sql");
    const migrationContent = readFileSync(migrationFile, "utf-8");

    // Split by statement breakpoints and filter out comments
    const statements = migrationContent
      .split("--> statement-breakpoint")
      .map((s) => s.trim())
      .filter((s) => s.length > 0 && !s.startsWith("--"));

    console.log(`📝 Executing ${statements.length} statements...\n`);

    // Execute each statement
    for (let i = 0; i < statements.length; i++) {
      const statement = statements[i].trim();
      if (statement) {
        try {
          console.log(`  Executing statement ${i + 1}/${statements.length}...`);
          await client.unsafe(statement);
          console.log(`  ✅ Statement ${i + 1} executed successfully\n`);
        } catch (error: any) {
          // Check if it's an "already exists" error
          const errorCode = error?.code || error?.cause?.code;
          const errorMessage = error?.message || error?.cause?.message || "";
          
          if (
            errorCode === "42P07" || // relation already exists
            errorCode === "42710" || // duplicate object
            errorMessage.includes("already exists") ||
            errorMessage.includes("duplicate")
          ) {
            console.log(`  ⚠️  Statement ${i + 1} skipped (already exists)\n`);
            continue;
          } else {
            throw error;
          }
        }
      }
    }

    // Mark migration as applied in drizzle migrations table
    const migrationTag = "0009_add_device_profiles";
    const migrationWhen = Date.now();

    try {
      const existing = await client`
        SELECT hash FROM "__drizzle_migrations" WHERE hash = ${migrationTag};
      `;

      if (existing.length === 0) {
        await client`
          INSERT INTO "__drizzle_migrations" (hash, created_at)
          VALUES (${migrationTag}, ${migrationWhen});
        `;
        console.log(`  ✅ Migration marked as applied in journal\n`);
      } else {
        console.log(`  ℹ️  Migration already marked as applied\n`);
      }
    } catch (error: any) {
      console.log(`  ⚠️  Could not update migration journal: ${error.message}\n`);
    }

    console.log("✅ Migration completed successfully!");
  } catch (error: any) {
    console.error("❌ Migration failed:", error.message);
    throw error;
  } finally {
    await client.end();
  }
}

main().catch((error) => {
  console.error("Fatal error during migration:", error);
  process.exit(1);
});


