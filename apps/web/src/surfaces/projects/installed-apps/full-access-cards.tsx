import { useMutation } from "@tanstack/react-query";
import { Link, useLocation, useNavigate } from "@tanstack/react-router";
import type { InstalledApp } from "@the-office/contracts";
import { Alert, Button, Card, Icon } from "@the-office/ui";
import { useEffect, useState, type ReactNode } from "react";
import {
  checkFullAccess,
  turnOffFullAccess,
  useTakeAnsweredInstalledApp,
} from "../../../api/installed-apps.ts";
import { useAppsOnServer } from "../../../shell/installed-apps/use-apps-on-server.ts";
import { RefusalAlert } from "../../../shell/refusal-alert.tsx";
import { momentWords } from "../../../shell/time.ts";
import { useToast } from "../../../shell/toasts.tsx";
import { useUserName } from "../../../shell/use-user-name.ts";
import { ProjectBlock } from "../project-block.tsx";
import { CommandBox } from "./command-box.tsx";
import { FullAccessOffDialog, FullAccessRemoval } from "./full-access-dialogs.tsx";
import { inWords } from "./installed-app-words.ts";
import { RecordList } from "./record-list.tsx";
import { useHeldConnection } from "./use-readings.ts";

/** The card's address on Server setup, opened as Full access is turned on. */
export const FULL_ACCESS_ANCHOR = "full-access";

const LAST_COMMANDS = 5;

/** Full access as it stands in The Office and on the Server, and the last commands run with it. */
export function FullAccessCards({ app }: { readonly app: InstalledApp }): ReactNode {
  // Its removal command, once it was turned off here.
  const [turnedOff, setTurnedOff] = useState<string>();
  const { fullAccessTurnedOn: turnedOn } = app;
  const userName = useUserName();
  const openedHere = useLocation({ select: ({ hash }) => hash === FULL_ACCESS_ANCHOR });
  // The page scrolls inside the shell, where the router doesn't follow a hash.
  useEffect(() => {
    if (openedHere) {
      document.getElementById(FULL_ACCESS_ANCHOR)?.scrollIntoView?.({ block: "start" });
    }
  }, [openedHere]);
  return (
    <>
      <ProjectBlock
        icon="lock-open"
        title="Full access"
        anchor={FULL_ACCESS_ANCHOR}
        note={
          turnedOn === null
            ? undefined
            : `Turned on by ${userName(turnedOn.by, "you")}, ${momentWords(turnedOn.at)}.`
        }
      >
        <div className="installed-app-stack">
          {turnedOn === null ? (
            <Off app={app} />
          ) : app.fullAccess === "on" ? (
            <>
              <OnAlert app={app} />
              <SwitchButtons app={app} onTurnedOff={setTurnedOff} />
            </>
          ) : (
            <>
              <Alert tone="warning" title="Full access waits for the Server">
                On here, not on the Server yet. Until then Agents can&apos;t run any command, and
                the operations work as before.
              </Alert>
              <p className="installed-app-prose">
                Paste this on {app.server.name}, as root or from your own account there with sudo.
                The Server needs sudo even if you sign in as root; without it, the setup changes
                nothing and says how to install it.
              </p>
              <CommandBox
                label="Full access setup command"
                command={turnedOn.setupCommand}
                copyLabel="Copy the command"
                copied={`Copied. Paste it on ${app.server.name}.`}
                primary
              />
              <SwitchButtons app={app} onTurnedOff={setTurnedOff} />
            </>
          )}
        </div>
      </ProjectBlock>
      {app.fullAccess === "on" && <LastCommandsCard app={app} />}
      {turnedOff !== undefined && (
        <FullAccessOffDialog
          serverName={app.server.name}
          removalCommand={turnedOff}
          onClose={() => setTurnedOff(undefined)}
        />
      )}
    </>
  );
}

function Off({ app }: { readonly app: InstalledApp }): ReactNode {
  return (
    <>
      <p className="installed-app-prose">
        Off. Agents run this app&apos;s own commands and nothing else. Turn it on under{" "}
        <Link
          to="/projects/$projectId/installed-apps/$installedAppId/permissions"
          params={{ projectId: app.projectId, installedAppId: app.id }}
        >
          Permissions
        </Link>
        .
      </p>
      {app.fullAccessRemovalCommand !== null && (
        <>
          <p className="installed-app-prose">
            It was on before. If its account is still on {app.server.name}, this takes it away:
          </p>
          <FullAccessRemoval serverName={app.server.name} command={app.fullAccessRemovalCommand} />
        </>
      )}
    </>
  );
}

function OnAlert({ app }: { readonly app: InstalledApp }): ReactNode {
  const others = (useAppsOnServer(app.server.id) ?? []).filter(({ id }) => id !== app.id);
  const included =
    others.length === 0
      ? ""
      : `, ${inWords(others.map(({ projectName, name }) => `${projectName}'s ${name}`))} included`;
  return (
    <Alert tone="danger" title="On, here and on the Server">
      Agents may run any command on {app.server.name} as root{included}.
      {app.permissions["any-command"] === "asked-first" && " Each waits for your approval."}
    </Alert>
  );
}

function SwitchButtons({
  app,
  onTurnedOff,
}: {
  readonly app: InstalledApp;
  readonly onTurnedOff: (removalCommand: string) => void;
}): ReactNode {
  const held = useHeldConnection(app);
  const takeAnswered = useTakeAnsweredInstalledApp();
  const showToast = useToast();
  const checking = useMutation({
    mutationFn: () => checkFullAccess(app.id),
    onSuccess: async (checked) => {
      showToast(
        checked.fullAccess === "on"
          ? "Full access is on, here and on the Server."
          : "Not on the Server yet. Run its command there.",
      );
      await takeAnswered(checked);
    },
  });
  const turningOff = useMutation({
    mutationFn: () => turnOffFullAccess(app.id),
    onSuccess: async (answered) => {
      if (answered.fullAccessRemovalCommand !== null) {
        onTurnedOff(answered.fullAccessRemovalCommand);
      }
      await takeAnswered(answered);
    },
  });
  return (
    <>
      {checking.error && <RefusalAlert title="Full access wasn't checked" error={checking.error} />}
      {turningOff.error && (
        <RefusalAlert title="Full access wasn't turned off" error={turningOff.error} />
      )}
      <div className="installed-app-buttons">
        <Button
          variant="secondary"
          iconLeft={<Icon name="check" size={14} />}
          loading={checking.isPending}
          disabled={held !== undefined}
          title={held}
          onClick={() => checking.mutate()}
        >
          Check it
        </Button>
        <Button
          variant="danger-ghost"
          loading={turningOff.isPending}
          onClick={() => turningOff.mutate()}
        >
          Turn it off
        </Button>
      </div>
    </>
  );
}

function LastCommandsCard({ app }: { readonly app: InstalledApp }): ReactNode {
  const navigate = useNavigate();
  return (
    <div className="installed-app-record-card">
      <Card
        padding="none"
        title={
          <span className="project-block-title">
            <Icon name="history" size={15} strokeWidth={1.6} />
            Last commands
          </span>
        }
      >
        <RecordList
          appId={app.id}
          show="any-command"
          newest={LAST_COMMANDS}
          onOpenRun={(run) => void navigate({ to: ".", search: { run } })}
        />
      </Card>
    </div>
  );
}
