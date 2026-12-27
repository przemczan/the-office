import type { ShelfToolCallOutcome, ShelfToolRequest } from "@the-office/contracts";
import { useCallback, useLayoutEffect, useRef, useState } from "react";
import { answerShelfToolRequest } from "../../api/shelf-tools.ts";

export interface CreateAsks {
  /** The one the user is asked now; those after it wait. */
  readonly first: ShelfToolRequest | undefined;
  /** Has the user answer it in its turn, and gives what the tool then hears. */
  readonly askUser: (request: ShelfToolRequest) => Promise<ShelfToolCallOutcome>;
  /** Sends the user's answer. While it can't be sent, the tool goes on waiting. */
  readonly answer: (request: ShelfToolRequest, allow: boolean) => Promise<ShelfToolCallOutcome>;
}

/**
 * What the open tool asks the user first (spec §2.19, "Creating Ideas and Tasks", and §2.19.1,
 * "Asking a person", "Changing work" and "Starting work"), one at a time and in order. Leaving the
 * tool's page declines all that still wait.
 */
export function useCreateAsks(toolId: string): CreateAsks {
  const [waiting, setWaiting] = useState<readonly ShelfToolRequest[]>([]);
  // The tool's calls whose answer the user hasn't sent.
  const unanswered = useRef(new Map<ShelfToolRequest, (outcome: ShelfToolCallOutcome) => void>());
  const left = useRef(false);

  useLayoutEffect(() => {
    left.current = false;
    const calls = unanswered.current;
    const leave = (): void => {
      left.current = true;
      for (const request of calls.keys()) {
        // Nobody is left to tell of a failure; the record then says it wasn't answered.
        answerShelfToolRequest(toolId, request, false).catch(() => undefined);
      }
      calls.clear();
    };
    const leaveWithTheTab = ({ persisted }: PageTransitionEvent): void => {
      // A page the browser keeps may be shown again, still asking.
      if (!persisted) leave();
    };
    window.addEventListener("pagehide", leaveWithTheTab);
    return () => {
      window.removeEventListener("pagehide", leaveWithTheTab);
      leave();
    };
  }, [toolId]);

  const askUser = useCallback(
    (request: ShelfToolRequest): Promise<ShelfToolCallOutcome> => {
      // Asked as the user left, so nobody sees it.
      if (left.current) return answerShelfToolRequest(toolId, request, false);
      return new Promise((settle) => {
        unanswered.current.set(request, settle);
        setWaiting((before) => [...before, request]);
      });
    },
    [toolId],
  );

  const answer = useCallback(
    async (request: ShelfToolRequest, allow: boolean): Promise<ShelfToolCallOutcome> => {
      const settle = unanswered.current.get(request);
      // Taken out while it is sent, so leaving meanwhile doesn't decline what the user allowed.
      unanswered.current.delete(request);
      try {
        const outcome = await answerShelfToolRequest(toolId, request, allow);
        settle?.(outcome);
        setWaiting((before) => before.filter((each) => each !== request));
        return outcome;
      } catch (error) {
        if (settle && !left.current) unanswered.current.set(request, settle);
        throw error;
      }
    },
    [toolId],
  );

  return { first: waiting[0], askUser, answer };
}
