import { AsyncLocalStorage } from "node:async_hooks";

/** The Shelf tool behind a change: a person works on its question, or it makes the change itself. */
export interface ToolBehind {
  readonly toolId: string;
  /** The question it put, by its id in the tool's record; null for a change the tool makes itself. */
  readonly questionId: string | null;
  /** For a change it makes itself: the tools behind the events that set it off. */
  readonly causes?: readonly string[];
  /** Its name and version as it asked. */
  readonly name: string;
  readonly version: number;
}

const behindTheWork = new AsyncLocalStorage<ToolBehind | undefined>();

/**
 * Runs `work` as what a Shelf tool or its question set off, or as nobody's with undefined. The handlers of
 * each event it publishes run within it, so the Tool shelf can tell what a tool caused (spec §2.19,
 * "Loops") while the module that publishes knows nothing of tools.
 */
export function runWithToolBehind<Result>(
  tool: ToolBehind | undefined,
  work: () => Result,
): Result {
  return behindTheWork.run(tool, work);
}

/** The tool behind what runs now; undefined for none. */
export function toolBehind(): ToolBehind | undefined {
  return behindTheWork.getStore();
}

/** The tool behind what runs now, as a record a person writes keeps it; undefined for none. */
export function toolWrittenAfter(): Pick<ToolBehind, "toolId" | "name" | "version"> | undefined {
  const tool = toolBehind();
  return tool && { toolId: tool.toolId, name: tool.name, version: tool.version };
}
