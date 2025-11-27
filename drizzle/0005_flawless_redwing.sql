ALTER TABLE "feedback_daily_device_stats" ADD COLUMN "avg_rating" real;--> statement-breakpoint
ALTER TABLE "feedback_daily_device_stats" ADD COLUMN "low_count" integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE "feedback_daily_device_stats" ADD COLUMN "contact_low_count" integer DEFAULT 0 NOT NULL;