import { useMutation, useQueryClient } from "@tanstack/react-query";
import type { ShelfTool, ShelfToolPagePass, ShelfToolVersion } from "@the-office/contracts";
import { Button, EmptyState } from "@the-office/ui";
import { useEffect, useRef, useState, type ReactNode } from "react";
import {
  closeShelfToolPage,
  openShelfToolPage,
  SHELF_TOOLS,
  switchOnShelfTool,
} from "../../api/shelf-tools.ts";
import { RefusalAlert } from "../../shell/refusal-alert.tsx";
import { momentWords } from "../../shell/time.ts";
import { AskToCreateDialog } from "./ask-to-create-dialog.tsx";
import { lookNow } from "./look-now.ts";
import { useOpenTool } from "./open-tool-context.ts";
import { useCreateAsks } from "./use-create-asks.ts";
import { useToolChannel } from "./use-tool-channel.ts";
import { asksForWords, useOpenReview, waitingVersionOf } from "./version-review.ts";

/** The Tool tab: the tool's own page, or why it doesn't open. */
export function ToolTab(): ReactNode {
  const tool = useOpenTool();
  const [timesReloaded, setTimesReloaded] = useState(0);
  if (tool.switchedOff !== null) {
    return <SwitchedOff tool={tool} switchedOff={tool.switchedOff} />;
  }
  if (tool.versionInUse === null) {
    const waiting = waitingVersionOf(tool);
    return waiting ? <FirstVersionWaits tool={tool} version={waiting} /> : null;
  }
  return (
    <ToolPage
      key={timesReloaded}
      tool={tool}
      onReload={() => setTimesReloaded((times) => times + 1)}
    />
  );
}

/**
 * The tool's page in its frame, cut off from The Office by the browser (spec §2.19, "The page"). It
 * goes on with the version it was opened with until Reload.
 */
function ToolPage({
  tool,
  onReload,
}: {
  readonly tool: ShelfTool;
  readonly onReload: () => void;
}): ReactNode {
  const { pass, error } = usePagePass(tool.id);
  const [left, setLeft] = useState(false);
  const waiting = waitingVersionOf(tool);
  if (error) {
    return (
      <div className="tool-place">
        <RefusalAlert
          title={`${tool.name} doesn't open`}
          error={error}
          action={<Button onClick={onReload}>Reload</Button>}
        />
      </div>
    );
  }
  if (left) {
    return (
      <div className="tool-place">
        <EmptyState
          icon="unplug"
          title="The tool left its page"
          action={
            <Button variant="primary" onClick={onReload}>
              Reload
            </Button>
          }
        />
      </div>
    );
  }
  if (!pass) return <div className="tool-place" />;
  return (
    <>
      {waiting ? (
        <VersionWaits tool={tool} version={waiting} />
      ) : (
        tool.versionInUse !== pass.version && (
          <div className="tool-notice" role="status">
            <span>
              <b>Version {tool.versionInUse} is ready.</b> You have version {pass.version} open.
            </span>
            <Button size="sm" variant="secondary" onClick={onReload}>
              Reload
            </Button>
          </div>
        )
      )}
      <ToolFrame key={pass.pass} tool={tool} pass={pass} onLeft={() => setLeft(true)} />
    </>
  );
}

/** The notice that a version waits, while the one in use goes on. */
function VersionWaits({
  tool,
  version,
}: {
  readonly tool: ShelfTool;
  readonly version: ShelfToolVersion;
}): ReactNode {
  const openReview = useOpenReview();
  return (
    <div className="tool-notice" role="status">
      <span>
        <b>Version {version.number} waits for you.</b> {asksForWords(tool, version)} Version{" "}
        {tool.versionInUse} goes on meanwhile.
      </span>
      <Button size="sm" variant="secondary" onClick={() => openReview(version.number)}>
        Review
      </Button>
    </div>
  );
}

/** In the page's place while no version is in use yet. */
function FirstVersionWaits({
  tool,
  version,
}: {
  readonly tool: ShelfTool;
  readonly version: ShelfToolVersion;
}): ReactNode {
  const openReview = useOpenReview();
  return (
    <div className="tool-place">
      <EmptyState
        icon="hourglass"
        title={`Version ${version.number} waits for you`}
        description={`Made by ${version.madeBy}, ${momentWords(version.madeAt)}. ${asksForWords(tool, version)} It opens once you have reviewed it.`}
        action={
          <Button variant="primary" onClick={() => openReview(version.number)}>
            Review
          </Button>
        }
      />
    </div>
  );
}

/**
 * The frame itself, with the channel its tool speaks to The Office over while it is on its page, and
 * over it what the tool asks the user first.
 */
function ToolFrame({
  tool,
  pass,
  onLeft,
}: {
  readonly tool: ShelfTool;
  readonly pass: ShelfToolPagePass;
  readonly onLeft: () => void;
}): ReactNode {
  const frame = useRef<HTMLIFrameElement>(null);
  const loaded = useRef(false);
  const { first, askUser, answer } = useCreateAsks(tool.id);
  const closeChannel = useToolChannel(frame, tool.id, pass.version, askUser);
  return (
    <>
      <iframe
        ref={frame}
        className="tool-frame"
        title={tool.name}
        sandbox="allow-scripts allow-forms allow-downloads"
        referrerPolicy="no-referrer"
        src={pass.address}
        onLoad={() => {
          // A tool is one page, so a second load is the frame going elsewhere, which was refused.
          if (loaded.current) {
            closeChannel();
            onLeft();
          }
          loaded.current = true;
        }}
      />
      {first && (
        // Each its own window, so the next one holds off presses afresh.
        <AskToCreateDialog
          key={first.id}
          toolName={tool.name}
          content={first.content}
          answer={(create) => answer(first.id, create)}
        />
      )}
    </>
  );
}

/** A page pass of the tool's version in use, ended as the page or its browser tab goes. */
function usePagePass(toolId: string): {
  readonly pass: ShelfToolPagePass | undefined;
  readonly error: Error | null;
} {
  const [pass, setPass] = useState<ShelfToolPagePass>();
  const { mutate, error } = useMutation({
    mutationFn: ({ given }: { readonly given: (pass: ShelfToolPagePass) => void }) =>
      openShelfToolPage(toolId, lookNow()).then(given),
  });
  const { mutate: close } = useMutation({
    mutationFn: ({ pass: ended }: ShelfToolPagePass) => closeShelfToolPage(toolId, ended),
  });
  useEffect(() => {
    let shown = true;
    let opened: ShelfToolPagePass | undefined;
    mutate({
      given: (answered) => {
        // Answered after the page went: nothing will read by it.
        if (!shown) return close(answered);
        opened = answered;
        setPass(answered);
      },
    });
    const endWithTheTab = ({ persisted }: PageTransitionEvent): void => {
      // A page the browser keeps may be shown again, its tool still open.
      if (persisted || !opened) return;
      // Sent at once, as a mutation would start only after the page is gone. Nobody is left to
      // tell of a failure, and the pass ends by itself within a day.
      closeShelfToolPage(toolId, opened.pass).catch(() => undefined);
    };
    window.addEventListener("pagehide", endWithTheTab);
    return () => {
      window.removeEventListener("pagehide", endWithTheTab);
      shown = false;
      if (opened) close(opened);
    };
  }, [toolId, mutate, close]);
  return { pass, error };
}

function SwitchedOff({
  tool,
  switchedOff,
}: {
  readonly tool: ShelfTool;
  readonly switchedOff: NonNullable<ShelfTool["switchedOff"]>;
}): ReactNode {
  const queryClient = useQueryClient();
  const switchingOn = useMutation({
    mutationFn: () => switchOnShelfTool(tool.id),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: SHELF_TOOLS }),
  });
  return (
    <div className="tool-place">
      <EmptyState
        icon="power-off"
        title={`${tool.name} is switched off`}
        description={`Switched off by ${switchedOff.by}, ${momentWords(switchedOff.at)}. Its page doesn't open. Its data, versions and access stay as they are.`}
        action={
          <Button
            variant="primary"
            loading={switchingOn.isPending}
            onClick={() => switchingOn.mutate()}
          >
            Switch on
          </Button>
        }
      />
      {switchingOn.error && (
        <RefusalAlert title={`${tool.name} wasn't switched on`} error={switchingOn.error} />
      )}
    </div>
  );
}
