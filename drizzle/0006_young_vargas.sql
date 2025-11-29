CREATE TABLE "feedback_hourly_device_stats" (
	"id" serial PRIMARY KEY NOT NULL,
	"hour" timestamp NOT NULL,
	"device_id" integer NOT NULL,
	"primary_location_id" integer,
	"secondary_location_id" integer,
	"vendor_id" integer NOT NULL,
	"count_1" integer DEFAULT 0 NOT NULL,
	"count_2" integer DEFAULT 0 NOT NULL,
	"count_3" integer DEFAULT 0 NOT NULL,
	"count_4" integer DEFAULT 0 NOT NULL,
	"count_5" integer DEFAULT 0 NOT NULL,
	"total_count" integer DEFAULT 0 NOT NULL,
	"avg_rating" real,
	"low_count" integer DEFAULT 0 NOT NULL,
	"contact_low_count" integer DEFAULT 0 NOT NULL,
	"created_at" timestamp DEFAULT now() NOT NULL,
	"updated_at" timestamp DEFAULT now() NOT NULL,
	CONSTRAINT "feedback_hourly_device_stats_hour_device_uniq" UNIQUE("hour","device_id")
);
--> statement-breakpoint
ALTER TABLE "feedback_daily_device_stats" DROP CONSTRAINT "feedback_daily_device_stats_day_device_id_unique";--> statement-breakpoint
ALTER TABLE "feedback_daily_device_stats" DROP CONSTRAINT "feedback_daily_device_stats_device_id_devices_id_fk";
--> statement-breakpoint
ALTER TABLE "feedback_daily_device_stats" DROP CONSTRAINT "feedback_daily_device_stats_primary_location_id_locations_id_fk";
--> statement-breakpoint
ALTER TABLE "feedback_daily_device_stats" DROP CONSTRAINT "feedback_daily_device_stats_secondary_location_id_locations_id_fk";
--> statement-breakpoint
ALTER TABLE "feedback_daily_device_stats" DROP CONSTRAINT "feedback_daily_device_stats_vendor_id_vendors_id_fk";
--> statement-breakpoint
ALTER TABLE "feedback_daily_device_stats" ALTER COLUMN "created_at" SET NOT NULL;--> statement-breakpoint
ALTER TABLE "feedback_daily_device_stats" ALTER COLUMN "updated_at" SET NOT NULL;--> statement-breakpoint
ALTER TABLE "feedback_hourly_device_stats" ADD CONSTRAINT "feedback_hourly_device_stats_device_id_devices_id_fk" FOREIGN KEY ("device_id") REFERENCES "public"."devices"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "feedback_hourly_device_stats" ADD CONSTRAINT "feedback_hourly_device_stats_primary_location_id_locations_id_fk" FOREIGN KEY ("primary_location_id") REFERENCES "public"."locations"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "feedback_hourly_device_stats" ADD CONSTRAINT "feedback_hourly_device_stats_secondary_location_id_locations_id_fk" FOREIGN KEY ("secondary_location_id") REFERENCES "public"."locations"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "feedback_hourly_device_stats" ADD CONSTRAINT "feedback_hourly_device_stats_vendor_id_vendors_id_fk" FOREIGN KEY ("vendor_id") REFERENCES "public"."vendors"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "feedback_hourly_device_stats_primary_location_hour_idx" ON "feedback_hourly_device_stats" USING btree ("primary_location_id","hour");--> statement-breakpoint
CREATE INDEX "feedback_hourly_device_stats_secondary_location_hour_idx" ON "feedback_hourly_device_stats" USING btree ("secondary_location_id","hour");--> statement-breakpoint
CREATE INDEX "feedback_hourly_device_stats_vendor_hour_idx" ON "feedback_hourly_device_stats" USING btree ("vendor_id","hour");--> statement-breakpoint
ALTER TABLE "feedback_daily_device_stats" ADD CONSTRAINT "feedback_daily_device_stats_device_id_devices_id_fk" FOREIGN KEY ("device_id") REFERENCES "public"."devices"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "feedback_daily_device_stats" ADD CONSTRAINT "feedback_daily_device_stats_primary_location_id_locations_id_fk" FOREIGN KEY ("primary_location_id") REFERENCES "public"."locations"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "feedback_daily_device_stats" ADD CONSTRAINT "feedback_daily_device_stats_secondary_location_id_locations_id_fk" FOREIGN KEY ("secondary_location_id") REFERENCES "public"."locations"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "feedback_daily_device_stats" ADD CONSTRAINT "feedback_daily_device_stats_vendor_id_vendors_id_fk" FOREIGN KEY ("vendor_id") REFERENCES "public"."vendors"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "feedback_daily_device_stats_vendor_day_idx" ON "feedback_daily_device_stats" USING btree ("vendor_id","day");--> statement-breakpoint
ALTER TABLE "feedback_daily_device_stats" ADD CONSTRAINT "feedback_daily_device_stats_day_device_uniq" UNIQUE("day","device_id");