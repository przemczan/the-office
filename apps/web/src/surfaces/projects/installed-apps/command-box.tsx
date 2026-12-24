import { Button, Icon } from "@the-office/ui";
import type { ReactNode } from "react";
import { useCopyText } from "../../../shell/copy-text.ts";

/** A command the user runs on the Server, whole, over its Copy and the actions after it. */
export function CommandBox({
  label,
  command,
  copyLabel,
  copied,
  primary = false,
  children,
}: {
  readonly label: string;
  readonly command: string;
  readonly copyLabel: string;
  /** The toast once it is copied. */
  readonly copied: string;
  readonly primary?: boolean;
  readonly children?: ReactNode;
}): ReactNode {
  const copyText = useCopyText();
  return (
    <div className="installed-app-command-box">
      <pre className="installed-app-output" tabIndex={0} role="group" aria-label={label}>
        {command}
      </pre>
      <div className="installed-app-buttons">
        <Button
          variant={primary ? "primary" : "secondary"}
          iconLeft={<Icon name="copy" size={14} />}
          onClick={() =>
            copyText(command, {
              copied,
              notCopied: "The command couldn't be copied. Select it and copy it instead.",
            })
          }
        >
          {copyLabel}
        </Button>
        {children}
      </div>
    </div>
  );
}
