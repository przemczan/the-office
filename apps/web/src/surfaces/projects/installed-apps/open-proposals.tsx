import { useQuery } from "@tanstack/react-query";
import type { InstalledApp } from "@the-office/contracts";
import type { ReactNode } from "react";
import { proposalQueries } from "../../../api/conversations.ts";
import { ProposalCard } from "../../../shell/conversation/proposal-card.tsx";

/** The app's open Proposals drafted with one tool, each as its card in the chat. */
export function OpenProposals({
  app,
  action,
}: {
  readonly app: InstalledApp;
  readonly action: "propose_installed_app_commands" | "propose_installed_app_notes";
}): ReactNode {
  const open = useQuery(proposalQueries.open()).data ?? [];
  return open
    .filter(
      ({ change }) =>
        change.kind === "office-action" &&
        change.action === action &&
        change.subject.kind === "installed-app" &&
        change.subject.id === app.id,
    )
    .map((proposal) => <ProposalCard key={proposal.id} proposal={proposal} />);
}
