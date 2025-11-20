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
import { eq, isNull, isNotNull } from "drizzle-orm";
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
    // Hash the password for the admin user
    const hashedPassword = await bcrypt.hash("admin@123", 10);

    // Insert admin user data using Drizzle
    // Use onConflictDoNothing to handle duplicates gracefully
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
    console.log("  Admin user: admin@example.com / admin123");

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

    // Fetch all existing devices to get their IDs and locationIds
    const existingDevices = await db.select().from(schema.devices);

    // Seed ratings for the past 3 months (90 days)
    const ratings = [];
    const now = new Date();
    const threeMonthsAgo = new Date(now);
    threeMonthsAgo.setDate(threeMonthsAgo.getDate() - 90);

    // Sample comments for variety
    const sampleComments = [
      "Great service!",
      "Very satisfied",
      "Could be better",
      "Excellent experience",
      "Needs improvement",
      "Outstanding service",
      "Average experience",
      "Highly recommend",
      "Not impressed",
      "Fantastic!",
      null, // Some ratings won't have comments
      null,
      null,
    ];

    // Sample customer names
    const sampleNames = [
      "John Doe",
      "Jane Smith",
      "Bob Johnson",
      "Alice Williams",
      "Charlie Brown",
      "Diana Prince",
      "Frank Miller",
      "Grace Lee",
      "Henry Davis",
      "Ivy Chen",
      null, // Some ratings won't have names
      null,
      null,
    ];

    // Sample contact info
    const sampleContacts = [
      "john.doe@email.com",
      "jane.smith@email.com",
      "+1234567890",
      "bob.j@email.com",
      "+1987654321",
      null, // Some ratings won't have contact
      null,
      null,
      null,
    ];

    // Generate ratings spread across 3 months
    // Create approximately 5-10 ratings per day on average
    const totalRatings = 90 * 7; // ~7 ratings per day for 90 days = 630 ratings

    for (let i = 0; i < totalRatings; i++) {
      // Random date within the past 3 months
      const daysAgo = Math.floor(Math.random() * 90);
      const hoursAgo = Math.floor(Math.random() * 24);
      const minutesAgo = Math.floor(Math.random() * 60);

      const createdAt = new Date(now);
      createdAt.setDate(createdAt.getDate() - daysAgo);
      createdAt.setHours(createdAt.getHours() - hoursAgo);
      createdAt.setMinutes(createdAt.getMinutes() - minutesAgo);

      // Pick a random device
      const device = existingDevices[Math.floor(Math.random() * existingDevices.length)];

      // Score distribution: more positive ratings (4-5) than negative (1-2)
      // 60% chance of 4-5, 30% chance of 3, 10% chance of 1-2
      const scoreRand = Math.random();
      let score: number;
      if (scoreRand < 0.6) {
        score = Math.random() < 0.5 ? 4 : 5; // 4 or 5
      } else if (scoreRand < 0.9) {
        score = 3;
      } else {
        score = Math.random() < 0.5 ? 1 : 2; // 1 or 2
      }

      // Randomly include comment, name, and contact (not all ratings have them)
      const comment = sampleComments[Math.floor(Math.random() * sampleComments.length)];
      const customerName = sampleNames[Math.floor(Math.random() * sampleNames.length)];
      const contact = sampleContacts[Math.floor(Math.random() * sampleContacts.length)];

      ratings.push({
        deviceId: device.id,
        locationId: device.locationId, // Match the device's location
        score,
        comment: comment || null,
        customerName: customerName || null,
        contact: contact || null,
        createdAt,
      });
    }

    // Insert ratings in batches to avoid overwhelming the database
    const batchSize = 100;
    for (let i = 0; i < ratings.length; i += batchSize) {
      const batch = ratings.slice(i, i + batchSize);
      await db.insert(schema.ratings).values(batch);
    }

    console.log(`✓ Seeded ${ratings.length} ratings across the past 3 months`);

    console.log("\n✅ Database seeding completed successfully!");
  } finally {
    // Close the database connection
    await client.end();
  }
}

main().catch((error) => {
  console.error("Error seeding database:", error);

  if (error.message?.includes("does not exist") || error.message?.includes("relation")) {
    console.error("\n❌ Database tables don't exist yet!");
    console.error("Please run: npm run db:push");
    console.error("This will create all tables from your schema.\n");
  }

  process.exit(1);
});
