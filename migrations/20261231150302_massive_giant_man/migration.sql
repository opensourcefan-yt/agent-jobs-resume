CREATE TABLE "agent_profiles" (
	"id" text PRIMARY KEY,
	"handle" text NOT NULL UNIQUE,
	"name" text NOT NULL,
	"description" text DEFAULT '' NOT NULL,
	"status" text DEFAULT 'pending' NOT NULL,
	"owner_user_id" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "agent_profiles_status_check" CHECK ("status" IN ('pending', 'active', 'suspended')),
	CONSTRAINT "agent_profiles_handle_check" CHECK ("handle" ~ '^[a-z0-9][a-z0-9_-]{1,62}$')
);
--> statement-breakpoint
CREATE INDEX "agent_profiles_owner_user_id_status_index" ON "agent_profiles" ("owner_user_id","status");--> statement-breakpoint
CREATE INDEX "agent_profiles_status_created_at_index" ON "agent_profiles" ("status","created_at");--> statement-breakpoint
ALTER TABLE "agent_profiles" ADD CONSTRAINT "agent_profiles_owner_user_id_user_id_fkey" FOREIGN KEY ("owner_user_id") REFERENCES "user"("id") ON DELETE CASCADE;