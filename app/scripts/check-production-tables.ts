/**
 * Script to check which tables exist in production database
 */
import { config } from "dotenv";
import postgres from "postgres";

// Load environment variables from production
config({ path: [".env.local.production", ".env.local", ".env"] });

const expectedTables = [
  "vendors",
  "users",
  "location_types",
  "locations",
  "device_profiles",
  "devices",
  "ratings",
  "user_vendors",
  "emoji_collections",
  "emoji_items",
  "feedback_daily_device_stats",
  "feedback_hourly_device_stats",
];

async function main() {
  if (!process.env.DATABASE_URL) {
    throw new Error("DATABASE_URL environment variable is not set");
  }

  console.log("🔍 Checking production database tables...\n");

  const client = postgres(process.env.DATABASE_URL, {
    max: 1,
  });

  try {
    // Get all tables in the public schema
    const tables = await client`
      SELECT table_name
      FROM information_schema.tables
      WHERE table_schema = 'public'
      AND table_type = 'BASE TABLE'
      ORDER BY table_name;
    `;

    const existingTableNames = tables.map((t: any) => t.table_name);

    console.log(`📊 Found ${existingTableNames.length} tables in database:\n`);
    existingTableNames.forEach((name: string) => {
      console.log(`   ✓ ${name}`);
    });

    console.log(`\n📋 Expected tables (${expectedTables.length}):\n`);
    const missing: string[] = [];
    const extra: string[] = [];

    expectedTables.forEach((table) => {
      if (existingTableNames.includes(table)) {
        console.log(`   ✅ ${table}`);
      } else {
        console.log(`   ❌ ${table} - MISSING`);
        missing.push(table);
      }
    });

    // Check for extra tables (not in expected list, excluding system tables)
    existingTableNames.forEach((table: string) => {
      if (!expectedTables.includes(table) && !table.startsWith("__")) {
        extra.push(table);
      }
    });

    if (missing.length > 0) {
      console.log(`\n⚠️  Missing ${missing.length} table(s):`);
      missing.forEach((table) => console.log(`   - ${table}`));
    } else {
      console.log(`\n✅ All expected tables exist!`);
    }

    if (extra.length > 0) {
      console.log(`\n📌 Extra tables found (not in schema):`);
      extra.forEach((table) => console.log(`   - ${table}`));
    }

    // Check migration status
    const migrations = await client`
      SELECT hash, created_at
      FROM "__drizzle_migrations"
      ORDER BY created_at;
    `;

    console.log(`\n📦 Applied migrations (${migrations.length}):`);
    migrations.forEach((m: any) => {
      console.log(`   - ${m.hash} (${new Date(Number(m.created_at)).toISOString()})`);
    });
  } catch (error: any) {
    console.error("❌ Error checking tables:", error.message);
    throw error;
  } finally {
    await client.end();
  }
}

main().catch((error) => {
  console.error("Fatal error:", error);
  process.exit(1);
});



