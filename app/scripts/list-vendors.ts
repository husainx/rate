/**
 * Script to list all vendors and users for testing
 */
import { config } from "dotenv";
import { db } from "@/lib/db";
import { users, vendors, userVendors } from "@/lib/db/schema";

// Load environment variables
config({ path: [".env.local", ".env"] });

async function main() {
  try {
    console.log("📋 All Vendors:\n");
    const allVendors = await db.query.vendors.findMany({
      orderBy: (vendors, { asc }) => [asc(vendors.name)],
    });

    allVendors.forEach((v) => {
      console.log(`   ID: ${v.id} - ${v.name} (${v.slug})`);
    });

    console.log("\n👥 All Users:\n");
    const allUsers = await db.query.users.findMany({
      orderBy: (users, { asc }) => [asc(users.email)],
    });

    allUsers.forEach((u) => {
      console.log(`   ID: ${u.id} - ${u.email} (${u.role}) - vendorId: ${u.vendorId || 'none'}`);
    });

    console.log("\n🔗 User-Vendor Associations:\n");
    const associations = await db.query.userVendors.findMany({
      with: {
        user: true,
        vendor: true,
      },
    });

    if (associations.length === 0) {
      console.log("   No associations found");
    } else {
      associations.forEach((uv: any) => {
        console.log(`   User ${uv.user.id} (${uv.user.email}) ↔ Vendor ${uv.vendor.id} (${uv.vendor.name})`);
      });
    }

  } catch (error: any) {
    console.error("❌ Error:", error.message);
    process.exit(1);
  }
}

main().catch((error) => {
  console.error("Fatal error:", error);
  process.exit(1);
});
