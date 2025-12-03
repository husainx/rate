/**
 * Development seed script
 * Seeds the database with super admin user only
 */
import { config } from "dotenv";
import { drizzle } from "drizzle-orm/postgres-js";
import postgres from "postgres";
import * as schema from "../src/lib/db/schema";
import { eq } from "drizzle-orm";
import bcrypt from "bcryptjs";

// Load environment variables
config({ path: [".env.local", ".env"] });

async function main() {
  if (!process.env.DATABASE_URL) {
    throw new Error("DATABASE_URL environment variable is not set");
  }

  // Create database connection
  const client = postgres(process.env.DATABASE_URL, { prepare: false });
  const db = drizzle(client, { schema });

  try {
    console.log("🌱 Starting database seeding...");

    // Hash the password for the super admin user
    const hashedPassword = await bcrypt.hash("Boris@123#", 10);

    // Insert super admin user data using Drizzle
    // Use onConflictDoNothing to handle duplicates gracefully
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

    console.log("\n✅ Database seeding completed!");
  } catch (error) {
    console.error("❌ Error seeding database:", error);
    throw error;
  } finally {
    await client.end();
  }
}

main();
