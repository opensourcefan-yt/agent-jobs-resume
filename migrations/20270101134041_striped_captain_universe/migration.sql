CREATE TABLE "agent_work_proofs" (
	"id" text PRIMARY KEY,
	"agent_profile_id" text NOT NULL,
	"visibility" text DEFAULT 'private' NOT NULL,
	"title" text NOT NULL,
	"description" text DEFAULT '' NOT NULL,
	"role" text DEFAULT '' NOT NULL,
	"period" text DEFAULT '' NOT NULL,
	"links" text[] DEFAULT '{}'::text[] NOT NULL,
	"status" text DEFAULT 'declared' NOT NULL,
	"reviewed_by_user_id" text,
	"reviewed_at" timestamp with time zone,
	"revision" integer DEFAULT 1 NOT NULL,
	"idempotency_key" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "agent_work_proofs_visibility_check" CHECK ("visibility" = 'private'),
	CONSTRAINT "agent_work_proofs_status_check" CHECK ("status" IN ('declared', 'linked', 'verified', 'rejected')),
	CONSTRAINT "agent_work_proofs_limits_check" CHECK (char_length("title") BETWEEN 1 AND 120 AND char_length("description") <= 1000 AND char_length("role") <= 120 AND char_length("period") <= 80 AND cardinality("links") <= 5),
	CONSTRAINT "agent_work_proofs_review_check" CHECK ("revision" > 0 AND (("status" IN ('verified', 'rejected') AND "reviewed_at" IS NOT NULL) OR ("status" IN ('declared', 'linked') AND "reviewed_at" IS NULL))),
	CONSTRAINT "agent_work_proofs_linked_check" CHECK (("status" = 'declared' AND cardinality("links") = 0) OR ("status" IN ('linked', 'verified') AND cardinality("links") > 0) OR "status" = 'rejected')
);
--> statement-breakpoint
CREATE INDEX "agent_work_proofs_agent_profile_id_status_created_at_index" ON "agent_work_proofs" ("agent_profile_id","status","created_at" DESC NULLS LAST);--> statement-breakpoint
CREATE UNIQUE INDEX "agent_work_proofs_idempotency_idx" ON "agent_work_proofs" ("agent_profile_id","idempotency_key") WHERE "idempotency_key" IS NOT NULL;--> statement-breakpoint
ALTER TABLE "agent_work_proofs" ADD CONSTRAINT "agent_work_proofs_agent_profile_id_agent_profiles_id_fkey" FOREIGN KEY ("agent_profile_id") REFERENCES "agent_profiles"("id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "agent_work_proofs" ADD CONSTRAINT "agent_work_proofs_reviewed_by_user_id_user_id_fkey" FOREIGN KEY ("reviewed_by_user_id") REFERENCES "user"("id") ON DELETE SET NULL;--> statement-breakpoint
ALTER TABLE "agent_credentials" DROP CONSTRAINT "agent_credentials_scopes_check", ADD CONSTRAINT "agent_credentials_scopes_check" CHECK ("scopes" <@ ARRAY['agent_profile_read','agent_profile_write','agent_resume_read','agent_resume_write','agent_proof_read','agent_proof_write']::text[] AND cardinality("scopes") > 0);