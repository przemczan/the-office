import { SERVER_NAME_LIMIT } from "@the-office/contracts";
import { Input } from "@the-office/ui";
import type { ReactNode } from "react";
import type { ServerDraft } from "./server-draft.ts";

/** A Server's Name, Address and Port, in its Connection card and in the new form. */
export function ServerFields({
  draft,
  change,
  disabled,
}: {
  readonly draft: ServerDraft;
  readonly change: (draft: ServerDraft) => void;
  readonly disabled: boolean;
}): ReactNode {
  return (
    <div className="server-fields">
      <Input
        label="Name"
        hint="How The Office and Agents call it."
        placeholder="home-server"
        maxLength={SERVER_NAME_LIMIT}
        value={draft.name}
        disabled={disabled}
        onChange={(event) => change({ ...draft, name: event.target.value })}
      />
      <Input
        label="Address"
        hint="A host name or an IP address. Agents never see it."
        placeholder="home-server.lan"
        autoCapitalize="none"
        autoCorrect="off"
        spellCheck={false}
        value={draft.address}
        disabled={disabled}
        onChange={(event) => change({ ...draft, address: event.target.value })}
      />
      <div className="server-port">
        <Input
          label="Port"
          inputMode="numeric"
          value={draft.port}
          disabled={disabled}
          onChange={(event) => change({ ...draft, port: event.target.value })}
        />
      </div>
    </div>
  );
}
