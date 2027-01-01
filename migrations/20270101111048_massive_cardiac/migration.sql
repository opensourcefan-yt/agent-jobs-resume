CREATE TABLE "agent_audit_events" (
	"id" text PRIMARY KEY,
	"agent_profile_id" text NOT NULL,
	"actor" text NOT NULL,
	"actor_user_id" text,
	"action" text NOT NULL,
	"outcome" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "agent_audit_events_actor_check" CHECK ("actor" IN ('human', 'agent', 'system')),
	CONSTRAINT "agent_audit_events_outcome_check" CHECK ("outcome" IN ('success', 'denied'))
);
--> statement-breakpoint
CREATE TABLE "agent_credentials" (
	"id" text PRIMARY KEY,
	"agent_profile_id" text NOT NULL,
	"secret_hash" text NOT NULL UNIQUE,
	"scopes" text[] NOT NULL,
	"expires_at" timestamp with time zone NOT NULL,
	"revoked_at" timestamp with time zone,
	"last_used_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "agent_credentials_scopes_check" CHECK ("scopes" <@ ARRAY['agent_profile_read','agent_profile_write','agent_resume_read','agent_resume_write']::text[] AND cardinality("scopes") > 0)
);
--> statement-breakpoint
CREATE INDEX "agent_audit_events_agent_profile_id_created_at_index" ON "agent_audit_events" ("agent_profile_id","created_at" DESC NULLS LAST);--> statement-breakpoint
CREATE UNIQUE INDEX "agent_credentials_one_active_idx" ON "agent_credentials" ("agent_profile_id") WHERE "revoked_at" IS NULL;--> statement-breakpoint
CREATE INDEX "agent_credentials_agent_profile_id_revoked_at_index" ON "agent_credentials" ("agent_profile_id","revoked_at");--> statement-breakpoint
CREATE INDEX "agent_credentials_expires_at_index" ON "agent_credentials" ("expires_at");--> statement-breakpoint
ALTER TABLE "agent_audit_events" ADD CONSTRAINT "agent_audit_events_agent_profile_id_agent_profiles_id_fkey" FOREIGN KEY ("agent_profile_id") REFERENCES "agent_profiles"("id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "agent_audit_events" ADD CONSTRAINT "agent_audit_events_actor_user_id_user_id_fkey" FOREIGN KEY ("actor_user_id") REFERENCES "user"("id") ON DELETE SET NULL;--> statement-breakpoint
ALTER TABLE "agent_credentials" ADD CONSTRAINT "agent_credentials_agent_profile_id_agent_profiles_id_fkey" FOREIGN KEY ("agent_profile_id") REFERENCES "agent_profiles"("id") ON DELETE CASCADE;