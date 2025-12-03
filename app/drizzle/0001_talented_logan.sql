CREATE TABLE "feedback_daily_question_stats" (
	"id" serial PRIMARY KEY NOT NULL,
	"day" date NOT NULL,
	"question_id" integer NOT NULL,
	"device_id" integer NOT NULL,
	"primary_location_id" integer,
	"secondary_location_id" integer,
	"vendor_id" integer NOT NULL,
	"question_type" varchar(20) NOT NULL,
	"total_count" integer DEFAULT 0 NOT NULL,
	"count_1" integer DEFAULT 0 NOT NULL,
	"count_2" integer DEFAULT 0 NOT NULL,
	"count_3" integer DEFAULT 0 NOT NULL,
	"count_4" integer DEFAULT 0 NOT NULL,
	"count_5" integer DEFAULT 0 NOT NULL,
	"avg_rating" real,
	"low_count" integer DEFAULT 0 NOT NULL,
	"yes_count" integer DEFAULT 0 NOT NULL,
	"no_count" integer DEFAULT 0 NOT NULL,
	"option_counts" jsonb,
	"created_at" timestamp DEFAULT now() NOT NULL,
	"updated_at" timestamp DEFAULT now() NOT NULL,
	CONSTRAINT "feedback_daily_question_stats_day_question_device_uniq" UNIQUE("day","question_id","device_id")
);
--> statement-breakpoint
CREATE TABLE "feedback_hourly_question_stats" (
	"id" serial PRIMARY KEY NOT NULL,
	"hour" timestamp NOT NULL,
	"question_id" integer NOT NULL,
	"device_id" integer NOT NULL,
	"primary_location_id" integer,
	"secondary_location_id" integer,
	"vendor_id" integer NOT NULL,
	"question_type" varchar(20) NOT NULL,
	"total_count" integer DEFAULT 0 NOT NULL,
	"count_1" integer DEFAULT 0 NOT NULL,
	"count_2" integer DEFAULT 0 NOT NULL,
	"count_3" integer DEFAULT 0 NOT NULL,
	"count_4" integer DEFAULT 0 NOT NULL,
	"count_5" integer DEFAULT 0 NOT NULL,
	"avg_rating" real,
	"low_count" integer DEFAULT 0 NOT NULL,
	"yes_count" integer DEFAULT 0 NOT NULL,
	"no_count" integer DEFAULT 0 NOT NULL,
	"option_counts" jsonb,
	"created_at" timestamp DEFAULT now() NOT NULL,
	"updated_at" timestamp DEFAULT now() NOT NULL,
	CONSTRAINT "feedback_hourly_question_stats_hour_question_device_uniq" UNIQUE("hour","question_id","device_id")
);
--> statement-breakpoint
ALTER TABLE "feedback_daily_question_stats" ADD CONSTRAINT "feedback_daily_question_stats_question_id_rating_questions_id_fk" FOREIGN KEY ("question_id") REFERENCES "public"."rating_questions"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "feedback_daily_question_stats" ADD CONSTRAINT "feedback_daily_question_stats_device_id_devices_id_fk" FOREIGN KEY ("device_id") REFERENCES "public"."devices"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "feedback_daily_question_stats" ADD CONSTRAINT "feedback_daily_question_stats_primary_location_id_locations_id_fk" FOREIGN KEY ("primary_location_id") REFERENCES "public"."locations"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "feedback_daily_question_stats" ADD CONSTRAINT "feedback_daily_question_stats_secondary_location_id_locations_id_fk" FOREIGN KEY ("secondary_location_id") REFERENCES "public"."locations"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "feedback_daily_question_stats" ADD CONSTRAINT "feedback_daily_question_stats_vendor_id_vendors_id_fk" FOREIGN KEY ("vendor_id") REFERENCES "public"."vendors"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "feedback_hourly_question_stats" ADD CONSTRAINT "feedback_hourly_question_stats_question_id_rating_questions_id_fk" FOREIGN KEY ("question_id") REFERENCES "public"."rating_questions"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "feedback_hourly_question_stats" ADD CONSTRAINT "feedback_hourly_question_stats_device_id_devices_id_fk" FOREIGN KEY ("device_id") REFERENCES "public"."devices"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "feedback_hourly_question_stats" ADD CONSTRAINT "feedback_hourly_question_stats_primary_location_id_locations_id_fk" FOREIGN KEY ("primary_location_id") REFERENCES "public"."locations"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "feedback_hourly_question_stats" ADD CONSTRAINT "feedback_hourly_question_stats_secondary_location_id_locations_id_fk" FOREIGN KEY ("secondary_location_id") REFERENCES "public"."locations"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "feedback_hourly_question_stats" ADD CONSTRAINT "feedback_hourly_question_stats_vendor_id_vendors_id_fk" FOREIGN KEY ("vendor_id") REFERENCES "public"."vendors"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "feedback_daily_question_stats_question_day_idx" ON "feedback_daily_question_stats" USING btree ("question_id","day");--> statement-breakpoint
CREATE INDEX "feedback_daily_question_stats_vendor_day_idx" ON "feedback_daily_question_stats" USING btree ("vendor_id","day");--> statement-breakpoint
CREATE INDEX "feedback_daily_question_stats_vendor_question_day_idx" ON "feedback_daily_question_stats" USING btree ("vendor_id","question_id","day");--> statement-breakpoint
CREATE INDEX "feedback_daily_question_stats_primary_location_day_idx" ON "feedback_daily_question_stats" USING btree ("primary_location_id","day");--> statement-breakpoint
CREATE INDEX "feedback_daily_question_stats_secondary_location_day_idx" ON "feedback_daily_question_stats" USING btree ("secondary_location_id","day");--> statement-breakpoint
CREATE INDEX "feedback_hourly_question_stats_question_hour_idx" ON "feedback_hourly_question_stats" USING btree ("question_id","hour");--> statement-breakpoint
CREATE INDEX "feedback_hourly_question_stats_vendor_hour_idx" ON "feedback_hourly_question_stats" USING btree ("vendor_id","hour");--> statement-breakpoint
CREATE INDEX "feedback_hourly_question_stats_vendor_question_hour_idx" ON "feedback_hourly_question_stats" USING btree ("vendor_id","question_id","hour");--> statement-breakpoint
CREATE INDEX "feedback_hourly_question_stats_primary_location_hour_idx" ON "feedback_hourly_question_stats" USING btree ("primary_location_id","hour");--> statement-breakpoint
CREATE INDEX "feedback_hourly_question_stats_secondary_location_hour_idx" ON "feedback_hourly_question_stats" USING btree ("secondary_location_id","hour");