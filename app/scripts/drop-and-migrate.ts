/**
 * Drop all tables and generate/apply a fresh migration
 * This script:
 * 1. Drops all tables in the database
 * 2. Clears old migration files
 * 3. Generates a new migration from the current schema
 * 4. Applies that migration
 */
import { config } from "dotenv";
import postgres from "postgres";
import { execSync } from "child_process";
import { rmSync, existsSync, readdirSync, unlinkSync } from "fs";
import { join } from "path";

// Load environment variables
config({ path: [".env.local", ".env"] });

async function main() {
  if (!process.env.DATABASE_URL) {
    throw new Error("DATABASE_URL environment variable is not set");
  }

  console.log("🔄 Dropping all tables and generating fresh migration...\n");

  // Create connection for dropping tables
  const client = postgres(process.env.DATABASE_URL, {
    max: 1,
    onnotice: () => {}, // Suppress notices
  });

  try {
    console.log("🗑️  Dropping all database objects...");

    // Drop all tables in public schema (this will also drop sequences, constraints, etc.)
    // We use a DO block to dynamically drop all tables
    await client.unsafe(`
      DO $$ DECLARE
        r RECORD;
      BEGIN
        -- Drop all tables (including __drizzle_migrations)
        FOR r IN (SELECT tablename FROM pg_tables WHERE schemaname = 'public') LOOP
          EXECUTE 'DROP TABLE IF EXISTS public.' || quote_ident(r.tablename) || ' CASCADE';
        END LOOP;

        -- Drop all sequences
        FOR r IN (SELECT sequence_name FROM information_schema.sequences WHERE sequence_schema = 'public') LOOP
          EXECUTE 'DROP SEQUENCE IF EXISTS public.' || quote_ident(r.sequence_name) || ' CASCADE';
        END LOOP;
      END $$;
    `);

    console.log("✓ All database objects dropped successfully!\n");

    // Close connection before generating migration
    await client.end();

    // Clear old migration files to generate a fresh migration
    console.log("🗑️  Clearing old migration files...");
    const drizzleDir = join(process.cwd(), "drizzle");
    if (existsSync(drizzleDir)) {
      // Remove all .sql files
      const files = readdirSync(drizzleDir);
      for (const file of files) {
        if (file.endsWith(".sql")) {
          unlinkSync(join(drizzleDir, file));
          console.log(`  Removed ${file}`);
        }
      }
      // Remove meta directory
      const metaDir = join(drizzleDir, "meta");
      if (existsSync(metaDir)) {
        rmSync(metaDir, { recursive: true, force: true });
        console.log("  Removed meta directory");
      }
    }
    console.log("✓ Old migration files cleared!\n");

    // Generate a new migration from the current schema
    console.log("📝 Generating new migration from current schema...");
    try {
      execSync("npm run db:generate", {
        stdio: "inherit",
        cwd: process.cwd(),
      });
      console.log("✓ Migration generated successfully!\n");
    } catch (error: any) {
      console.error("❌ Failed to generate migration:", error.message);
      throw error;
    }

    // Apply the newly generated migration
    console.log("🔄 Applying new migration...");
    try {
      execSync("npm run db:migrate", {
        stdio: "inherit",
        cwd: process.cwd(),
      });
      console.log("✓ Migration applied successfully!\n");
    } catch (error: any) {
      console.error("❌ Failed to apply migration:", error.message);
      throw error;
    }

    console.log("✅ Database reset and migration completed successfully!");
  } catch (error) {
    console.error("❌ Operation failed:", error);
    throw error;
  }
}

main().catch((error) => {
  console.error("Fatal error:", error);
  process.exit(1);
});
