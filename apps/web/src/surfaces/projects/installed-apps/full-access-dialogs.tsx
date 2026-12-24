import { useQuery } from "@tanstack/react-query";
import type { AgentPermission, InstalledApp, ServerInstalledApp } from "@the-office/contracts";
import { Alert, Button, Dialog, Input } from "@the-office/ui";
import { useState, type ReactNode } from "react";
import { installedAppQueries } from "../../../api/installed-apps.ts";
import {
  FullAccessBadge,
  InstalledAppMarkBadge,
} from "../../../shell/installed-apps/installed-app-parts.tsx";
import { appOfProjectWords } from "../../../shell/installed-apps/installed-app-words.ts";
import { useAppsOnServer } from "../../../shell/installed-apps/use-apps-on-server.ts";
import { RefusalAlert } from "../../../shell/refusal-alert.tsx";
import { CommandBox } from "./command-box.tsx";
import { levelName } from "./permission-words.ts";

/**
 * "Turn on Full access to <Server>?": what it means and which other apps it reaches, asked before
 * Any command leaves Off. The Server's name is typed while a Production app is there.
 */
export function TurnOnFullAccessDialog({
  app,
  anyCommand,
  turningOn,
  error,
  onTurnOn,
  onClose,
}: {
  readonly app: InstalledApp;
  /** What Any command is about to be saved as. */
  readonly anyCommand: AgentPermission;
  readonly turningOn: boolean;
  readonly error: Error | null;
  /** With the Server's name as typed, left out when it wasn't asked for. */
  readonly onTurnOn: (serverName?: string) => void;
  readonly onClose: () => void;
}): ReactNode {
  const { server } = app;
  const [typedName, setTypedName] = useState("");
  const apps = useAppsOnServer(server.id);
  const { error: notRead } = useQuery(installedAppQueries.everywhere());
  const others = apps?.filter(({ id }) => id !== app.id) ?? [];
  const hasProduction =
    app.mark === "production" || others.some(({ mark }) => mark === "production");
  const held =
    apps === undefined
      ? "The apps on this Server aren't read yet."
      : hasProduction && typedName.trim() !== server.name
        ? "Type the Server's name first."
        : undefined;
  return (
    <Dialog
      size="medium"
      title={`Turn on Full access to ${server.name}?`}
      unsavedChanges={false}
      onClose={onClose}
      actions={
        <Button
          variant="danger"
          loading={turningOn}
          disabled={held !== undefined}
          title={held}
          onClick={() => onTurnOn(hasProduction ? typedName.trim() : undefined)}
        >
          Turn on Full access
        </Button>
      }
    >
      <div className="dialog-stack">
        {error && <RefusalAlert title="Full access wasn't turned on" error={error} />}
        {notRead && <RefusalAlert title="The apps on this Server can't be read" error={notRead} />}
        {hasProduction && (
          <Alert tone="danger" title={`${server.name} runs a Production app`}>
            People rely on it, and one wrong command as root can take it down or delete its data.
            Full access is meant for Test apps.
          </Alert>
        )}
        <p className="dialog-text">
          Agents may then run <b>any command on the whole Server, as root</b>.{" "}
          {anyCommand === "allowed"
            ? "None waits for your approval, unless a person's Role card says so."
            : "Each waits for your approval."}
        </p>
        {others.length > 0 && <AlsoReached serverName={server.name} others={others} />}
        <p className="dialog-text">
          It works only once you also turn it on on the Server, with a second command. Turning it
          off here is at once.
        </p>
        {hasProduction && (
          <Input
            label="Type the Server's name"
            hint="Asked because a Production app is on this Server."
            placeholder={server.name}
            autoComplete="off"
            value={typedName}
            onChange={({ target }) => setTypedName(target.value)}
          />
        )}
      </div>
    </Dialog>
  );
}

function AlsoReached({
  serverName,
  others,
}: {
  readonly serverName: string;
  readonly others: readonly ServerInstalledApp[];
}): ReactNode {
  return (
    <>
      <p className="dialog-text">
        It also reaches the other apps on {serverName}, whatever their own permissions say:
      </p>
      <ul className="installed-app-also-reached" aria-label="Also reached">
        {others.map((other) => (
          <li key={other.id}>
            <b>{appOfProjectWords(other)}</b>
            <InstalledAppMarkBadge mark={other.mark} />
            <FullAccessBadge app={other} />
            <small>{levelName(other.permissions)}</small>
          </li>
        ))}
      </ul>
    </>
  );
}

/** Shown once Full access is off in The Office: what is left on the Server, and what removes it. */
export function FullAccessOffDialog({
  serverName,
  removalCommand,
  onClose,
}: {
  readonly serverName: string;
  readonly removalCommand: string;
  readonly onClose: () => void;
}): ReactNode {
  return (
    <Dialog size="medium" title="Full access is off" unsavedChanges={false} onClose={onClose}>
      <div className="dialog-stack">
        <p className="dialog-text">
          Its key is deleted, so The Office can&apos;t use it any more. One account is left on{" "}
          {serverName}; this takes it away:
        </p>
        <FullAccessRemoval serverName={serverName} command={removalCommand} primary />
      </div>
    </Dialog>
  );
}

/** The command that takes Full access's own account off the Server. */
export function FullAccessRemoval({
  serverName,
  command,
  primary = false,
}: {
  readonly serverName: string;
  readonly command: string;
  readonly primary?: boolean;
}): ReactNode {
  return (
    <CommandBox
      label="Full access removal command"
      command={command}
      copyLabel="Copy the command"
      copied={`Copied. Paste it on ${serverName}.`}
      primary={primary}
    />
  );
}
