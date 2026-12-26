import type { ShelfTool } from "@the-office/contracts";
import { Alert } from "@the-office/ui";
import type { ReactNode } from "react";
import { stopWords } from "./background-words.ts";
import { StartAgain } from "./start-again.tsx";
import { stopOf } from "./version-review.ts";

/** Over what sets it off, events and its schedule alike: why it was stopped, or why its runs wait. */
export function WhyItDoesntRun({ tool }: { readonly tool: ShelfTool }): ReactNode {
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
