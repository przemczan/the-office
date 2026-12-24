import { Injectable, type OnModuleInit } from "@nestjs/common";
import { z } from "zod";
import {
  OfficeToolRegistry,
  type OfficeToolCall,
  type OfficeToolResult,
} from "../../../engine/index.js";
import { InstalledApps } from "../../application/installed-apps.js";
import { NotesRead } from "../../application/notes-read.js";
import { InstalledAppNotFound } from "../../domain/installed-app-refused.js";
import { AgentSessions } from "../../ports/agent-sessions.js";
import { AppsForAgents } from "./apps-for-agents.js";
import { answer, refusal } from "./tool-answers.js";
import {
  commandsWords,
  entryWords,
  notesWords,
  placeWords,
  statusWords,
} from "./words-for-agents.js";

const NO_THREAD = "The Office doesn't know this session's Thread.";
const ENTRIES_SHOWN = 20;

const readInput = z.object({
  installedAppId: z.string().describe("The Installed app's id, as list_installed_apps gives it."),
});

/** The tools that tell Agents of the Installed apps they may see, asking nothing of a Server. */
@Injectable()
export class InstalledAppReadingTools implements OnModuleInit {
  constructor(
    private readonly registry: OfficeToolRegistry,
    private readonly apps: InstalledApps,
    private readonly appsForAgents: AppsForAgents,
    private readonly sessions: AgentSessions,
    private readonly notesRead: NotesRead,
  ) {}

  onModuleInit(): void {
    this.registry.register({
      name: "list_installed_apps",
      area: "installedApps",
      description:
        "Lists the Installed apps you may see, each a Project's app on one of the user's Servers: its id, Project, Server's name, Production or Test, last version and health, and what you may do there.",
      input: z.object({}),
      authority: {
        group: "lookAtApps",
        title: "List the Installed apps",
        subject: () => ({ kind: "installed-app", id: "" }),
      },
      run: (_given, call) => this.list(call),
    });
    this.registry.register({
      name: "read_installed_app",
      area: "installedApps",
      description:
        "Reads one Installed app: its Notes, its commands, its last version and health, what you may do there, and its newest runs. Read it before you look for anything on the app or run anything there, and then the Project's docs.",
      input: readInput,
      authority: {
        group: "lookAtApps",
        title: "Read an Installed app",
        subject: (given) => ({
          kind: "installed-app",
          id: (given as z.infer<typeof readInput>).installedAppId,
        }),
      },
      run: ({ installedAppId }, call) => this.read(installedAppId, call),
    });
  }

  private async list({ sessionId }: OfficeToolCall): Promise<OfficeToolResult> {
    const mayDo = await this.mayDoIn(sessionId);
    if (mayDo === undefined) return refusal(NO_THREAD);
    const seen = await this.appsForAgents.seen();
    if (seen.length === 0) return answer("There is no Installed app you may see.");
    return answer(
      seen
        .map((found) =>
          [
            `- ${placeWords(found)}, of the Project ${found.projectName}, id ${found.app.id}`,
            `  Status: ${statusWords(found)}`,
            `  You may do: ${mayDo(found.app)}`,
          ].join("\n"),
        )
        .join("\n"),
    );
  }

  private async read(id: string, { sessionId }: OfficeToolCall): Promise<OfficeToolResult> {
    const mayDo = await this.mayDoIn(sessionId);
    if (mayDo === undefined) return refusal(NO_THREAD);
    const found = (await this.appsForAgents.seen()).find(({ app }) => app.id === id);
    if (found === undefined) return refusal(new InstalledAppNotFound(id).message);
    const [changes, looks] = await Promise.all(
      (["changes", "status-and-logs"] as const).map((shows) =>
        this.apps.record(id, shows, { after: undefined, size: ENTRIES_SHOWN }),
      ),
    );
    const runs = [...(changes?.rows ?? []), ...(looks?.rows ?? [])]
      .toSorted((one, other) => other.at.getTime() - one.at.getTime())
      .flatMap((entry) => entryWords(entry, found) ?? [])
      .slice(0, ENTRIES_SHOWN);
    this.notesRead.markRead(sessionId, found.app);
    return answer(
      [
        `# ${placeWords(found)}, of the Project ${found.projectName}`,
        `Status: ${statusWords(found)}\nYou may do: ${mayDo(found.app)}`,
        `## Notes\n\n${notesWords(found)}`,
        `## Commands\n\n${commandsWords(found)}`,
        `## Newest runs\n\n${runs.length === 0 ? "None yet." : runs.join("\n")}`,
      ].join("\n\n"),
    );
  }

  private async mayDoIn(sessionId: string): ReturnType<AppsForAgents["mayDoOf"]> {
    const author = await this.sessions.authorIn(sessionId);
    return author && this.appsForAgents.mayDoOf(author.roleKey);
  }
}
