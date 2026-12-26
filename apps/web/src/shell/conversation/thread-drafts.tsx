import { createContext, useContext, useMemo, useRef, type ReactNode } from "react";
import type { PickedMention } from "../mentions/mention-words.ts";

/** A message not sent yet: its text as the composer shows it, and what its `@` names link to. */
export interface MessageDraft {
  readonly text: string;
  readonly picked: readonly PickedMention[];
  /** What the empty message box reads instead of its own words, such as what to describe. */
  readonly placeholder?: string;
}

/** A draft that mentions one record, for the user to type after. */
export function draftMentioning(mention: PickedMention): MessageDraft {
  return { text: `@${mention.label} `, picked: [mention] };
}

/**
 * The drafts waiting in Threads' composers, by Thread id: asking someone from a page, such as Devops
 * about a Project's commands, leaves one as it opens the Thread, a composer that comes and goes
 * leaves its own, and the composer takes it as its draft. They live only in this page: the user
 * edits and sends the message themselves.
 */
export interface ThreadDrafts {
  leave(threadId: string, draft: MessageDraft): void;
  waitingIn(threadId: string): MessageDraft | undefined;
  /** The message was sent. */
  clear(threadId: string): void;
  /**
   * Moves the draft written before a Thread opened, kept under `from`, into the Thread, unless one
   * already waits there.
   */
  handOver(from: string, threadId: string): void;
}

const ThreadDraftsContext = createContext<ThreadDrafts | undefined>(undefined);

export function ThreadDraftsProvider({ children }: { readonly children: ReactNode }): ReactNode {
  const drafts = useRef(new Map<string, MessageDraft>());
  const value = useMemo<ThreadDrafts>(
    () => ({
      leave: (threadId, draft) => void drafts.current.set(threadId, draft),
      waitingIn: (threadId) => drafts.current.get(threadId),
      clear: (threadId) => void drafts.current.delete(threadId),
      handOver: (from, threadId) => {
        const handed = drafts.current.get(from);
        drafts.current.delete(from);
        if (handed?.text && !drafts.current.get(threadId)?.text)
          drafts.current.set(threadId, handed);
      },
    }),
    [],
  );
  return <ThreadDraftsContext value={value}>{children}</ThreadDraftsContext>;
}

export function useThreadDrafts(): ThreadDrafts {
  const drafts = useContext(ThreadDraftsContext);
  if (drafts === undefined) throw new Error("useThreadDrafts needs the shell's provider.");
  return drafts;
}
