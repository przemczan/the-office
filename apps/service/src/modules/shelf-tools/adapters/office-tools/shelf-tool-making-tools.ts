import { Injectable, type OnModuleInit } from "@nestjs/common";
import { SHELF_TOOL_CHANGE_LINE_MAX_LENGTH, shelfToolDetailsSchema } from "@the-office/contracts";
import { z } from "zod";
import { OfficeToolRegistry, type OfficeToolCall } from "../../../engine/index.js";
import { FetchedFiles } from "../../application/fetched-files.js";
import { madeInSession, refuseWithoutWeb } from "../../application/session-made-in.js";
import { ShelfTools } from "../../application/shelf-tools.js";
import type { ShelfTool } from "../../domain/shelf-tool.js";
import { SessionMakers } from "../../ports/session-makers.js";
import { ToolThreads } from "../../ports/tool-threads.js";
import { answered } from "./tool-answers.js";
import { versionStateWords } from "./words-for-agents.js";

const FIRST_VERSION = "The first version.";

const writtenFile = z.object({
  path: z.string().describe("The file's path in the tool, such as index.html or parts/chart.js."),
  text: z.string().describe("The file's whole text, at most 32 KB."),
});

const createInput = shelfToolDetailsSchema.extend({
  files: z.array(writtenFile).describe("Every file of the tool, tool.json among them."),
});

const toolId = z.uuid().describe("The tool's id, as list_shelf_tools gives it.");
const madeFrom = z
  .int()
  .positive()
  .describe(
    "The version the change is made from: the one that waits for the user, else the one in use, as read_shelf_tool gives it.",
  );
const changed = z
  .string()
  .describe(
    `One line for the user saying what changed, at most ${SHELF_TOOL_CHANGE_LINE_MAX_LENGTH} characters.`,
  );

const changeInput = z.object({
  toolId,
  madeFrom,
  changed,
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

const fetchInput = z.object({
  toolId,
  madeFrom,
  changed,
  path: z.string().describe("Where the file goes in the tool, such as libraries/chart.js."),
  address: z.string().describe("The file's http or https address on the internet."),
});

/** The tools that make a tool and its versions, each shown as a card in the Thread it was made in. */
@Injectable()
export class ShelfToolMakingTools implements OnModuleInit {
  constructor(
    private readonly registry: OfficeToolRegistry,
    private readonly tools: ShelfTools,
    private readonly fetchedFiles: FetchedFiles,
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
          return `${tool.name} is on the shelf, id ${tool.id}. ${versionStateWords(tool)}`;
        }),
    });
    this.registry.register({
      name: "change_shelf_tool",
      area: "toolShelf",
      description:
        "Changes a tool on the Tool shelf: writes, edits and deletes any of its files in one call, which saves the next version and puts it in use, unless it waits for the user's review. Read the tool first. It is refused when a newer version than the one named waits or is in use. Every problem is answered at once.",
      input: changeInput,
      authority: {
        group: "makeAndChangeTools",
        title: "Change a tool",
        subject: (given) => ({
          kind: "shelf-tool",
          id: (given as z.infer<typeof changeInput>).toolId,
        }),
      },
      run: ({ toolId: id, madeFrom: version, changed: line, ...files }, call) =>
        answered(async () => {
          const tool = await this.tools.change(
            id,
            version,
            { files, changed: line },
            await madeInSession(this.makers, call.sessionId, call.allowedBy),
          );
          await this.postVersion(call, tool);
          return versionStateWords(tool);
        }),
    });
    this.registry.register({
      name: "add_shelf_tool_file_from_address",
      area: "toolShelf",
      description:
        "Has The Office fetch one file from the internet, such as a library, and saves it in a tool on the Tool shelf, at most 2 MB, as the tool's next version, put in use at once unless it waits for the user's review. A file already at that path is replaced. Pick a build in one file, as every file it loads must be in the tool too. Never reaches the home network. Needs Web on your Role card.",
      input: fetchInput,
      authority: {
        group: "makeAndChangeTools",
        title: "Add a file from an address to a tool",
        subject: (given) => ({
          kind: "shelf-tool",
          id: (given as z.infer<typeof fetchInput>).toolId,
        }),
      },
      run: ({ toolId: id, madeFrom: version, changed: line, path, address }, call) =>
        answered(async () => {
          const madeIn = await madeInSession(this.makers, call.sessionId, call.allowedBy);
          await refuseWithoutWeb(this.makers, call.sessionId);
          await this.tools.get(id);
          const file = await this.fetchedFiles.fetch(path, address);
          const tool = await this.tools.change(
            id,
            version,
            { files: { write: [], edit: [], remove: [], fetched: [file] }, changed: line },
            madeIn,
          );
          await this.postVersion(call, tool);
          return `${path} (${file.content.byteLength} bytes) is in ${tool.name}. ${versionStateWords(tool)}`;
        }),
    });
  }

  private postVersion({ sessionId }: OfficeToolCall, tool: ShelfTool): Promise<void> {
    return this.threads.postVersion(sessionId, {
      toolId: tool.id,
      toolName: tool.name,
      version: tool.lastVersion,
    });
  }
}
