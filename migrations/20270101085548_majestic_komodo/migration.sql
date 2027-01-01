ALTER TABLE "agent_profiles" ADD COLUMN "claim_token_hash" text;--> statement-breakpoint
ALTER TABLE "agent_profiles" ADD COLUMN "claim_expires_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "agent_profiles" ADD CONSTRAINT "agent_profiles_claim_token_hash_key" UNIQUE("claim_token_hash");--> statement-breakpoint
CREATE INDEX "agent_profiles_status_claim_expires_at_index" ON "agent_profiles" ("status","claim_expires_at");