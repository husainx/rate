CREATE INDEX "devices_vendor_id_idx" ON "devices" USING btree ("vendor_id");--> statement-breakpoint
CREATE INDEX "devices_location_id_idx" ON "devices" USING btree ("location_id");--> statement-breakpoint
CREATE INDEX "devices_active_idx" ON "devices" USING btree ("active");--> statement-breakpoint
CREATE INDEX "devices_vendor_location_idx" ON "devices" USING btree ("vendor_id","location_id");--> statement-breakpoint
CREATE INDEX "devices_token_idx" ON "devices" USING btree ("token");--> statement-breakpoint
CREATE INDEX "emoji_items_collection_id_idx" ON "emoji_items" USING btree ("collection_id");--> statement-breakpoint
CREATE INDEX "locations_vendor_id_idx" ON "locations" USING btree ("vendor_id");--> statement-breakpoint
CREATE INDEX "locations_parent_id_idx" ON "locations" USING btree ("parent_id");--> statement-breakpoint
CREATE INDEX "locations_vendor_parent_idx" ON "locations" USING btree ("vendor_id","parent_id");--> statement-breakpoint
CREATE INDEX "ratings_vendor_id_idx" ON "ratings" USING btree ("vendor_id");--> statement-breakpoint
CREATE INDEX "ratings_location_id_idx" ON "ratings" USING btree ("location_id");--> statement-breakpoint
CREATE INDEX "ratings_device_id_idx" ON "ratings" USING btree ("device_id");--> statement-breakpoint
CREATE INDEX "ratings_created_at_idx" ON "ratings" USING btree ("created_at");--> statement-breakpoint
CREATE INDEX "ratings_vendor_created_idx" ON "ratings" USING btree ("vendor_id","created_at");--> statement-breakpoint
CREATE INDEX "ratings_location_created_idx" ON "ratings" USING btree ("location_id","created_at");--> statement-breakpoint
CREATE INDEX "ratings_vendor_location_created_idx" ON "ratings" USING btree ("vendor_id","location_id","created_at");--> statement-breakpoint
CREATE INDEX "user_vendors_user_id_idx" ON "user_vendors" USING btree ("user_id");--> statement-breakpoint
CREATE INDEX "user_vendors_vendor_id_idx" ON "user_vendors" USING btree ("vendor_id");