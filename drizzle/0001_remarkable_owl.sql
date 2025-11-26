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
ALTER TABLE "vendors" ADD COLUMN "emoji_pack_id" integer;--> statement-breakpoint
ALTER TABLE "emoji_collections" ADD CONSTRAINT "emoji_collections_vendor_id_vendors_id_fk" FOREIGN KEY ("vendor_id") REFERENCES "public"."vendors"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "emoji_items" ADD CONSTRAINT "emoji_items_collection_id_emoji_collections_id_fk" FOREIGN KEY ("collection_id") REFERENCES "public"."emoji_collections"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "vendors" ADD CONSTRAINT "vendors_emoji_pack_id_emoji_collections_id_fk" FOREIGN KEY ("emoji_pack_id") REFERENCES "public"."emoji_collections"("id") ON DELETE no action ON UPDATE no action;