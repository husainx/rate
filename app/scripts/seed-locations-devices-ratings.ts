/**
 * Seed script for locations, devices, and ratings
 * Creates:
 * - 3 main locations
 * - 8 sub locations
 * - 10 devices
 * - Ratings for 2 months before current date for each device
 */
import { config } from "dotenv";
import { drizzle } from "drizzle-orm/postgres-js";
import postgres from "postgres";
import * as schema from "../src/lib/db/schema";
import { eq } from "drizzle-orm";
import { generatePairingCode, generateRatingScore, randomPick, sampleComments, sampleCustomerNames, sampleContacts } from "./seed-utils";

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
    console.log("🌱 Starting seed for locations, devices, and ratings...");

    // Get or create a vendor
    let vendor = await db.select().from(schema.vendors).limit(1);
    if (vendor.length === 0) {
      console.log("📦 Creating default vendor...");
      const [newVendor] = await db
        .insert(schema.vendors)
        .values({
          name: "Default Vendor",
          slug: "default-vendor",
        })
        .returning();
      vendor = [newVendor];
      console.log(`✓ Created vendor: ${newVendor.name} (ID: ${newVendor.id})`);
    } else {
      console.log(`✓ Using existing vendor: ${vendor[0].name} (ID: ${vendor[0].id})`);
    }
    const vendorId = vendor[0].id;

    // Get or create location types
    // Main location type (e.g., "region")
    let mainLocationType = await db
      .select()
      .from(schema.locationTypes)
      .where(eq(schema.locationTypes.name, "region"))
      .limit(1);

    if (mainLocationType.length === 0) {
      const [newType] = await db
        .insert(schema.locationTypes)
        .values({
          name: "region",
          vendorId,
        })
        .returning();
      mainLocationType = [newType];
      console.log(`✓ Created location type: ${newType.name}`);
    } else {
      console.log(`✓ Using existing location type: ${mainLocationType[0].name}`);
    }
    const mainLocationTypeId = mainLocationType[0].id;

    // Sub location type (e.g., "store")
    let subLocationType = await db
      .select()
      .from(schema.locationTypes)
      .where(eq(schema.locationTypes.name, "store"))
      .limit(1);

    if (subLocationType.length === 0) {
      const [newType] = await db
        .insert(schema.locationTypes)
        .values({
          name: "store",
          vendorId,
        })
        .returning();
      subLocationType = [newType];
      console.log(`✓ Created location type: ${newType.name}`);
    } else {
      console.log(`✓ Using existing location type: ${subLocationType[0].name}`);
    }
    const subLocationTypeId = subLocationType[0].id;

    // Create 3 main locations
    console.log("\n📍 Creating 3 main locations...");
    const mainLocationNames = ["North Region", "South Region", "East Region"];
    const mainLocations = [];

    for (const name of mainLocationNames) {
      // Check if location already exists
      const existing = await db
        .select()
        .from(schema.locations)
        .where(eq(schema.locations.name, name))
        .limit(1);

      if (existing.length === 0) {
        const [newLocation] = await db
          .insert(schema.locations)
          .values({
            name,
            typeId: mainLocationTypeId,
            vendorId,
            parentId: null, // Main locations have no parent
          })
          .returning();
        mainLocations.push(newLocation);
        console.log(`  ✓ Created: ${newLocation.name} (ID: ${newLocation.id})`);
      } else {
        mainLocations.push(existing[0]);
        console.log(`  ✓ Using existing: ${existing[0].name} (ID: ${existing[0].id})`);
      }
    }

    // Create 8 sub locations
    console.log("\n📍 Creating 8 sub locations...");
    const subLocationNames = [
      "Store A", "Store B", "Store C", "Store D",
      "Store E", "Store F", "Store G", "Store H"
    ];
    const subLocations = [];

    // Distribute sub locations across main locations
    for (let i = 0; i < subLocationNames.length; i++) {
      const name = subLocationNames[i];
      const parentLocation = mainLocations[i % mainLocations.length]; // Distribute evenly

      // Check if location already exists
      const existing = await db
        .select()
        .from(schema.locations)
        .where(eq(schema.locations.name, name))
        .limit(1);

      if (existing.length === 0) {
        const [newLocation] = await db
          .insert(schema.locations)
          .values({
            name,
            typeId: subLocationTypeId,
            vendorId,
            parentId: parentLocation.id,
          })
          .returning();
        subLocations.push(newLocation);
        console.log(`  ✓ Created: ${newLocation.name} (ID: ${newLocation.id}) under ${parentLocation.name}`);
      } else {
        subLocations.push(existing[0]);
        console.log(`  ✓ Using existing: ${existing[0].name} (ID: ${existing[0].id})`);
      }
    }

    // Combine all locations for device distribution
    const allLocations = [...mainLocations, ...subLocations];

    // Create 10 devices
    console.log("\n📱 Creating 10 devices...");
    const devices = [];

    for (let i = 1; i <= 10; i++) {
      // Distribute devices across all locations
      const location = allLocations[i % allLocations.length];
      const label = `Device ${i}`;
      const pairingCode = generatePairingCode();

      // Check if device already exists
      const existing = await db
        .select()
        .from(schema.devices)
        .where(eq(schema.devices.label, label))
        .limit(1);

      if (existing.length === 0) {
        const [newDevice] = await db
          .insert(schema.devices)
          .values({
            label,
            pairingCode,
            locationId: location.id,
            vendorId,
            active: true,
          })
          .returning();
        devices.push(newDevice);
        console.log(`  ✓ Created: ${newDevice.label} (ID: ${newDevice.id}) at ${location.name}`);
      } else {
        devices.push(existing[0]);
        console.log(`  ✓ Using existing: ${existing[0].label} (ID: ${existing[0].id})`);
      }
    }

    // Create ratings for 2 months before current date
    console.log("\n⭐ Creating ratings for the past 2 months...");
    const now = new Date();
    const twoMonthsAgo = new Date(now);
    twoMonthsAgo.setMonth(twoMonthsAgo.getMonth() - 2);

    let totalRatings = 0;

    for (const device of devices) {
      // Get the device's location
      const deviceLocation = allLocations.find(loc => loc.id === device.locationId);
      if (!deviceLocation) continue;

      // Generate ratings distributed across the 2 months
      // Average 3-5 ratings per day per device (realistic distribution)
      const daysDiff = Math.floor((now.getTime() - twoMonthsAgo.getTime()) / (1000 * 60 * 60 * 24));
      const ratingsPerDevice = Math.floor(daysDiff * (3 + Math.random() * 2)); // 3-5 per day

      const ratingsToInsert = [];

      for (let i = 0; i < ratingsPerDevice; i++) {
        // Generate a random date within the 2-month period
        const randomDaysAgo = Math.random() * daysDiff;
        const randomHoursAgo = Math.random() * 24;
        const randomMinutesAgo = Math.random() * 60;

        const ratingDate = new Date(now);
        ratingDate.setDate(ratingDate.getDate() - randomDaysAgo);
        ratingDate.setHours(ratingDate.getHours() - randomHoursAgo);
        ratingDate.setMinutes(ratingDate.getMinutes() - randomMinutesAgo);

        const score = generateRatingScore();
        const comment = randomPick(sampleComments);
        const customerName = randomPick(sampleCustomerNames);
        const contact = randomPick(sampleContacts);

        ratingsToInsert.push({
          deviceId: device.id,
          locationId: deviceLocation.id,
          vendorId,
          score,
          comment: comment || null,
          customerName: customerName || null,
          contact: contact || null,
          createdAt: ratingDate,
        });
      }

      // Insert ratings in batches
      if (ratingsToInsert.length > 0) {
        await db.insert(schema.ratings).values(ratingsToInsert);
        totalRatings += ratingsToInsert.length;
        console.log(`  ✓ Created ${ratingsToInsert.length} ratings for ${device.label}`);
      }
    }

    console.log(`\n✅ Seeding completed!`);
    console.log(`   - Main locations: ${mainLocations.length}`);
    console.log(`   - Sub locations: ${subLocations.length}`);
    console.log(`   - Devices: ${devices.length}`);
    console.log(`   - Total ratings: ${totalRatings}`);
    console.log(`   - Date range: ${twoMonthsAgo.toLocaleDateString()} to ${now.toLocaleDateString()}`);

  } catch (error) {
    console.error("❌ Error seeding database:", error);
    throw error;
  } finally {
    await client.end();
  }
}

main();




