import type { ShelfTool } from "@the-office/contracts";
import { Alert, Button, Card } from "@the-office/ui";
import type { ReactNode } from "react";
import { AccessRows } from "./access-rows.tsx";
import { stopWords, setOffWords } from "./background-words.ts";
import { StartAgain } from "./start-again.tsx";
import { stopOf, useOpenReview, waitingVersionOf } from "./version-review.ts";

/** The Access tab's Background: Off or Allowed, what sets it off, and why it doesn't run now. */
export function BackgroundAccess({ tool }: { readonly tool: ShelfTool }): ReactNode {
  const { versionInUse, background } = tool;
  const access = tool.access.find(({ key }) => key === "run-in-background");
  return (
    <Card title="Background">
      <div className="tool-card-parts">
        {versionInUse === null ? (
          <p>No version is in use yet, so nothing of it runs in the background.</p>
        ) : background === null || !access ? (
          <NoBackgroundPart tool={tool} version={versionInUse} />
        ) : (
          <>
            <WhyItDoesntRun tool={tool} />
            <AccessRows tool={tool} version={versionInUse} rows={[access]} />
          </>
        )}
      </div>
    </Card>
  );
}

function WhyItDoesntRun({ tool }: { readonly tool: ShelfTool }): ReactNode {
  const stopped = stopOf(tool);
  if (stopped) {
    const { when, why } = stopWords(stopped);
    return (
      <Alert tone="danger" title={when}>
        <div className="tool-stop">
          <span>{why}</span>
          <StartAgain tool={tool} />
        </div>
      </Alert>
    );
  }
  const waitsWhy = tool.background?.waitsWhy;
  if (!waitsWhy) return null;
  return (
    <Alert tone="warning" title="Its background runs wait">
      {waitsWhy}
    </Alert>
  );
}

function NoBackgroundPart({
  tool,
  version,
}: {
  readonly tool: ShelfTool;
  readonly version: number;
}): ReactNode {
  const openReview = useOpenReview();
  const waiting = waitingVersionOf(tool);
  const asking = waiting && waiting.backgroundEvents.length > 0 ? waiting : undefined;
  return (
    <>
      <p>
        Version {version} has no background part.
        {asking &&
          ` Version ${asking.number}, which waits for you, asks to run ${setOffWords(asking.backgroundEvents)}.`}
      </p>
      {asking && (
        <div>
          <Button variant="secondary" onClick={() => openReview(asking.number)}>
            Review version {asking.number}
          </Button>
        </div>
      )}
    </>
  );
}
