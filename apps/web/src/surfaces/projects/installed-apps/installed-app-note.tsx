import { useMutation, useQuery } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import type { InstalledApp, RunningChange } from "@the-office/contracts";
import { Alert, Button, Icon, type AlertProps } from "@the-office/ui";
import type { ReactNode } from "react";
import { nowQueries } from "../../../api/notifications.ts";
import { testServerConnection, useTakeAnsweredServer } from "../../../api/servers.ts";
import { appOfProjectWords } from "../../../shell/installed-apps/installed-app-words.ts";
import { RefusalAlert } from "../../../shell/refusal-alert.tsx";
import { testedWords } from "../../../shell/server-words.ts";
import { durationWords, momentWords } from "../../../shell/time.ts";
import { useToast } from "../../../shell/toasts.tsx";
import { useClock } from "../../../shell/use-clock.ts";
import { useUserName } from "../../../shell/use-user-name.ts";
import {
  FIRE_ALARM_ON,
  isNew,
  operationLabel,
  outOfDateWords,
  SHOW_THE_SETUP_COMMAND,
} from "./installed-app-words.ts";
import { starterWords } from "./record-words.ts";

/** An alert whose action stands under its words, which it would squeeze beside them on a phone. */
function Note({ tone, title, action, children }: AlertProps): ReactNode {
  return (
    <Alert tone={tone} title={title}>
      {children}
      {action !== undefined && <div className="installed-app-note-action">{action}</div>}
    </Alert>
  );
}

/** What holds the app back now, the first that holds, under its head. */
export function InstalledAppNote({ app }: { readonly app: InstalledApp }): ReactNode {
  const fireAlarm = useQuery(nowQueries.now()).data?.fireAlarm;
  const { server, setup, status } = app;
  if (fireAlarm) {
    return (
      <Note tone="danger" title={FIRE_ALARM_ON}>
        No operation starts until the all clear. One already running on the Server goes on.
      </Note>
    );
  }
  if (server.state === "unreachable") return <UnreachableNote app={app} />;
  if (server.state !== "reachable") {
    const changed = server.state === "host-key-changed";
    return (
      <Note
        tone={changed ? "danger" : "warning"}
        title={
          changed
            ? `${server.name}'s host key changed`
            : `The host key of ${server.name} waits for you`
        }
        action={
          <Link
            className="link-button"
            to="/settings/servers/$serverId"
            params={{ serverId: server.id }}
          >
            Open {server.name}
          </Link>
        }
      >
        Nothing signs in to it until you confirm its host key.
      </Note>
    );
  }
  if (app.runningChange !== null) return <RunningNote change={app.runningChange} />;
  const toSetup = (
    <Link
      className="link-button"
      to="/projects/$projectId/installed-apps/$installedAppId/server-setup"
      params={{ projectId: app.projectId, installedAppId: app.id }}
    >
      {SHOW_THE_SETUP_COMMAND}
    </Link>
  );
  if (setup.state === "out-of-date") {
    return (
      <Note
        tone="warning"
        title={`The setup is out of date: ${outOfDateWords(setup)}`}
        action={toSetup}
      >
        {setup.outOfDate.length > 0
          ? "The Server doesn't have these commands as they are here, so they are held; the others go on. "
          : ""}
        Run the setup command on the Server again.
      </Note>
    );
  }
  // A new app says so itself, in its first steps.
  if (setup.state === "not-set-up" && !isNew(app)) {
    return (
      <Note tone="warning" title={`${server.name} doesn't let it in`} action={toSetup}>
        Run the setup command on the Server. Until then nothing runs there.
      </Note>
    );
  }
  if (status?.health === "unhealthy") {
    return (
      <Note
        tone="danger"
        title="Unhealthy"
        action={
          <Link
            className="link-button"
            to="/projects/$projectId/installed-apps/$installedAppId/logs"
            params={{ projectId: app.projectId, installedAppId: app.id }}
          >
            Read the logs
          </Link>
        }
      >
        {status.healthReason}
      </Note>
    );
  }
  return null;
}

/** Whose Agents reach this app as well: always shown, whatever else holds it. */
export function ReachedNotes({ app }: { readonly app: InstalledApp }): ReactNode {
  return app.reachedWithFullAccessBy.map((neighbour) => (
    <Note
      key={neighbour.id}
      tone="warning"
      title={`${appOfProjectWords(neighbour)} has Full access to this Server`}
    >
      Its Agents can reach this app too, whatever its own permissions say.
    </Note>
  ));
}

function RunningNote({ change }: { readonly change: RunningChange }): ReactNode {
  const userName = useUserName();
  const now = useClock();
  const { operation, by, startedAt, connectionLost, followedUntil, updateRunId } = change;
  const label = operationLabel(operation);
  const what = updateRunId === null ? label : `${label}, before the update,`;
  return (
    <Note
      tone={connectionLost === null ? "info" : "warning"}
      title={connectionLost === null ? `${what} is running` : `Connection lost while ${what} runs`}
      action={
        <Link className="link-button" to="." search={{ run: change.runId }}>
          Follow it
        </Link>
      }
    >
      Started by {starterWords(by, userName)} {durationWords(now.getTime() - Date.parse(startedAt))}{" "}
      ago.
      {connectionLost !== null &&
        ` It goes on, on the Server. The Office tries again until ${momentWords(followedUntil)}.`}
    </Note>
  );
}

function UnreachableNote({ app }: { readonly app: InstalledApp }): ReactNode {
  const { server, status } = app;
  const takeAnswered = useTakeAnsweredServer();
  const showToast = useToast();
  const testing = useMutation({
    mutationFn: () => testServerConnection(server.id),
    onSuccess: async (tested) => {
      await takeAnswered(tested);
      showToast(testedWords(tested));
    },
  });
  return (
    <>
      <Note
        tone="danger"
        title={`${server.name} is Unreachable`}
        action={
          <Button
            size="sm"
            variant="secondary"
            iconLeft={<Icon name="refresh-cw" size={14} />}
            loading={testing.isPending}
            onClick={() => testing.mutate()}
          >
            Test the connection
          </Button>
        }
      >
        {server.unreachableReason}{" "}
        {status !== null &&
          `Version and health are from ${momentWords(status.readAt)}; operations wait until it answers.`}
      </Note>
      {testing.error && <RefusalAlert title="The connection wasn't tested" error={testing.error} />}
    </>
  );
}
