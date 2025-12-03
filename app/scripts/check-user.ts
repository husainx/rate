/**
 * Check and fix user vendor access
 */
import { config } from "dotenv";
import { drizzle } from "drizzle-orm/postgres-js";
import postgres from "postgres";
import * as schema from "../src/lib/db/schema";
import { eq } from "drizzle-orm";

// Load environment variables
config({ path: [".env.local", ".env"] });

async function main() {
  if (!process.env.DATABASE_URL) {
    throw new Error("DATABASE_URL environment variable is not set");
  }

  const client = postgres(process.env.DATABASE_URL, { prepare: false });
  const db = drizzle(client, { schema });

  try {
    console.log("🔍 Checking user: admin@eye.com\n");

    // Find user
    const user = await db.query.users.findFirst({
      where: eq(schema.users.email, "admin@eye.com"),
      with: {
        userVendors: {
          with: {
            vendor: true,
          },
        },
      },
    });

    if (!user) {
      console.log("❌ User not found: admin@eye.com");
      console.log("\nAvailable users:");
      const allUsers = await db.query.users.findMany({
        columns: {
          id: true,
          email: true,
          role: true,
          vendorId: true,
        },
      });
      allUsers.forEach((u) => {
        console.log(`  - ${u.email} (ID: ${u.id}, Role: ${u.role}, VendorId: ${u.vendorId || "null"})`);
      });
      return;
    }

    console.log("✓ User found:");
    console.log(`  ID: ${user.id}`);
    console.log(`  Email: ${user.email}`);
    console.log(`  Role: ${user.role}`);
    console.log(`  VendorId: ${user.vendorId || "null"}`);
    console.log(`  UserVendor associations: ${user.userVendors?.length || 0}`);

    if (user.userVendors && user.userVendors.length > 0) {
      console.log("\n  Vendor associations:");
      user.userVendors.forEach((uv) => {
        console.log(`    - Vendor ID: ${uv.vendorId} (${uv.vendor?.name || "unknown"}), Role: ${uv.role || "none"}`);
      });
    }

    // Check if vendor exists
    const vendors = await db.query.vendors.findMany();
    console.log(`\n📦 Available vendors (${vendors.length}):`);
    vendors.forEach((v) => {
      console.log(`  - ${v.name} (ID: ${v.id}, Slug: ${v.slug})`);
    });

    // If user has no vendorId and there's a vendor, suggest fixing it
    if (!user.vendorId && vendors.length > 0) {
      const firstVendor = vendors[0];
      console.log(`\n⚠️  User has no vendorId. Would you like to:`);
      console.log(`  1. Set vendorId to ${firstVendor.id} (${firstVendor.name})`);
      console.log(`  2. Create a userVendors association`);
    }

    // If user has vendorId but no userVendors association, suggest creating it
    if (user.vendorId && (!user.userVendors || user.userVendors.length === 0)) {
      console.log(`\n⚠️  User has vendorId but no userVendors association.`);
      console.log(`  This might cause access issues. Consider creating a userVendors entry.`);
    }

  } catch (error) {
    console.error("❌ Error:", error);
    throw error;
  } finally {
    await client.end();
  }
}

main().catch((error) => {
  console.error("Fatal error:", error);
  process.exit(1);
});
