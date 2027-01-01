import { Trans } from "@lingui/react/macro";
import { useEffect, useRef } from "react";

declare global {
	interface Window {
		turnstile?: { render: (el: HTMLElement, opts: Record<string, unknown>) => string; remove: (id: string) => void };
	}
}

export function TurnstileCheck({ siteKey, onToken }: { siteKey: string; onToken: (token: string) => void }) {
	const host = useRef<HTMLDivElement>(null);
	useEffect(() => {
		let widget = "";
		const render = () => {
			if (host.current && window.turnstile)
				widget = window.turnstile.render(host.current, {
					sitekey: siteKey,
					action: "register",
					callback: onToken,
					"expired-callback": () => onToken(""),
					"error-callback": () => onToken(""),
				});
		};
		if (window.turnstile) render();
		else {
			const script = document.createElement("script");
			script.src = "https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit";
			script.async = true;
			script.onload = render;
			document.head.append(script);
		}
		return () => {
			if (widget) window.turnstile?.remove(widget);
		};
	}, [siteKey, onToken]);
	return (
		<div className="flex flex-col gap-2">
			<div ref={host} />
			<p className="text-muted-foreground text-sm">
				<Trans>Complete this quick human check to create your account.</Trans>
			</p>
		</div>
	);
}
