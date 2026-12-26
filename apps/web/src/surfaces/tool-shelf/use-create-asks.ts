import type { ShelfToolCallOutcome, ShelfToolCreateRequest } from "@the-office/contracts";
import { useCallback, useLayoutEffect, useRef, useState } from "react";
import { answerShelfToolCreate } from "../../api/shelf-tools.ts";

export interface CreateAsks {
  /** The one the user is asked now; those after it wait. */
  readonly first: ShelfToolCreateRequest | undefined;
  /** Has the user answer it in its turn, and gives what the tool then hears. */
  readonly askUser: (request: ShelfToolCreateRequest) => Promise<ShelfToolCallOutcome>;
  /** Sends the user's answer. While it can't be sent, the tool goes on waiting. */
  readonly answer: (createId: string, create: boolean) => Promise<ShelfToolCallOutcome>;
}

/**
 * What the open tool asks the user before it is created (spec §2.19, "Creating Ideas and Tasks"),
 * one at a time and in order. Leaving the tool's page declines all that still wait.
 */
export function useCreateAsks(toolId: string): CreateAsks {
  const [waiting, setWaiting] = useState<readonly ShelfToolCreateRequest[]>([]);
  // The tool's calls whose answer the user hasn't sent, by the create's id.
  const unanswered = useRef(new Map<string, (outcome: ShelfToolCallOutcome) => void>());
  const left = useRef(false);

  useLayoutEffect(() => {
    left.current = false;
    const calls = unanswered.current;
    const leave = (): void => {
      left.current = true;
      for (const createId of calls.keys()) {
        // Nobody is left to tell of a failure; the record then says it wasn't answered.
        answerShelfToolCreate(toolId, createId, false).catch(() => undefined);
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
    (request: ShelfToolCreateRequest): Promise<ShelfToolCallOutcome> => {
      // Asked as the user left, so nobody sees it.
      if (left.current) return answerShelfToolCreate(toolId, request.id, false);
      return new Promise((settle) => {
        unanswered.current.set(request.id, settle);
        setWaiting((before) => [...before, request]);
      });
    },
    [toolId],
  );

  const answer = useCallback(
    async (createId: string, create: boolean): Promise<ShelfToolCallOutcome> => {
      const settle = unanswered.current.get(createId);
      // Taken out while it is sent, so leaving meanwhile doesn't decline what the user allowed.
      unanswered.current.delete(createId);
      try {
        const outcome = await answerShelfToolCreate(toolId, createId, create);
        settle?.(outcome);
        setWaiting((before) => before.filter(({ id }) => id !== createId));
        return outcome;
      } catch (error) {
        if (settle && !left.current) unanswered.current.set(createId, settle);
        throw error;
      }
    },
    [toolId],
  );

  return { first: waiting[0], askUser, answer };
}
