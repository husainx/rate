/**
 * Database reset and seed script
 * Drops all tables, re-runs migrations, and seeds the database
 */
import { config } from "dotenv";
import { drizzle } from "drizzle-orm/postgres-js";
import postgres from "postgres";
import * as schema from "../src/lib/db/schema";
import { eq } from "drizzle-orm";
import bcrypt from "bcryptjs";
import { readFileSync } from "fs";
import { join } from "path";

// Load environment variables
config({ path: [".env.local", ".env"] });

async function main() {
  if (!process.env.DATABASE_URL) {
    throw new Error("DATABASE_URL environment variable is not set");
  }

  console.log("🔄 Resetting and seeding database...");

  // Create connection for reset
  const client = postgres(process.env.DATABASE_URL, {
    max: 1,
    onnotice: () => {}, // Suppress notices
  });

  try {
    const db = drizzle(client, { schema });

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

    console.log("✓ All database objects dropped successfully!");

    // Run migrations by executing SQL files directly in order
    console.log("\n🔄 Running migrations...");

    // Read journal to get migration order
    const journalPath = join(process.cwd(), "drizzle", "meta", "_journal.json");
    const journal = JSON.parse(readFileSync(journalPath, "utf-8"));
    const migrationsDir = join(process.cwd(), "drizzle");

    // Create __drizzle_migrations table first (Drizzle's tracking table structure)
    await client.unsafe(`
      CREATE TABLE IF NOT EXISTS "__drizzle_migrations" (
        id SERIAL PRIMARY KEY,
        hash text NOT NULL,
        created_at bigint
      );
    `);

    // Execute each migration in order from journal
    for (const entry of journal.entries) {
      const sqlFile = `${entry.tag}.sql`;
      console.log(`  Running ${sqlFile}...`);

      const sql = readFileSync(join(migrationsDir, sqlFile), "utf-8");

      // Split by statement breakpoint and execute each statement
      const statements = sql
        .split("--> statement-breakpoint")
        .map((s) => s.trim())
        .filter((s) => s.length > 0 && !s.startsWith("--"));

      for (const statement of statements) {
        const trimmed = statement.trim();
        if (trimmed) {
          await client.unsafe(trimmed);
        }
      }

      // Record migration in tracking table (using tag as hash)
      await client.unsafe(`
        INSERT INTO "__drizzle_migrations" (hash, created_at)
        VALUES ($1, $2)
        ON CONFLICT DO NOTHING;
      `, [entry.tag, entry.when]);
    }

    console.log("✅ Migrations completed successfully!");

    // Seed the database
    console.log("\n🌱 Seeding database...");
    const hashedPassword = await bcrypt.hash("Boris@123#", 10);

    // Insert super admin user data using Drizzle
    await db
      .insert(schema.users)
      .values({
        email: "husainhabyb@gmail.com",
        password: hashedPassword,
        name: "Super Admin",
        role: "super_admin",
        vendorId: null, // Super admin has no vendor
      })
      .onConflictDoNothing({ target: schema.users.email });

    // Update existing user if it exists
    await db
      .update(schema.users)
      .set({
        password: hashedPassword,
        name: "Super Admin",
        role: "super_admin",
        vendorId: null,
      })
      .where(eq(schema.users.email, "husainhabyb@gmail.com"));

    console.log("✓ Super admin user seeded successfully!");
    console.log("  Email: husainhabyb@gmail.com");
    console.log("  Password: Boris@123#");
    console.log("  Role: super_admin");

    console.log("\n✅ Database reset and seeding completed!");
  } catch (error) {
    console.error("❌ Database reset and seeding failed:", error);
    throw error;
  } finally {
    await client.end();
  }
}

main().catch((error) => {
  console.error("Fatal error during database reset and seeding:", error);
  process.exit(1);
});
