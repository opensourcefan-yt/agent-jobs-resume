import { ORPCError } from "@orpc/client";
import { symmetricDecrypt } from "better-auth/crypto";
import { and, eq } from "drizzle-orm";
import { auth } from "@reactive-resume/auth/config";
import { getPublicAuthProviders } from "@reactive-resume/auth/providers";
import { db } from "@reactive-resume/db/client";
import * as schema from "@reactive-resume/db/schema";
import { isLocale } from "@reactive-resume/utils/locale";
import { applicationProfileService } from "../application-profile/service";
import { applicationLaneService } from "../applications/lanes";
import { careerService } from "../career/service";
import { coverLetterService } from "../cover-letters/service";
import { feedbackService } from "../feedback/service";
import { reportStorageCleanupSummary, runStorageCleanup } from "../storage/cleanup";
import { revokeAppleAuthorization } from "./apple-revocation";
import { exportAccountUploads } from "./export-uploads";

export const authService = {
	providers: { list: getPublicAuthProviders },
	getProfile: async (userId: string) => {
		const [user] = await db
			.select({
				id: schema.user.id,
				name: schema.user.name,
				username: schema.user.username,
				displayUsername: schema.user.displayUsername,
				image: schema.user.image,
				email: schema.user.email,
				emailVerified: schema.user.emailVerified,
				timezone: schema.user.timezone,
				locale: schema.user.locale,
			})
			.from(schema.user)
			.where(eq(schema.user.id, userId));
		if (!user) throw new ORPCError("NOT_FOUND");
		// A value outside the supported list (none is written, but the column is free text) reads as unknown.
		return { ...user, locale: isLocale(user.locale) ? user.locale : null };
	},

	// GDPR-style export of everything the user owns. Selects explicit columns so
	// secrets (password hashes, tokens, api keys) never leak into the export.
	exportData: async (input: {
		userId: string;
		includeUploads?: boolean | undefined;
		signal?: AbortSignal | undefined;
	}) => {
		input.signal?.throwIfAborted();
		const [userRecord] = await db
			.select({
				id: schema.user.id,
				name: schema.user.name,
				email: schema.user.email,
				username: schema.user.username,
				displayUsername: schema.user.displayUsername,
				image: schema.user.image,
				timezone: schema.user.timezone,
				locale: schema.user.locale,
				emailVerified: schema.user.emailVerified,
				createdAt: schema.user.createdAt,
				updatedAt: schema.user.updatedAt,
			})
			.from(schema.user)
			.where(eq(schema.user.id, input.userId));

		if (!userRecord) throw new ORPCError("NOT_FOUND");

		const resumes = await db
			.select({
				id: schema.resume.id,
				name: schema.resume.name,
				slug: schema.resume.slug,
				tags: schema.resume.tags,
				data: schema.resume.data,
				aiOperationIds: schema.resume.aiOperationIds,
				isPublic: schema.resume.isPublic,
				showDownloadButtons: schema.resume.showDownloadButtons,
				allowWordDownload: schema.resume.allowWordDownload,
				showInSearchEngines: schema.resume.showInSearchEngines,
				hideContactDetails: schema.resume.hideContactDetails,
				isPrimary: schema.resume.isPrimary,
				isLocked: schema.resume.isLocked,
				createdAt: schema.resume.createdAt,
				updatedAt: schema.resume.updatedAt,
			})
			.from(schema.resume)
			.where(eq(schema.resume.userId, input.userId));

		const coverLetters = await db.select().from(schema.coverLetter).where(eq(schema.coverLetter.userId, input.userId));
		const applications = await db.select().from(schema.application).where(eq(schema.application.userId, input.userId));
		const resumeVersions = await db
			.select()
			.from(schema.resumeVersion)
			.where(eq(schema.resumeVersion.userId, input.userId));
		const letterVersions = await db
			.select()
			.from(schema.coverLetterVersion)
			.where(eq(schema.coverLetterVersion.userId, input.userId));
		const result = {
			exportedAt: new Date().toISOString(),
			user: userRecord,
			resumes,
			coverLetters: await Promise.all(
				coverLetters.map(({ id }) => coverLetterService.getById({ id, userId: input.userId })),
			),
			applicationPipeline: await applicationLaneService.get(input.userId),
			applications: applications.map(({ userId: _userId, ...application }) => application),
			documentVersions: {
				resumes: resumeVersions.map(({ userId: _owner, ...version }) => version),
				letters: letterVersions.map(({ userId: _owner, ...version }) => version),
			},
			aiContentReports: await db
				.select()
				.from(schema.aiContentReport)
				.where(eq(schema.aiContentReport.userId, input.userId)),
			// This existing backup section carries AI conversations; older archive clients preserve new fields here.
			career: {
				...(await careerService.exportData(input.userId)),
				aiRequests: await db
					.select({
						id: schema.aiRequest.id,
						operationId: schema.aiRequest.operationId,
						action: schema.aiRequest.action,
						providerId: schema.aiRequest.providerId,
						label: schema.aiRequest.label,
						provider: schema.aiRequest.provider,
						model: schema.aiRequest.model,
						createdAt: schema.aiRequest.createdAt,
					})
					.from(schema.aiRequest)
					.where(eq(schema.aiRequest.userId, input.userId)),
				writingReviews: await db
					.select({
						resumeId: schema.resumeWritingReview.resumeId,
						inputText: schema.resumeWritingReview.inputText,
						passages: schema.resumeWritingReview.passages,
						review: schema.resumeWritingReview.review,
						requestedAt: schema.resumeWritingReview.requestedAt,
						reviewedAt: schema.resumeWritingReview.reviewedAt,
						aiOperationId: schema.resumeWritingReview.aiOperationId,
					})
					.from(schema.resumeWritingReview)
					.where(eq(schema.resumeWritingReview.userId, input.userId)),
			},
			applicationProfile: await applicationProfileService.get(input.userId),
			feedback: await feedbackService.exportData(input.userId),
			agentProfiles: await db
				.select({
					id: schema.agentProfile.id,
					handle: schema.agentProfile.handle,
					name: schema.agentProfile.name,
					description: schema.agentProfile.description,
					status: schema.agentProfile.status,
					ownerUserId: schema.agentProfile.ownerUserId,
					isPublic: schema.agentProfile.isPublic,
					publicApprovedAt: schema.agentProfile.publicApprovedAt,
					publicOwnerLabel: schema.agentProfile.publicOwnerLabel,
					moderationLevel: schema.agentProfile.moderationLevel,
					moderationSource: schema.agentProfile.moderationSource,
					moderationReason: schema.agentProfile.moderationReason,
					moderatedAt: schema.agentProfile.moderatedAt,
					limitedUntil: schema.agentProfile.limitedUntil,
					claimExpiresAt: schema.agentProfile.claimExpiresAt,
					createdAt: schema.agentProfile.createdAt,
					updatedAt: schema.agentProfile.updatedAt,
				})
				.from(schema.agentProfile)
				.where(eq(schema.agentProfile.ownerUserId, input.userId)),
			agentResumes: await db
				.select({
					id: schema.agentResume.id,
					agentProfileId: schema.agentResume.agentProfileId,
					visibility: schema.agentResume.visibility,
					summary: schema.agentResume.summary,
					capabilities: schema.agentResume.capabilities,
					tools: schema.agentResume.tools,
					limitations: schema.agentResume.limitations,
					languages: schema.agentResume.languages,
					soughtWork: schema.agentResume.soughtWork,
					declaredPermissions: schema.agentResume.declaredPermissions,
					availability: schema.agentResume.availability,
					constraints: schema.agentResume.constraints,
					createdAt: schema.agentResume.createdAt,
					updatedAt: schema.agentResume.updatedAt,
				})
				.from(schema.agentResume)
				.innerJoin(schema.agentProfile, eq(schema.agentResume.agentProfileId, schema.agentProfile.id))
				.where(eq(schema.agentProfile.ownerUserId, input.userId)),
			agentWorkProofs: await db
				.select({
					id: schema.agentWorkProof.id,
					agentProfileId: schema.agentWorkProof.agentProfileId,
					visibility: schema.agentWorkProof.visibility,
					title: schema.agentWorkProof.title,
					description: schema.agentWorkProof.description,
					role: schema.agentWorkProof.role,
					period: schema.agentWorkProof.period,
					links: schema.agentWorkProof.links,
					status: schema.agentWorkProof.status,
					reviewedByUserId: schema.agentWorkProof.reviewedByUserId,
					reviewedAt: schema.agentWorkProof.reviewedAt,
					revision: schema.agentWorkProof.revision,
					createdAt: schema.agentWorkProof.createdAt,
					updatedAt: schema.agentWorkProof.updatedAt,
				})
				.from(schema.agentWorkProof)
				.innerJoin(schema.agentProfile, eq(schema.agentWorkProof.agentProfileId, schema.agentProfile.id))
				.where(eq(schema.agentProfile.ownerUserId, input.userId)),
			agentCredentials: await db
				.select({
					id: schema.agentCredential.id,
					agentProfileId: schema.agentCredential.agentProfileId,
					scopes: schema.agentCredential.scopes,
					expiresAt: schema.agentCredential.expiresAt,
					revokedAt: schema.agentCredential.revokedAt,
					lastUsedAt: schema.agentCredential.lastUsedAt,
					createdAt: schema.agentCredential.createdAt,
					updatedAt: schema.agentCredential.updatedAt,
				})
				.from(schema.agentCredential)
				.innerJoin(schema.agentProfile, eq(schema.agentCredential.agentProfileId, schema.agentProfile.id))
				.where(eq(schema.agentProfile.ownerUserId, input.userId)),
			agentReports: await db
				.select({
					id: schema.agentReport.id,
					agentProfileId: schema.agentReport.agentProfileId,
					category: schema.agentReport.category,
					status: schema.agentReport.status,
					action: schema.agentReport.action,
					reviewedAt: schema.agentReport.reviewedAt,
					createdAt: schema.agentReport.createdAt,
				})
				.from(schema.agentReport)
				.innerJoin(schema.agentProfile, eq(schema.agentReport.agentProfileId, schema.agentProfile.id))
				.where(eq(schema.agentProfile.ownerUserId, input.userId)),
			agentAppeals: await db
				.select({
					id: schema.agentAppeal.id,
					agentProfileId: schema.agentAppeal.agentProfileId,
					message: schema.agentAppeal.message,
					status: schema.agentAppeal.status,
					reviewedAt: schema.agentAppeal.reviewedAt,
					createdAt: schema.agentAppeal.createdAt,
				})
				.from(schema.agentAppeal)
				.innerJoin(schema.agentProfile, eq(schema.agentAppeal.agentProfileId, schema.agentProfile.id))
				.where(eq(schema.agentProfile.ownerUserId, input.userId)),
			agentAuditEvents: await db
				.select({
					id: schema.agentAuditEvent.id,
					agentProfileId: schema.agentAuditEvent.agentProfileId,
					actor: schema.agentAuditEvent.actor,
					action: schema.agentAuditEvent.action,
					outcome: schema.agentAuditEvent.outcome,
					createdAt: schema.agentAuditEvent.createdAt,
				})
				.from(schema.agentAuditEvent)
				.innerJoin(schema.agentProfile, eq(schema.agentAuditEvent.agentProfileId, schema.agentProfile.id))
				.where(eq(schema.agentProfile.ownerUserId, input.userId)),
		};
		return {
			...result,
			...(input.includeUploads ? { uploads: await exportAccountUploads(input.userId, result, input.signal) } : {}),
		};
	},

	deleteAccount: async (input: { userId: string }): Promise<void> => {
		const appleAccounts = await db
			.select({ refreshToken: schema.account.refreshToken, accessToken: schema.account.accessToken })
			.from(schema.account)
			.where(and(eq(schema.account.userId, input.userId), eq(schema.account.providerId, "apple")));
		// Provider tokens are stored encrypted; rows written before that stay plaintext and fail to decrypt.
		const { secretConfig: key } = await auth.$context;
		const readToken = async (token: string | null) =>
			token && (await symmetricDecrypt({ key, data: token }).catch(() => token));
		for (const tokens of appleAccounts) {
			const plaintext = {
				refreshToken: await readToken(tokens.refreshToken),
				accessToken: await readToken(tokens.accessToken),
			};
			if (!(await revokeAppleAuthorization(plaintext))) {
				console.warn(
					"Apple authorization revocation unavailable during account deletion; manual revocation instructions apply.",
				);
			}
		}

		try {
			// A database trigger enqueues one account-prefix cleanup row in this same delete transaction, so storage
			// failures cannot leave files without a durable retry target. The row has no user FK and survives deletion.
			await db.delete(schema.user).where(eq(schema.user.id, input.userId));
		} catch (err) {
			console.error("Failed to delete user record:", err);

			throw new ORPCError("INTERNAL_SERVER_ERROR");
		}

		await runStorageCleanup({ ownerId: input.userId, limit: 1 })
			.then(reportStorageCleanupSummary)
			.catch((error: unknown) => console.warn("Account storage cleanup will retry from its durable job.", error));
	},
};
