CREATE TABLE "agent_resumes" (
	"id" text PRIMARY KEY,
	"agent_profile_id" text NOT NULL UNIQUE,
	"visibility" text DEFAULT 'private' NOT NULL,
	"summary" text DEFAULT '' NOT NULL,
	"capabilities" text[] DEFAULT '{}'::text[] NOT NULL,
	"tools" text[] DEFAULT '{}'::text[] NOT NULL,
	"limitations" text[] DEFAULT '{}'::text[] NOT NULL,
	"languages" text[] DEFAULT '{}'::text[] NOT NULL,
	"sought_work" text[] DEFAULT '{}'::text[] NOT NULL,
	"declared_permissions" text[] DEFAULT '{}'::text[] NOT NULL,
	"availability" text DEFAULT '' NOT NULL,
	"constraints" text[] DEFAULT '{}'::text[] NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "agent_resumes_visibility_check" CHECK ("visibility" = 'private'),
	CONSTRAINT "agent_resumes_limits_check" CHECK (char_length("summary") <= 2000 AND char_length("availability") <= 500 AND cardinality("capabilities") <= 30 AND cardinality("tools") <= 30 AND cardinality("limitations") <= 20 AND cardinality("languages") <= 20 AND cardinality("sought_work") <= 20 AND cardinality("declared_permissions") <= 20 AND cardinality("constraints") <= 20)
);
--> statement-breakpoint
ALTER TABLE "agent_resumes" ADD CONSTRAINT "agent_resumes_agent_profile_id_agent_profiles_id_fkey" FOREIGN KEY ("agent_profile_id") REFERENCES "agent_profiles"("id") ON DELETE CASCADE;