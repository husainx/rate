/**
 * Script to manually apply the role column migration to user_vendors table
 */
import { config } from "dotenv";
import postgres from "postgres";

// Load environment variables
config({ path: [".env.local", ".env"] });

async function main() {
  if (!process.env.DATABASE_URL) {
    throw new Error("DATABASE_URL environment variable is not set");
  }

  const client = postgres(process.env.DATABASE_URL, { prepare: false });

  try {
    console.log("🔍 Checking if 'role' column exists in user_vendors table...");

    // Check if column exists
    const checkResult = await client`
      SELECT column_name 
      FROM information_schema.columns 
      WHERE table_name = 'user_vendors' 
      AND column_name = 'role'
    `;

    if (checkResult.length > 0) {
      console.log("✅ Column 'role' already exists in user_vendors table");
    } else {
      console.log("➕ Adding 'role' column to user_vendors table...");
      
      await client`
        ALTER TABLE "user_vendors" ADD COLUMN "role" varchar(20);
      `;

      console.log("✅ Successfully added 'role' column to user_vendors table");
    }

    // Record migration in tracking table
    const migrationTag = "0007_add_role_to_user_vendors";
    const migrationHash = migrationTag;
    const migrationTime = Date.now();

    const existingMigration = await client`
      SELECT * FROM "__drizzle_migrations" WHERE hash = ${migrationHash}
    `;

    if (existingMigration.length === 0) {
      await client`
        INSERT INTO "__drizzle_migrations" (hash, created_at)
        VALUES (${migrationHash}, ${migrationTime})
        ON CONFLICT DO NOTHING
      `;
      console.log("✅ Migration recorded in tracking table");
    } else {
      console.log("✅ Migration already recorded in tracking table");
    }

    console.log("\n✅ Migration completed successfully!");
  } catch (error: any) {
    if (error.code === "42701") {
      // Column already exists
      console.log("✅ Column 'role' already exists (error code indicates it exists)");
    } else {
      console.error("❌ Error applying migration:", error);
      throw error;
    }
  } finally {
    await client.end();
  }
}

main();

