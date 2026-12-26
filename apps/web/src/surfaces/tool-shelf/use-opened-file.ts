import { useQueryClient } from "@tanstack/react-query";
import type { ShelfTool, ShelfToolCallOutcome } from "@the-office/contracts";
import { useCallback, useLayoutEffect, useRef, useState } from "react";
import { openFileOfTool, type OpenedFile } from "../../shell/shelf-tools/opened-file.ts";

/** The file of its own folder an open tool opened for the user, over its page. */
export function useOpenedFile({ id: toolId, sites }: ShelfTool): {
  readonly opened: OpenedFile | undefined;
  /** Stays the same function, and answers the tool only whether it opened. */
  readonly openFile: (path: string) => Promise<ShelfToolCallOutcome>;
  readonly closeFile: () => void;
} {
  const queryClient = useQueryClient();
  const [opened, setOpened] = useState<OpenedFile>();
  // As it is at the press: a tool may be held to its sites while it is open.
  const held = useRef(sites !== null);
  useLayoutEffect(() => {
    held.current = sites !== null;
  }, [sites]);
  const openFile = useCallback(
    async (path: string): Promise<ShelfToolCallOutcome> => {
      const answer = await openFileOfTool(queryClient, toolId, path, () => held.current);
      if ("refusal" in answer) return answer;
      if (answer.window) setOpened(answer.window);
      return { answer: null };
    },
    [queryClient, toolId],
  );
  const closeFile = useCallback(() => setOpened(undefined), []);
  return { opened, openFile, closeFile };
}
