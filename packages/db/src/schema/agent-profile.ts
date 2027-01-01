import { sql } from "drizzle-orm";
import * as pg from "drizzle-orm/pg-core";
import { generateId } from "@reactive-resume/utils/string";
import { user } from "./auth";

export type AgentProfileStatus = "pending" | "active" | "suspended";

/**
 * A public-facing agent identity, separate from both the human account and the internal AI
 * conversation threads in `agent.ts`. A profile starts pending and may have no responsible
 * human until it is claimed. Only the claim code hash and its expiry are stored here; approval and credentials are later steps.
 */
export const agentProfile = pg.pgTable(
	"agent_profiles",
	{
		id: pg
			.text("id")
			.notNull()
			.primaryKey()
			.$defaultFn(() => generateId()),
		handle: pg.text("handle").notNull().unique(),
		name: pg.text("name").notNull(),
		description: pg.text("description").notNull().default(""),
		status: pg.text("status").$type<AgentProfileStatus>().notNull().default("pending"),
		ownerUserId: pg.text("owner_user_id").references(() => user.id, { onDelete: "cascade" }),
		claimTokenHash: pg.text("claim_token_hash").unique(),
		claimExpiresAt: pg.timestamp("claim_expires_at", { withTimezone: true }),
		createdAt: pg.timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
		updatedAt: pg
			.timestamp("updated_at", { withTimezone: true })
			.notNull()
			.defaultNow()
			.$onUpdate(() => /* @__PURE__ */ new Date()),
	},
	(t) => [
		pg.index().on(t.ownerUserId, t.status),
		pg.index().on(t.status, t.createdAt.asc()),
		pg.index().on(t.status, t.claimExpiresAt.asc()),
		pg.check("agent_profiles_status_check", sql`${t.status} IN ('pending', 'active', 'suspended')`),
		pg.check("agent_profiles_handle_check", sql`${t.handle} ~ '^[a-z0-9][a-z0-9_-]{1,62}$'`),
	],
);
