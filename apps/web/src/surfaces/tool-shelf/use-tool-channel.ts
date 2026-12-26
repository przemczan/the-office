import {
  shelfToolDataWebEventSchema,
  shelfToolEventWebEventSchema,
  type ShelfToolCallOutcome,
  type ShelfToolCreateRequest,
  type ShelfToolOpenedRecord,
} from "@the-office/contracts";
import { useCallback, useEffect, useLayoutEffect, useRef, useState, type RefObject } from "react";
import { useEventStreamSubscriptions, useOfficeEvent } from "../../api/event-stream-provider.tsx";
import { callForShelfTool, SHELF_TOOL_DATA_CHANGED } from "../../api/shelf-tools.ts";
import { openToolChannel, type ToolChannel } from "./tool-channel.ts";

const SHELF_TOOL_EVENT = "shelf-tool.event";

/**
 * Speaks with the tool in `frame` while it is mounted: makes its calls as this tool and version,
 * those the user answers first through `askUser`, has its links opened by `openLink`, its files by
 * `openFile` and records by `openRecord`, tells it when its data changed elsewhere, and hands it the
 * events it declared. All four stay the same functions, as the tool is handed its channel once.
 * Gives the way to end that sooner, as the tool leaves its page.
 */
export function useToolChannel(
  frame: RefObject<HTMLIFrameElement | null>,
  toolId: string,
  version: number,
  askUser: (request: ShelfToolCreateRequest) => Promise<ShelfToolCallOutcome>,
  openLink: (address: URL) => void,
  openFile: (path: string) => Promise<ShelfToolCallOutcome>,
  openRecord: (record: ShelfToolOpenedRecord) => void,
): () => void {
  const [page] = useState(newPageId);
  const channel = useRef<ToolChannel>(undefined);
  // A layout effect, so it listens in the task that put the frame in the document, before any
  // script of the tool's can run.
  useLayoutEffect(() => {
    const opened = frame.current?.contentWindow;
    if (!opened) return;
    channel.current = openToolChannel({
      frame: opened,
      makeCall: async (call) => {
        const response = await callForShelfTool(toolId, { version, page, call });
        return "asked" in response ? askUser(response.asked) : response;
      },
      openLink,
      openFile,
      openRecord,
    });
    return () => channel.current?.close();
  }, [frame, toolId, version, page, askUser, openLink, openFile, openRecord]);

  useOfficeEvent(SHELF_TOOL_DATA_CHANGED, (event) => {
    const { data: changed } = shelfToolDataWebEventSchema.safeParse(event);
    if (changed === undefined || changed.toolId !== toolId || changed.page === page) return;
    channel.current?.tellChanged(changed.names);
  });

  useOfficeEvent(SHELF_TOOL_EVENT, (event) => {
    const { data: told } = shelfToolEventWebEventSchema.safeParse(event);
    if (told?.toolId === toolId) channel.current?.tellEvent(told.event);
  });

  // The events sent while the connection was down are lost, so anything may have changed.
  const subscriptions = useEventStreamSubscriptions();
  const told = useRef(subscriptions);
  useEffect(() => {
    if (told.current === subscriptions) return;
    told.current = subscriptions;
    channel.current?.tellChanged(null);
  }, [subscriptions]);

  return useCallback(() => channel.current?.close(), []);
}

/** A random UUID, made by hand as browsers have `randomUUID` over HTTPS alone. */
function newPageId(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(16));
  const hex = Array.from(bytes, (byte) => byte.toString(16).padStart(2, "0")).join("");
  const variant = "89ab"[(bytes[8] ?? 0) % 4];
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-4${hex.slice(13, 16)}-${variant}${hex.slice(17, 20)}-${hex.slice(20)}`;
}
