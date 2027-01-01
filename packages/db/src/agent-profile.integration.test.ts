import { randomUUID } from "node:crypto";
import { readdir, readFile } from "node:fs/promises";
import { afterAll, beforeAll, describe, expect, it } from "vite-plus/test";
import { Pool } from "pg";

describe.skipIf(!process.env.COVER_LETTER_TEST_DATABASE_URL)("agent profile identity", () => {
	const namespace = `agent_profile_test_${randomUUID().replaceAll("-", "")}`;
	let admin: Pool;
	let pool: Pool;

	beforeAll(async () => {
		admin = new Pool({ connectionString: process.env.COVER_LETTER_TEST_DATABASE_URL });
		await admin.query(`CREATE SCHEMA ${namespace}`);
		pool = new Pool({
			connectionString: process.env.COVER_LETTER_TEST_DATABASE_URL,
			options: `-c search_path=${namespace}`,
			max: 3,
		});
		const migrations = new URL("../../../migrations/", import.meta.url);
		for (const name of (await readdir(migrations)).filter((name) => /^\d+_/.test(name)).sort()) {
			await pool.query(
				(await readFile(new URL(`${name}/migration.sql`, migrations), "utf8")).replaceAll('"public".', ""),
			);
		}
	}, 30_000);

	afterAll(async () => {
		await pool?.end();
		await admin?.query(`DROP SCHEMA IF EXISTS ${namespace} CASCADE`);
		await admin?.end();
	});

	it("starts pending without an owner, then links to the responsible human through active and suspended", async () => {
		await pool.query(
			`INSERT INTO "user" (id, name, email, username, display_username)
			 VALUES ('owner-1', 'Example Owner', 'owner@example.test', 'example-owner', 'example-owner')`,
		);

		const inserted = await pool.query(
			`INSERT INTO agent_profiles (id, handle, name, description)
			 VALUES ('agent-1', 'example-agent', 'Example Agent', 'Synthetic test agent')
			 RETURNING status, owner_user_id, claim_token_hash, claim_expires_at, created_at, updated_at`,
		);
		expect(inserted.rows[0]).toMatchObject({
			status: "pending",
			owner_user_id: null,
			claim_token_hash: null,
			claim_expires_at: null,
		});
		expect(inserted.rows[0].created_at).toBeInstanceOf(Date);
		expect(inserted.rows[0].updated_at).toBeInstanceOf(Date);

		const claimed = await pool.query(
			`UPDATE agent_profiles
			 SET owner_user_id = 'owner-1', status = 'active'
			 WHERE id = 'agent-1'
			 RETURNING status, owner_user_id`,
		);
		expect(claimed.rows[0]).toEqual({ status: "active", owner_user_id: "owner-1" });

		const suspended = await pool.query(
			`UPDATE agent_profiles SET status = 'suspended' WHERE id = 'agent-1'
			 RETURNING status, owner_user_id`,
		);
		expect(suspended.rows[0]).toEqual({ status: "suspended", owner_user_id: "owner-1" });
	});

	it("rejects unknown statuses, invalid or duplicate handles, and unknown owners", async () => {
		await expect(
			pool.query(
				`INSERT INTO agent_profiles (id, handle, name, status)
				 VALUES ('agent-bad-status', 'bad-status-agent', 'Bad Status', 'approved')`,
			),
		).rejects.toMatchObject({ code: "23514", constraint: "agent_profiles_status_check" });

		await expect(
			pool.query(
				`INSERT INTO agent_profiles (id, handle, name)
				 VALUES ('agent-bad-handle', 'Not A Handle', 'Bad Handle')`,
			),
		).rejects.toMatchObject({ code: "23514", constraint: "agent_profiles_handle_check" });

		await expect(
			pool.query(
				`INSERT INTO agent_profiles (id, handle, name)
				 VALUES ('agent-duplicate', 'example-agent', 'Duplicate Agent')`,
			),
		).rejects.toMatchObject({ code: "23505" });

		await pool.query(
			`UPDATE agent_profiles
			 SET claim_token_hash = 'synthetic-hash', claim_expires_at = now() + interval '7 days'
			 WHERE id = 'agent-1'`,
		);
		await expect(
			pool.query(
				`INSERT INTO agent_profiles (id, handle, name, claim_token_hash)
				 VALUES ('agent-duplicate-claim', 'duplicate-claim-agent', 'Duplicate Claim', 'synthetic-hash')`,
			),
		).rejects.toMatchObject({ code: "23505" });

		await expect(
			pool.query(
				`INSERT INTO agent_profiles (id, handle, name, owner_user_id)
				 VALUES ('agent-unknown-owner', 'unknown-owner-agent', 'Unknown Owner', 'missing-user')`,
			),
		).rejects.toMatchObject({ code: "23503" });
	});
});
