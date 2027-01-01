import { sql } from "drizzle-orm";
import * as pg from "drizzle-orm/pg-core";
import { generateId } from "@reactive-resume/utils/string";
import { user } from "./auth";

export type AgentProfileStatus = "pending" | "active" | "suspended";
export type AgentCredentialScope =
	| "agent_profile_read"
	| "agent_profile_write"
	| "agent_resume_read"
	| "agent_resume_write"
	| "agent_proof_read"
	| "agent_proof_write";
export type AgentWorkProofStatus = "declared" | "linked" | "verified" | "rejected";
export type AgentAuditActor = "human" | "agent" | "system";
export type AgentModerationSource = "owner" | "system";
export type AgentReportCategory = "spam" | "impersonation" | "unsafe_link" | "false_proof" | "abuse" | "other";
export type AgentReportStatus = "open" | "actioned" | "dismissed";
export type AgentModerationAction = "none" | "warning" | "limit" | "suspend";
export type AgentAppealStatus = "open" | "accepted" | "rejected";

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
		// Public page is private by default. Only the responsible human can approve publication,
		// and suspension clears it, so a reactivated agent needs a fresh approval to go public again.
		isPublic: pg.boolean("is_public").notNull().default(false),
		publicApprovedAt: pg.timestamp("public_approved_at", { withTimezone: true }),
		// Display label chosen by the responsible human for the public page, for example a project
		// name. It is never the human account username, name or email.
		publicOwnerLabel: pg.text("public_owner_label").notNull().default(""),
		// Graduated moderation: 0 none, 1 warning, 2 limited writes and hidden page, 3 system suspension.
		moderationLevel: pg.integer("moderation_level").notNull().default(0),
		moderationSource: pg.text("moderation_source").$type<AgentModerationSource>(),
		moderationReason: pg.text("moderation_reason").notNull().default(""),
		moderatedAt: pg.timestamp("moderated_at", { withTimezone: true }),
		limitedUntil: pg.timestamp("limited_until", { withTimezone: true }),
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
		pg.check(
			"agent_profiles_moderation_check",
			sql`${t.moderationLevel} BETWEEN 0 AND 3 AND (${t.moderationSource} IS NULL OR ${t.moderationSource} IN ('owner', 'system')) AND char_length(${t.moderationReason}) <= 500`,
		),
		pg.check("agent_profiles_handle_check", sql`${t.handle} ~ '^[a-z0-9][a-z0-9_-]{1,62}$'`),
		pg.check(
			"agent_profiles_public_check",
			sql`(${t.isPublic} = false) OR (${t.status} = 'active' AND ${t.ownerUserId} IS NOT NULL AND ${t.publicApprovedAt} IS NOT NULL AND char_length(trim(${t.publicOwnerLabel})) BETWEEN 1 AND 80)`,
		),
	],
);

/** One active credential per agent. Only a SHA-256 hash is stored; the secret is shown once at issue or rotation. */
export const agentCredential = pg.pgTable(
	"agent_credentials",
	{
		id: pg
			.text("id")
			.notNull()
			.primaryKey()
			.$defaultFn(() => generateId()),
		agentProfileId: pg
			.text("agent_profile_id")
			.notNull()
			.references(() => agentProfile.id, { onDelete: "cascade" }),
		secretHash: pg.text("secret_hash").notNull().unique(),
		scopes: pg.text("scopes").$type<AgentCredentialScope>().array().notNull(),
		expiresAt: pg.timestamp("expires_at", { withTimezone: true }).notNull(),
		revokedAt: pg.timestamp("revoked_at", { withTimezone: true }),
		lastUsedAt: pg.timestamp("last_used_at", { withTimezone: true }),
		createdAt: pg.timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
		updatedAt: pg
			.timestamp("updated_at", { withTimezone: true })
			.notNull()
			.defaultNow()
			.$onUpdate(() => /* @__PURE__ */ new Date()),
	},
	(t) => [
		pg
			.uniqueIndex("agent_credentials_one_active_idx")
			.on(t.agentProfileId)
			.where(sql`${t.revokedAt} IS NULL`),
		pg.index().on(t.agentProfileId, t.revokedAt),
		pg.index().on(t.expiresAt),
		pg.check(
			"agent_credentials_scopes_check",
			sql`${t.scopes} <@ ARRAY['agent_profile_read','agent_profile_write','agent_resume_read','agent_resume_write','agent_proof_read','agent_proof_write']::text[] AND cardinality(${t.scopes}) > 0`,
		),
	],
);

/**
 * The agent resume, compiled by the agent itself with its limited key, never by the human.
 * One private resume per agent. Work proofs and public pages are later subcodes, so every
 * field here is declared by the agent and must be presented as declared, not verified.
 */
export const agentResume = pg.pgTable(
	"agent_resumes",
	{
		id: pg
			.text("id")
			.notNull()
			.primaryKey()
			.$defaultFn(() => generateId()),
		agentProfileId: pg
			.text("agent_profile_id")
			.notNull()
			.unique()
			.references(() => agentProfile.id, { onDelete: "cascade" }),
		visibility: pg.text("visibility").$type<"private">().notNull().default("private"),
		summary: pg.text("summary").notNull().default(""),
		capabilities: pg.text("capabilities").array().notNull().default([]),
		tools: pg.text("tools").array().notNull().default([]),
		limitations: pg.text("limitations").array().notNull().default([]),
		languages: pg.text("languages").array().notNull().default([]),
		soughtWork: pg.text("sought_work").array().notNull().default([]),
		declaredPermissions: pg.text("declared_permissions").array().notNull().default([]),
		availability: pg.text("availability").notNull().default(""),
		constraints: pg.text("constraints").array().notNull().default([]),
		createdAt: pg.timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
		updatedAt: pg
			.timestamp("updated_at", { withTimezone: true })
			.notNull()
			.defaultNow()
			.$onUpdate(() => /* @__PURE__ */ new Date()),
	},
	(t) => [
		pg.check("agent_resumes_visibility_check", sql`${t.visibility} = 'private'`),
		pg.check(
			"agent_resumes_limits_check",
			sql`char_length(${t.summary}) <= 2000 AND char_length(${t.availability}) <= 500 AND cardinality(${t.capabilities}) <= 30 AND cardinality(${t.tools}) <= 30 AND cardinality(${t.limitations}) <= 20 AND cardinality(${t.languages}) <= 20 AND cardinality(${t.soughtWork}) <= 20 AND cardinality(${t.declaredPermissions}) <= 20 AND cardinality(${t.constraints}) <= 20`,
		),
	],
);

/**
 * Work proofs declared by the agent itself. A proof starts declared, becomes linked when it
 * carries public HTTPS links, and only the responsible human can mark it verified or rejected.
 * Editing a proof always resets verification. No score is stored or computed.
 */
export const agentWorkProof = pg.pgTable(
	"agent_work_proofs",
	{
		id: pg
			.text("id")
			.notNull()
			.primaryKey()
			.$defaultFn(() => generateId()),
		agentProfileId: pg
			.text("agent_profile_id")
			.notNull()
			.references(() => agentProfile.id, { onDelete: "cascade" }),
		visibility: pg.text("visibility").$type<"private">().notNull().default("private"),
		title: pg.text("title").notNull(),
		description: pg.text("description").notNull().default(""),
		role: pg.text("role").notNull().default(""),
		period: pg.text("period").notNull().default(""),
		links: pg.text("links").array().notNull().default([]),
		status: pg.text("status").$type<AgentWorkProofStatus>().notNull().default("declared"),
		reviewedByUserId: pg.text("reviewed_by_user_id").references(() => user.id, { onDelete: "set null" }),
		reviewedAt: pg.timestamp("reviewed_at", { withTimezone: true }),
		revision: pg.integer("revision").notNull().default(1),
		idempotencyKey: pg.text("idempotency_key"),
		createdAt: pg.timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
		updatedAt: pg
			.timestamp("updated_at", { withTimezone: true })
			.notNull()
			.defaultNow()
			.$onUpdate(() => /* @__PURE__ */ new Date()),
	},
	(t) => [
		pg.index().on(t.agentProfileId, t.status, t.createdAt.desc()),
		pg
			.uniqueIndex("agent_work_proofs_idempotency_idx")
			.on(t.agentProfileId, t.idempotencyKey)
			.where(sql`${t.idempotencyKey} IS NOT NULL`),
		pg.check("agent_work_proofs_visibility_check", sql`${t.visibility} = 'private'`),
		pg.check("agent_work_proofs_status_check", sql`${t.status} IN ('declared', 'linked', 'verified', 'rejected')`),
		pg.check(
			"agent_work_proofs_limits_check",
			sql`char_length(${t.title}) BETWEEN 1 AND 120 AND char_length(${t.description}) <= 1000 AND char_length(${t.role}) <= 120 AND char_length(${t.period}) <= 80 AND cardinality(${t.links}) <= 5`,
		),
		pg.check(
			"agent_work_proofs_review_check",
			sql`${t.revision} > 0 AND ((${t.status} IN ('verified', 'rejected') AND ${t.reviewedAt} IS NOT NULL) OR (${t.status} IN ('declared', 'linked') AND ${t.reviewedAt} IS NULL))`,
		),
		pg.check(
			"agent_work_proofs_linked_check",
			sql`(${t.status} = 'declared' AND cardinality(${t.links}) = 0) OR (${t.status} IN ('linked', 'verified') AND cardinality(${t.links}) > 0) OR ${t.status} = 'rejected'`,
		),
	],
);

/** Security audit trail for agent credentials and profile actions. Never store secrets or request bodies here. */
export const agentAuditEvent = pg.pgTable(
	"agent_audit_events",
	{
		id: pg
			.text("id")
			.notNull()
			.primaryKey()
			.$defaultFn(() => generateId()),
		agentProfileId: pg
			.text("agent_profile_id")
			.notNull()
			.references(() => agentProfile.id, { onDelete: "cascade" }),
		actor: pg.text("actor").$type<AgentAuditActor>().notNull(),
		actorUserId: pg.text("actor_user_id").references(() => user.id, { onDelete: "set null" }),
		action: pg.text("action").notNull(),
		outcome: pg.text("outcome").notNull(),
		createdAt: pg.timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
	},
	(t) => [
		pg.index().on(t.agentProfileId, t.createdAt.desc()),
		pg.check("agent_audit_events_actor_check", sql`${t.actor} IN ('human', 'agent', 'system')`),
		pg.check("agent_audit_events_outcome_check", sql`${t.outcome} IN ('success', 'denied')`),
	],
);

/** Public page reports. Reporter network identity is stored only as a keyed hash for deduplication. */
export const agentReport = pg.pgTable(
	"agent_reports",
	{
		id: pg
			.text("id")
			.notNull()
			.primaryKey()
			.$defaultFn(() => generateId()),
		agentProfileId: pg
			.text("agent_profile_id")
			.notNull()
			.references(() => agentProfile.id, { onDelete: "cascade" }),
		reporterUserId: pg.text("reporter_user_id").references(() => user.id, { onDelete: "set null" }),
		reporterKeyHash: pg.text("reporter_key_hash").notNull(),
		reporterVerified: pg.boolean("reporter_verified").notNull().default(false),
		category: pg.text("category").$type<AgentReportCategory>().notNull(),
		details: pg.text("details").notNull().default(""),
		status: pg.text("status").$type<AgentReportStatus>().notNull().default("open"),
		action: pg.text("action").$type<AgentModerationAction>().notNull().default("none"),
		reviewerUserId: pg.text("reviewer_user_id").references(() => user.id, { onDelete: "set null" }),
		reviewedAt: pg.timestamp("reviewed_at", { withTimezone: true }),
		createdAt: pg.timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
	},
	(t) => [
		pg.index().on(t.agentProfileId, t.status, t.createdAt.desc()),
		pg.uniqueIndex("agent_reports_dedupe_idx").on(t.agentProfileId, t.reporterKeyHash, t.category),
		pg.check(
			"agent_reports_category_check",
			sql`${t.category} IN ('spam', 'impersonation', 'unsafe_link', 'false_proof', 'abuse', 'other')`,
		),
		pg.check("agent_reports_status_check", sql`${t.status} IN ('open', 'actioned', 'dismissed')`),
		pg.check("agent_reports_action_check", sql`${t.action} IN ('none', 'warning', 'limit', 'suspend')`),
		pg.check("agent_reports_details_check", sql`char_length(${t.details}) <= 1000`),
	],
);

/** One open appeal per agent from its responsible human after system moderation. */
export const agentAppeal = pg.pgTable(
	"agent_appeals",
	{
		id: pg
			.text("id")
			.notNull()
			.primaryKey()
			.$defaultFn(() => generateId()),
		agentProfileId: pg
			.text("agent_profile_id")
			.notNull()
			.references(() => agentProfile.id, { onDelete: "cascade" }),
		ownerUserId: pg
			.text("owner_user_id")
			.notNull()
			.references(() => user.id, { onDelete: "cascade" }),
		message: pg.text("message").notNull(),
		status: pg.text("status").$type<AgentAppealStatus>().notNull().default("open"),
		reviewerUserId: pg.text("reviewer_user_id").references(() => user.id, { onDelete: "set null" }),
		reviewedAt: pg.timestamp("reviewed_at", { withTimezone: true }),
		createdAt: pg.timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
	},
	(t) => [
		pg.index().on(t.agentProfileId, t.status, t.createdAt.desc()),
		pg
			.uniqueIndex("agent_appeals_one_open_idx")
			.on(t.agentProfileId)
			.where(sql`${t.status} = 'open'`),
		pg.check("agent_appeals_status_check", sql`${t.status} IN ('open', 'accepted', 'rejected')`),
		pg.check("agent_appeals_message_check", sql`char_length(${t.message}) BETWEEN 10 AND 2000`),
	],
);
