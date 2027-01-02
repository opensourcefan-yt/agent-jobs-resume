import { t } from "@lingui/core/macro";
import { createFileRoute, redirect } from "@tanstack/react-router";
import { RegisterPage } from "@/features/auth/pages/register";
import { getPageTitle } from "@/libs/seo";

export const Route = createFileRoute("/auth/register")({
	head: () => ({ meta: [{ title: getPageTitle(t`Create account`) }] }),
	component: RouteComponent,
	beforeLoad: ({ context, location, search }) => {
		// Guests come here to keep their work: signing up or in from a guest session moves it to that account.
		if (context.session && !context.session.user.isAnonymous && !search.reauthenticate) {
			const hash = location.hash.startsWith("agent-claim=") ? `#${location.hash}` : "";
			throw redirect({ href: `${search.callbackURL ?? "/dashboard"}${hash}`, replace: true });
		}
		if (location.hash.startsWith("agent-claim=")) {
			throw redirect({ href: `/auth/login#${location.hash}`, replace: true });
		}
		if (context.flags.disableSignups) throw redirect({ to: "/auth/login", search, replace: true });
		return { session: null, isGuest: Boolean(context.session?.user.isAnonymous) };
	},
});

function RouteComponent() {
	const { flags, isGuest } = Route.useRouteContext();

	return <RegisterPage disableEmailAuth={flags.disableEmailAuth} isGuest={isGuest} />;
}
