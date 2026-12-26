import { Injectable, type OnModuleInit } from "@nestjs/common";
import { SHELF_TOOL_CHANGE_LINE_MAX_LENGTH, shelfToolDetailsSchema } from "@the-office/contracts";
import { z } from "zod";
import { OfficeToolRegistry, type OfficeToolCall } from "../../../engine/index.js";
import { madeInSession } from "../../application/session-made-in.js";
import { ShelfTools } from "../../application/shelf-tools.js";
import type { ShelfTool } from "../../domain/shelf-tool.js";
import { SessionMakers } from "../../ports/session-makers.js";
import { ToolThreads } from "../../ports/tool-threads.js";
import { answered } from "./tool-answers.js";

const FIRST_VERSION = "The first version.";

const writtenFile = z.object({
  path: z.string().describe("The file's path in the tool, such as index.html or parts/chart.js."),
  text: z.string().describe("The file's whole text, at most 32 KB."),
});

const createInput = shelfToolDetailsSchema.extend({
  files: z.array(writtenFile).describe("Every file of the tool, tool.json among them."),
});

const changeInput = z.object({
  toolId: z.uuid().describe("The tool's id, as list_shelf_tools gives it."),
  madeFrom: z
    .int()
    .positive()
    .describe("The version the change is made from: the one in use, as read_shelf_tool gives it."),
  changed: z
    .string()
    .describe(
      `One line for the user saying what changed, at most ${SHELF_TOOL_CHANGE_LINE_MAX_LENGTH} characters.`,
    ),
  write: z.array(writtenFile).default([]).describe("Files to add, or to write anew whole."),
  edit: z
    .array(
      z.object({
        path: z.string().describe("The path of a file in the tool."),
        edits: z
          .array(
            z.object({
              oldText: z.string().describe("The text to replace, there exactly once."),
              newText: z.string().describe("What takes its place."),
            }),
          )
          .min(1)
          .describe("The replacements, made in this order."),
      }),
    )
    .default([])
    .describe("Files to change in part."),
  remove: z.array(z.string()).default([]).describe("The paths of the files to delete."),
});

/** The tools that make a tool and its versions, each shown as a card in the Thread it was made in. */
@Injectable()
export class ShelfToolMakingTools implements OnModuleInit {
  constructor(
    private readonly registry: OfficeToolRegistry,
    private readonly tools: ShelfTools,
    private readonly makers: SessionMakers,
    private readonly threads: ToolThreads,
  ) {}

  onModuleInit(): void {
    this.registry.register({
      name: "create_shelf_tool",
      area: "toolShelf",
      description:
        "Makes a new tool on the Tool shelf: a small page of a few files, which every user of The Office opens from the shelf. Read read_shelf_tool_guide first. The files are checked, and every problem is answered at once. The user sees it as a card in this Thread.",
      input: createInput,
      authority: {
        group: "makeAndChangeTools",
        title: "Make a tool for the shelf",
        subject: () => ({ kind: "shelf-tool", id: "" }),
      },
      run: ({ files, ...details }, call) =>
        answered(async () => {
          const tool = await this.tools.create(
            details,
            { files: { write: files, edit: [], remove: [] }, changed: FIRST_VERSION },
            await madeInSession(this.makers, call.sessionId, call.allowedBy),
          );
          await this.postVersion(call, tool);
          return `${tool.name} is on the shelf, id ${tool.id}, with version 1 in use.`;
        }),
    });
    this.registry.register({
      name: "change_shelf_tool",
      area: "toolShelf",
      description:
        "Changes a tool on the Tool shelf: writes, edits and deletes any of its files in one call, which saves the next version and puts it in use. Read the tool first. It is refused when the version named isn't the one in use any more. Every problem is answered at once.",
      input: changeInput,
      authority: {
        group: "makeAndChangeTools",
        title: "Change a tool",
        subject: (given) => ({
          kind: "shelf-tool",
          id: (given as z.infer<typeof changeInput>).toolId,
        }),
      },
      run: ({ toolId, madeFrom, changed, ...files }, call) =>
        answered(async () => {
          const tool = await this.tools.change(
            toolId,
            madeFrom,
            { files, changed },
            await madeInSession(this.makers, call.sessionId, call.allowedBy),
          );
          await this.postVersion(call, tool);
          return `Version ${tool.versionInUse} of ${tool.name} is saved and in use.`;
        }),
    });
  }

  private postVersion({ sessionId }: OfficeToolCall, tool: ShelfTool): Promise<void> {
    return this.threads.postVersion(sessionId, {
      toolId: tool.id,
      toolName: tool.name,
      version: tool.versionInUse,
    });
  }
}
