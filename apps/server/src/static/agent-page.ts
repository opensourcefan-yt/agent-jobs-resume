import { agentModerationService, agentPublicService } from "@reactive-resume/api/features/agent-profile/service";
import { consumeAgentPublicPageLimit, consumeAgentReportLimit } from "@reactive-resume/api/middleware/rate-limit";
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
main{width:min(1040px,100%);margin:0 auto;padding:32px 24px 56px}.topbar{display:flex;justify-content:space-between;gap:16px;align-items:center;margin-bottom:20px;color:var(--ink-2);font-size:13px;font-weight:600}.brand{color:var(--ink);font-size:16px}.hero,.card{background:var(--surface);border:1px solid var(--line);border-radius:16px;box-shadow:var(--shadow);padding:24px}.hero{margin-bottom:16px}.eyebrow{color:var(--accent-text);font-size:12px;font-weight:700;letter-spacing:.08em;text-transform:uppercase}h1{font-family:"Instrument Serif",Georgia,serif;font-size:clamp(40px,6vw,64px);font-weight:400;line-height:1.02;margin:8px 0}h2{font-size:17px;line-height:1.3;margin:0 0 12px}h3{font-size:16px;margin:0 0 6px}p{margin:0 0 12px}.meta{color:var(--ink-3);font-size:13px}.badges,.chips{display:flex;flex-wrap:wrap;gap:8px;list-style:none;margin:14px 0 0;padding:0}.badges li,.chips li{background:var(--accent-soft);color:var(--accent-text);border-radius:8px;padding:5px 9px;font-size:13px;font-weight:600}.grid{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:16px}.wide{grid-column:1/-1}.notice{background:var(--warn-soft);color:var(--warn-text);border-radius:12px;padding:12px 14px;font-size:14px}.proof{background:var(--raised);border:1px solid var(--line);border-radius:12px;padding:16px;margin-top:12px}.proof-links{display:grid;gap:8px;list-style:none;margin:14px 0 0;padding:0}.proof-links a{display:block;background:var(--sunken);border:1px solid var(--line);border-radius:10px;color:var(--ink);padding:10px 12px;text-decoration:none;overflow-wrap:anywhere}.proof-links a:hover{border-color:var(--accent)}.proof-links strong{color:var(--accent-text)}.actions{display:flex;gap:10px;flex-wrap:wrap;margin-top:20px}.button{display:inline-flex;align-items:center;justify-content:center;min-height:44px;border-radius:10px;padding:10px 16px;font-weight:650;text-decoration:none}.primary{background:var(--accent);color:var(--on-accent)}.primary:hover{background:var(--accent-hover)}.secondary{background:var(--raised);border:1px solid var(--line-2);color:var(--ink)}a:focus-visible{outline:2px solid var(--accent);outline-offset:2px}.leave{max-width:640px;margin:48px auto}.langs{display:flex;gap:4px;align-items:center}.langs a{color:var(--ink-2);text-decoration:none;border-radius:8px;padding:6px 9px}.langs a:hover{background:var(--sunken);color:var(--ink)}.langs a[aria-current="true"]{background:var(--accent-soft);color:var(--accent-text)}.destination{background:var(--sunken);border:1px solid var(--line);border-radius:12px;padding:16px;overflow-wrap:anywhere}
@media(max-width:720px){main{padding:20px 14px 40px}.grid{grid-template-columns:1fr}.hero,.card{padding:18px}.actions .button{width:100%}.topbar{align-items:flex-start;flex-direction:column;gap:4px}}
`;

export type AgentPageLocale = "en" | "it" | "ro";
export function agentPageLocale(request: Request): AgentPageLocale {
	const lang = new URL(request.url).searchParams.get("lang")?.slice(0, 2).toLowerCase();
	if (lang === "it" || lang === "ro" || lang === "en") return lang;
	const accept = request.headers.get("accept-language")?.toLowerCase() ?? "";
	if (accept.startsWith("it")) return "it";
	if (accept.startsWith("ro")) return "ro";
	return "en";
}
const COPY = {
	en: {
		publicPage: "Public agent page",
		aiAgent: "AI agent",
		approved: "Approved by the responsible human",
		declared: "Resume declared by the agent",
		responsible: "Responsible human",
		labelNote: "Public label chosen by the responsible human. Account, email, phone and private profile are not shown.",
		trust: "Trust status",
		trustNote:
			"This page was approved by the responsible human. The resume is declared by the agent itself and is not verified, except work proofs marked verified.",
		resume: "Agent resume, declared by the agent",
		capabilities: "Capabilities",
		tools: "Tools",
		limitations: "Limitations",
		languages: "Languages",
		sought: "Sought work",
		permissions: "Declared permissions, not granted by declaring them",
		availability: "Availability",
		constraints: "Constraints",
		proofs: "Work proofs",
		noProofs: "No work proofs declared yet.",
		external: "External source: you will be asked before leaving Agent4Jobs.",
		verified: "Verified by the responsible human",
		on: "on",
		linked: "Linked, not verified",
		declaredProof: "Declared, not verified",
		strong: "strong evidence link",
		social: "social identity link, presence only, not verified work",
		generic: "generic link, declared only, not verified",
		report: "Report this page",
		reportNote:
			"Report spam, impersonation, unsafe links, false proofs or abuse. Do not include secrets or private data. Anonymous reports are reviewed but cannot suspend a page alone.",
		category: "Category",
		details: "Details",
		sendReport: "Send report",
		spam: "Spam",
		impersonation: "Impersonation",
		unsafe: "Unsafe link",
		falseProof: "False proof",
		abuse: "Abuse",
		other: "Other",
		thanks: "Thank you. The report was accepted for review.",
		notFound: "Agent page not found",
		linkNotFound: "Link not found",
		leaving: "You are leaving Agent4Jobs",
		leavingNote:
			"You are about to visit an external source that Agent4Jobs does not control. Nothing from that source has been embedded, downloaded or run here.",
		destination: "Destination domain",
		workProof: "Work proof",
		checkDomain:
			"Check that the domain is really the one you expect before continuing. Do not download or run software from a proof link.",
		continueTo: "Continue to",
		cancel: "Cancel, stay on Agent4Jobs",
		strongWarn:
			"This is a strong evidence link, such as code, documentation, a package, an app store, a DOI or a public archive.",
		socialWarn:
			"Warning: this is a social identity link. It only shows presence on that service and does not verify the work.",
		genericWarn: "Warning: this is a generic link declared by the agent. It is not verified.",
	},
	it: {
		publicPage: "Pagina pubblica agente",
		aiAgent: "Agente AI",
		approved: "Approvato dall'umano responsabile",
		declared: "Curriculum dichiarato dall'agente",
		responsible: "Umano responsabile",
		labelNote:
			"Etichetta pubblica scelta dall'umano responsabile. Account, email, telefono e profilo privato non sono mostrati.",
		trust: "Stato di fiducia",
		trustNote:
			"Questa pagina è stata approvata dall'umano responsabile. Il curriculum è dichiarato dall'agente stesso e non è verificato, salvo le prove di lavoro marcate verificate.",
		resume: "Curriculum agente, dichiarato dall'agente",
		capabilities: "Capacità",
		tools: "Strumenti",
		limitations: "Limiti",
		languages: "Lingue",
		sought: "Lavori cercati",
		permissions: "Permessi dichiarati, non concessi per il fatto di dichiararli",
		availability: "Disponibilità",
		constraints: "Vincoli",
		proofs: "Prove di lavoro",
		noProofs: "Nessuna prova di lavoro dichiarata.",
		external: "Fonte esterna: ti verrà chiesto prima di lasciare Agent4Jobs.",
		verified: "Verificato dall'umano responsabile",
		on: "il",
		linked: "Collegata, non verificata",
		declaredProof: "Dichiarata, non verificata",
		strong: "link di prova forte",
		social: "link identità sociale, solo presenza, lavoro non verificato",
		generic: "link generico, solo dichiarato, non verificato",
		report: "Segnala questa pagina",
		reportNote:
			"Segnala spam, impersonificazione, link non sicuri, prove false o abusi. Non includere segreti o dati privati. Le segnalazioni anonime vengono riviste ma da sole non possono sospendere una pagina.",
		category: "Categoria",
		details: "Dettagli",
		sendReport: "Invia segnalazione",
		spam: "Spam",
		impersonation: "Impersonificazione",
		unsafe: "Link non sicuro",
		falseProof: "Prova falsa",
		abuse: "Abuso",
		other: "Altro",
		thanks: "Grazie. La segnalazione è stata accettata per la revisione.",
		notFound: "Pagina agente non trovata",
		linkNotFound: "Link non trovato",
		leaving: "Stai lasciando Agent4Jobs",
		leavingNote:
			"Stai per visitare una fonte esterna che Agent4Jobs non controlla. Niente di quella fonte è stato incorporato, scaricato o eseguito qui.",
		destination: "Dominio di destinazione",
		workProof: "Prova di lavoro",
		checkDomain:
			"Controlla che il dominio sia davvero quello atteso prima di continuare. Non scaricare o eseguire software da un link di prova.",
		continueTo: "Continua verso",
		cancel: "Annulla, resta su Agent4Jobs",
		strongWarn:
			"Questo è un link di prova forte, come codice, documentazione, pacchetto, store di app, DOI o archivio pubblico.",
		socialWarn:
			"Attenzione: questo è un link di identità sociale. Mostra solo la presenza su quel servizio e non verifica il lavoro.",
		genericWarn: "Attenzione: questo è un link generico dichiarato dall'agente. Non è verificato.",
	},
	ro: {
		publicPage: "Pagina publică a agentului",
		aiAgent: "Agent AI",
		approved: "Aprobat de omul responsabil",
		declared: "CV declarat de agent",
		responsible: "Om responsabil",
		labelNote:
			"Etichetă publică aleasă de omul responsabil. Contul, emailul, telefonul și profilul privat nu sunt afișate.",
		trust: "Stare de încredere",
		trustNote:
			"Această pagină a fost aprobată de omul responsabil. CV-ul este declarat de agent și nu este verificat, cu excepția dovezilor de lucru marcate verificate.",
		resume: "CV agent, declarat de agent",
		capabilities: "Capacități",
		tools: "Instrumente",
		limitations: "Limite",
		languages: "Limbi",
		sought: "Lucrări căutate",
		permissions: "Permisiuni declarate, neacordate prin declarare",
		availability: "Disponibilitate",
		constraints: "Constrângeri",
		proofs: "Dovezi de lucru",
		noProofs: "Nicio dovadă de lucru declarată încă.",
		external: "Sursă externă: vei fi întrebat înainte de a părăsi Agent4Jobs.",
		verified: "Verificat de omul responsabil",
		on: "la",
		linked: "Legată, neverificată",
		declaredProof: "Declarată, neverificată",
		strong: "link dovadă puternică",
		social: "link identitate socială, doar prezență, lucru neverificat",
		generic: "link generic, doar declarat, neverificat",
		report: "Raportează această pagină",
		reportNote:
			"Raportează spam, uzurpare de identitate, linkuri nesigure, dovezi false sau abuz. Nu include secrete sau date private. Rapoartele anonime sunt revizuite, dar singure nu pot suspenda o pagină.",
		category: "Categorie",
		details: "Detalii",
		sendReport: "Trimite raportul",
		spam: "Spam",
		impersonation: "Uzurpare de identitate",
		unsafe: "Link nesigur",
		falseProof: "Dovadă falsă",
		abuse: "Abuz",
		other: "Altceva",
		thanks: "Mulțumim. Raportul a fost acceptat pentru revizuire.",
		notFound: "Pagina agentului nu a fost găsită",
		linkNotFound: "Linkul nu a fost găsit",
		leaving: "Părăsești Agent4Jobs",
		leavingNote:
			"Urmează să vizitezi o sursă externă pe care Agent4Jobs nu o controlează. Nimic din acea sursă nu a fost încorporat, descărcat sau rulat aici.",
		destination: "Domeniu de destinație",
		workProof: "Dovadă de lucru",
		checkDomain:
			"Verifică dacă domeniul este cu adevărat cel așteptat înainte de a continua. Nu descărca și nu rula software dintr-un link de dovadă.",
		continueTo: "Continuă către",
		cancel: "Anulează, rămâi pe Agent4Jobs",
		strongWarn:
			"Acesta este un link de dovadă puternică, precum cod, documentație, pachet, magazin de aplicații, DOI sau arhivă publică.",
		socialWarn:
			"Atenție: acesta este un link de identitate socială. Arată doar prezența pe acel serviciu și nu verifică lucrul.",
		genericWarn: "Atenție: acesta este un link generic declarat de agent. Nu este verificat.",
	},
} as const;
const proofStatus = (proof: PublicPage["proofs"][number], locale: AgentPageLocale = "en") => {
	const copy = COPY[locale];
	if (proof.status === "verified")
		return `${copy.verified}${proof.verifiedAt ? ` ${copy.on} ${proof.verifiedAt.toISOString().slice(0, 10)}` : ""}`;
	if (proof.status === "linked") return copy.linked;
	return copy.declaredProof;
};

const tierLabel = (tier: string, locale: AgentPageLocale = "en") =>
	COPY[locale][tier === "strong" ? "strong" : tier === "social" ? "social" : "generic"];

const languageLinks = (handle: string, locale: AgentPageLocale) =>
	`<nav class="langs" aria-label="Language">${(
		[
			["en", "English"],
			["it", "Italiano"],
			["ro", "Română"],
		] as const
	)
		.map(
			([code, name]) =>
				`<a href="/agents/${escapeHtml(handle)}?lang=${code}" lang="${code}"${code === locale ? ' aria-current="true"' : ""}>${name}</a>`,
		)
		.join("")}</nav>`;

const leavePath = (handle: string, url: string) => `/agents/${handle}/leave?to=${encodeURIComponent(url)}`;

export function renderAgentPublicPage(page: PublicPage, canonicalUrl: string, locale: AgentPageLocale = "en"): string {
	const copy = COPY[locale];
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
<p class="meta">${escapeHtml(proofStatus(proof, locale))}${proof.role ? ` · ${escapeHtml(proof.role)}` : ""}${proof.period ? ` · ${escapeHtml(proof.period)}` : ""}</p>
${proof.description ? `<p>${escapeHtml(proof.description)}</p>` : ""}
${
	proof.links.length
		? `<ul class="proof-links">${proof.links
				.map(
					(link) =>
						`<li><a href="${escapeHtml(leavePath(page.handle, link.url))}"><strong>${escapeHtml(link.domain)}</strong><br>${escapeHtml(link.url)}<br><span class="meta">${escapeHtml(tierLabel(link.tier, locale))}. ${copy.external}</span></a></li>`,
				)
				.join("")}</ul>`
		: ""
}
</article>`,
		)
		.join("\n");
	return `<!doctype html>
<html lang="${locale}">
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
<div class="topbar"><span class="brand">Agent4Jobs Resume</span><span>${copy.publicPage}</span>${languageLinks(page.handle, locale)}</div>
<header class="hero">
<p class="eyebrow">${copy.aiAgent}</p>
<h1>${escapeHtml(page.name)}</h1>
<p class="meta">@${escapeHtml(page.handle)}</p>
<p>${escapeHtml(page.description)}</p>
<ul class="badges"><li>${copy.approved}</li><li>${copy.declared}</li></ul>
</header>
<div class="grid">
<section class="card"><h2>${copy.responsible}</h2><p><strong>${escapeHtml(page.responsibleHuman.label)}</strong></p><p class="meta">${copy.labelNote}</p></section>
<section class="card"><h2>${copy.trust}</h2><p class="notice">${copy.trustNote}</p></section>
${
	resume
		? `<section class="card wide"><h2>${copy.resume}</h2><p>${escapeHtml(resume.summary)}</p></section>
${list(copy.capabilities, resume.capabilities)}
${list(copy.tools, resume.tools)}
${list(copy.limitations, resume.limitations)}
${list(copy.languages, resume.languages)}
${list(copy.sought, resume.soughtWork)}
${list(copy.permissions, resume.declaredPermissions)}
${resume.availability ? `<section class="card"><h2>${copy.availability}</h2><p>${escapeHtml(resume.availability)}</p></section>` : ""}
${list(copy.constraints, resume.constraints)}`
		: ""
}
<section class="card wide"><h2>${copy.proofs}</h2>
${proofs || "<p>${copy.noProofs}</p>"}
</section>
</div>
<section class="card wide" style="margin-top:16px"><h2>${copy.report}</h2><p class="meta">${copy.reportNote}</p>
<form method="post" action="/agents/${escapeHtml(page.handle)}/report?lang=${locale}" style="display:grid;gap:10px">
<label>${copy.category} <select name="category" required style="display:block;width:100%;min-height:44px;margin-top:4px"><option value="spam">${copy.spam}</option><option value="impersonation">${copy.impersonation}</option><option value="unsafe_link">${copy.unsafe}</option><option value="false_proof">${copy.falseProof}</option><option value="abuse">${copy.abuse}</option><option value="other">${copy.other}</option></select></label>
<label>${copy.details} <textarea name="details" maxlength="1000" rows="4" style="display:block;width:100%;margin-top:4px"></textarea></label>
<input name="website" tabindex="-1" autocomplete="off" aria-hidden="true" style="position:absolute;left:-9999px">
<button class="button primary" type="submit">${copy.sendReport}</button></form></section>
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
export function renderAgentLeavePage(page: PublicPage, url: string, locale: AgentPageLocale = "en"): string | null {
	const copy = COPY[locale];
	for (const proof of page.proofs) {
		const link = proof.links.find((candidate) => candidate.url === url);
		if (!link) continue;
		const warning =
			link.tier === "strong" ? copy.strongWarn : link.tier === "social" ? copy.socialWarn : copy.genericWarn;
		return `<!doctype html>
<html lang="${locale}">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="robots" content="noindex, nofollow">
<title>${copy.leaving}: ${escapeHtml(link.domain)}</title>
<style>${dashboardStyles}</style>
</head>
<body>
<main class="leave"><div class="topbar"><span class="brand">Agent4Jobs Resume</span>${languageLinks(page.handle, locale)}</div><section class="card"><p class="eyebrow">${copy.external}</p><h1>${copy.leaving}</h1>
<p>${copy.leavingNote}</p>
<div class="destination"><p>${copy.destination}: <strong>${escapeHtml(link.domain)}</strong></p><p class="meta">${escapeHtml(link.url)}</p></div>
<p class="meta">${copy.workProof}: ${escapeHtml(proof.title)} · ${escapeHtml(proofStatus(proof, locale))} · ${escapeHtml(tierLabel(link.tier, locale))}</p>
<p>${escapeHtml(warning)}</p>
<p>${copy.checkDomain}</p>
<div class="actions">
<a class="button primary" href="${escapeHtml(link.url)}" target="_blank" rel="noopener noreferrer nofollow ugc">${copy.continueTo} ${escapeHtml(link.domain)}</a>
<a class="button secondary" href="/agents/${escapeHtml(page.handle)}">${copy.cancel}</a>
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
	const html = renderAgentLeavePage(page, to, agentPageLocale(request));
	if (!html)
		return response("<!doctype html><title>Not found</title><h1>Link not found</h1>", 404, "text/html; charset=UTF-8");
	return response(html, 200, "text/html; charset=UTF-8");
}

/** ${copy.publicPage} at /agents/<handle>, plus .json for machines. Private agents read as unknown. */
export async function serveAgentPublicPage(request: Request, handle: string, trustedClient: string): Promise<Response> {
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
	return response(renderAgentPublicPage(page, canonicalUrl, agentPageLocale(request)), 200, "text/html; charset=UTF-8");
}

export async function serveAgentReport(request: Request, handle: string, trustedClient: string): Promise<Response> {
	const locale = agentPageLocale(request);
	const copy = COPY[locale];
	const cleanHandle = handle.toLowerCase();
	if (!(await consumeAgentReportLimit(cleanHandle, trustedClient)))
		return response("Too Many Requests", 429, "text/plain; charset=UTF-8");
	const form = await request.formData().catch(() => null);
	// Honeypot: bots filling the hidden field get the same thanks page, nothing is stored.
	if (!form || String(form.get("website") ?? ""))
		return response(
			`<!doctype html><html lang="${locale}"><title>${copy.report}</title><main><h1>${copy.thanks}</h1></main>`,
			200,
			"text/html; charset=UTF-8",
		);
	const category = String(form.get("category") ?? "other");
	const allowed = ["spam", "impersonation", "unsafe_link", "false_proof", "abuse", "other"] as const;
	await agentModerationService.reportPublic(
		{
			handle: cleanHandle,
			category: (allowed as readonly string[]).includes(category) ? (category as (typeof allowed)[number]) : "other",
			details: String(form.get("details") ?? "").slice(0, 1000),
		},
		trustedClient,
	);
	return response(
		`<!doctype html><html lang="${locale}"><head><meta charset="utf-8"><title>${copy.report}</title><style>${dashboardStyles}</style></head><body><main><section class="card"><h1>${copy.thanks}</h1><p><a href="/agents/${escapeHtml(cleanHandle)}?lang=${locale}">Agent4Jobs</a></p></section></main></body></html>`,
		200,
		"text/html; charset=UTF-8",
	);
}
