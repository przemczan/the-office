import { Link } from "@tanstack/react-router";
import type { ChangeOperation, InstalledApp, OperationCommand } from "@the-office/contracts";
import {
  Alert,
  Button,
  Checkbox,
  DescriptionList,
  Dialog,
  Icon,
  usePhone,
  type DialogStep,
} from "@the-office/ui";
import { useState, type ReactNode } from "react";
import {
  FullAccessBadge,
  InstalledAppMarkBadge,
} from "../../../shell/installed-apps/installed-app-parts.tsx";
import { RefusalAlert } from "../../../shell/refusal-alert.tsx";
import { useOpenProject } from "../project-page.tsx";
import { operationIcon, operationLabel } from "./installed-app-words.ts";
import { heldByItsCommand, NO_COMMAND_YET, useHeldChanges, useStartChange } from "./use-changes.ts";

const WITHOUT_A_BACKUP = "Update without a backup";

/** Asks once before Restart, Back up or Update runs. */
export function ChangeDialog({
  app,
  operation,
  onClose,
}: {
  readonly app: InstalledApp;
  readonly operation: ChangeOperation;
  readonly onClose: () => void;
}): ReactNode {
  return operation === "update" ? (
    <UpdateDialog app={app} onClose={onClose} />
  ) : (
    <SmallChangeDialog app={app} operation={operation} onClose={onClose} />
  );
}

function SmallChangeDialog({
  app,
  operation,
  onClose,
}: {
  readonly app: InstalledApp;
  readonly operation: Exclude<ChangeOperation, "update">;
  readonly onClose: () => void;
}): ReactNode {
  const project = useOpenProject();
  const starting = useStartChange(app, onClose);
  const held = useHeldChanges(app)(operation);
  const label = operationLabel(operation);
  return (
    <Dialog
      size="small"
      title={`${label} ${app.name}?`}
      onClose={onClose}
      actions={
        <Button
          iconLeft={<Icon name={operationIcon(operation)} size={14} />}
          loading={starting.isPending}
          disabled={held !== undefined}
          title={held}
          onClick={() => starting.mutate({ operation })}
        >
          {label}
        </Button>
      }
    >
      <div className="dialog-stack">
        <NotStarted operation={operation} error={starting.error} />
        <p className="dialog-text">
          {operation === "restart"
            ? `${project.name} is away until it has started again.`
            : "The backup stays on the Server, where its command puts it. The Office copies nothing."}
        </p>
        <WhatRuns app={app} operations={[operation]} />
      </div>
    </Dialog>
  );
}

function UpdateDialog({
  app,
  onClose,
}: {
  readonly app: InstalledApp;
  readonly onClose: () => void;
}): ReactNode {
  const isProduction = app.mark === "production";
  const held = useHeldChanges(app)("update");
  // What else holds Back up passes, and holds Update too: no reason to go without a backup.
  const heldBackup = heldByItsCommand(app, "back-up");
  const [wanted, setWanted] = useState(isProduction);
  const [skipping, setSkipping] = useState(false);
  const starting = useStartChange(app, onClose);
  const withoutBackup = useWithoutBackupStep(app, onClose, () => setSkipping(false));
  const backsUpFirst = wanted && heldBackup === undefined;
  return (
    <Dialog
      size="medium"
      title={`Update ${app.name}?`}
      unsavedChanges={false}
      step={skipping ? withoutBackup : undefined}
      onClose={onClose}
      actions={
        <Button
          iconLeft={<Icon name={operationIcon("update")} size={14} />}
          loading={starting.isPending}
          disabled={held !== undefined}
          title={held}
          onClick={() => {
            if (isProduction && !backsUpFirst) setSkipping(true);
            else starting.mutate({ operation: "update", backup: { backUpFirst: backsUpFirst } });
          }}
        >
          {backsUpFirst ? "Back up and update" : "Update"}
        </Button>
      }
    >
      <div className="dialog-stack">
        <NotStarted operation="update" error={starting.error} />
        <p className="dialog-text">
          It goes to whatever version its command goes to, usually the newest. Version now:{" "}
          <b>{app.status?.version ?? "not known"}</b>.
        </p>
        <WhatRuns app={app} operations={backsUpFirst ? ["back-up", "update"] : ["update"]} />
        {isProduction && heldBackup !== undefined && (
          <Alert tone="warning" title="Nothing backs it up first">
            {heldBackup === NO_COMMAND_YET ? (
              <>
                {app.name} has no Back up command.{" "}
                <Link
                  to="/projects/$projectId/installed-apps/$installedAppId/commands"
                  params={{ projectId: app.projectId, installedAppId: app.id }}
                  onClick={onClose}
                >
                  Set it
                </Link>
                , or update without a backup.
              </>
            ) : (
              `Back up can't run: ${heldBackup}`
            )}
          </Alert>
        )}
        <Checkbox
          checked={backsUpFirst}
          disabled={heldBackup !== undefined}
          onChange={setWanted}
          label="Back up first"
          description={
            isProduction
              ? "On Production, on unless you turn it off for this one update. When the backup doesn't succeed, the update doesn't start."
              : (heldBackup ?? "When the backup doesn't succeed, the update doesn't start.")
          }
        />
        <Alert tone="neutral" title="It can't be stopped from here">
          An update cut halfway leaves the app worse than one that ends. If the connection is lost
          it goes on, on the Server.
        </Alert>
      </div>
    </Dialog>
  );
}

/** "Update without a backup?", a step that takes the window it is asked in. */
export function useWithoutBackupStep(
  app: InstalledApp,
  onStarted: () => void,
  onCancel: () => void,
): DialogStep {
  const starting = useStartChange(app, onStarted);
  const held = useHeldChanges(app)("update");
  return {
    takesWindow: { title: `${WITHOUT_A_BACKUP}?` },
    onCancel,
    content: (
      <div className="dialog-stack">
        <NotStarted operation="update" error={starting.error} />
        <p className="dialog-text">
          {app.name} is Production. Should the update go wrong, there may be nothing to go back to.
          The record will say you skipped it.
        </p>
        <WhatRuns app={app} operations={["update"]} />
      </div>
    ),
    actions: (
      <Button
        variant="danger"
        loading={starting.isPending}
        disabled={held !== undefined}
        title={held}
        onClick={() => starting.mutate({ operation: "update", backup: { skipBackup: true } })}
      >
        {WITHOUT_A_BACKUP}
      </Button>
    ),
  };
}

/** Which app and Server, and the exact command of each operation that will run. */
function WhatRuns({
  app,
  operations,
}: {
  readonly app: InstalledApp;
  readonly operations: readonly ChangeOperation[];
}): ReactNode {
  const project = useOpenProject();
  const phone = usePhone();
  return (
    <DescriptionList
      layout={phone ? "stacked" : "inline"}
      labelWidth={110}
      items={[
        {
          label: "Installed app",
          value: (
            <span className="installed-app-what">
              {project.name}, {app.name} <InstalledAppMarkBadge mark={app.mark} />
              <FullAccessBadge app={app} />
            </span>
          ),
        },
        { label: "Server", value: app.server.name },
        ...operations.map((operation) => ({
          label: operations.length === 1 ? "Command" : operationLabel(operation),
          value: <CommandThatRuns command={app.commands[operation]} />,
        })),
      ]}
    />
  );
}

function CommandThatRuns({ command }: { readonly command: OperationCommand | null }): ReactNode {
  if (command === null) return NO_COMMAND_YET;
  return (
    <>
      <code className="installed-app-line">{command.line}</code>
      <span className="installed-app-runs-as">
        Runs as {command.runAs === "root" ? "root" : "the app's account"}
      </span>
    </>
  );
}

function NotStarted({
  operation,
  error,
}: {
  readonly operation: ChangeOperation;
  readonly error: Error | null;
}): ReactNode {
  return (
    error && <RefusalAlert title={`${operationLabel(operation)} didn't start`} error={error} />
  );
}
