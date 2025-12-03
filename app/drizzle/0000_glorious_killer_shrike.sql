CREATE TABLE "device_profiles" (
	"id" serial PRIMARY KEY NOT NULL,
	"vendor_id" integer NOT NULL,
	"name" varchar(120) NOT NULL,
	"pre_rating_message" text,
	"post_rating_message" text,
	"emoji_collection_id" integer,
	"created_at" timestamp DEFAULT now(),
	"updated_at" timestamp DEFAULT now()
);
--> statement-breakpoint
CREATE TABLE "devices" (
	"id" serial PRIMARY KEY NOT NULL,
	"location_id" integer NOT NULL,
	"vendor_id" integer NOT NULL,
	"device_profile_id" integer,
	"label" varchar(80) NOT NULL,
	"pairing_code" varchar(10) NOT NULL,
	"pairing_pin" varchar(8),
	"pairing_token" uuid,
	"pairing_token_expires_at" timestamp,
	"token" uuid DEFAULT gen_random_uuid() NOT NULL,
	"last_seen_at" timestamp,
	"ping_requested_at" timestamp,
	"exit_requested_at" timestamp,
	"active" boolean DEFAULT true
);
--> statement-breakpoint
CREATE TABLE "emoji_collections" (
	"id" serial PRIMARY KEY NOT NULL,
	"name" varchar(120) NOT NULL,
	"description" text,
	"vendor_id" integer,
	"created_at" timestamp DEFAULT now(),
	"updated_at" timestamp DEFAULT now()
);
--> statement-breakpoint
CREATE TABLE "emoji_items" (
	"id" serial PRIMARY KEY NOT NULL,
	"collection_id" integer NOT NULL,
	"name" varchar(120) NOT NULL,
	"file_url" varchar(500) NOT NULL,
	"file_type" varchar(20) NOT NULL,
	"order" integer DEFAULT 0,
	"created_at" timestamp DEFAULT now()
);
--> statement-breakpoint
CREATE TABLE "feedback_daily_device_stats" (
	"id" serial PRIMARY KEY NOT NULL,
	"day" date NOT NULL,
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
	CONSTRAINT "feedback_daily_device_stats_day_device_uniq" UNIQUE("day","device_id")
);
--> statement-breakpoint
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
CREATE TABLE "location_types" (
	"id" serial PRIMARY KEY NOT NULL,
	"name" varchar(40) NOT NULL,
	"vendor_id" integer NOT NULL,
	"created_at" timestamp DEFAULT now(),
	CONSTRAINT "location_types_name_vendor_id_unique" UNIQUE("name","vendor_id")
);
--> statement-breakpoint
CREATE TABLE "locations" (
	"id" serial PRIMARY KEY NOT NULL,
	"parent_id" integer,
	"name" varchar(120) NOT NULL,
	"type_id" integer NOT NULL,
	"vendor_id" integer NOT NULL,
	"created_at" timestamp DEFAULT now()
);
--> statement-breakpoint
CREATE TABLE "rating_answers" (
	"id" serial PRIMARY KEY NOT NULL,
	"rating_id" integer NOT NULL,
	"question_id" integer NOT NULL,
	"answer_value" text NOT NULL,
	"answer_data" jsonb,
	"created_at" timestamp DEFAULT now()
);
--> statement-breakpoint
CREATE TABLE "rating_questions" (
	"id" serial PRIMARY KEY NOT NULL,
	"device_profile_id" integer NOT NULL,
	"question_text" text NOT NULL,
	"question_type" varchar(20) NOT NULL,
	"order" integer DEFAULT 0 NOT NULL,
	"required" boolean DEFAULT true NOT NULL,
	"options" jsonb,
	"emoji_collection_id" integer,
	"created_at" timestamp DEFAULT now(),
	"updated_at" timestamp DEFAULT now()
);
--> statement-breakpoint
CREATE TABLE "ratings" (
	"id" serial PRIMARY KEY NOT NULL,
	"device_id" integer NOT NULL,
	"location_id" integer NOT NULL,
	"vendor_id" integer NOT NULL,
	"score" integer NOT NULL,
	"comment" text,
	"customer_name" varchar(120),
	"contact" varchar(160),
	"created_at" timestamp DEFAULT now()
);
--> statement-breakpoint
CREATE TABLE "user_vendors" (
	"id" serial PRIMARY KEY NOT NULL,
	"user_id" integer NOT NULL,
	"vendor_id" integer NOT NULL,
	"role" varchar(20),
	"created_at" timestamp DEFAULT now(),
	CONSTRAINT "user_vendors_user_id_vendor_id_unique" UNIQUE("user_id","vendor_id")
);
--> statement-breakpoint
CREATE TABLE "users" (
	"id" serial PRIMARY KEY NOT NULL,
	"email" varchar(255) NOT NULL,
	"password" varchar(255) NOT NULL,
	"name" varchar(120),
	"role" varchar(20) DEFAULT 'admin' NOT NULL,
	"vendor_id" integer,
	"image_url" varchar(500),
	"theme" varchar(20) DEFAULT 'system',
	"created_at" timestamp DEFAULT now(),
	"updated_at" timestamp DEFAULT now(),
	CONSTRAINT "users_email_unique" UNIQUE("email")
);
--> statement-breakpoint
CREATE TABLE "vendor_emoji_collections" (
	"id" serial PRIMARY KEY NOT NULL,
	"vendor_id" integer NOT NULL,
	"emoji_collection_id" integer NOT NULL,
	"created_at" timestamp DEFAULT now(),
	CONSTRAINT "vendor_emoji_collections_vendor_id_emoji_collection_id_unique" UNIQUE("vendor_id","emoji_collection_id")
);
--> statement-breakpoint
CREATE TABLE "vendors" (
	"id" serial PRIMARY KEY NOT NULL,
	"name" varchar(120) NOT NULL,
	"slug" varchar(120) NOT NULL,
	"max_locations" integer,
	"max_devices" integer,
	"logo_url" varchar(500),
	"emoji_pack_id" integer,
	"pin" varchar(20),
	"created_at" timestamp DEFAULT now(),
	"updated_at" timestamp DEFAULT now(),
	CONSTRAINT "vendors_slug_unique" UNIQUE("slug")
);
--> statement-breakpoint
ALTER TABLE "device_profiles" ADD CONSTRAINT "device_profiles_vendor_id_vendors_id_fk" FOREIGN KEY ("vendor_id") REFERENCES "public"."vendors"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "device_profiles" ADD CONSTRAINT "device_profiles_emoji_collection_id_emoji_collections_id_fk" FOREIGN KEY ("emoji_collection_id") REFERENCES "public"."emoji_collections"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "devices" ADD CONSTRAINT "devices_location_id_locations_id_fk" FOREIGN KEY ("location_id") REFERENCES "public"."locations"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "devices" ADD CONSTRAINT "devices_vendor_id_vendors_id_fk" FOREIGN KEY ("vendor_id") REFERENCES "public"."vendors"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "devices" ADD CONSTRAINT "devices_device_profile_id_device_profiles_id_fk" FOREIGN KEY ("device_profile_id") REFERENCES "public"."device_profiles"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "emoji_collections" ADD CONSTRAINT "emoji_collections_vendor_id_vendors_id_fk" FOREIGN KEY ("vendor_id") REFERENCES "public"."vendors"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "emoji_items" ADD CONSTRAINT "emoji_items_collection_id_emoji_collections_id_fk" FOREIGN KEY ("collection_id") REFERENCES "public"."emoji_collections"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "feedback_daily_device_stats" ADD CONSTRAINT "feedback_daily_device_stats_device_id_devices_id_fk" FOREIGN KEY ("device_id") REFERENCES "public"."devices"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "feedback_daily_device_stats" ADD CONSTRAINT "feedback_daily_device_stats_primary_location_id_locations_id_fk" FOREIGN KEY ("primary_location_id") REFERENCES "public"."locations"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "feedback_daily_device_stats" ADD CONSTRAINT "feedback_daily_device_stats_secondary_location_id_locations_id_fk" FOREIGN KEY ("secondary_location_id") REFERENCES "public"."locations"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "feedback_daily_device_stats" ADD CONSTRAINT "feedback_daily_device_stats_vendor_id_vendors_id_fk" FOREIGN KEY ("vendor_id") REFERENCES "public"."vendors"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "feedback_hourly_device_stats" ADD CONSTRAINT "feedback_hourly_device_stats_device_id_devices_id_fk" FOREIGN KEY ("device_id") REFERENCES "public"."devices"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "feedback_hourly_device_stats" ADD CONSTRAINT "feedback_hourly_device_stats_primary_location_id_locations_id_fk" FOREIGN KEY ("primary_location_id") REFERENCES "public"."locations"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "feedback_hourly_device_stats" ADD CONSTRAINT "feedback_hourly_device_stats_secondary_location_id_locations_id_fk" FOREIGN KEY ("secondary_location_id") REFERENCES "public"."locations"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "feedback_hourly_device_stats" ADD CONSTRAINT "feedback_hourly_device_stats_vendor_id_vendors_id_fk" FOREIGN KEY ("vendor_id") REFERENCES "public"."vendors"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "location_types" ADD CONSTRAINT "location_types_vendor_id_vendors_id_fk" FOREIGN KEY ("vendor_id") REFERENCES "public"."vendors"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "locations" ADD CONSTRAINT "locations_parent_id_locations_id_fk" FOREIGN KEY ("parent_id") REFERENCES "public"."locations"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "locations" ADD CONSTRAINT "locations_type_id_location_types_id_fk" FOREIGN KEY ("type_id") REFERENCES "public"."location_types"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "locations" ADD CONSTRAINT "locations_vendor_id_vendors_id_fk" FOREIGN KEY ("vendor_id") REFERENCES "public"."vendors"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "rating_answers" ADD CONSTRAINT "rating_answers_rating_id_ratings_id_fk" FOREIGN KEY ("rating_id") REFERENCES "public"."ratings"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "rating_answers" ADD CONSTRAINT "rating_answers_question_id_rating_questions_id_fk" FOREIGN KEY ("question_id") REFERENCES "public"."rating_questions"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "rating_questions" ADD CONSTRAINT "rating_questions_device_profile_id_device_profiles_id_fk" FOREIGN KEY ("device_profile_id") REFERENCES "public"."device_profiles"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "rating_questions" ADD CONSTRAINT "rating_questions_emoji_collection_id_emoji_collections_id_fk" FOREIGN KEY ("emoji_collection_id") REFERENCES "public"."emoji_collections"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "ratings" ADD CONSTRAINT "ratings_device_id_devices_id_fk" FOREIGN KEY ("device_id") REFERENCES "public"."devices"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "ratings" ADD CONSTRAINT "ratings_location_id_locations_id_fk" FOREIGN KEY ("location_id") REFERENCES "public"."locations"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "ratings" ADD CONSTRAINT "ratings_vendor_id_vendors_id_fk" FOREIGN KEY ("vendor_id") REFERENCES "public"."vendors"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "user_vendors" ADD CONSTRAINT "user_vendors_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "user_vendors" ADD CONSTRAINT "user_vendors_vendor_id_vendors_id_fk" FOREIGN KEY ("vendor_id") REFERENCES "public"."vendors"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "users" ADD CONSTRAINT "users_vendor_id_vendors_id_fk" FOREIGN KEY ("vendor_id") REFERENCES "public"."vendors"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "vendor_emoji_collections" ADD CONSTRAINT "vendor_emoji_collections_vendor_id_vendors_id_fk" FOREIGN KEY ("vendor_id") REFERENCES "public"."vendors"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "vendor_emoji_collections" ADD CONSTRAINT "vendor_emoji_collections_emoji_collection_id_emoji_collections_id_fk" FOREIGN KEY ("emoji_collection_id") REFERENCES "public"."emoji_collections"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "vendors" ADD CONSTRAINT "vendors_emoji_pack_id_emoji_collections_id_fk" FOREIGN KEY ("emoji_pack_id") REFERENCES "public"."emoji_collections"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "devices_vendor_id_idx" ON "devices" USING btree ("vendor_id");--> statement-breakpoint
CREATE INDEX "devices_location_id_idx" ON "devices" USING btree ("location_id");--> statement-breakpoint
CREATE INDEX "devices_active_idx" ON "devices" USING btree ("active");--> statement-breakpoint
CREATE INDEX "devices_vendor_location_idx" ON "devices" USING btree ("vendor_id","location_id");--> statement-breakpoint
CREATE INDEX "devices_token_idx" ON "devices" USING btree ("token");--> statement-breakpoint
CREATE INDEX "emoji_items_collection_id_idx" ON "emoji_items" USING btree ("collection_id");--> statement-breakpoint
CREATE INDEX "feedback_daily_device_stats_primary_location_day_idx" ON "feedback_daily_device_stats" USING btree ("primary_location_id","day");--> statement-breakpoint
CREATE INDEX "feedback_daily_device_stats_secondary_location_day_idx" ON "feedback_daily_device_stats" USING btree ("secondary_location_id","day");--> statement-breakpoint
CREATE INDEX "feedback_daily_device_stats_vendor_day_idx" ON "feedback_daily_device_stats" USING btree ("vendor_id","day");--> statement-breakpoint
CREATE INDEX "feedback_daily_device_stats_vendor_primary_day_idx" ON "feedback_daily_device_stats" USING btree ("vendor_id","primary_location_id","day");--> statement-breakpoint
CREATE INDEX "feedback_daily_device_stats_vendor_secondary_day_idx" ON "feedback_daily_device_stats" USING btree ("vendor_id","secondary_location_id","day");--> statement-breakpoint
CREATE INDEX "feedback_hourly_device_stats_primary_location_hour_idx" ON "feedback_hourly_device_stats" USING btree ("primary_location_id","hour");--> statement-breakpoint
CREATE INDEX "feedback_hourly_device_stats_secondary_location_hour_idx" ON "feedback_hourly_device_stats" USING btree ("secondary_location_id","hour");--> statement-breakpoint
CREATE INDEX "feedback_hourly_device_stats_vendor_hour_idx" ON "feedback_hourly_device_stats" USING btree ("vendor_id","hour");--> statement-breakpoint
CREATE INDEX "feedback_hourly_device_stats_vendor_primary_hour_idx" ON "feedback_hourly_device_stats" USING btree ("vendor_id","primary_location_id","hour");--> statement-breakpoint
CREATE INDEX "feedback_hourly_device_stats_vendor_secondary_hour_idx" ON "feedback_hourly_device_stats" USING btree ("vendor_id","secondary_location_id","hour");--> statement-breakpoint
CREATE INDEX "locations_vendor_id_idx" ON "locations" USING btree ("vendor_id");--> statement-breakpoint
CREATE INDEX "locations_parent_id_idx" ON "locations" USING btree ("parent_id");--> statement-breakpoint
CREATE INDEX "locations_vendor_parent_idx" ON "locations" USING btree ("vendor_id","parent_id");--> statement-breakpoint
CREATE INDEX "rating_answers_rating_id_idx" ON "rating_answers" USING btree ("rating_id");--> statement-breakpoint
CREATE INDEX "rating_answers_question_id_idx" ON "rating_answers" USING btree ("question_id");--> statement-breakpoint
CREATE INDEX "rating_questions_device_profile_id_idx" ON "rating_questions" USING btree ("device_profile_id");--> statement-breakpoint
CREATE INDEX "ratings_vendor_id_idx" ON "ratings" USING btree ("vendor_id");--> statement-breakpoint
CREATE INDEX "ratings_location_id_idx" ON "ratings" USING btree ("location_id");--> statement-breakpoint
CREATE INDEX "ratings_device_id_idx" ON "ratings" USING btree ("device_id");--> statement-breakpoint
CREATE INDEX "ratings_created_at_idx" ON "ratings" USING btree ("created_at");--> statement-breakpoint
CREATE INDEX "ratings_vendor_created_idx" ON "ratings" USING btree ("vendor_id","created_at");--> statement-breakpoint
CREATE INDEX "ratings_location_created_idx" ON "ratings" USING btree ("location_id","created_at");--> statement-breakpoint
CREATE INDEX "ratings_vendor_location_created_idx" ON "ratings" USING btree ("vendor_id","location_id","created_at");--> statement-breakpoint
CREATE INDEX "user_vendors_user_id_idx" ON "user_vendors" USING btree ("user_id");--> statement-breakpoint
CREATE INDEX "user_vendors_vendor_id_idx" ON "user_vendors" USING btree ("vendor_id");--> statement-breakpoint
CREATE INDEX "vendor_emoji_collections_vendor_id_idx" ON "vendor_emoji_collections" USING btree ("vendor_id");--> statement-breakpoint
CREATE INDEX "vendor_emoji_collections_emoji_collection_id_idx" ON "vendor_emoji_collections" USING btree ("emoji_collection_id");