import {
  useMutation,
  useQueries,
  useQuery,
  useQueryClient,
  type QueryClient,
} from "@tanstack/react-query";
import { useNavigate } from "@tanstack/react-router";
import type {
  NamedShelfTool,
  Notification,
  ShelfTool,
  ShelfToolNotificationOpens,
} from "@the-office/contracts";
import { createContext, useCallback, useContext, useState, type ReactNode } from "react";
import { markToolMessageOpened, notificationQueries } from "../../api/notifications.ts";
import { shelfToolQueries } from "../../api/shelf-tools.ts";
import { OpenLinkDialog } from "../shelf-tools/open-link-dialog.tsx";
import { openFileOfTool, type OpenedFile } from "../shelf-tools/opened-file.ts";
import { OpenedFileWindow } from "../shelf-tools/opened-file-window.tsx";
import { linkToOpen } from "../shelf-tools/tool-link-to-open.ts";
import { openInNewTab, ruleOfLink } from "../shelf-tools/tool-links.ts";
import { useToast } from "../toasts.tsx";
import { toolMessageTarget } from "./notification-words.ts";

/** One of a tool's own Notifications, as opening it needs it. */
export interface MessageToOpen {
  readonly id: string;
  readonly tool: NamedShelfTool;
  readonly opens: ShelfToolNotificationOpens;
}

type OpenToolMessage = (message: MessageToOpen) => void;

interface AskedLink {
  readonly messageId: string;
  readonly toolName: string;
  readonly address: URL;
  readonly areSitesKnown: boolean;
}

const ToolMessageOpenerContext = createContext<OpenToolMessage | undefined>(undefined);

/**
 * Opens what a tool's own Notification names, on any page (spec 2.7, "A tool's own Notifications"),
 * which handles it once it opened: a record or the tool at its page, a file of its folder in its
 * window, and a site in a new tab, asked about first when the tool didn't name it.
 */
export function ToolMessageOpenerProvider({
  children,
}: {
  readonly children: ReactNode;
}): ReactNode {
  const queryClient = useQueryClient();
  const navigate = useNavigate();
  const showToast = useToast();
  const { mutate: markOpened } = useMutation({ mutationFn: markToolMessageOpened });
  const [link, setLink] = useState<AskedLink>();
  const [file, setFile] = useState<OpenedFile>();
  useSitesOfToolsWithAddresses();

  const openFile = useCallback(
    async (messageId: string, tool: NamedShelfTool, path: string): Promise<void> => {
      // Read afresh: a tool whose sites aren't known opens its file as one held to its sites.
      const sites = await queryClient
        .fetchQuery({ ...shelfToolQueries.one(tool.id), staleTime: 0 })
        .then((read) => read.sites)
        .catch(() => undefined);
      const answer = await openFileOfTool(queryClient, tool.id, path, () => sites !== null);
      if ("refusal" in answer) {
        showToast(`The file of ${tool.name} doesn't open. ${answer.refusal.message}`);
        return;
      }
      if (answer.window) setFile(answer.window);
      markOpened(messageId);
    },
    [queryClient, showToast, markOpened],
  );

  const open = useCallback<OpenToolMessage>(
    ({ id, tool, opens }) => {
      if (opens.kind === "file") return void openFile(id, tool, opens.path);
      if (opens.kind === "address") {
        const address = linkToOpen(opens.address);
        const sites = sitesReadOf(queryClient, tool.id);
        const rule = address && (sites === undefined ? "ask" : ruleOfLink(sites, address));
        // Within the press, or the browser stops the new tab.
        if (address && rule === "open") {
          openInNewTab(address);
          return markOpened(id);
        }
        if (address && rule === "ask") {
          const areSitesKnown = sites !== undefined;
          return setLink({ messageId: id, toolName: tool.name, address, areSitesKnown });
        }
      }
      void navigate(toolMessageTarget({ tool, opens }));
      markOpened(id);
    },
    [queryClient, navigate, markOpened, openFile],
  );

  return (
    <ToolMessageOpenerContext value={open}>
      {children}
      {link && (
        <OpenLinkDialog
          toolName={link.toolName}
          address={link.address}
          areSitesKnown={link.areSitesKnown}
          onOpened={() => markOpened(link.messageId)}
          onClose={() => setLink(undefined)}
        />
      )}
      {/* After the question, as no window opens over another. */}
      {!link && file && <OpenedFileWindow opened={file} onClose={() => setFile(undefined)} />}
    </ToolMessageOpenerContext>
  );
}

export function useOpenToolMessage(): OpenToolMessage {
  const open = useContext(ToolMessageOpenerContext);
  if (open === undefined) {
    throw new Error("useOpenToolMessage needs the shell's ToolMessageOpenerProvider.");
  }
  return open;
}

/**
 * Keeps the sites of each tool whose open Notification opens an address read, since a press has no
 * time to read them: a new tab opens only within it.
 */
function useSitesOfToolsWithAddresses(): void {
  const { data: toolIds = [] } = useQuery({
    ...notificationQueries.open(),
    select: toolsOpeningAddresses,
  });
  useQueries({ queries: toolIds.map((toolId) => shelfToolQueries.one(toolId)) });
}

function toolsOpeningAddresses(open: readonly Notification[]): string[] {
  const toolIds = open.flatMap(({ pointsTo }) =>
    pointsTo.kind === "tool-message" && pointsTo.opens.kind === "address" ? [pointsTo.tool.id] : [],
  );
  return [...new Set(toolIds)];
}

/** The tool's sites as last read; undefined when they weren't, or may have changed since. */
function sitesReadOf(queryClient: QueryClient, toolId: string): ShelfTool["sites"] | undefined {
  const read = queryClient.getQueryState(shelfToolQueries.one(toolId).queryKey);
  return read?.data === undefined || read.isInvalidated ? undefined : read.data.sites;
}
