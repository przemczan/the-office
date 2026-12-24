import type { ChangeOperation, InstalledApp } from "@the-office/contracts";
import { Button, Icon } from "@the-office/ui";
import { useState, type ReactNode } from "react";
import { ChangeDialog } from "./change-dialogs.tsx";
import { operationIcon, operationLabel } from "./installed-app-words.ts";
import { useHeldChanges } from "./use-changes.ts";

const CHANGES: readonly ChangeOperation[] = ["back-up", "restart", "update"];

/**
 * Back up, Restart and Update in an open app's head. None is primary: The Office doesn't know
 * whether a newer version exists.
 */
export function ChangeButtons({ app }: { readonly app: InstalledApp }): ReactNode {
  const held = useHeldChanges(app);
  const [asking, setAsking] = useState<ChangeOperation>();
  return (
    <div
      className="installed-app-changes"
      role="group"
      aria-label={`Change what runs of ${app.name}`}
    >
      {CHANGES.map((operation) => {
        const reason = held(operation);
        return (
          <Button
            key={operation}
            variant="secondary"
            iconLeft={<Icon name={operationIcon(operation)} size={14} />}
            disabled={reason !== undefined}
            title={reason}
            onClick={() => setAsking(operation)}
          >
            {operationLabel(operation)}
          </Button>
        );
      })}
      {asking && <ChangeDialog app={app} operation={asking} onClose={() => setAsking(undefined)} />}
    </div>
  );
}
