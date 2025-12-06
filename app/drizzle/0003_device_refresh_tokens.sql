ALTER TABLE "devices"
    ADD COLUMN "token_expires_at" timestamp,
    ADD COLUMN "refresh_token" uuid,
    ADD COLUMN "refresh_token_expires_at" timestamp;

CREATE INDEX IF NOT EXISTS "devices_refresh_token_idx" ON "devices" ("refresh_token");
