import { useBackCloses } from "@the-office/ui";
import { useNavigate, useSearch } from "@tanstack/react-router";
import {
  createContext,
  useContext,
  useEffect,
  useMemo,
  useState,
  useSyncExternalStore,
  type ReactNode,
} from "react";
import {
  closePagePanels,
  SHELL_PANELS_CLOSED,
  useClosingShellPanels,
  usePhoneChatPanel,
} from "../side-panels.ts";
import { createChatStore, tabStorage, type ChatPlace, type ChatStore } from "./chat-store.ts";

/** The chat drawer, and opening, closing and moving inside it. */
export interface ChatControls extends ChatPlace {
  open: ChatStore["open"];
  showThread: ChatStore["showThread"];
  showThreadList: ChatStore["showThreadList"];
  closeTab: ChatStore["closeTab"];
  /** A user's close (×, Esc, the Chat tab): on a phone it goes back over the drawer's history entry. */
  close: ChatStore["close"];
  /** A close a navigation makes, as a link inside the drawer: it never goes back over the page it shows. */
  closeToShowPage: ChatStore["close"];
}

/** The store as the shell offers it: closing has a user's way (Back) and a navigation's. */
type ShellChatStore = ChatStore & Pick<ChatControls, "closeToShowPage">;

const ChatContext = createContext<ShellChatStore | undefined>(undefined);

/**
 * Holds the chat in the shell, out of the address, so no link closes it and Back and Forward leave
 * it be. An address with `?chat=…&thread=…`, such as a Notification's or an old link, is a way in.
 * Every way in closes the side panels over the page first (side-panels.ts), so the chat is never
 * shown under one; on a phone a panel that opens closes the chat in turn.
 */
export function ChatProvider({ children }: { readonly children: ReactNode }): ReactNode {
  const [store] = useState(() => createChatStore(tabStorage()));
  const closeShellPanels = useClosingShellPanels();
  const isOpen = useSyncExternalStore(store.subscribe, () => store.place().isOpen);
  const closeByUser = useBackCloses(isOpen, store.close);
  const opening = useMemo<ShellChatStore>(
    () => ({
      ...store,
      open: (...args) => {
        closePagePanels();
        closeShellPanels();
        store.open(...args);
      },
      close: closeByUser,
      closeToShowPage: store.close,
    }),
    [store, closeShellPanels, closeByUser],
  );
  // A panel closes the drawer on a phone as a navigation does, never back over the page it covers.
  usePhoneChatPanel(isOpen, store.close);
  useOpeningFromTheAddress(store);
  return <ChatContext value={opening}>{children}</ChatContext>;
}

export function useChat(): ChatControls {
  const store = useChatStore();
  const place = useSyncExternalStore(store.subscribe, store.place);
  const { open, showThread, showThreadList, closeTab, close, closeToShowPage } = store;
  return { ...place, open, showThread, showThreadList, closeTab, close, closeToShowPage };
}

/**
 * The Proposal card the chat drawer was opened at. A card shown outside the shell's chat, as on
 * its own in a test, has none.
 */
export function useChatLandingProposal(): string | undefined {
  const store = useContext(ChatContext);
  return useSyncExternalStore(store?.subscribe ?? neverChanges, () => store?.place().proposalId);
}

/** The Decision card the chat drawer was opened at; none outside the shell's chat. */
export function useChatLandingDecision(): string | undefined {
  const store = useContext(ChatContext);
  return useSyncExternalStore(store?.subscribe ?? neverChanges, () => store?.place().decisionId);
}

const neverChanges = (): (() => void) => () => undefined;

function useChatStore(): ShellChatStore {
  const store = useContext(ChatContext);
  if (store === undefined) throw new Error("The chat needs the shell's provider.");
  return store;
}

function useOpeningFromTheAddress(store: ChatStore): void {
  const { chat, thread } = useSearch({ strict: false });
  const navigate = useNavigate();
  useEffect(() => {
    if (chat === undefined && thread === undefined) return;
    if (chat !== undefined) {
      closePagePanels();
      store.open(chat, thread);
    }
    // The way in leaves the address, and with it any panel the chat would open under, in one move.
    void navigate({
      to: ".",
      search: (current) => ({
        ...current,
        chat: undefined,
        thread: undefined,
        ...(chat !== undefined && SHELL_PANELS_CLOSED),
      }),
      hash: true,
      replace: true,
      resetScroll: false,
    });
  }, [chat, thread, store, navigate]);
}
