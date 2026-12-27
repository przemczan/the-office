import { Injectable, type OnModuleInit } from "@nestjs/common";
import { shelfToolAccessKeySchema, shelfToolAccessSettingSchema } from "@the-office/contracts";
import { z } from "zod";
import { OfficeToolRegistry } from "../../../engine/index.js";
import { madeInSession } from "../../application/session-made-in.js";
import { ShelfTools } from "../../application/shelf-tools.js";
import type { AccessToGive } from "../../domain/access-by-person.js";
import { ShelfToolRefused } from "../../domain/shelf-tool-refused.js";
import { OfficeInstalledApps } from "../../ports/office-installed-apps.js";
import { OfficeProjects } from "../../ports/office-records.js";
import { SessionMakers } from "../../ports/session-makers.js";
import { answered } from "./tool-answers.js";
import { accessNowWords, versionStateWords } from "./words-for-agents.js";

const giveInput = z.object({
  toolId: z.uuid().describe("The tool's id, as list_shelf_tools gives it."),
  version: z
    .int()
    .positive()
    .describe(
      "The version you read: the one in use, or the one that waits, which this puts in use.",
    ),
  rows: z
    .array(
      z.object({
        key: shelfToolAccessKeySchema.describe("An access the version asks for."),
        setting: shelfToolAccessSettingSchema
          .exclude(["off"])
          .describe(
            "read-only or read-and-write for own-folder; asked, for the user to be asked first each time, on an access that has it; allowed for the rest. An access that has more already keeps it.",
          ),
        projects: z
          .array(z.string().min(1))
          .default([])
          .describe(
            "The ids of its Projects, as list_projects gives them, added to those picked already. Every Project and Office-wide are the user's to pick.",
          ),
        installedApps: z
          .array(z.uuid())
          .default([])
          .describe(
            "The ids of its Installed apps, as list_installed_apps gives them, added to those picked already.",
          ),
      }),
    )
    .default([])
    .describe("The access to give. What a waiting version asks for and isn't here stays as it is."),
  sites: z
    .array(z.string().min(1))
    .default([])
    .describe(
      "The internet sites to allow, of those the version names, added to those allowed. A tool's first version reaches only those given here.",
    ),
});

/** The one Office tool that gives a tool access (spec §2.19, "A person who gives access"). */
@Injectable()
export class ShelfToolAccessTool implements OnModuleInit {
  constructor(
    private readonly registry: OfficeToolRegistry,
    private readonly tools: ShelfTools,
    private readonly makers: SessionMakers,
    private readonly projects: OfficeProjects,
    private readonly installedApps: OfficeInstalledApps,
  ) {}

  onModuleInit(): void {
    this.registry.register({
      name: "give_shelf_tool_access",
      area: "toolShelf",
      description:
        "Gives a tool on the Tool shelf access, or widens what it has, when the user asks you to; a version that waits is then put in use. Read the tool first with read_shelf_tool. You give only what your own Role card has at Allowed, for the Projects and Installed apps you name, and never to a version you made or one built on yours. Secrets, the home network, Stats, asking people, starting Tasks, the daily token limit and the whole internet are the user's alone to give, and a version that needs one waits for them whole. Nothing is taken back by this.",
      input: giveInput,
      authority: {
        group: "giveToolsAccess",
        title: "Give a tool access",
        subject: (given) => ({
          kind: "shelf-tool",
          id: (given as z.infer<typeof giveInput>).toolId,
        }),
      },
      run: ({ toolId, version, ...toGive }, call) =>
        answered(async () => {
          const madeIn = await madeInSession(
            this.makers,
            this.installedApps,
            call.sessionId,
            call.allowedBy,
          );
          if (madeIn.author.kind !== "person" || !madeIn.author.askedBy) {
            throw new ShelfToolRefused([
              "You give a tool access only when a user asks you to, in a Thread they talk in.",
            ]);
          }
          await this.refuseUnknown(toGive);
          const tool = await this.tools.giveAsPerson(toolId, version, toGive, madeIn);
          return `${versionStateWords(tool)} ${accessNowWords(tool)}`;
        }),
    });
  }

  private async refuseUnknown({ rows }: AccessToGive): Promise<void> {
    const [projects, apps] = await Promise.all([this.projects.list(), this.installedApps.list()]);
    const unknown = [
      ...missing(
        rows.flatMap((row) => row.projects),
        projects,
      ).map((id) => `The Office has no Project ${id}. list_projects gives their ids.`),
      ...missing(
        rows.flatMap((row) => row.installedApps),
        apps,
      ).map((id) => `The Office has no Installed app ${id}. list_installed_apps gives their ids.`),
    ];
    if (unknown.length > 0) throw new ShelfToolRefused(unknown);
  }
}

function missing(ids: readonly string[], known: readonly { readonly id: string }[]): string[] {
  return [...new Set(ids)].filter((id) => !known.some((each) => each.id === id));
}
