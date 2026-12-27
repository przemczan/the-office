import { Injectable, type OnModuleInit } from "@nestjs/common";
import {
  ADD_EXAMPLE_SHELF_TOOL_ACTION,
  REMOVE_SHELF_TOOL_ACTION,
  RENAME_SHELF_TOOL_ACTION,
  RESTORE_SHELF_TOOL_ACTION,
  SHELF_TOOL_OFFICE_ACTIONS,
  SWITCH_OFF_SHELF_TOOL_ACTION,
  TAKE_BACK_SHELF_TOOL_ACCESS_ACTION,
  USE_SHELF_TOOL_VERSION_ACTION,
  type OfficeAction,
} from "@the-office/contracts";
import type { z } from "zod";
import type { SignedInUser } from "../../../../platform/http/signed-in-requests.js";
import { officeActionTool, OfficeToolRegistry } from "../../../engine/index.js";
import { madeInSession } from "../../application/session-made-in.js";
import { ShelfTools, type MadeIn } from "../../application/shelf-tools.js";
import { ToolExamples } from "../../application/tool-examples.js";
import type { ShelfTool } from "../../domain/shelf-tool.js";
import type { MakerRights } from "../../domain/version-review.js";
import { OfficeInstalledApps } from "../../ports/office-installed-apps.js";
import { SessionMakers } from "../../ports/session-makers.js";
import { ToolThreads } from "../../ports/tool-threads.js";
import { OpenTools } from "../http/open-tools.js";
import { answered, postVersion } from "../office-tools/tool-answers.js";
import { versionStateWords } from "../office-tools/words-for-agents.js";

/** A user may do everything a tool can. */
const USERS_RIGHTS: MakerRights = {
  web: true,
  anyCommand: true,
  captureIdeas: true,
  createTasks: true,
  changeWork: true,
  moveWork: true,
  readFiles: true,
  writeFiles: true,
  lookAtApps: true,
  closedApps: { status: [], logs: [] },
};

/**
 * One of the shelf's Office actions, carried out for the user's request and an Agent's call alike,
 * in the name `by` reads. The route answers the open tool, or nothing when `handle` gives none.
 */
interface ShelfToolActionHandler<Action extends OfficeAction> {
  readonly action: Action;
  /** Whether it makes a version, shown as a card in the Thread of the Agent that called it. */
  readonly makesVersion?: true;
  handle(
    input: z.output<Action["input"]>,
    by: () => Promise<MadeIn>,
  ): Promise<ShelfTool | undefined>;
  words(tool: ShelfTool | undefined): string;
}

type AnyShelfToolActionHandler = ShelfToolActionHandler<OfficeAction>;

function handler<Action extends OfficeAction>(
  each: ShelfToolActionHandler<Action>,
): AnyShelfToolActionHandler {
  return each as unknown as AnyShelfToolActionHandler;
}

/**
 * The Tool shelf's Office actions (the Office action convention): the one handler of each action in
 * SHELF_TOOL_OFFICE_ACTIONS, which its route and its Office tool both call. Throws at start for a
 * declared action with no handler.
 */
@Injectable()
export class ShelfToolOfficeActions implements OnModuleInit {
  private readonly handlers: ReadonlyMap<string, AnyShelfToolActionHandler>;

  constructor(
    private readonly registry: OfficeToolRegistry,
    private readonly tools: ShelfTools,
    private readonly makers: SessionMakers,
    private readonly installedApps: OfficeInstalledApps,
    private readonly openTools: OpenTools,
    private readonly examples: ToolExamples,
    private readonly threads: ToolThreads,
  ) {
    this.handlers = new Map(this.actionHandlers().map((each) => [each.action.name, each]));
    const unhandled = SHELF_TOOL_OFFICE_ACTIONS.filter(({ name }) => !this.handlers.has(name));
    if (unhandled.length > 0) {
      throw new Error(`No handler carries out ${unhandled.map(({ name }) => name).join(", ")}.`);
    }
  }

  onModuleInit(): void {
    for (const { action, handle, words, makesVersion } of this.handlers.values()) {
      this.registry.register(
        officeActionTool(action, (input: never, { sessionId, allowedBy }) =>
          answered(async () => {
            const tool = await handle(input, () =>
              madeInSession(this.makers, this.installedApps, sessionId, allowedBy),
            );
            if (makesVersion && tool) await postVersion(this.threads, sessionId, tool);
            return words(tool);
          }),
        ),
      );
    }
  }

  /** The route's answer to the action, carried out for the signed-in user. */
  async answer(
    action: OfficeAction,
    input: unknown,
    { userId, name }: SignedInUser,
  ): Promise<unknown> {
    const each = this.handlers.get(action.name);
    if (!each) throw new Error(`Shelf tools carries out no Office action ${action.name}.`);
    const by: MadeIn = {
      author: { kind: "user", user: { userId, name } },
      threadId: null,
      rights: USERS_RIGHTS,
    };
    const tool = await each.handle(input as never, () => Promise.resolve(by));
    return tool && this.openTools.response(tool.id);
  }

  private actionHandlers(): AnyShelfToolActionHandler[] {
    return [
      handler({
        action: ADD_EXAMPLE_SHELF_TOOL_ACTION,
        makesVersion: true,
        handle: async ({ example }, by) => this.examples.add(example, await by()),
        words: (tool) =>
          tool ? `${tool.name} is on the shelf, id ${tool.id}. ${versionStateWords(tool)}` : "",
      }),
      handler({
        action: RENAME_SHELF_TOOL_ACTION,
        handle: ({ toolId, ...details }) => this.tools.rename(toolId, details),
        words: (tool) => `The tool is now ${tool?.name}: ${tool?.whatItDoes}`,
      }),
      handler({
        action: USE_SHELF_TOOL_VERSION_ACTION,
        handle: async ({ toolId, version }, by) =>
          this.tools.useVersion(toolId, version, (await by()).author),
        words: (tool) => (tool ? versionStateWords(tool) : ""),
      }),
      handler({
        action: SWITCH_OFF_SHELF_TOOL_ACTION,
        handle: async ({ toolId }, by) => this.tools.switchOff(toolId, (await by()).author),
        words: (tool) => `${tool?.name} is switched off. Only the user switches it on again.`,
      }),
      handler({
        action: TAKE_BACK_SHELF_TOOL_ACCESS_ACTION,
        handle: ({ toolId, key }) => this.tools.takeBackAccess(toolId, key),
        words: (tool) =>
          `${tool?.name} no longer has this access. The user allows it again, or a person they let give tools access.`,
      }),
      handler({
        action: REMOVE_SHELF_TOOL_ACTION,
        handle: async ({ toolId }, by) => {
          await this.tools.remove(toolId, (await by()).author);
          return undefined;
        },
        words: () => "The tool is off the shelf. It is kept under Removed tools for 30 days.",
      }),
      handler({
        action: RESTORE_SHELF_TOOL_ACTION,
        handle: ({ toolId }) => this.tools.restore(toolId),
        words: (tool) => `${tool?.name} is back on the shelf.`,
      }),
    ];
  }
}
