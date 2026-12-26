import { Injectable, type OnModuleInit } from "@nestjs/common";
import { z } from "zod";
import { OfficeToolRegistry } from "../../../engine/index.js";
import { cursorFrom, cursorText } from "../../../../platform/http/page-cursors.js";
import { ShelfTools } from "../../application/shelf-tools.js";
import { ToolData } from "../../application/tool-data.js";
import { ToolExamples } from "../../application/tool-examples.js";
import { ToolRecord } from "../../application/tool-record.js";
import { versionToChange } from "../../domain/shelf-tool.js";
import { answered } from "./tool-answers.js";
import {
  fileWords,
  guideWords,
  recordWords,
  runWords,
  toolLine,
  toolWords,
} from "./words-for-agents.js";

const toolId = z.uuid().describe("The tool's id, as list_shelf_tools gives it.");
const readInput = z.object({ toolId });
const readFileInput = z.object({
  toolId,
  path: z.string().describe("The file's path, as read_shelf_tool lists it."),
  version: z
    .int()
    .positive()
    .optional()
    .describe(
      "The version to read it in; the one that waits for the user, else the one in use, when left out.",
    ),
});
const readRecordInput = z.object({
  toolId,
  run: z
    .uuid()
    .optional()
    .describe(
      "One background run's id, as the record gives it, to read it whole with its events and what it logged.",
    ),
  after: z
    .string()
    .min(1)
    .optional()
    .describe(
      "Where the next page starts, as the page before ends saying; left out for the first.",
    ),
});

const wholeShelf = () => ({ kind: "shelf-tool", id: "" }) as const;

/** The tools that tell Agents of the Tool shelf (spec §2.19, "Authority and tools"). */
@Injectable()
export class ShelfToolReadingTools implements OnModuleInit {
  constructor(
    private readonly registry: OfficeToolRegistry,
    private readonly tools: ShelfTools,
    private readonly data: ToolData,
    private readonly toolRecord: ToolRecord,
    private readonly examples: ToolExamples,
  ) {}

  onModuleInit(): void {
    const subject = (given: unknown) =>
      ({ kind: "shelf-tool", id: (given as z.infer<typeof readInput>).toolId }) as const;
    this.registry.register({
      name: "list_shelf_tools",
      area: "toolShelf",
      description:
        "Lists the tools on the Tool shelf, the small pages Agents built for the users, the examples that can be added to it, and the removed ones that can still be restored: each one's id, name, what it does and version in use.",
      input: z.object({}),
      authority: {
        group: "lookAtTools",
        title: "List the tools on the shelf",
        subject: wholeShelf,
      },
      run: () => answered(() => this.list()),
    });
    this.registry.register({
      name: "read_shelf_tool",
      area: "toolShelf",
      description:
        "Reads one tool on the Tool shelf: its name and mark, the files of its newest version, waiting or in use, with their sizes, how much data it saved, the access the users allow it, and its versions. Read it before you change the tool.",
      input: readInput,
      authority: { group: "lookAtTools", title: "Read a tool", subject },
      run: ({ toolId: id }) =>
        answered(async () => {
          const tool = await this.tools.get(id);
          return toolWords(
            tool,
            await this.tools.versions(id),
            await this.tools.listedFiles(id, versionToChange(tool)),
            await this.data.saved(id),
          );
        }),
    });
    this.registry.register({
      name: "read_shelf_tool_file",
      area: "toolShelf",
      description:
        "Reads one file of a tool on the Tool shelf, whole, in one of its versions. A large file fetched from an address answers its address and size alone.",
      input: readFileInput,
      authority: { group: "lookAtTools", title: "Read a tool's file", subject },
      run: ({ toolId: id, path, version }) =>
        answered(async () => {
          const newest = versionToChange(await this.tools.get(id));
          return fileWords(await this.tools.file(id, version ?? newest, path));
        }),
    });
    this.registry.register({
      name: "read_shelf_tool_record",
      area: "toolShelf",
      description:
        "Reads the record of a tool on the Tool shelf, newest first, a page at a time: each background run, with how it ended and its error's file and line, and each Idea and Task it created, asked the user for or was refused, with when, in which version, who had it open, and why it was refused. Give run to read one run whole, with what it logged. Read it when a tool fails or doesn't do what it should.",
      input: readRecordInput,
      authority: { group: "lookAtTools", title: "Read a tool's record", subject },
      run: ({ toolId: id, run, after }) =>
        answered(async () => {
          if (run !== undefined) return runWords(await this.toolRecord.run(id, run));
          const place = after === undefined ? undefined : cursorFrom(after);
          const { entries, next } = await this.toolRecord.page(id, place);
          return recordWords(entries, cursorText(next ?? undefined));
        }),
    });
    this.registry.register({
      name: "read_shelf_tool_guide",
      area: "toolShelf",
      description:
        "Reads the guide to building a tool for the Tool shelf: its files, what its page can and can't do, how it saves data and reaches the internet, how it reacts to events, also in the background, The Office's look for it, the limits and a small example. Read it before you make your first tool.",
      input: z.object({}),
      authority: {
        group: "lookAtTools",
        title: "Read the guide to building a tool",
        subject: wholeShelf,
      },
      run: () => answered(() => Promise.resolve(guideWords())),
    });
  }

  private async list(): Promise<string> {
    const [onShelf, examples, removed] = await Promise.all([
      this.tools.onShelf(),
      this.examples.notOnShelf(),
      this.tools.removed(),
    ]);
    return [
      onShelf.length === 0
        ? "There is no tool on the shelf."
        : onShelf.map((tool) => `- ${toolLine(tool)}`).join("\n"),
      ...(examples.length === 0
        ? []
        : [
            `Examples, which add_example_shelf_tool adds by their key:\n${examples.map(({ key, name, whatItDoes }) => `- ${name}, key ${key}: ${whatItDoes}`).join("\n")}`,
          ]),
      ...(removed.length === 0
        ? []
        : [`Removed tools:\n${removed.map(({ id, name }) => `- ${name}, id ${id}`).join("\n")}`]),
    ].join("\n\n");
  }
}
