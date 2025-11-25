-- Drop old unique constraint on location_types.name
ALTER TABLE "location_types" DROP CONSTRAINT "location_types_name_unique";--> statement-breakpoint
-- Add vendor_id columns (nullable first)
ALTER TABLE "devices" ADD COLUMN "vendor_id" integer;--> statement-breakpoint
ALTER TABLE "location_types" ADD COLUMN "vendor_id" integer;--> statement-breakpoint
ALTER TABLE "ratings" ADD COLUMN "vendor_id" integer;--> statement-breakpoint
-- Update existing devices to use vendor_id from their location
UPDATE "devices" SET "vendor_id" = (SELECT "vendor_id" FROM "locations" WHERE "locations"."id" = "devices"."location_id" LIMIT 1) WHERE "vendor_id" IS NULL;--> statement-breakpoint
-- Update existing ratings to use vendor_id from their location
UPDATE "ratings" SET "vendor_id" = (SELECT "vendor_id" FROM "locations" WHERE "locations"."id" = "ratings"."location_id" LIMIT 1) WHERE "vendor_id" IS NULL;--> statement-breakpoint
-- Update existing location_types to use vendor_id from locations that use them
-- If a location_type is used by multiple vendors, assign to the first vendor found
-- If not used by any location, assign to default vendor
UPDATE "location_types" SET "vendor_id" = (
  SELECT COALESCE(
    (SELECT DISTINCT "vendor_id" FROM "locations" WHERE "locations"."type_id" = "location_types"."id" LIMIT 1),
    (SELECT "id" FROM "vendors" WHERE "slug" = 'default-vendor' LIMIT 1)
  )
) WHERE "vendor_id" IS NULL;--> statement-breakpoint
-- Now make all vendor_id columns NOT NULL
ALTER TABLE "devices" ALTER COLUMN "vendor_id" SET NOT NULL;--> statement-breakpoint
ALTER TABLE "location_types" ALTER COLUMN "vendor_id" SET NOT NULL;--> statement-breakpoint
ALTER TABLE "ratings" ALTER COLUMN "vendor_id" SET NOT NULL;--> statement-breakpoint
-- Add foreign key constraints
ALTER TABLE "devices" ADD CONSTRAINT "devices_vendor_id_vendors_id_fk" FOREIGN KEY ("vendor_id") REFERENCES "public"."vendors"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "location_types" ADD CONSTRAINT "location_types_vendor_id_vendors_id_fk" FOREIGN KEY ("vendor_id") REFERENCES "public"."vendors"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "ratings" ADD CONSTRAINT "ratings_vendor_id_vendors_id_fk" FOREIGN KEY ("vendor_id") REFERENCES "public"."vendors"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
-- Add new unique constraint on location_types (name, vendor_id)
ALTER TABLE "location_types" ADD CONSTRAINT "location_types_name_vendor_id_unique" UNIQUE("name","vendor_id");