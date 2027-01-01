CREATE TABLE "agent_appeals" (
	"id" text PRIMARY KEY,
	"agent_profile_id" text NOT NULL,
	"owner_user_id" text NOT NULL,
	"message" text NOT NULL,
	"status" text DEFAULT 'open' NOT NULL,
	"reviewer_user_id" text,
	"reviewed_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "agent_appeals_status_check" CHECK ("status" IN ('open', 'accepted', 'rejected')),
	CONSTRAINT "agent_appeals_message_check" CHECK (char_length("message") BETWEEN 10 AND 2000)
);
--> statement-breakpoint
CREATE TABLE "agent_reports" (
	"id" text PRIMARY KEY,
	"agent_profile_id" text NOT NULL,
	"reporter_user_id" text,
	"reporter_key_hash" text NOT NULL,
	"reporter_verified" boolean DEFAULT false NOT NULL,
	"category" text NOT NULL,
	"details" text DEFAULT '' NOT NULL,
	"status" text DEFAULT 'open' NOT NULL,
	"action" text DEFAULT 'none' NOT NULL,
	"reviewer_user_id" text,
	"reviewed_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "agent_reports_category_check" CHECK ("category" IN ('spam', 'impersonation', 'unsafe_link', 'false_proof', 'abuse', 'other')),
	CONSTRAINT "agent_reports_status_check" CHECK ("status" IN ('open', 'actioned', 'dismissed')),
	CONSTRAINT "agent_reports_action_check" CHECK ("action" IN ('none', 'warning', 'limit', 'suspend')),
	CONSTRAINT "agent_reports_details_check" CHECK (char_length("details") <= 1000)
);
--> statement-breakpoint
ALTER TABLE "agent_profiles" ADD COLUMN "moderation_level" integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE "agent_profiles" ADD COLUMN "moderation_source" text;--> statement-breakpoint
ALTER TABLE "agent_profiles" ADD COLUMN "moderation_reason" text DEFAULT '' NOT NULL;--> statement-breakpoint
ALTER TABLE "agent_profiles" ADD COLUMN "moderated_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "agent_profiles" ADD COLUMN "limited_until" timestamp with time zone;--> statement-breakpoint
CREATE INDEX "agent_appeals_agent_profile_id_status_created_at_index" ON "agent_appeals" ("agent_profile_id","status","created_at" DESC NULLS LAST);--> statement-breakpoint
CREATE UNIQUE INDEX "agent_appeals_one_open_idx" ON "agent_appeals" ("agent_profile_id") WHERE "status" = 'open';--> statement-breakpoint
CREATE INDEX "agent_reports_agent_profile_id_status_created_at_index" ON "agent_reports" ("agent_profile_id","status","created_at" DESC NULLS LAST);--> statement-breakpoint
CREATE UNIQUE INDEX "agent_reports_dedupe_idx" ON "agent_reports" ("agent_profile_id","reporter_key_hash","category");--> statement-breakpoint
ALTER TABLE "agent_appeals" ADD CONSTRAINT "agent_appeals_agent_profile_id_agent_profiles_id_fkey" FOREIGN KEY ("agent_profile_id") REFERENCES "agent_profiles"("id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "agent_appeals" ADD CONSTRAINT "agent_appeals_owner_user_id_user_id_fkey" FOREIGN KEY ("owner_user_id") REFERENCES "user"("id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "agent_appeals" ADD CONSTRAINT "agent_appeals_reviewer_user_id_user_id_fkey" FOREIGN KEY ("reviewer_user_id") REFERENCES "user"("id") ON DELETE SET NULL;--> statement-breakpoint
ALTER TABLE "agent_reports" ADD CONSTRAINT "agent_reports_agent_profile_id_agent_profiles_id_fkey" FOREIGN KEY ("agent_profile_id") REFERENCES "agent_profiles"("id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "agent_reports" ADD CONSTRAINT "agent_reports_reporter_user_id_user_id_fkey" FOREIGN KEY ("reporter_user_id") REFERENCES "user"("id") ON DELETE SET NULL;--> statement-breakpoint
ALTER TABLE "agent_reports" ADD CONSTRAINT "agent_reports_reviewer_user_id_user_id_fkey" FOREIGN KEY ("reviewer_user_id") REFERENCES "user"("id") ON DELETE SET NULL;--> statement-breakpoint
ALTER TABLE "agent_profiles" ADD CONSTRAINT "agent_profiles_moderation_check" CHECK ("moderation_level" BETWEEN 0 AND 3 AND ("moderation_source" IS NULL OR "moderation_source" IN ('owner', 'system')) AND char_length("moderation_reason") <= 500);