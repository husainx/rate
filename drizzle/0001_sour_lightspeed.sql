CREATE TABLE "vendors" (
	"id" serial PRIMARY KEY NOT NULL,
	"name" varchar(120) NOT NULL,
	"slug" varchar(120) NOT NULL,
	"created_at" timestamp DEFAULT now(),
	"updated_at" timestamp DEFAULT now(),
	CONSTRAINT "vendors_slug_unique" UNIQUE("slug")
);
--> statement-breakpoint
-- Create default vendor for existing data
INSERT INTO "vendors" ("name", "slug") VALUES ('Default Vendor', 'default-vendor') ON CONFLICT ("slug") DO NOTHING;
--> statement-breakpoint
-- Add vendor_id columns (nullable first)
ALTER TABLE "locations" ADD COLUMN "vendor_id" integer;--> statement-breakpoint
ALTER TABLE "users" ADD COLUMN "vendor_id" integer;--> statement-breakpoint
-- Update existing locations and users to use default vendor
UPDATE "locations" SET "vendor_id" = (SELECT "id" FROM "vendors" WHERE "slug" = 'default-vendor' LIMIT 1) WHERE "vendor_id" IS NULL;
UPDATE "users" SET "vendor_id" = (SELECT "id" FROM "vendors" WHERE "slug" = 'default-vendor' LIMIT 1) WHERE "vendor_id" IS NULL;
--> statement-breakpoint
-- Now make locations.vendor_id NOT NULL
ALTER TABLE "locations" ALTER COLUMN "vendor_id" SET NOT NULL;--> statement-breakpoint
-- Add foreign key constraints
ALTER TABLE "locations" ADD CONSTRAINT "locations_vendor_id_vendors_id_fk" FOREIGN KEY ("vendor_id") REFERENCES "public"."vendors"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "users" ADD CONSTRAINT "users_vendor_id_vendors_id_fk" FOREIGN KEY ("vendor_id") REFERENCES "public"."vendors"("id") ON DELETE no action ON UPDATE no action;