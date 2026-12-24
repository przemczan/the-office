import { Injectable, type OnModuleInit } from "@nestjs/common";
import { ANY_COMMAND_TIME_LIMIT_SECONDS } from "@the-office/contracts";
import { z } from "zod";
import {
  OfficeToolRegistry,
  type OfficeToolApproval,
  type OfficeToolCall,
  type OfficeToolResult,
} from "../../../engine/index.js";
import { AnyCommands } from "../../application/any-commands.js";
import { InstalledApps, type AppOnServer } from "../../application/installed-apps.js";
import { ServerQuestions } from "../../application/server-questions.js";
import { reasonForAgents } from "../../domain/agents-text.js";
import { commandRuledOn, isOneVisibleLine, type CommandAsked } from "../../domain/any-command.js";
import { fullAccessStateOf } from "../../domain/full-access.js";
import { InstalledAppNotFound } from "../../domain/installed-app-refused.js";
import { MARK_LABELS } from "../../domain/installed-app.js";
import { timeLimitWords } from "../../domain/operations.js";
import { isSeenByAgents, permissionFor } from "../../domain/permissions.js";
import { AgentSessions } from "../../ports/agent-sessions.js";
import { groupOf } from "./apps-for-agents.js";
import { CallsOnApps } from "./calls-on-apps.js";
import { answer, isRefusal, refusal, wordsOfRefusal } from "./tool-answers.js";
import { commandFact, FULL_ACCESS_WAITS, placeWords, runWords } from "./words-for-agents.js";

export const RUN_COMMAND_ON_SERVER_TOOL = "run_command_on_server";

const LONGEST_COMMAND = 2000;
const LONGEST_WHY = 500;
const LONGEST_MINUTES = ANY_COMMAND_TIME_LIMIT_SECONDS.max / 60;
const FIRST_MINUTES = ANY_COMMAND_TIME_LIMIT_SECONDS.first / 60;

const commandInput = z.object({
  installedAppId: z.string().describe("The Installed app's id, as list_installed_apps gives it."),
  command: z
    .string()
    .max(LONGEST_COMMAND)
    .refine(isOneVisibleLine, "Give one line, with no control or invisible characters.")
    .describe("One line of bash, run as root exactly as given. Never put a secret in it."),
  why: z.string().trim().min(1).max(LONGEST_WHY).describe("Why you run it, in a sentence."),
  timeLimitMinutes: z
    .number()
    .int()
    .min(1)
    .max(LONGEST_MINUTES)
    .default(FIRST_MINUTES)
    .describe(
      `When The Office ends its connection, in minutes: ${FIRST_MINUTES} when left out, ${LONGEST_MINUTES} at most.`,
    ),
});
type Given = z.infer<typeof commandInput>;

/** What a call of the tool asked for, read back from a held call's input; undefined when it isn't one. */
export function commandIn(input: unknown): Pick<CommandAsked, "command" | "why"> | undefined {
  const given = commandInput.pick({ command: true, why: true }).safeParse(input);
  return given.success ? given.data : undefined;
}

/** `run_command_on_server`: any command, for an app with Full access alone (spec §2.18). */
@Injectable()
export class CommandOnServerTool implements OnModuleInit {
  constructor(
    private readonly registry: OfficeToolRegistry,
    private readonly apps: InstalledApps,
    private readonly questions: ServerQuestions,
    private readonly commands: AnyCommands,
    private readonly sessions: AgentSessions,
    private readonly calls: CallsOnApps,
  ) {}

  onModuleInit(): void {
    this.registry.register({
      name: RUN_COMMAND_ON_SERVER_TOOL,
      area: "installedApps",
      description:
        "Runs any command on an Installed app's Server, as root, and answers how it ended and what it printed. Only for an app with Full access. It reaches the whole Server, every other app on it included, so prefer the app's own operations where they do. Read the app's Notes with read_installed_app and the Project's docs first. It runs with no terminal, so add the option that answers a question, such as --yes. It ends with its connection: past its time limit or stopped, it may still be running on the Server. It may wait for an approval first.",
      input: commandInput,
      authority: {
        group: groupOf("any-command"),
        title: "Run a command on a Server",
        subject: (given) => ({ kind: "installed-app", id: (given as Given).installedAppId }),
        check: (given, call) => this.refusalOf(given as Given, call),
        whenNever: (given, call) => this.refusedByCard(given as Given, call),
        approvalOf: (given) => this.approvalOf(given as Given),
      },
      run: (given, call) => this.run(given, call),
    });
  }

  private async refusalOf(given: Given, call: OfficeToolCall): Promise<string | undefined> {
    const found = await this.calls.foundOrRefusal(given.installedAppId);
    if (typeof found === "string") return found;
    const byApp = await this.refusedByApp(found, given, call);
    if (byApp !== undefined) return byApp;
    if (fullAccessStateOf(found.app) !== "on") return `${placeWords(found)}: ${FULL_ACCESS_WAITS}`;
    const untrusted = await wordsOfRefusal(() => this.questions.trusted(found));
    if (untrusted !== undefined) return reasonForAgents(untrusted, found.app, found.server);
    return this.calls.notesFirst(found, call);
  }

  private async refusedByCard(given: Given, call: OfficeToolCall): Promise<string> {
    const found = await this.calls.foundOrRefusal(given.installedAppId);
    if (typeof found === "string") return found;
    const byApp = await this.refusedByApp(found, given, call);
    if (byApp !== undefined) return byApp;
    const reason = "Refused by the Role card, which says Never.";
    await this.calls.recordRefused(found, given, call, reason);
    return "Your Role card refuses Any command on Installed apps. Tell the user if the work needs it.";
  }

  private async refusedByApp(
    found: AppOnServer,
    given: Given,
    call: OfficeToolCall,
  ): Promise<string | undefined> {
    const { app } = found;
    if (permissionFor(app.permissions, "any-command") !== "off") return undefined;
    await this.calls.recordRefused(found, given, call, "Any command is Off for Agents.");
    return isSeenByAgents(app.permissions)
      ? `${placeWords(found)} has no Any command.`
      : new InstalledAppNotFound(app.id).message;
  }

  private async approvalOf(given: Given): Promise<OfficeToolApproval> {
    const found = await this.apps.get(given.installedAppId);
    const { app, server } = found;
    const asked = askedIn(given);
    const isAskedFirst = permissionFor(app.permissions, "any-command") !== "allowed";
    const name = `${app.name} on ${server.name}`;
    return {
      usersAlone: isAskedFirst,
      boundTo: commandRuledOn(app, asked),
      action: `run a command as root on ${server.name}, for ${app.name}`,
      subject: { kind: "installed-app", id: app.id, title: `${name}, ${MARK_LABELS[app.mark]}` },
      why: isAskedFirst
        ? "Any command is Asked first on this Installed app."
        : "The Role card has this approved for each call.",
      facts: [
        { label: "Production or Test", value: MARK_LABELS[app.mark] },
        commandFact("Command", asked.command, found),
        { label: "Runs as", value: "root" },
        commandFact("Why", asked.why, found),
        { label: "Time limit", value: timeLimitWords(asked.timeLimitSeconds) },
      ],
      warning: await this.reachWarning(found),
    };
  }

  /** Names what else the command reaches: every other Installed app on the Server. */
  private async reachWarning({ app, server }: AppOnServer): Promise<string> {
    const others = (await this.apps.listEverywhere())
      .filter((other) => other.server.id === server.id && other.app.id !== app.id)
      .map((other) => `${other.app.name} of ${other.projectName} (${MARK_LABELS[other.app.mark]})`);
    const reach = `It can change or delete anything on the whole of ${server.name}`;
    return others.length === 0
      ? `${reach}.`
      : `${reach}, the other Installed apps there included: ${others.join(", ")}.`;
  }

  private async run(given: Given, call: OfficeToolCall): Promise<OfficeToolResult> {
    const found = await this.calls.foundOrRefusal(given.installedAppId);
    if (typeof found === "string") return refusal(found);
    const asked = await this.calls.askedIn(call);
    if (asked === undefined) return refusal("The Office doesn't know this session's Thread.");
    try {
      const sessionStop = this.sessions.stopOf(call.sessionId);
      const entry = await this.commands.run(found.app.id, askedIn(given), asked, sessionStop);
      const text = runWords(entry, found);
      return entry.ending === "succeeded" ? answer(text) : refusal(text);
    } catch (error) {
      if (isRefusal(error)) return refusal(reasonForAgents(error.message, found.app, found.server));
      throw error;
    }
  }
}

function askedIn({ command, why, timeLimitMinutes }: Given): CommandAsked {
  return { command, why, timeLimitSeconds: timeLimitMinutes * 60 };
}
