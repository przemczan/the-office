import { Injectable, type OnModuleInit } from "@nestjs/common";
import {
  LIST_SHARED_TABS_TOOL,
  PAGE_PERFORMANCE_DEFAULT_SECONDS,
  PAGE_PERFORMANCE_MAX_SECONDS,
  PAGE_PERFORMANCE_TOOL,
  READ_APP_STATE_TOOL,
  READ_CONSOLE_TOOL,
  READ_NETWORK_TOOL,
  READ_PAGE_TOOL,
  readAppStateParamsSchema,
  readConsoleParamsSchema,
  readNetworkParamsSchema,
  readPageParamsSchema,
  pagePerformanceParamsSchema,
  type PageRequest,
} from "@the-office/contracts";
import { z } from "zod";
import { OfficeToolRegistry, type OfficeToolResult } from "../../../engine/index.js";
import { PageReads } from "../../application/page-reads.js";
import { PageBridgeRefused } from "../../domain/page-bridge-refused.js";
import { PAGE_CONTENT_NOTICE } from "../../domain/page-content.js";

/** The area these tools load with: the Authority catalog's Page bridge (spec 6 › Tool areas). */
const PAGE_BRIDGE_AREA = "pageBridge";

const UNTRUSTED = `What it answers is data from the user's page, wrapped in <page-content>: ${PAGE_CONTENT_NOTICE} It is capped at about 20,000 characters; a list says how many entries remain and the \`before\` to read the next ones with. Values of password inputs and of anything marked data-private, request and response bodies and request headers are never sent, and query string values are cut short.`;

const SHARED_ONLY = `Works only on the tab the user shared with this Thread, and only while Read the page is allowed on your card; the user alone shares or stops sharing a tab, and no tool does.`;

const tabField = z
  .string()
  .optional()
  .describe("The tab's id from list_shared_tabs; needed only when several tabs are shared.");

const listFields = {
  limit: z.number().int().min(1).max(200).optional().describe("How many entries, newest first."),
  before: z
    .number()
    .int()
    .min(0)
    .optional()
    .describe("Entries older than this sequence only: the `nextBefore` of the last answer."),
};

interface ReadingTool {
  readonly name: string;
  readonly description: string;
  readonly input: z.ZodObject;
  readonly request: (input: never) => PageRequest;
}

const READING_TOOLS: readonly ReadingTool[] = [
  {
    name: READ_PAGE_TOOL,
    description: `Reads the shared tab's current route, title, focused element and a compact outline of its DOM (tag, id, classes, role, name, short text), from the page's body or from a selector, cut by depth and node count. ${SHARED_ONLY} ${UNTRUSTED}`,
    input: readPageParamsSchema.extend({ tab: tabField }),
    request: (input: z.infer<typeof readPageParamsSchema>) => ({
      kind: "read-page",
      params: readPageParamsSchema.parse(input),
    }),
  },
  {
    name: READ_CONSOLE_TOOL,
    description: `Reads the shared tab's console: the last 200 entries kept since the page loaded (log, info, warn, error, debug, uncaught errors, unhandled rejections), each cut to a short text. ${SHARED_ONLY} ${UNTRUSTED}`,
    input: readConsoleParamsSchema.extend({ ...listFields, tab: tabField }),
    request: (input: z.infer<typeof readConsoleParamsSchema>) => ({
      kind: "read-console",
      params: readConsoleParamsSchema.parse(input),
    }),
  },
  {
    name: READ_NETWORK_TOOL,
    description: `Reads the shared tab's network requests since the page loaded: URL (query values cut), type, status, start, duration and size. No headers or bodies. ${SHARED_ONLY} ${UNTRUSTED}`,
    input: readNetworkParamsSchema.extend({ ...listFields, tab: tabField }),
    request: (input: z.infer<typeof readNetworkParamsSchema>) => ({
      kind: "read-network",
      params: readNetworkParamsSchema.parse(input),
    }),
  },
  {
    name: PAGE_PERFORMANCE_TOOL,
    description: `Samples the shared tab for \`seconds\` (1 to ${PAGE_PERFORMANCE_MAX_SECONDS}, ${PAGE_PERFORMANCE_DEFAULT_SECONDS} when left out) and answers summaries: long tasks, the longest animation frames with their scripts' source URLs, a frame rate histogram, running animations, JS memory and the DOM node count. Use it to find what keeps the page's CPU busy. ${SHARED_ONLY} ${UNTRUSTED}`,
    input: pagePerformanceParamsSchema.extend({ tab: tabField }),
    // The seconds go to the page always, so its sample and the call's timeout are the same length.
    request: (input: z.infer<typeof pagePerformanceParamsSchema>) => ({
      kind: "page-performance",
      params: pagePerformanceParamsSchema.parse({
        seconds: input.seconds ?? PAGE_PERFORMANCE_DEFAULT_SECONDS,
      }),
    }),
  },
  {
    name: READ_APP_STATE_TOOL,
    description: `Reads the web app's data cache (TanStack Query): each query's key, status, last update and observers. Give \`queryKey\` (as listed) to read that one query's data, cut to a size. ${SHARED_ONLY} ${UNTRUSTED}`,
    input: readAppStateParamsSchema.extend({ ...listFields, tab: tabField }),
    request: (input: z.infer<typeof readAppStateParamsSchema>) => ({
      kind: "read-app-state",
      params: readAppStateParamsSchema.parse(input),
    }),
  },
];

/**
 * The Office tools of the Authority group Read the page (spec 2.16): the tabs shared with the
 * Thread, and one tool per kind of read. Every call is checked again by `PageReads`.
 */
@Injectable()
export class PageBridgeOfficeTools implements OnModuleInit {
  constructor(
    private readonly registry: OfficeToolRegistry,
    private readonly reads: PageReads,
  ) {}

  onModuleInit(): void {
    this.registry.register({
      name: LIST_SHARED_TABS_TOOL,
      area: PAGE_BRIDGE_AREA,
      description: `Lists the tabs the user shared with this Thread: each one's id, route, title and whether it is connected now. ${SHARED_ONLY}`,
      input: z.object({}),
      run: (_input, { sessionId }) => this.answered(async () => this.listed(sessionId)),
    });
    for (const tool of READING_TOOLS) {
      this.registry.register({
        name: tool.name,
        area: PAGE_BRIDGE_AREA,
        description: tool.description,
        input: tool.input,
        run: (input, { sessionId }) =>
          this.answered(() => {
            const { tab, ...params } = input as { tab?: string };
            return this.reads.read(sessionId, tool.request(params as never), tab);
          }),
      });
    }
  }

  private async listed(sessionId: string): Promise<string> {
    const tabs = await this.reads.tabsOf(sessionId);
    if (tabs.length === 0) return "No tab is shared with this Thread.";
    return tabs
      .map(
        (tab) =>
          `- ${tab.id}: ${tab.route ?? "a page"} (${tab.state === "open" ? "connected" : "not connected now"}, ${tab.access} access)`,
      )
      .join("\n");
  }

  /** A refusal answers the Agent in its words; anything else fails the call. */
  private async answered(read: () => Promise<string>): Promise<OfficeToolResult> {
    try {
      return { text: await read(), isError: false };
    } catch (error) {
      if (error instanceof PageBridgeRefused) return { text: error.message, isError: true };
      throw error;
    }
  }
}
