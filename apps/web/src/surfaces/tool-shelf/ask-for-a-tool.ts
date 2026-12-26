import type { Role, ShelfTool } from "@the-office/contracts";
import { recordPath } from "@the-office/contracts";
import { useAskInChat, type AskInChat } from "../../shell/chat/ask-in-chat.tsx";
import { draftMentioning, type MessageDraft } from "../../shell/conversation/thread-drafts.tsx";
import { useDutyHolder } from "../../shell/use-duty-holder.ts";

/** New tool's draft: nothing written yet, with what to write in the empty message box. */
export const NEW_TOOL_DRAFT: MessageDraft = {
  text: "",
  picked: [],
  placeholder: "Describe the tool, such as: a page that shows when the bins are collected",
};

export interface AskForATool extends AskInChat {
  /** Whoever holds the duty, when they have no chat to be asked in. */
  readonly holderWithoutChat: Role | undefined;
  /** Nobody holds the duty; false until the duties are read. */
  readonly nobodyHoldsIt: boolean;
}

/** Asks whoever holds the duty Builds tools, in a new Thread of their chat (spec §2.19). */
export function useAskForATool(): AskForATool {
  const { holder, fallback } = useDutyHolder("builds-tools");
  return {
    ...useAskInChat(holder?.key),
    holderWithoutChat: holder?.card.capabilities.chat === false ? holder : undefined,
    nobodyHoldsIt: fallback !== undefined,
  };
}

/** Ask for a change's draft: the tool mentioned, for the user to say what after it. */
export function draftAbout({ id, name }: Pick<ShelfTool, "id" | "name">): MessageDraft {
  return draftMentioning({
    label: name,
    path: recordPath({ kind: "shelf-tool", toolId: id }),
  });
}
