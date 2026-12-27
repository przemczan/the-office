import type { ShelfToolSummary, Thread } from "@the-office/contracts";
import type { ComponentProps, ReactNode } from "react";
import { ToolMark } from "./tool-mark.tsx";
import { useToolOnShelf } from "./use-tool-on-shelf.ts";

/** What stands for a tool that has left the shelf, and until it is read. */
const GONE: Pick<ShelfToolSummary, "icon" | "colour"> = { icon: "wrench", colour: "grey" };

/** The mark a Shelf tool has now, for a record that keeps only which tool it was. */
export function ToolMarkById({
  toolId,
  size,
}: {
  readonly toolId: string;
  readonly size: NonNullable<ComponentProps<typeof ToolMark>["size"]>;
}): ReactNode {
  return <ToolMark tool={useToolOnShelf(toolId) ?? GONE} size={size} />;
}

/** Before the title of a Thread a tool started, in a list; a Consultation called from one has none. */
export function toolThatStarted({
  startedByTool,
  consultation,
}: Pick<Thread, "startedByTool" | "consultation">): string | undefined {
  return consultation === null ? startedByTool?.toolId : undefined;
}
