// Migration script for production deployments (e.g., Vercel)
import { config } from "dotenv";
import { resolve } from "path";
import { existsSync, readFileSync } from "fs";
import { drizzle } from "drizzle-orm/postgres-js";
import postgres from "postgres";
import { migrate } from "drizzle-orm/postgres-js/migrator";
import { createHash } from "crypto";

// Load environment variables
const envLocalPath = resolve(process.cwd(), ".env.local");
const envPath = resolve(process.cwd(), ".env");

if (existsSync(envLocalPath)) {
  config({ path: envLocalPath });
} else if (existsSync(envPath)) {
  config({ path: envPath });
} else {
  config();
}

async function checkTablesExist(client: postgres.Sql): Promise<boolean> {
  const result = await client`
    SELECT COUNT(*) as count
    FROM information_schema.tables
    WHERE table_schema = 'public'
    AND table_name IN ('devices', 'locations', 'location_types', 'ratings', 'users')
  `;
  return parseInt(result[0]?.count || "0") === 5;
}

async function computeMigrationHash(migrationFile: string): Promise<string> {
  const content = readFileSync(migrationFile, "utf-8");
  return createHash("sha256").update(content).digest("hex");
}

async function main() {
  if (!process.env.DATABASE_URL) {
    throw new Error("DATABASE_URL environment variable is not set");
  }

  console.log("🔄 Running database migrations...");

  const client = postgres(process.env.DATABASE_URL, {
    prepare: false,
    max: 1, // Use single connection for migrations
  });

  const db = drizzle(client);

  try {
    // Use absolute path matching drizzle.config.ts "out" directory
    const migrationsFolder = resolve(process.cwd(), "drizzle");
    console.log(`📁 Using migrations folder: ${migrationsFolder}`);
    await migrate(db, { migrationsFolder });
    console.log("✅ Migrations completed successfully!");
  } catch (error: any) {
    // Check if error is due to table already existing
    if (error?.cause?.code === "42P07" || error?.message?.includes("already exists")) {
      console.warn("⚠️  Some tables already exist. Checking migration status...");

      // Check if all required tables exist
      const tablesExist = await checkTablesExist(client);

      if (tablesExist) {
        // Check if migration tracking table exists
        const migrationTableExists = await client`
          SELECT EXISTS (
            SELECT FROM information_schema.tables
            WHERE table_schema = 'public'
            AND table_name = '__drizzle_migrations'
          );
        `;

        if (!migrationTableExists[0]?.exists) {
          console.log("📋 Creating migration tracking table...");
          await client`
            CREATE TABLE IF NOT EXISTS "__drizzle_migrations" (
              id SERIAL PRIMARY KEY,
              hash text NOT NULL,
              created_at bigint
            );
          `;
        }

        // Compute hash from migration file and check if it's recorded
        const migrationFile = resolve(process.cwd(), "drizzle/0000_fantastic_black_queen.sql");
        if (existsSync(migrationFile)) {
          const hash = await computeMigrationHash(migrationFile);

          const migrationCheck = await client`
            SELECT hash FROM "__drizzle_migrations"
            WHERE hash = ${hash}
          `;

          if (migrationCheck.length === 0) {
            console.log("📝 Recording existing migration in tracking table...");
            await client`
              INSERT INTO "__drizzle_migrations" (hash, created_at)
              VALUES (${hash}, ${Date.now()})
            `;
            console.log("✅ Migration marked as applied!");
          } else {
            console.log("✅ Migration already recorded. Database is up to date.");
          }
        } else {
          console.warn("⚠️  Migration file not found. Tables exist but migration cannot be verified.");
        }
      } else {
        console.error("❌ Some tables are missing. Please check your database state.");
        throw error;
      }
    } else {
      console.error("❌ Migration failed:", error);
      throw error;
    }
  } finally {
    await client.end();
  }
}

main().catch((error) => {
  console.error("Fatal error during migration:", error);
  process.exit(1);
});
