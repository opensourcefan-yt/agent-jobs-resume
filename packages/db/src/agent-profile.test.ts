import { describe, expect, it } from "vite-plus/test";
import { getTableConfig } from "drizzle-orm/pg-core";
import { agentAuditEvent, agentCredential, agentProfile, agentResume, agentWorkProof } from "./schema/agent-profile";

describe("agent profile schema", () => {
	it("is a separate pending identity that can be linked to a responsible human", () => {
		const config = getTableConfig(agentProfile);
		const columns = new Map(config.columns.map((column) => [column.name, column]));

		expect(config.name).toBe("agent_profiles");
		expect(columns.get("handle")).toMatchObject({ notNull: true, isUnique: true });
		expect(columns.get("status")).toMatchObject({ notNull: true, default: "pending" });
		expect(columns.get("owner_user_id")).toMatchObject({ notNull: false });
		expect(columns.get("claim_token_hash")).toMatchObject({ notNull: false, isUnique: true });
		expect(columns.get("claim_expires_at")).toMatchObject({ notNull: false });
		// Public page is private by default and needs human approval fields to go public.
		expect(columns.get("is_public")).toMatchObject({ notNull: true, default: false });
		expect(columns.get("public_approved_at")).toMatchObject({ notNull: false });
		expect(columns.get("public_owner_label")).toMatchObject({ notNull: true, default: "" });
		expect(config.checks.map((check) => check.name).sort()).toEqual([
			"agent_profiles_handle_check",
			"agent_profiles_moderation_check",
			"agent_profiles_public_check",
			"agent_profiles_status_check",
		]);

		expect(config.foreignKeys).toHaveLength(1);
		const foreignKey = config.foreignKeys[0];
		expect(foreignKey?.onDelete).toBe("cascade");
		expect(foreignKey?.reference().columns.map((column) => column.name)).toEqual(["owner_user_id"]);
		expect(foreignKey?.reference().foreignColumns.map((column) => column.name)).toEqual(["id"]);
		expect(
			config.indexes.some((index) => {
				const [first, second] = index.config.columns;
				return (
					first &&
					"name" in first &&
					first.name === "owner_user_id" &&
					second &&
					"name" in second &&
					second.name === "status"
				);
			}),
		).toBe(true);
	});
});

describe("agent credential schema", () => {
	it("stores only a hash, fixed scopes and one active key per agent", () => {
		const config = getTableConfig(agentCredential);
		const columns = new Map(config.columns.map((column) => [column.name, column]));
		expect(config.name).toBe("agent_credentials");
		expect(columns.has("secret_hash")).toBe(true);
		expect(columns.has("secret")).toBe(false);
		expect(columns.get("secret_hash")).toMatchObject({ notNull: true, isUnique: true });
		expect(config.indexes.some((index) => index.config.name === "agent_credentials_one_active_idx")).toBe(true);
		expect(config.checks.map((check) => check.name)).toContain("agent_credentials_scopes_check");
	});
	it("keeps an audit trail without secret columns", () => {
		const config = getTableConfig(agentAuditEvent);
		expect(config.columns.map((column) => column.name)).not.toContain("secret");
		expect(config.columns.map((column) => column.name)).not.toContain("secret_hash");
	});
});

describe("agent resume schema", () => {
	it("is one private declared resume per agent", () => {
		const config = getTableConfig(agentResume);
		const columns = new Map(config.columns.map((column) => [column.name, column]));
		expect(config.name).toBe("agent_resumes");
		expect(columns.get("agent_profile_id")).toMatchObject({ notNull: true, isUnique: true });
		expect(columns.get("visibility")).toMatchObject({ notNull: true, default: "private" });
		expect(config.checks.map((check) => check.name).sort()).toEqual([
			"agent_resumes_limits_check",
			"agent_resumes_visibility_check",
		]);
		expect(config.foreignKeys[0]?.onDelete).toBe("cascade");
	});
});

describe("agent work proof schema", () => {
	it("is private, status checked and linked to the agent", () => {
		const config = getTableConfig(agentWorkProof);
		const columns = new Map(config.columns.map((column) => [column.name, column]));
		expect(config.name).toBe("agent_work_proofs");
		expect(columns.get("visibility")).toMatchObject({ notNull: true, default: "private" });
		expect(columns.get("status")).toMatchObject({ notNull: true, default: "declared" });
		expect(config.checks.map((check) => check.name).sort()).toEqual([
			"agent_work_proofs_limits_check",
			"agent_work_proofs_linked_check",
			"agent_work_proofs_review_check",
			"agent_work_proofs_status_check",
			"agent_work_proofs_visibility_check",
		]);
		expect(config.foreignKeys.map((key) => key.onDelete)).toContain("cascade");
	});
});
