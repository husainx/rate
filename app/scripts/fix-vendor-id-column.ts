/**
 * Script to add vendor_id column to locations table if it doesn't exist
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
    console.log("🔧 Checking locations table structure...\n");

    // Check if vendor_id column exists
    const columnCheck = await client`
      SELECT column_name
      FROM information_schema.columns
      WHERE table_name = 'locations' AND column_name = 'vendor_id';
    `;

    if (columnCheck.length > 0) {
      console.log("✅ vendor_id column already exists in locations table");
    } else {
      console.log("❌ vendor_id column does NOT exist in locations table");
      console.log("📝 Adding vendor_id column...\n");

      // Check if vendors table exists and has data
      const vendorsCheck = await client`
        SELECT id FROM vendors LIMIT 1;
      `;

      if (vendorsCheck.length === 0) {
        console.log("⚠️  No vendors found. Creating default vendor...");
        await client`
          INSERT INTO vendors (name, slug)
          VALUES ('Default Vendor', 'default-vendor')
          ON CONFLICT (slug) DO NOTHING;
        `;
      }

      const defaultVendor = await client`
        SELECT id FROM vendors WHERE slug = 'default-vendor' LIMIT 1;
      `;

      if (defaultVendor.length === 0) {
        const [newVendor] = await client`
          INSERT INTO vendors (name, slug)
          VALUES ('Default Vendor', 'default-vendor')
          RETURNING id;
        `;
        console.log(`✅ Created default vendor with ID: ${newVendor.id}`);
      }

      const vendorId = defaultVendor[0]?.id || (await client`SELECT id FROM vendors LIMIT 1`)[0]?.id;

      // Add vendor_id column as nullable first
      await client.unsafe(`
        ALTER TABLE locations ADD COLUMN vendor_id integer;
      `);
      console.log("✅ Added vendor_id column (nullable)");

      // Update existing locations to use default vendor
      if (vendorId) {
        await client.unsafe(`
          UPDATE locations
          SET vendor_id = ${vendorId}
          WHERE vendor_id IS NULL;
        `);
        console.log(`✅ Updated existing locations to use vendor ID ${vendorId}`);
      }

      // Make it NOT NULL
      await client.unsafe(`
        ALTER TABLE locations ALTER COLUMN vendor_id SET NOT NULL;
      `);
      console.log("✅ Set vendor_id to NOT NULL");

      // Add foreign key constraint
      await client.unsafe(`
        ALTER TABLE locations
        ADD CONSTRAINT locations_vendor_id_vendors_id_fk
        FOREIGN KEY (vendor_id) REFERENCES vendors(id);
      `);
      console.log("✅ Added foreign key constraint");

      console.log("\n✅ Successfully added vendor_id column to locations table!");
    }

    // Verify the column exists now
    const verify = await client`
      SELECT column_name, data_type, is_nullable
      FROM information_schema.columns
      WHERE table_name = 'locations' AND column_name = 'vendor_id';
    `;

    if (verify.length > 0) {
      console.log("\n📊 Column details:");
      console.log(`   Name: ${verify[0].column_name}`);
      console.log(`   Type: ${verify[0].data_type}`);
      console.log(`   Nullable: ${verify[0].is_nullable}`);
    }

  } catch (error: any) {
    console.error("❌ Error:", error.message);
    if (error.code === "42701") {
      console.error("   Column already exists (this is okay)");
    } else {
      throw error;
    }
  } finally {
    await client.end();
  }
}

main().catch((error) => {
  console.error("Fatal error:", error);
  process.exit(1);
});
