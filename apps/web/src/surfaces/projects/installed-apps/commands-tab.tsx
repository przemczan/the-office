import { useMutation, useQuery } from "@tanstack/react-query";
import type { InstalledApp, InstalledAppOperation } from "@the-office/contracts";
import { Badge, Button, Card, Icon, IconButton } from "@the-office/ui";
import { useState, type ReactNode } from "react";
import { proposalQueries } from "../../../api/conversations.ts";
import { askForInstalledAppCommands } from "../../../api/installed-apps.ts";
import { useDevops } from "../../../shell/ask-devops.tsx";
import { useOpenWithDraft } from "../../../shell/chat/ask-in-chat.tsx";
import { ProposalCard } from "../../../shell/conversation/proposal-card.tsx";
import { DutyUnheldNote } from "../../../shell/duty-unheld-note.tsx";
import { RefusalAlert } from "../../../shell/refusal-alert.tsx";
import { CommandEditor } from "./command-editor.tsx";
import { useOpenInstalledApp } from "./installed-app-context.ts";
import { OPERATIONS, timeLimitWords } from "./installed-app-words.ts";
import { TextsToHideCard } from "./texts-to-hide-card.tsx";

/** The app's five operations and their commands, each edited in its place, and its Texts to hide. */
export function InstalledAppCommandsTab(): ReactNode {
  const app = useOpenInstalledApp();
  return (
    <>
      <OpenProposals app={app} />
      <Card
        padding="none"
        title={
          <span className="project-block-title">
            <Icon name="terminal" size={15} strokeWidth={1.6} />
            Commands
          </span>
        }
        subtitle="One command per operation. An operation with none is off for everyone. A changed command runs once the setup is run on the Server again."
        actions={<AskToProposeCommands app={app} />}
      >
        <div className="installed-app-commands-notes">
          <DutyUnheldNote duty="onboards-projects" />
        </div>
        <ul className="installed-app-commands" aria-label="Commands">
          {OPERATIONS.map(({ key, label, icon }) => (
            <li key={key} aria-label={label}>
              <span className="installed-app-command-name">
                <Icon name={icon} size={15} strokeWidth={1.6} />
                {label}
              </span>
              <OperationCommand app={app} operation={key} label={label} />
            </li>
          ))}
        </ul>
      </Card>
      <TextsToHideCard app={app} />
    </>
  );
}

/** An operation's command, or its editor in its place: each its own, so several can be open. */
function OperationCommand({
  app,
  operation,
  label,
}: {
  readonly app: InstalledApp;
  readonly operation: InstalledAppOperation;
  readonly label: string;
}): ReactNode {
  const [editing, setEditing] = useState(false);
  return editing ? (
    <CommandEditor app={app} operation={operation} onDone={() => setEditing(false)} />
  ) : (
    <CommandRow app={app} operation={operation} label={label} onChange={() => setEditing(true)} />
  );
}

/** The open Proposals of this app's commands, each as its card in the chat. */
function OpenProposals({ app }: { readonly app: InstalledApp }): ReactNode {
  const open = useQuery(proposalQueries.open()).data ?? [];
  return open
    .filter(
      ({ change }) =>
        change.kind === "office-action" &&
        change.subject.kind === "installed-app" &&
        change.subject.id === app.id,
    )
    .map((proposal) => <ProposalCard key={proposal.id} proposal={proposal} />);
}

/** Asks whoever onboards Projects, in a new chat that names the app; nothing while nobody does. */
function AskToProposeCommands({ app }: { readonly app: InstalledApp }): ReactNode {
  const devops = useDevops();
  if (!devops?.card.capabilities.chat) return null;
  return <AskButton app={app} name={devops.card.name} />;
}

function AskButton({
  app,
  name,
}: {
  readonly app: InstalledApp;
  readonly name: string;
}): ReactNode {
  const openWithDraft = useOpenWithDraft();
  const asking = useMutation({
    mutationFn: () => askForInstalledAppCommands(app.id),
    onSuccess: ({ roleKey, threadId, draft }) => openWithDraft({ id: threadId, roleKey }, draft),
  });
  return (
    <>
      <Button
        size="sm"
        variant="secondary"
        iconLeft={<Icon name="message-circle" size={14} />}
        loading={asking.isPending}
        onClick={() => asking.mutate()}
      >
        Ask {name} to propose commands
      </Button>
      {asking.error && <RefusalAlert title="Nothing was asked" error={asking.error} />}
    </>
  );
}

function CommandRow({
  app,
  operation,
  label,
  onChange,
}: {
  readonly app: InstalledApp;
  readonly operation: InstalledAppOperation;
  readonly label: string;
  readonly onChange: () => void;
}): ReactNode {
  const command = app.commands[operation];
  if (command === null) {
    return (
      <>
        <div className="installed-app-command-main">
          <span className="installed-app-quiet">No command yet</span>
          {app.setup.outOfDate.includes(operation) && (
            <span className="installed-app-command-facts">
              <Badge size="sm" tone="warning">
                Still on the Server
              </Badge>
            </span>
          )}
        </div>
        <Button size="sm" variant="secondary" aria-label={`Set ${label}`} onClick={onChange}>
          Set it
        </Button>
      </>
    );
  }
  const { healthyTexts, unhealthyTexts, versionFollows } = app.statusFields;
  return (
    <>
      <div className="installed-app-command-main">
        <code className="installed-app-line">{command.line}</code>
        <span className="installed-app-command-facts">
          <span className={command.runAs === "root" ? "is-root" : undefined}>
            Runs as {command.runAs === "root" ? "root" : "the app's account"}
          </span>
          <span>At most {timeLimitWords(command.timeLimitSeconds)}</span>
          {operation === "status" && (
            <>
              {versionFollows !== "" && (
                <span>
                  Version after <code>{versionFollows}</code>
                </span>
              )}
              <TextsShown lead="Healthy with" texts={healthyTexts} />
              <TextsShown lead="Unhealthy with" texts={unhealthyTexts} />
            </>
          )}
          <OnTheServer app={app} operation={operation} />
        </span>
      </div>
      <IconButton
        icon={<Icon name="pencil" size={15} />}
        label={`Change ${label}`}
        onClick={onChange}
      />
    </>
  );
}

function TextsShown({
  lead,
  texts,
}: {
  readonly lead: string;
  readonly texts: readonly string[];
}): ReactNode {
  if (texts.length === 0) return null;
  return (
    <span>
      {lead}{" "}
      {texts.map((text, index) => (
        <span key={text}>
          {index > 0 && ", "}
          <code>{text}</code>
        </span>
      ))}
    </span>
  );
}

/** Whether the Server has the command as it is here; nothing while that isn't known. */
function OnTheServer({
  app: { setup },
  operation,
}: {
  readonly app: InstalledApp;
  readonly operation: InstalledAppOperation;
}): ReactNode {
  if (setup.state === "not-known") return null;
  if (setup.state === "not-set-up" || setup.outOfDate.includes(operation)) {
    return (
      <Badge size="sm" tone="warning">
        Not on the Server yet
      </Badge>
    );
  }
  return <span>On the Server</span>;
}
