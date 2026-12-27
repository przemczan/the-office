import type { ShelfTool, ShelfToolSecret, ShelfToolVersionSecret } from "@the-office/contracts";
import { Badge, Button } from "@the-office/ui";
import { useState, type ReactNode } from "react";
import { dayOf } from "../../shell/time.ts";
import { RemoveSecretDialog, TypeSecretDialog } from "./secret-dialogs.tsx";
import { ToolSays } from "./setting-row.tsx";

interface OpenWindow {
  readonly kind: "type" | "remove";
  readonly secret: ShelfToolSecret;
  /** The version in use as it opened, which the service checks: a later one may send it elsewhere. */
  readonly version: number;
}

/** The Access tab's Secrets: what the user types for the tool, which it never sees. */
export function Secrets({
  tool,
  version,
}: {
  readonly tool: ShelfTool;
  readonly version: number;
}): ReactNode {
  const [open, setOpen] = useState<OpenWindow>();
  const close = (): void => setOpen(undefined);
  return (
    <>
      <ul className="tool-access-rows">
        {tool.secrets.map((secret) => (
          <SecretRow
            key={secret.name}
            secret={secret}
            onType={() => setOpen({ kind: "type", secret, version })}
            onRemove={() => setOpen({ kind: "remove", secret, version })}
          />
        ))}
      </ul>
      <p>
        {tool.secrets.some(({ set }) => set !== null)
          ? "From now on each version a person makes waits for you."
          : "Once one is set, each version a person makes waits for you."}
      </p>
      {open?.kind === "type" && (
        <TypeSecretDialog
          toolId={tool.id}
          version={open.version}
          secret={open.secret}
          onClose={close}
        />
      )}
      {open?.kind === "remove" && (
        <RemoveSecretDialog toolId={tool.id} secret={open.secret} onClose={close} />
      )}
    </>
  );
}

function SecretRow({
  secret: { name, site, reason, set },
  onType,
  onRemove,
}: {
  readonly secret: ShelfToolSecret;
  readonly onType: () => void;
  readonly onRemove: () => void;
}): ReactNode {
  return (
    <li className="tool-access">
      <div className="tool-access-words">
        <b>{name}</b>
        <p>for {site}</p>
        <ToolSays reason={reason} />
      </div>
      <div className="tool-secret-state" role="group" aria-label={name}>
        {set === null ? (
          <>
            <Badge tone="warning">Not set</Badge>
            <Button size="sm" variant="secondary" onClick={onType}>
              Set
            </Button>
          </>
        ) : (
          <>
            <span>
              Set by {set.by} on {dayOf(set.at)}
            </span>
            <Button size="sm" variant="secondary" onClick={onType}>
              Change
            </Button>
            <Button size="sm" variant="secondary" onClick={onRemove}>
              Remove
            </Button>
          </>
        )}
      </div>
    </li>
  );
}

/** What a review says of the secrets a version names, which are typed on the Access tab alone. */
export function SecretsOfVersion({
  secrets,
}: {
  readonly secrets: readonly ShelfToolVersionSecret[];
}): ReactNode {
  if (secrets.length === 0) return null;
  return (
    <section>
      <h3 className="tool-review-heading">Its secrets</h3>
      <ul className="tool-sites">
        {secrets.map(({ name, site, reason, set }) => (
          <li key={name}>
            <b>{name}</b> for <code>{site}</code>
            <small>{reason}</small>
            <small>{set ? "Set already." : "Not set: you type it on its Access tab."}</small>
          </li>
        ))}
      </ul>
    </section>
  );
}

/** "1 set, 2 not set", without what counts none. */
export function secretCountWords(secrets: readonly ShelfToolSecret[]): string {
  const notSet = secrets.filter(({ set }) => set === null).length;
  return [
    { count: secrets.length - notSet, words: "set" },
    { count: notSet, words: "not set" },
  ]
    .filter(({ count }) => count > 0)
    .map(({ count, words }) => `${count} ${words}`)
    .join(", ");
}
