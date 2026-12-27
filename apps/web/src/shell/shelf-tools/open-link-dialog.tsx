import { Button, Dialog } from "@the-office/ui";
import type { ReactNode } from "react";
import { openInNewTab, partsOfLink } from "./tool-links.ts";
import { useFocusFromTheTool } from "./use-focus-from-the-tool.ts";
import "./tool-windows.css";
import { useHoldPresses } from "./use-hold-presses.ts";

/**
 * A tool held to its named sites opens another (spec screens/tool-shelf.md, "A site the tool didn't
 * name"): the whole address, as it can carry what the tool read. Closing it is "Don't open it".
 */
export function OpenLinkDialog({
  toolName,
  address,
  areSitesKnown = true,
  onOpened,
  onClose,
}: {
  readonly toolName: string;
  readonly address: URL;
  /** False while the tool's sites couldn't be read, so whether it named this one isn't known. */
  readonly areSitesKnown?: boolean;
  /** Told once the user had it opened, before the window closes. */
  readonly onOpened?: () => void;
  readonly onClose: () => void;
}): ReactNode {
  const takesPresses = useHoldPresses();
  const body = useFocusFromTheTool();
  const { before, host, after } = partsOfLink(address);
  return (
    <Dialog
      size="small"
      title={areSitesKnown ? `${toolName} opens a site it didn't name` : `${toolName} opens a site`}
      unsavedChanges={false}
      stacksBarOnPhone
      onClose={onClose}
      actions={
        <>
          <Button
            variant="primary"
            disabled={!takesPresses}
            onClick={() => {
              // Within the press, or the browser stops the new tab.
              openInNewTab(address);
              onOpened?.();
              onClose();
            }}
          >
            Open it
          </Button>
          <Button variant="secondary" disabled={!takesPresses} onClick={onClose}>
            Don&apos;t open it
          </Button>
        </>
      }
    >
      <div ref={body} tabIndex={-1} className="dialog-stack tool-ask">
        <div className="tool-link-address" role="group" aria-label="The address">
          {before}
          <b>{host}</b>
          {after}
        </div>
        <p className="tool-hint">What is in the address reaches that site.</p>
      </div>
    </Dialog>
  );
}
