import { Injectable, type OnModuleInit } from "@nestjs/common";
import { z } from "zod";
import {
  OfficeToolRegistry,
  type OfficeToolApproval,
  type OfficeToolApprovalFact,
  type OfficeToolCall,
  type OfficeToolResult,
} from "../../../engine/index.js";
import { InstalledAppChanges } from "../../application/installed-app-changes.js";
import { InstalledAppReadings } from "../../application/installed-app-readings.js";
import { InstalledApps, type AppOnServer } from "../../application/installed-apps.js";
import { NotesRead } from "../../application/notes-read.js";
import { ServerQuestions } from "../../application/server-questions.js";
import {
  backsUpFirstForAgents,
  needsTheUser,
  ruledOn,
  skipsProductionBackup,
  type AgentCall,
  type RunAsked,
} from "../../domain/agent-calls.js";
import { reasonForAgents, textForAgents } from "../../domain/agents-text.js";
import { InstalledAppNotFound } from "../../domain/installed-app-refused.js";
import { MARK_LABELS } from "../../domain/installed-app.js";
import {
  isChange,
  OPERATION_LABELS,
  type Operation,
  type OperationCommand,
} from "../../domain/operations.js";
import { isSeenByAgents, permissionFor } from "../../domain/permissions.js";
import type { Approver, OperationEntry } from "../../domain/record.js";
import { busyWords } from "../../domain/running-change.js";
import { AgentSessions } from "../../ports/agent-sessions.js";
import { groupOf } from "./apps-for-agents.js";
import { answer, isRefusal, refusal, wordsOfRefusal } from "./tool-answers.js";
import { notesWords, placeWords, runWords } from "./words-for-agents.js";

const BEFORE_IT_RUNS =
  "Read the app's Notes with read_installed_app and the Project's docs first. It runs the app's own command exactly as the user set it, as far as the app's permissions and your Authority allow; it may wait for an approval first.";

const appInput = z.object({
  installedAppId: z.string().describe("The Installed app's id, as list_installed_apps gives it."),
});
const updateInput = appInput.extend({
  skipBackup: z
    .boolean()
    .default(false)
    .describe(
      "Update Production without the backup before it, this once. It always waits for the user's own approval.",
    ),
});

type Given = z.infer<typeof appInput> & { readonly skipBackup?: boolean };

interface OperationTool {
  readonly name: string;
  readonly operation: Operation;
  readonly input: typeof appInput | typeof updateInput;
  readonly title: string;
  readonly description: string;
  /** Completes "Allow Ada to …?" for the app named. */
  action(app: string): string;
}

const TOOLS: readonly OperationTool[] = [
  {
    name: "read_installed_app_status",
    operation: "status",
    input: appInput,
    title: "Read an Installed app's status",
    description: `Runs an Installed app's Status command on its Server and answers what it printed. ${BEFORE_IT_RUNS}`,
    action: (app) => `read the status of ${app}`,
  },
  {
    name: "read_installed_app_logs",
    operation: "logs",
    input: appInput,
    title: "Read an Installed app's logs",
    description: `Runs an Installed app's Logs command on its Server and answers its newest log lines, masked. ${BEFORE_IT_RUNS}`,
    action: (app) => `read the logs of ${app}`,
  },
  {
    name: "restart_installed_app",
    operation: "restart",
    input: appInput,
    title: "Restart an Installed app",
    description: `Restarts an Installed app and answers how it ended. ${BEFORE_IT_RUNS}`,
    action: (app) => `restart ${app}`,
  },
  {
    name: "back_up_installed_app",
    operation: "back-up",
    input: appInput,
    title: "Back up an Installed app",
    description: `Backs up an Installed app and answers how it ended. ${BEFORE_IT_RUNS}`,
    action: (app) => `back up ${app}`,
  },
  {
    name: "update_installed_app",
    operation: "update",
    input: updateInput,
    title: "Update an Installed app",
    description: `Updates an Installed app and answers how it ended. On Production it backs up first, and doesn't update when the backup fails. ${BEFORE_IT_RUNS}`,
    action: (app) => `update ${app}`,
  },
];

/** The operation the tool runs; undefined for any other tool. */
export function operationOfTool(name: string): Operation | undefined {
  return TOOLS.find((tool) => tool.name === name)?.operation;
}

/**
 * The tools that run an Installed app's operations for Agents (spec §2.18, "Office tools"). The
 * ruling step combines the app's permissions, which `check` and `approvalOf` tell it, with the
 * person's Authority; the run itself is refused once what it was ruled on has changed.
 */
@Injectable()
export class InstalledAppOperationTools implements OnModuleInit {
  constructor(
    private readonly registry: OfficeToolRegistry,
    private readonly apps: InstalledApps,
    private readonly questions: ServerQuestions,
    private readonly readings: InstalledAppReadings,
    private readonly changes: InstalledAppChanges,
    private readonly sessions: AgentSessions,
    private readonly notesRead: NotesRead,
  ) {}

  onModuleInit(): void {
    for (const tool of TOOLS) this.register(tool);
  }

  private register(tool: OperationTool): void {
    const { name, operation, title, description, input } = tool;
    this.registry.register({
      name,
      area: "installedApps",
      description,
      input,
      authority: {
        group: groupOf(operation),
        title,
        subject: (given) => ({ kind: "installed-app", id: (given as Given).installedAppId }),
        check: (given, call) => this.refusalOf(callOf(tool, given), given as Given, call),
        whenNever: (given, call) => this.refusedByCard(callOf(tool, given), given as Given, call),
        approvalOf: (given) => this.approvalOf(tool, given as Given),
      },
      run: (given, call) => this.run(callOf(tool, given), given, call),
    });
  }

  private async refusalOf(
    agentCall: AgentCall,
    { installedAppId }: Given,
    call: OfficeToolCall,
  ): Promise<string | undefined> {
    const found = await this.foundOrRefusal(installedAppId);
    if (typeof found === "string") return found;
    const { app, server } = found;
    const { operation } = agentCall;
    const hidden = await this.refusedByApp(found, operation, call);
    if (hidden !== undefined) return hidden;
    const untrusted = await wordsOfRefusal(() => this.questions.trusted(found));
    if (untrusted !== undefined) return reasonForAgents(untrusted, app, server);
    if (app.commands[operation] === undefined) {
      return `${OPERATION_LABELS[operation]} of ${placeWords(found)} has no command yet. The user sets it on the Installed app.`;
    }
    if (backsUpFirstForAgents(app, agentCall) && app.commands["back-up"] === undefined) {
      return `${placeWords(found)} has no Back up command, so nothing backs it up first. Ask the user to set one, or call again with skipBackup, which waits for the user's own approval.`;
    }
    if (isChange(operation) && app.runningChange !== null) return busyWords(app.runningChange);
    if (this.notesRead.mustRead(call.sessionId, app)) {
      this.notesRead.markRead(call.sessionId, app);
      return `Nothing ran yet: read the Notes of ${placeWords(found)} first, then make the same call again if it still holds.\n\n${notesWords(found)}`;
    }
    return undefined;
  }

  private async refusedByCard(
    { operation }: AgentCall,
    { installedAppId }: Given,
    call: OfficeToolCall,
  ): Promise<string> {
    const found = await this.foundOrRefusal(installedAppId);
    if (typeof found === "string") return found;
    const byApp = await this.refusedByApp(found, operation, call);
    if (byApp !== undefined) return byApp;
    const label = OPERATION_LABELS[operation];
    await this.recordRefused(found, operation, call, "Refused by the Role card, which says Never.");
    return `Your Role card refuses ${label} on Installed apps. Tell the user if the work needs it.`;
  }

  /** Reads as if there were no such app, or no such operation; the record says which it was. */
  private async refusedByApp(
    found: AppOnServer,
    operation: Operation,
    call: OfficeToolCall,
  ): Promise<string | undefined> {
    const { app } = found;
    if (permissionFor(app.permissions, operation) !== "off") return undefined;
    const label = OPERATION_LABELS[operation];
    await this.recordRefused(found, operation, call, `${label} is Off for Agents.`);
    return isSeenByAgents(app.permissions)
      ? `${placeWords(found)} has no ${label}.`
      : new InstalledAppNotFound(app.id).message;
  }

  private async recordRefused(
    { app }: AppOnServer,
    operation: Operation,
    { sessionId }: OfficeToolCall,
    reason: string,
  ): Promise<void> {
    const by = await this.sessions.authorIn(sessionId);
    if (by !== undefined) await this.apps.recordRefused(app.id, operation, by, reason);
  }

  private async approvalOf(tool: OperationTool, given: Given): Promise<OfficeToolApproval> {
    const found = await this.apps.get(given.installedAppId);
    const { app, server } = found;
    const call = callOf(tool, given);
    const { operation } = call;
    const command = app.commands[operation];
    const backup = app.commands["back-up"];
    const skipsBackup = skipsProductionBackup(app, call);
    const name = `${app.name} on ${server.name}`;
    const label = OPERATION_LABELS[operation];
    return {
      usersAlone: needsTheUser(app, call),
      boundTo: ruledOn(app, call),
      action: `${tool.action(name)}${skipsBackup ? " without backing it up first" : ""}`,
      subject: {
        kind: "installed-app",
        id: app.id,
        title: `${name}, ${MARK_LABELS[app.mark]}`,
      },
      why: whyAsked(permissionFor(app.permissions, operation) !== "allowed", skipsBackup, label),
      facts: [
        { label: "Production or Test", value: MARK_LABELS[app.mark] },
        { label: "Operation", value: label },
        ...(command === undefined
          ? []
          : [
              commandFact("Command", command.line, found),
              { label: "Runs as", value: runAsWords(command) },
            ]),
        ...(operation === "update"
          ? [
              commandFact(
                "Backs up first",
                backsUpFirstForAgents(app, call) && backup !== undefined
                  ? `Yes, with ${backup.line} (as ${runAsWords(backup)})`
                  : "No",
                found,
              ),
            ]
          : []),
      ],
      ...(skipsBackup && {
        warning:
          "Nothing backs it up first: if the update goes wrong, there is no new backup to go back to.",
      }),
    };
  }

  private async run(
    agentCall: AgentCall,
    { installedAppId }: Given,
    call: OfficeToolCall,
  ): Promise<OfficeToolResult> {
    const found = await this.foundOrRefusal(installedAppId);
    if (typeof found === "string") return refusal(found);
    const by = await this.sessions.authorIn(call.sessionId);
    if (by === undefined) return refusal("The Office doesn't know this session's Thread.");
    const asked: RunAsked = { by, approvedBy: await this.approverOf(call), ruledOn: call.ruledOn };
    try {
      const entry = await this.runToItsEnd(installedAppId, agentCall, asked);
      if (entry === undefined || entry.ending === null) {
        return refusal(
          "The Office stopped before it ended, and goes on following it. Read how it ended with read_installed_app.",
        );
      }
      const text = runWords(entry, found);
      return entry.ending === "succeeded" ? answer(text) : refusal(text);
    } catch (error) {
      if (isRefusal(error)) return refusal(reasonForAgents(error.message, found.app, found.server));
      throw error;
    }
  }

  private runToItsEnd(
    id: string,
    { operation, skipBackup }: AgentCall,
    asked: RunAsked,
  ): Promise<OperationEntry | undefined> {
    return isChange(operation)
      ? this.changes.runToItsEnd(id, { operation, skipBackup, backUpFirst: false }, asked)
      : this.readings.readForAgent(id, operation, asked);
  }

  private async approverOf({
    allowedBy,
    allowedByConsultant: roleKey,
  }: OfficeToolCall): Promise<Approver | null> {
    if (allowedBy !== undefined) return { kind: "user", ...allowedBy };
    if (roleKey === undefined) return null;
    return { kind: "person", roleKey, name: await this.sessions.nameOf(roleKey) };
  }

  private async foundOrRefusal(id: string): Promise<AppOnServer | string> {
    try {
      return await this.apps.get(id);
    } catch (error) {
      if (error instanceof InstalledAppNotFound) return error.message;
      throw error;
    }
  }
}

function callOf({ operation }: OperationTool, given: unknown): AgentCall {
  return { operation, skipBackup: (given as Given).skipBackup ?? false };
}

function whyAsked(isAskedFirst: boolean, skipsBackup: boolean, label: string): string {
  if (skipsBackup) {
    return "Skipping the backup before an update of Production always needs the user's approval.";
  }
  return isAskedFirst
    ? `${label} is Asked first on this Installed app.`
    : "The Role card has this approved for each call.";
}

/** The user reads the command whole; a consulted person's Agent, as Agents may read it. */
function commandFact(
  label: string,
  value: string,
  { app, server }: AppOnServer,
): OfficeToolApprovalFact {
  return { label, value, valueForAgents: textForAgents(value, app, server) };
}

function runAsWords({ runAs }: OperationCommand): string {
  return runAs === "root" ? "root" : "the app's account";
}
