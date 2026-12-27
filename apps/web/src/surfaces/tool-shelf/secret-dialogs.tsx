import type { ShelfToolSecret } from "@the-office/contracts";
import { Alert, Button, Dialog, Input } from "@the-office/ui";
import { useId, useState, type ReactNode } from "react";
import { removeShelfToolSecret, setShelfToolSecret } from "../../api/shelf-tools.ts";
import { RefusalAlert } from "../../shell/refusal-alert.tsx";
import { useToolChange } from "./use-tool-change.ts";

/** The window a user types a secret in, the one place its value is in the web. */
export function TypeSecretDialog({
  toolId,
  version,
  secret: { name, site, sentInTheOpen, set },
  onClose,
}: {
  readonly toolId: string;
  /** The version whose site and reason the user read. */
  readonly version: number;
  readonly secret: ShelfToolSecret;
  readonly onClose: () => void;
}): ReactNode {
  const formId = useId();
  const [value, setValue] = useState("");
  const saving = useToolChange(
    toolId,
    (typed: string) => setShelfToolSecret(toolId, { version, name, value: typed }),
    { forgets: true },
  );
  return (
    <Dialog
      size="small"
      title={`${set === null ? "Set" : "Change"} ${name}`}
      unsavedChanges={value !== ""}
      onClose={onClose}
      actions={
        <Button
          type="submit"
          form={formId}
          variant="primary"
          loading={saving.isPending}
          disabled={value === ""}
        >
          Save
        </Button>
      }
    >
      <form
        id={formId}
        className="dialog-stack"
        onSubmit={(event) => {
          event.preventDefault();
          if (value !== "" && !saving.isPending) saving.mutate(value, { onSuccess: onClose });
        }}
      >
        {saving.error && <RefusalAlert title="The secret wasn't saved" error={saving.error} />}
        <Input
          label={name}
          type="password"
          autoComplete="off"
          hint={`Sent only to ${site}, by The Office. The tool and Agents never see it.`}
          value={value}
          onChange={(event) => setValue(event.target.value)}
        />
        {sentInTheOpen && (
          <Alert tone="warning" title="It is sent without encryption">
            This device is reached over http, so anybody on your home network could read the secret
            on its way.
          </Alert>
        )}
      </form>
    </Dialog>
  );
}

/** Asks first, as a secret removed can't be read back from anywhere here. */
export function RemoveSecretDialog({
  toolId,
  secret: { name, site },
  onClose,
}: {
  readonly toolId: string;
  readonly secret: ShelfToolSecret;
  readonly onClose: () => void;
}): ReactNode {
  const removing = useToolChange(toolId, (removed: string) =>
    removeShelfToolSecret(toolId, removed),
  );
  return (
    <Dialog
      size="small"
      title={`Remove ${name}?`}
      unsavedChanges={false}
      onClose={onClose}
      actions={
        <Button
          variant="danger"
          loading={removing.isPending}
          onClick={() => removing.mutate(name, { onSuccess: onClose })}
        >
          Remove
        </Button>
      }
    >
      <div className="dialog-stack">
        {removing.error && (
          <RefusalAlert title="The secret wasn't removed" error={removing.error} />
        )}
        <p className="dialog-text">
          The tool can't use it for {site} any more, until you type it again. The Office doesn't
          keep it.
        </p>
      </div>
    </Dialog>
  );
}
