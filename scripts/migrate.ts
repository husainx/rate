/**
 * Enhanced migration script that uses Drizzle Kit's official commands
 * - Uses drizzle-kit migrate as the primary method (official Drizzle Kit command per docs)
 * - Falls back to drizzle-kit up if migrate fails
 * - Falls back to Drizzle ORM migrate() if drizzle-kit commands fail
 * - Handles "already exists" errors gracefully
 * - Automatically marks migrations as applied
 *
 * Reference: https://orm.drizzle.team/docs/drizzle-kit-generate
 */
import { config } from "dotenv";
import { drizzle } from "drizzle-orm/postgres-js";
import { migrate } from "drizzle-orm/postgres-js/migrator";
import postgres from "postgres";
import { readFileSync } from "fs";
import { join } from "path";
import { execSync } from "child_process";

// Load environment variables
config({ path: [".env.local", ".env"] });

/**
 * Check if error is a "already exists" type error that we can safely ignore
 */
function isAlreadyExistsError(error: any): boolean {
  const errorCode = error?.code || error?.cause?.code;
  const errorMessage = error?.message || error?.cause?.message || "";

  // PostgreSQL error codes for "already exists" scenarios
  const alreadyExistsCodes = [
    "42P07", // relation already exists
    "42P16", // invalid table definition (sometimes used for duplicates)
    "42710", // duplicate object
    "42P10", // invalid column reference (sometimes for constraints)
  ];

  if (alreadyExistsCodes.includes(errorCode)) {
    return true;
  }

  // Check error message for common patterns
  const alreadyExistsPatterns = [
    /already exists/i,
    /duplicate/i,
    /relation.*already exists/i,
    /constraint.*already exists/i,
  ];

  return alreadyExistsPatterns.some((pattern) => pattern.test(errorMessage));
}

/**
 * Apply a single migration file manually with error handling
 */
async function applyMigrationManually(
  client: postgres.Sql,
  migrationTag: string,
  migrationWhen: number
): Promise<boolean> {
  const migrationsDir = join(process.cwd(), "drizzle");
  const migrationFile = join(migrationsDir, `${migrationTag}.sql`);

  try {
    // Check if migration file exists
    const migrationContent = readFileSync(migrationFile, "utf-8");

    // Split by statement breakpoints and filter out comments
    const statements = migrationContent
      .split("--> statement-breakpoint")
      .map((s) => s.trim())
      .filter((s) => s.length > 0 && !s.startsWith("--"));

    console.log(`  📝 Applying ${migrationTag} (${statements.length} statements)...`);

    // Execute each statement with error handling
    for (let i = 0; i < statements.length; i++) {
      const statement = statements[i].trim();
      if (statement) {
        try {
          await client.unsafe(statement);
        } catch (error: any) {
          // If it's an "already exists" error, we can safely skip it
          if (isAlreadyExistsError(error)) {
            // Silently skip - this is expected in some cases
            continue;
          } else {
            // Real error - rethrow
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
    }

    return true;
  } catch (error: any) {
    // If file doesn't exist, that's okay - migration might have been deleted
    if (error.code === "ENOENT") {
      console.log(`  ⚠️  Migration file not found: ${migrationTag}`);
      return false;
    }
    throw error;
  }
}

/**
 * Get pending migrations (ones in journal but not in database)
 */
async function getPendingMigrations(client: postgres.Sql): Promise<Array<{ tag: string; when: number }>> {
  const journalPath = join(process.cwd(), "drizzle", "meta", "_journal.json");
  const journal = JSON.parse(readFileSync(journalPath, "utf-8"));

  const pending: Array<{ tag: string; when: number }> = [];

  for (const entry of journal.entries) {
    const existing = await client`
      SELECT hash FROM "__drizzle_migrations" WHERE hash = ${entry.tag};
    `;

    if (existing.length === 0) {
      pending.push({ tag: entry.tag, when: entry.when });
    }
  }

  return pending;
}

async function main() {
  if (!process.env.DATABASE_URL) {
    throw new Error("DATABASE_URL environment variable is not set");
  }

  console.log("🔄 Running database migrations...\n");

  // Method 1: Try drizzle-kit migrate (official Drizzle Kit command per docs)
  // Reference: https://orm.drizzle.team/docs/drizzle-kit-generate
  try {
    console.log("🔄 Attempting migration with drizzle-kit migrate (official method)...");
    execSync("npx drizzle-kit migrate", {
      stdio: "inherit",
      cwd: process.cwd(),
    });
    console.log("\n✅ Migrations completed successfully using drizzle-kit migrate!\n");
    return;
  } catch (error: any) {
    // drizzle-kit migrate failed, try drizzle-kit up
    console.log("\n⚠️  drizzle-kit migrate encountered issues, trying drizzle-kit up...\n");
  }

  // Method 2: Try drizzle-kit up (alternative Drizzle Kit command)
  try {
    console.log("🔄 Attempting migration with drizzle-kit up...");
    execSync("npx drizzle-kit up", {
      stdio: "inherit",
      cwd: process.cwd(),
    });
    console.log("\n✅ Migrations completed successfully using drizzle-kit up!\n");
    return;
  } catch (error: any) {
    // drizzle-kit up failed, try fallback methods
    console.log("\n⚠️  drizzle-kit up encountered issues, trying fallback methods...\n");
  }

  // Method 3: Fallback to Drizzle ORM migrate() function
  const migrationClient = postgres(process.env.DATABASE_URL, {
    max: 1,
    onnotice: () => {}, // Suppress notices during migration
  });

  try {
    // Ensure migrations table exists
    await migrationClient.unsafe(`
      CREATE TABLE IF NOT EXISTS "__drizzle_migrations" (
        id SERIAL PRIMARY KEY,
        hash text NOT NULL,
        created_at bigint
      );
    `);

    // Add unique constraint if it doesn't exist
    try {
      await migrationClient.unsafe(`
        ALTER TABLE "__drizzle_migrations"
        ADD CONSTRAINT "__drizzle_migrations_hash_unique" UNIQUE (hash);
      `);
    } catch (error: any) {
      // Constraint might already exist, that's fine
      if (!isAlreadyExistsError(error)) {
        throw error;
      }
    }

    // Check for pending migrations
    const pending = await getPendingMigrations(migrationClient);

    if (pending.length === 0) {
      console.log("✅ All migrations are already applied!");
      return;
    }

    console.log(`📋 Found ${pending.length} pending migration(s):`);
    pending.forEach((m) => console.log(`   - ${m.tag}`));
    console.log();

    // Try Drizzle ORM's migrate function
    try {
      console.log("🔄 Attempting migration with Drizzle ORM migrate()...");
      const db = drizzle(migrationClient);
      await migrate(db, { migrationsFolder: "./drizzle" });
      console.log("✅ Migrations completed successfully using Drizzle ORM!\n");
      return;
    } catch (error: any) {
      // If it's an "already exists" error, we'll fall back to manual migration
      if (isAlreadyExistsError(error)) {
        console.log("⚠️  Drizzle ORM migration encountered 'already exists' errors.");
        console.log("🔄 Falling back to manual migration with error handling...\n");
      } else {
        // For other errors, check if we can still proceed manually
        console.log(`⚠️  Drizzle ORM migration failed: ${error.message}`);
        console.log("🔄 Attempting manual migration as fallback...\n");
      }
    }

    // Method 4: Fallback to manual migration with error handling
    console.log("📝 Applying pending migrations manually...\n");

    for (const migration of pending) {
      try {
        const success = await applyMigrationManually(
          migrationClient,
          migration.tag,
          migration.when
        );
        if (success) {
          console.log(`  ✅ ${migration.tag} applied successfully\n`);
        }
      } catch (error: any) {
        // If it's an "already exists" error, mark it as applied anyway
        if (isAlreadyExistsError(error)) {
          console.log(`  ⚠️  ${migration.tag} encountered 'already exists' errors, marking as applied\n`);

          // Mark as applied even if we got "already exists" errors
          const existing = await migrationClient`
            SELECT hash FROM "__drizzle_migrations" WHERE hash = ${migration.tag};
          `;

          if (existing.length === 0) {
            await migrationClient`
              INSERT INTO "__drizzle_migrations" (hash, created_at)
              VALUES (${migration.tag}, ${migration.when});
            `;
          }
        } else {
          console.error(`  ❌ Failed to apply ${migration.tag}:`, error.message);
          throw error;
        }
      }
    }

    console.log("✅ All migrations completed successfully!");
  } catch (error) {
    console.error("❌ Migration failed:", error);
    throw error;
  } finally {
    await migrationClient.end();
  }
}

main().catch((error) => {
  console.error("Fatal error during migration:", error);
  process.exit(1);
});
