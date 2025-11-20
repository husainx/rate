// Production seed script - only seeds if tables are empty
// Load environment variables FIRST, before any other imports
import { config } from "dotenv";
import { resolve } from "path";
import { existsSync } from "fs";

// Load .env.local file explicitly, fallback to .env
const envLocalPath = resolve(process.cwd(), ".env.local");
const envPath = resolve(process.cwd(), ".env");

if (existsSync(envLocalPath)) {
  config({ path: envLocalPath });
} else if (existsSync(envPath)) {
  config({ path: envPath });
} else {
  // Try default dotenv behavior
  config();
}

// Now import modules that depend on process.env
import { drizzle } from "drizzle-orm/postgres-js";
import postgres from "postgres";
import * as schema from "../src/lib/db/schema";
import { eq, isNull, isNotNull, count } from "drizzle-orm";
import bcrypt from "bcryptjs";

// Create database connection after env vars are loaded
const client = postgres(process.env.DATABASE_URL!, { prepare: false });
const db = drizzle(client, {
  schema,
  logger: process.env.NODE_ENV === "development",
});

// Helper function to generate random pairing code
function generatePairingCode(): string {
  return Math.random().toString(36).substring(2, 8).toUpperCase();
}

// Helper function to generate random PIN
function generatePin(): string {
  return Math.floor(100000 + Math.random() * 900000).toString();
}

async function main() {
  try {
    // Check if database is already seeded
    const [userCount] = await db.select({ count: count() }).from(schema.users);
    const [locationTypeCount] = await db.select({ count: count() }).from(schema.locationTypes);

    if (userCount.count > 0 || locationTypeCount.count > 0) {
      console.log("⚠️  Database appears to already be seeded. Skipping seed operation.");
      console.log(`   Users: ${userCount.count}, Location Types: ${locationTypeCount.count}`);
      return;
    }

    console.log("🌱 Starting database seeding...");

    // Hash the password for the admin user
    const hashedPassword = await bcrypt.hash("admin@123", 10);

    // Insert admin user data using Drizzle
    await db
      .insert(schema.users)
      .values({
        email: "husainhabyb@gmail.com",
        password: hashedPassword,
        name: "Admin User",
        role: "admin",
      })
      .onConflictDoNothing({ target: schema.users.email });

    console.log("✓ User seeded successfully!");

    // Seed 3 location types
    const locationTypeNames = ["Region", "Store", "Department"];
    const locationTypes = await db
      .insert(schema.locationTypes)
      .values(
        locationTypeNames.map((name) => ({ name }))
      )
      .onConflictDoNothing({ target: schema.locationTypes.name })
      .returning();

    console.log(`✓ Seeded ${locationTypes.length} location types`);

    // Get location type IDs (handle case where they already exist)
    const regionType = locationTypes.find((lt) => lt.name === "Region") ||
      (await db.select().from(schema.locationTypes).where(eq(schema.locationTypes.name, "Region")))[0];
    const storeType = locationTypes.find((lt) => lt.name === "Store") ||
      (await db.select().from(schema.locationTypes).where(eq(schema.locationTypes.name, "Store")))[0];
    const deptType = locationTypes.find((lt) => lt.name === "Department") ||
      (await db.select().from(schema.locationTypes).where(eq(schema.locationTypes.name, "Department")))[0];

    // Seed 4 main locations (no parentId, using Region type)
    const mainLocationNames = ["North Region", "South Region", "East Region", "West Region"];
    const mainLocations = await db
      .insert(schema.locations)
      .values(
        mainLocationNames.map((name) => ({
          name,
          typeId: regionType.id,
          parentId: null,
        }))
      )
      .onConflictDoNothing()
      .returning();

    // If locations already exist, fetch them
    const existingMainLocations = mainLocations.length === 0
      ? await db.select().from(schema.locations).where(isNull(schema.locations.parentId))
      : mainLocations;

    console.log(`✓ Seeded ${existingMainLocations.length} main locations`);

    // Seed 20 sublocations (5 per main location, using Store type)
    const subLocationNames = [
      // North Region stores
      "North Store A", "North Store B", "North Store C", "North Store D", "North Store E",
      // South Region stores
      "South Store A", "South Store B", "South Store C", "South Store D", "South Store E",
      // East Region stores
      "East Store A", "East Store B", "East Store C", "East Store D", "East Store E",
      // West Region stores
      "West Store A", "West Store B", "West Store C", "West Store D", "West Store E",
    ];

    const subLocations = await db
      .insert(schema.locations)
      .values(
        subLocationNames.map((name, index) => ({
          name,
          typeId: storeType.id,
          parentId: existingMainLocations[Math.floor(index / 5)].id,
        }))
      )
      .onConflictDoNothing()
      .returning();

    // If sublocations already exist, fetch them
    const existingSubLocations = subLocations.length === 0
      ? await db.select().from(schema.locations).where(isNotNull(schema.locations.parentId))
      : subLocations;

    console.log(`✓ Seeded ${existingSubLocations.length} sublocations`);

    // Seed 30 devices (distributed across all locations)
    const allLocations = [...existingMainLocations, ...existingSubLocations];
    const devices = [];

    for (let i = 0; i < 30; i++) {
      // Distribute devices across all locations
      const location = allLocations[i % allLocations.length];
      devices.push({
        locationId: location.id,
        label: `Device ${String(i + 1).padStart(2, "0")}`,
        pairingCode: generatePairingCode(),
        pairingPin: generatePin(),
        active: true,
      });
    }

    await db
      .insert(schema.devices)
      .values(devices)
      .onConflictDoNothing();

    console.log(`✓ Seeded 30 devices`);

    console.log("\n✅ Database seeding completed successfully!");
  } catch (error) {
    console.error("Error seeding database:", error);

    if (error instanceof Error && (error.message?.includes("does not exist") || error.message?.includes("relation"))) {
      console.error("\n❌ Database tables don't exist yet!");
      console.error("Please run migrations first.\n");
    }

    throw error;
  } finally {
    // Close the database connection
    await client.end();
  }
}

main().catch((error) => {
  console.error("Fatal error during seeding:", error);
  process.exit(1);
});
