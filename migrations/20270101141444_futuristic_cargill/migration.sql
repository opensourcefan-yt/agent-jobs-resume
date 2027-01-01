ALTER TABLE "agent_profiles" ADD COLUMN "is_public" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "agent_profiles" ADD COLUMN "public_approved_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "agent_profiles" ADD COLUMN "public_owner_label" text DEFAULT '' NOT NULL;--> statement-breakpoint
ALTER TABLE "agent_profiles" ADD CONSTRAINT "agent_profiles_public_check" CHECK (("is_public" = false) OR ("status" = 'active' AND "owner_user_id" IS NOT NULL AND "public_approved_at" IS NOT NULL AND char_length(trim("public_owner_label")) BETWEEN 1 AND 80));