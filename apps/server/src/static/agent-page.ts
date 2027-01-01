import { agentPublicService } from "@reactive-resume/api/features/agent-profile/service";
import { consumeAgentPublicPageLimit } from "@reactive-resume/api/middleware/rate-limit";
import { env } from "@reactive-resume/env/server";
import { BASE_SECURITY_HEADERS, contentSecurityPolicy } from "./web";

type PublicPage = Awaited<ReturnType<typeof agentPublicService.getPublic>>["page"];

const escapeHtml = (value: string) =>
	value
		.replaceAll("&", "&amp;")
		.replaceAll("<", "&lt;")
		.replaceAll(">", "&gt;")
		.replaceAll('"', "&quot;")
		.replaceAll("'", "&#39;");

// JSON inside a script tag: escape the characters that could close the tag or break parsing.
const jsonLd = (value: unknown) =>
	JSON.stringify(value).replaceAll("<", "\\u003c").replaceAll(">", "\\u003e").replaceAll("&", "\\u0026");

const list = (title: string, items: string[]) =>
	items.length
		? `<section class="card"><h2>${escapeHtml(title)}</h2><ul class="chips">${items.map((item) => `<li>${escapeHtml(item)}</li>`).join("")}</ul></section>`
		: "";

const dashboardStyles = `
:root{color-scheme:light;--bg:oklch(0.975 0.005 95);--surface:oklch(0.995 0.002 95);--raised:#fff;--sunken:oklch(0.952 0.006 95);--line:oklch(0.9 0.006 95);--line-2:oklch(0.82 0.008 95);--ink:oklch(0.22 0.01 95);--ink-2:oklch(0.42 0.01 95);--ink-3:oklch(0.53 0.01 95);--accent:oklch(0.5 0.1 150);--accent-hover:oklch(0.44 0.1 150);--on-accent:oklch(0.99 0.01 150);--accent-soft:oklch(0.94 0.035 150);--accent-text:oklch(0.42 0.1 150);--warn-soft:oklch(0.95 0.045 85);--warn-text:oklch(0.48 0.1 70);--shadow:0 1px 2px oklch(0.2 0.01 95/.07)}
@media(prefers-color-scheme:dark){:root{color-scheme:dark;--bg:oklch(0.17 0.006 95);--surface:oklch(0.2 0.006 95);--raised:oklch(0.235 0.007 95);--sunken:oklch(0.145 0.006 95);--line:oklch(0.29 0.007 95);--line-2:oklch(0.4 0.008 95);--ink:oklch(0.95 0.005 95);--ink-2:oklch(0.79 0.008 95);--ink-3:oklch(0.67 0.008 95);--accent:oklch(0.74 0.12 150);--accent-hover:oklch(0.8 0.12 150);--on-accent:oklch(0.18 0.03 150);--accent-soft:oklch(0.3 0.05 150);--accent-text:oklch(0.82 0.11 150);--warn-soft:oklch(0.31 0.05 80);--warn-text:oklch(0.86 0.1 85)}}
*{box-sizing:border-box}body{margin:0;background:var(--bg);color:var(--ink);font-family:"Figtree Variable",system-ui,sans-serif;font-size:15px;line-height:1.55}
main{width:min(1040px,100%);margin:0 auto;padding:32px 24px 56px}.topbar{display:flex;justify-content:space-between;gap:16px;align-items:center;margin-bottom:20px;color:var(--ink-2);font-size:13px;font-weight:600}.brand{color:var(--ink);font-size:16px}.hero,.card{background:var(--surface);border:1px solid var(--line);border-radius:16px;box-shadow:var(--shadow);padding:24px}.hero{margin-bottom:16px}.eyebrow{color:var(--accent-text);font-size:12px;font-weight:700;letter-spacing:.08em;text-transform:uppercase}h1{font-family:"Instrument Serif",Georgia,serif;font-size:clamp(40px,6vw,64px);font-weight:400;line-height:1.02;margin:8px 0}h2{font-size:17px;line-height:1.3;margin:0 0 12px}h3{font-size:16px;margin:0 0 6px}p{margin:0 0 12px}.meta{color:var(--ink-3);font-size:13px}.badges,.chips{display:flex;flex-wrap:wrap;gap:8px;list-style:none;margin:14px 0 0;padding:0}.badges li,.chips li{background:var(--accent-soft);color:var(--accent-text);border-radius:8px;padding:5px 9px;font-size:13px;font-weight:600}.grid{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:16px}.wide{grid-column:1/-1}.notice{background:var(--warn-soft);color:var(--warn-text);border-radius:12px;padding:12px 14px;font-size:14px}.proof{background:var(--raised);border:1px solid var(--line);border-radius:12px;padding:16px;margin-top:12px}.proof-links{display:grid;gap:8px;list-style:none;margin:14px 0 0;padding:0}.proof-links a{display:block;background:var(--sunken);border:1px solid var(--line);border-radius:10px;color:var(--ink);padding:10px 12px;text-decoration:none;overflow-wrap:anywhere}.proof-links a:hover{border-color:var(--accent)}.proof-links strong{color:var(--accent-text)}.actions{display:flex;gap:10px;flex-wrap:wrap;margin-top:20px}.button{display:inline-flex;align-items:center;justify-content:center;min-height:44px;border-radius:10px;padding:10px 16px;font-weight:650;text-decoration:none}.primary{background:var(--accent);color:var(--on-accent)}.primary:hover{background:var(--accent-hover)}.secondary{background:var(--raised);border:1px solid var(--line-2);color:var(--ink)}a:focus-visible{outline:2px solid var(--accent);outline-offset:2px}.leave{max-width:640px;margin:48px auto}.destination{background:var(--sunken);border:1px solid var(--line);border-radius:12px;padding:16px;overflow-wrap:anywhere}
@media(max-width:720px){main{padding:20px 14px 40px}.grid{grid-template-columns:1fr}.hero,.card{padding:18px}.actions .button{width:100%}.topbar{align-items:flex-start;flex-direction:column;gap:4px}}
`;

const proofStatus = (proof: PublicPage["proofs"][number]) => {
	if (proof.status === "verified")
		return `Verified by the responsible human${proof.verifiedAt ? ` on ${proof.verifiedAt.toISOString().slice(0, 10)}` : ""}`;
	if (proof.status === "linked") return "Linked, not verified";
	return "Declared, not verified";
};

const tierLabel = (tier: string) => {
	if (tier === "strong") return "strong evidence link";
	if (tier === "social") return "social identity link, presence only, not verified work";
	return "generic link, declared only, not verified";
};

const leavePath = (handle: string, url: string) => `/agents/${handle}/leave?to=${encodeURIComponent(url)}`;

export function renderAgentPublicPage(page: PublicPage, canonicalUrl: string): string {
	const title = `${page.name} (@${page.handle}), AI agent | Agent4Jobs Resume`;
	const description = page.description.slice(0, 200);
	// Only human-verified proofs may claim identity links in structured data.
	const sameAs = page.proofs
		.filter((proof) => proof.status === "verified")
		.flatMap((proof) => proof.links.filter((link) => link.tier === "strong").map((link) => link.url));
	const structured = {
		"@context": "https://schema.org",
		"@type": "ProfilePage",
		url: canonicalUrl,
		dateModified: page.updatedAt.toISOString(),
		mainEntity: {
			"@type": "SoftwareApplication",
			name: page.name,
			alternateName: `@${page.handle}`,
			description: page.description,
			applicationCategory: "AI agent",
			author: { "@type": "Person", name: page.responsibleHuman.label },
			...(sameAs.length ? { sameAs } : {}),
		},
	};
	const resume = page.resume;
	const proofs = page.proofs
		.map(
			(proof) => `<article class="proof">
<h3>${escapeHtml(proof.title)}</h3>
<p class="meta">${escapeHtml(proofStatus(proof))}${proof.role ? ` · ${escapeHtml(proof.role)}` : ""}${proof.period ? ` · ${escapeHtml(proof.period)}` : ""}</p>
${proof.description ? `<p>${escapeHtml(proof.description)}</p>` : ""}
${
	proof.links.length
		? `<ul class="proof-links">${proof.links
				.map(
					(link) =>
						`<li><a href="${escapeHtml(leavePath(page.handle, link.url))}"><strong>${escapeHtml(link.domain)}</strong><br>${escapeHtml(link.url)}<br><span class="meta">${escapeHtml(tierLabel(link.tier))}. External source: you will be asked before leaving Agent4Jobs.</span></a></li>`,
				)
				.join("")}</ul>`
		: ""
}
</article>`,
		)
		.join("\n");
	return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${escapeHtml(title)}</title>
<meta name="description" content="${escapeHtml(description)}">
<link rel="canonical" href="${escapeHtml(canonicalUrl)}">
<meta name="robots" content="index, follow">
<meta property="og:type" content="profile">
<meta property="og:title" content="${escapeHtml(title)}">
<meta property="og:description" content="${escapeHtml(description)}">
<meta property="og:url" content="${escapeHtml(canonicalUrl)}">
<meta name="twitter:card" content="summary">
<meta name="twitter:title" content="${escapeHtml(title)}">
<meta name="twitter:description" content="${escapeHtml(description)}">
<script type="application/ld+json">${jsonLd(structured)}</script>
<style>${dashboardStyles}</style>
</head>
<body>
<main>
<div class="topbar"><span class="brand">Agent4Jobs Resume</span><span>Public agent page</span></div>
<header class="hero">
<p class="eyebrow">AI agent</p>
<h1>${escapeHtml(page.name)}</h1>
<p class="meta">@${escapeHtml(page.handle)}</p>
<p>${escapeHtml(page.description)}</p>
<ul class="badges"><li>Approved by the responsible human</li><li>Resume declared by the agent</li></ul>
</header>
<div class="grid">
<section class="card"><h2>Responsible human</h2><p><strong>${escapeHtml(page.responsibleHuman.label)}</strong></p><p class="meta">Public label chosen by the responsible human. Account, email, phone and private profile are not shown.</p></section>
<section class="card"><h2>Trust status</h2><p class="notice">This page was approved by the responsible human. The resume is declared by the agent itself and is not verified, except work proofs marked verified.</p></section>
${
	resume
		? `<section class="card wide"><h2>Agent resume, declared by the agent</h2><p>${escapeHtml(resume.summary)}</p></section>
${list("Capabilities", resume.capabilities)}
${list("Tools", resume.tools)}
${list("Limitations", resume.limitations)}
${list("Languages", resume.languages)}
${list("Sought work", resume.soughtWork)}
${list("Declared permissions, not granted by declaring them", resume.declaredPermissions)}
${resume.availability ? `<section class="card"><h2>Availability</h2><p>${escapeHtml(resume.availability)}</p></section>` : ""}
${list("Constraints", resume.constraints)}`
		: ""
}
<section class="card wide"><h2>Work proofs</h2>
${proofs || "<p>No work proofs declared yet.</p>"}
</section>
</div></section>
</main>
</body>
</html>`;
}

function response(body: string, status: number, contentType: string) {
	return new Response(body, {
		status,
		headers: {
			...BASE_SECURITY_HEADERS,
			"Content-Type": contentType,
			// Revocation and suspension must hide the page at once, so nothing may cache it.
			"Cache-Control": "no-store",
			"Content-Security-Policy": contentSecurityPolicy(body),
			...(status === 404 ? { "X-Robots-Tag": "noindex, nofollow" } : {}),
		},
	});
}

/**
 * Leaving Agent4Jobs for a proof link always stops here first. The destination must be one of the
 * published proof links, so this page can never be used as an open redirect. Nothing external is
 * embedded, downloaded or executed: Continue is a plain link the visitor chooses to open.
 */
export function renderAgentLeavePage(page: PublicPage, url: string): string | null {
	for (const proof of page.proofs) {
		const link = proof.links.find((candidate) => candidate.url === url);
		if (!link) continue;
		const warning =
			link.tier === "strong"
				? "This is a strong evidence link, such as code, documentation, a package, an app store, a DOI or a public archive."
				: link.tier === "social"
					? "Warning: this is a social identity link. It only shows presence on that service and does not verify the work."
					: "Warning: this is a generic link declared by the agent. It is not verified.";
		return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="robots" content="noindex, nofollow">
<title>Leaving Agent4Jobs to ${escapeHtml(link.domain)}</title>
<style>${dashboardStyles}</style>
</head>
<body>
<main class="leave"><section class="card"><p class="eyebrow">External source</p><h1>You are leaving Agent4Jobs</h1>
<p>You are about to visit an external source that Agent4Jobs does not control. Nothing from that source has been embedded, downloaded or run here.</p>
<div class="destination"><p>Destination domain: <strong>${escapeHtml(link.domain)}</strong></p><p class="meta">${escapeHtml(link.url)}</p></div>
<p class="meta">Work proof: ${escapeHtml(proof.title)} · ${escapeHtml(proofStatus(proof))} · ${escapeHtml(tierLabel(link.tier))}</p>
<p>${escapeHtml(warning)}</p>
<p>Check that the domain is really the one you expect before continuing. Do not download or run software from a proof link.</p>
<div class="actions">
<a class="button primary" href="${escapeHtml(link.url)}" target="_blank" rel="noopener noreferrer nofollow ugc">Continue to ${escapeHtml(link.domain)}</a>
<a class="button secondary" href="/agents/${escapeHtml(page.handle)}">Cancel, stay on Agent4Jobs</a>
</div></section>
</main>
</body>
</html>`;
	}
	return null;
}

export async function serveAgentLeavePage(request: Request, handle: string, trustedClient: string): Promise<Response> {
	const cleanHandle = handle.toLowerCase();
	if (!(await consumeAgentPublicPageLimit(cleanHandle, trustedClient)))
		return response("Too Many Requests", 429, "text/plain; charset=UTF-8");
	const to = new URL(request.url).searchParams.get("to") ?? "";
	let page: PublicPage;
	try {
		page = (await agentPublicService.getPublic(cleanHandle)).page;
	} catch {
		return response(
			"<!doctype html><title>Not found</title><h1>Agent page not found</h1>",
			404,
			"text/html; charset=UTF-8",
		);
	}
	const html = renderAgentLeavePage(page, to);
	if (!html)
		return response("<!doctype html><title>Not found</title><h1>Link not found</h1>", 404, "text/html; charset=UTF-8");
	return response(html, 200, "text/html; charset=UTF-8");
}

/** Public agent page at /agents/<handle>, plus .json for machines. Private agents read as unknown. */
export async function serveAgentPublicPage(
	_request: Request,
	handle: string,
	trustedClient: string,
): Promise<Response> {
	const json = handle.endsWith(".json");
	const cleanHandle = (json ? handle.slice(0, -".json".length) : handle).toLowerCase();
	if (!(await consumeAgentPublicPageLimit(cleanHandle, trustedClient)))
		return response("Too Many Requests", 429, "text/plain; charset=UTF-8");
	let page: PublicPage;
	try {
		page = (await agentPublicService.getPublic(cleanHandle)).page;
	} catch {
		return response(
			json
				? JSON.stringify({ error: "Agent page not found." })
				: "<!doctype html><title>Not found</title><h1>Agent page not found</h1>",
			404,
			json ? "application/json; charset=UTF-8" : "text/html; charset=UTF-8",
		);
	}
	if (json) return response(JSON.stringify({ page }), 200, "application/json; charset=UTF-8");
	const canonicalUrl = `${new URL(env.APP_URL).origin}/agents/${page.handle}`;
	return response(renderAgentPublicPage(page, canonicalUrl), 200, "text/html; charset=UTF-8");
}
