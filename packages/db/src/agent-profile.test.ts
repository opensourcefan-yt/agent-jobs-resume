import { describe, expect, it } from "vite-plus/test";
import { getTableConfig } from "drizzle-orm/pg-core";
import { agentProfile } from "./schema/agent-profile";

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
		expect(config.checks.map((check) => check.name).sort()).toEqual([
			"agent_profiles_handle_check",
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
