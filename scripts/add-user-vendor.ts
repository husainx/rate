/**
 * Script to associate a user with additional vendors for testing tenant switching
 * Usage: npx tsx scripts/add-user-vendor.ts <userId> <vendorId>
 */
import { config } from "dotenv";
import { db } from "@/lib/db";
import { users, vendors, userVendors } from "@/lib/db/schema";
import { eq, and } from "drizzle-orm";

// Load environment variables
config({ path: [".env.local", ".env"] });

async function main() {
  const args = process.argv.slice(2);

  if (args.length < 2) {
    console.error("Usage: npx tsx scripts/add-user-vendor.ts <userId> <vendorId>");
    console.error("Example: npx tsx scripts/add-user-vendor.ts 1 2");
    process.exit(1);
  }

  const userId = parseInt(args[0]);
  const vendorId = parseInt(args[1]);

  if (isNaN(userId) || isNaN(vendorId)) {
    console.error("Error: userId and vendorId must be numbers");
    process.exit(1);
  }

  try {
    // Check if user exists
    const user = await db.query.users.findFirst({
      where: eq(users.id, userId),
    });

    if (!user) {
      console.error(`Error: User with ID ${userId} not found`);
      process.exit(1);
    }

    // Check if vendor exists
    const vendor = await db.query.vendors.findFirst({
      where: eq(vendors.id, vendorId),
    });

    if (!vendor) {
      console.error(`Error: Vendor with ID ${vendorId} not found`);
      process.exit(1);
    }

    // Check if association already exists
    const existing = await db.query.userVendors.findFirst({
      where: and(
        eq(userVendors.userId, userId),
        eq(userVendors.vendorId, vendorId)
      ),
    });

    if (existing) {
      console.log(`✅ User ${userId} is already associated with vendor ${vendorId} (${vendor.name})`);
      return;
    }

    // Create association
    await db.insert(userVendors).values({
      userId,
      vendorId,
    });

    console.log(`✅ Successfully associated user ${userId} (${user.email}) with vendor ${vendorId} (${vendor.name})`);

    // Show all vendor associations for this user
    const allAssociations = await db.query.userVendors.findMany({
      where: eq(userVendors.userId, userId),
      with: {
        vendor: true,
      },
    });

    console.log(`\n📋 User ${userId} is now associated with ${allAssociations.length} vendor(s):`);
    allAssociations.forEach((uv: any) => {
      console.log(`   - Vendor ${uv.vendor.id}: ${uv.vendor.name}`);
    });

  } catch (error: any) {
    console.error("❌ Error:", error.message);
    if (error.code === "23505") {
      console.error("   This association already exists (unique constraint violation)");
    }
    process.exit(1);
  }
}

main().catch((error) => {
  console.error("Fatal error:", error);
  process.exit(1);
});
