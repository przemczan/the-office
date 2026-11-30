import { Button, Icon } from "@the-office/ui";
import type { ReactNode } from "react";
import { chatButtonLook, chatButtonWords, type ChatButtonLook } from "./chat-words.ts";
import { useChatPeople } from "./use-chat-people.ts";
import { useChat } from "./use-chat.tsx";
import { PersonAvatar } from "../person-avatar.tsx";

/** Marks what opens the chat drawer: the Chat button, or the Chat tab on a phone. */
const CHAT_OPENER_ATTRIBUTE = "data-chat-opener";

/** Where focus goes back to as the drawer closes: whichever of the two is on screen. */
export function focusChatOpener(): void {
  const openers = document.querySelectorAll<HTMLElement>(`[${CHAT_OPENER_ATTRIBUTE}]`);
  [...openers].find((opener) => opener.checkVisibility?.() ?? true)?.focus();
}

/** The Chat button's look, accessible name and what pressing it does, shared with the Chat tab. */
export function useChatToggle(): {
  readonly look: ChatButtonLook;
  readonly words: string;
  readonly isOpen: boolean;
  readonly toggle: () => void;
  readonly openerProps: { readonly [CHAT_OPENER_ATTRIBUTE]: "" };
} {
  const chat = useChat();
  const look = chatButtonLook(useChatPeople());
  const openChat = (): void => {
    if (look.kind === "answered") chat.open(look.roleKey, look.threadId);
    else chat.open();
  };
  return {
    look,
    words: chatButtonWords(look),
    isOpen: chat.isOpen,
    toggle: chat.isOpen ? chat.close : openChat,
    openerProps: { [CHAT_OPENER_ATTRIBUTE]: "" },
  };
}

/**
 * Opens the chat drawer from any page, on the newest answer waiting, or else where the user left
 * off. It shows a face and a dot, never a number, so it can't read as the Needs you count.
 */
export function ChatButton(): ReactNode {
  const { look, words, isOpen, toggle, openerProps } = useChatToggle();
  return (
    <Button
      {...openerProps}
      className="chat-button"
      variant="secondary"
      aria-label={words}
      aria-expanded={isOpen}
      title={words}
      onClick={toggle}
    >
      <ChatMark look={look} />
      <span className="shell-top-words">Chat</span>
    </Button>
  );
}

export function ChatMark({ look }: { readonly look: ChatButtonLook }): ReactNode {
  switch (look.kind) {
    case "nothing-new":
      return <Icon name="message-circle" size={14} />;
    case "answering":
      return (
        <span className="chat-mark">
          <PersonAvatar roleKey={look.person.key} name={look.person.card.name} size="xs" />
          <span className="chat-dot answering" />
        </span>
      );
    case "answered":
      return (
        <span className="chat-mark">
          {look.people.map(({ key, card }) => (
            <PersonAvatar key={key} roleKey={key} name={card.name} size="xs" />
          ))}
          <span className="chat-dot answered" />
        </span>
      );
  }
}
