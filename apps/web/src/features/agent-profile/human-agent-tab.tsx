import { createContext, useCallback, useContext, useState, type ReactNode } from "react";

export type HumanAgentTab = "human" | "agent";

type HumanAgentTabState = {
	tab: HumanAgentTab;
	setTab: (tab: HumanAgentTab) => void;
};

const HumanAgentTabContext = createContext<HumanAgentTabState | null>(null);

export function HumanAgentTabProvider({ children }: { children: ReactNode }) {
	const [tab, setTabState] = useState<HumanAgentTab>("human");
	const setTab = useCallback((next: HumanAgentTab) => setTabState(next), []);
	return <HumanAgentTabContext.Provider value={{ tab, setTab }}>{children}</HumanAgentTabContext.Provider>;
}

export function useHumanAgentTab() {
	return useContext(HumanAgentTabContext);
}
