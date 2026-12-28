import { Link } from "@tanstack/react-router";
import type { InstalledApp } from "@the-office/contracts";
import { Alert, Button, Card, Icon } from "@the-office/ui";
import type { ReactNode } from "react";
import { RefusalAlert } from "../../../shell/refusal-alert.tsx";
import { OPERATIONS, READ_AGAIN, SHOW_THE_SETUP_COMMAND } from "./installed-app-words.ts";
import { comesToWords, isSeenByAgents, levelName } from "./permission-words.ts";
import { useNewestReading } from "./use-readings.ts";

type TabTo =
  `/projects/$projectId/installed-apps/$installedAppId/${"commands" | "server-setup" | "permissions" | "notes"}`;

/** A new app's first steps, until its setup is checked and its first status is read. */
export function GetItRunning({ app }: { readonly app: InstalledApp }): ReactNode {
  const { operationsWithCommand: set, server, setup, notes, permissions } = app;
  const hasStatus = set.includes("status");
  const seen = isSeenByAgents(permissions);
  const isSetUp = setup.state === "set-up";
  const link = (to: TabTo, words: string): ReactNode => (
    <Link
      className="link-button"
      to={to}
      params={{ projectId: app.projectId, installedAppId: app.id }}
    >
      {words}
    </Link>
  );
  return (
    <>
      {hasStatus && isSetUp && <FirstStatus app={app} />}
      <Card
        padding="none"
        title={
          <span className="project-block-title">
            <Icon name="list-checks" size={15} strokeWidth={1.6} />
            Get it running
          </span>
        }
        footer="This list goes once the setup is checked and the first status is read."
      >
        <ol className="installed-app-steps">
          <Step
            number={1}
            done={hasStatus}
            title="Set its commands"
            text={
              set.length > 0 && !hasStatus
                ? `${set.length} of ${OPERATIONS.length}. Status has none yet, and it is what shows version and health.`
                : `${set.length} of ${OPERATIONS.length}. An operation with none is off for everyone.`
            }
            action={link(
              "/projects/$projectId/installed-apps/$installedAppId/commands",
              "Commands",
            )}
          />
          <Step
            number={2}
            done={isSetUp}
            title="Run the setup on the Server"
            text={`One command to paste on ${server.name}, as root or with sudo. Until then nothing can sign in.`}
            action={link(
              "/projects/$projectId/installed-apps/$installedAppId/server-setup",
              SHOW_THE_SETUP_COMMAND,
            )}
          />
          <Step
            number={3}
            done={seen}
            title="Choose what Agents may do"
            text={
              seen
                ? `Now ${levelName(permissions)}: ${comesToWords(permissions)}`
                : "Now Nothing: Agents don't see this app. You can use it yourself all the same."
            }
            action={link(
              "/projects/$projectId/installed-apps/$installedAppId/permissions",
              "Permissions",
            )}
          />
          <Step
            number={4}
            done={notes.text !== ""}
            title="Write Notes for Agents"
            text="Optional. Paths, useful commands, quirks."
            action={link("/projects/$projectId/installed-apps/$installedAppId/notes", "Notes")}
          />
        </ol>
      </Card>
    </>
  );
}

function Step({
  number,
  done = false,
  title,
  text,
  action,
}: {
  readonly number: number;
  readonly done?: boolean;
  readonly title: string;
  readonly text: string;
  readonly action?: ReactNode;
}): ReactNode {
  return (
    <li className={done ? "is-done" : undefined}>
      <span className="installed-app-step-mark" role="img" aria-label={done ? "Done" : "To do"}>
        {done ? <Icon name="check" size={13} /> : number}
      </span>
      <span className="installed-app-step-words">
        <b>{title}</b>
        <small>{text}</small>
      </span>
      {action}
    </li>
  );
}

/** Everything is there but the first status: why it didn't come, and asking again. */
function FirstStatus({ app }: { readonly app: InstalledApp }): ReactNode {
  const { error, notRead, readAgain, held, reading } = useNewestReading(app, "status");
  return (
    <>
      {error && <RefusalAlert title="The status wasn't read" error={error} />}
      <Alert
        tone={notRead === undefined ? "info" : "warning"}
        title={notRead === undefined ? "Its first status isn't read yet" : "The status wasn't read"}
        action={
          <Button
            size="sm"
            variant="secondary"
            loading={reading}
            disabled={held !== undefined}
            title={held}
            onClick={readAgain}
          >
            {notRead === undefined ? "Read the status" : READ_AGAIN}
          </Button>
        }
      >
        {notRead ?? "It shows the version and the health."}
      </Alert>
    </>
  );
}
