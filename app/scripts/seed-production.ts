/**
 * Production seed script
 * Seeds the database with super admin user only
 * Only runs if the database is empty (safe for production deployments)
 */
import { config } from "dotenv";
import { drizzle } from "drizzle-orm/postgres-js";
import postgres from "postgres";
import * as schema from "../src/lib/db/schema";
import { eq, count } from "drizzle-orm";
import bcrypt from "bcryptjs";

// Load environment variables
// Note: DATABASE_URL from process.env takes precedence over .env files
// This allows: DATABASE_URL=prod_url npm run db:seed:prod
config({ path: [".env.local", ".env"] });

async function main() {
  if (!process.env.DATABASE_URL) {
    throw new Error("DATABASE_URL environment variable is not set");
  }

  // Show which database we're connecting to (for safety)
  const dbUrl = new URL(process.env.DATABASE_URL);
  console.log(`🔗 Connecting to database: ${dbUrl.hostname}${dbUrl.pathname}`);

  // Warn if using local database
  if (dbUrl.hostname === "localhost" || dbUrl.hostname === "127.0.0.1") {
    console.warn("⚠️  WARNING: Connecting to LOCAL database!");
    console.warn("   To seed production, use: DATABASE_URL=your_prod_url npm run db:seed:prod");
  }

  // Create database connection
  const client = postgres(process.env.DATABASE_URL, { prepare: false });
  const db = drizzle(client, { schema });

  try {
    // Check if database is already seeded
    const [userCount] = await db.select({ count: count() }).from(schema.users);

    if (userCount.count > 0) {
      console.log("⚠️  Database appears to already be seeded. Skipping seed operation.");
      console.log(`   Users: ${userCount.count}`);
      return;
    }

    console.log("🌱 Starting production database seeding...");

    // Hash the password for the super admin user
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

    console.log("✓ Super admin user seeded successfully!");
    console.log("  Email: husainhabyb@gmail.com");
    console.log("  Password: Boris@123#");
    console.log("  Role: super_admin");

    console.log("\n✅ Database seeding completed!");
  } catch (error) {
    console.error("❌ Error seeding database:", error);
    throw error;
  } finally {
    await client.end();
  }
}

main();
