import { Injectable, type OnModuleInit } from "@nestjs/common";
import {
  COMMAND_LINE_LIMIT,
  COMMAND_TIME_LIMIT_SECONDS,
  DEFAULT_TIME_LIMIT_SECONDS,
  operationCommandSchema,
  statusFieldsSchema,
} from "@the-office/contracts";
import { z } from "zod";
import { ProposalRefused } from "../../../conversations/index.js";
import {
  OfficeToolRegistry,
  type OfficeToolApplication,
  type OfficeToolDraft,
  type OfficeToolResult,
} from "../../../engine/index.js";
import { RoleCards } from "../../../people/index.js";
import { CommandChats } from "../../application/command-chats.js";
import { InstalledApps, type AppOnServer } from "../../application/installed-apps.js";
import { PROPOSE_COMMANDS_TOOL } from "../../domain/commands-chat.js";
import { InstalledAppNotFound, InstalledAppRefused } from "../../domain/installed-app-refused.js";
import { MARK_LABELS } from "../../domain/installed-app.js";
import { OPERATION_LABELS, OPERATIONS } from "../../domain/operations.js";
import {
  changesOf,
  proposedSettings,
  replacedBy,
  type ProposedCommands,
} from "../../domain/proposed-commands.js";

const DESCRIPTION = `Proposes the commands of one Installed app: a Project's app on one of the user's Servers. It works only in a chat the user opened for that app, and drafts a Proposal: nothing counts until the user applies it, all of it at once, and it is refused once a command it changes has changed meanwhile. Give the operations to change by name (status, logs, restart, back-up, update), each with its command or null to clear it; those left out stay as they are. A command is one line of bash, which may use &&, ; and pipes, and runs exactly as written: it takes no argument, and starts in / with none of the Project's variables, so write full paths. It runs without a terminal and can't answer questions: add the option that answers them, such as --yes, unless that option also agrees to something risky, which you then tell the user. Put no password, token or key in it: the line is shown and recorded. Run it as root only when it must, since root gets the whole line. Work the commands out from the Project's docs and scripts; you can't reach the Server.`;

/** The longest path a source file may be named by. */
const SOURCE_LIMIT = 300;

// Plain here and judged by the contracts' own schemas in `proposedIn`: the engines don't all take
// their patterns in a tool's input schema.
const commandInput = z.object({
  line: z
    .string()
    .describe(`The command: one line of bash, at most ${COMMAND_LINE_LIMIT} characters.`),
  runAs: z
    .enum(["account", "root"])
    .default("account")
    .describe("account, the app's own restricted account on the Server, or root."),
  timeLimitSeconds: z
    .number()
    .optional()
    .describe(
      `How long it may run, from ${COMMAND_TIME_LIMIT_SECONDS.min} to ${COMMAND_TIME_LIMIT_SECONDS.max} seconds; left out, 30 for status and logs, 600 for restart, 3600 for back-up and update.`,
    ),
  source: z
    .string()
    .describe("The Project's file the command came from, by its path, such as docs/install.md."),
});

function commandOf(operation: string) {
  return commandInput.nullable().optional().describe(operation);
}

const input = z.object({
  installedAppId: z.string().describe("The Installed app's id, as the user's message gives it."),
  commands: z
    .object({
      status: commandOf("Shows how the app is; it changes nothing."),
      logs: commandOf("Prints its newest log lines and ends; it never follows them."),
      restart: commandOf("Restarts it."),
      "back-up": commandOf("Backs it up."),
      update: commandOf("Updates it, usually to the newest version."),
    })
    .default({})
    .describe("The commands to set, each whole, or null to clear one."),
  statusFields: z
    .object({
      versionFollows: z
        .string()
        .describe(
          'The text right before the version on its line of the status output, such as "Version:".',
        ),
      healthyTexts: z
        .array(z.string())
        .describe("Texts that all show in the status output while the app is healthy."),
      unhealthyTexts: z.array(z.string()).describe("Texts any of which shows it is unhealthy."),
    })
    .optional()
    .describe(
      "How version and health are read from what Status prints: plain texts, matched as whole words whatever the case, never patterns. Given whole; left out, they stay.",
    ),
  why: z.string().describe("Why these commands, in a sentence or two."),
});
type Input = z.infer<typeof input>;

/**
 * `propose_installed_app_commands` (spec §2.18, "Setting commands"). Its Authority row takes only
 * Proposal or Never, so the ruling step always drafts it: `check` runs there, with the session,
 * and `applyFor` once the user applies the Proposal.
 */
@Injectable()
export class InstalledAppOfficeTools implements OnModuleInit {
  constructor(
    private readonly registry: OfficeToolRegistry,
    private readonly apps: InstalledApps,
    private readonly chats: CommandChats,
    private readonly roleCards: RoleCards,
  ) {}

  onModuleInit(): void {
    this.registry.register({
      name: PROPOSE_COMMANDS_TOOL,
      area: "installedApps",
      description: DESCRIPTION,
      input,
      authority: {
        group: "proposeCommandsAndNotes",
        title: "Set an Installed app's commands",
        subject: (given) => ({ kind: "installed-app", id: (given as Input).installedAppId }),
        check: (given, { sessionId }) => this.refusalOf(given as Input, sessionId),
      },
      run: () => Promise.resolve(refusal("Only the user sets commands, by applying a Proposal.")),
      draft: (given) => this.draftOf(given),
      applyFor: (given, application) => this.apply(given, application),
    });
  }

  /** Another Thread is refused as if there were no such app: it must not learn there is one. */
  private async refusalOf(given: Input, sessionId: string): Promise<string | undefined> {
    const { installedAppId } = given;
    if (!(await this.chats.mayPropose(sessionId, installedAppId))) {
      return new InstalledAppNotFound(installedAppId).message;
    }
    return wordsOfRefusal(async () => {
      const { app } = await this.apps.get(installedAppId);
      if (proposedSettings(app, proposedIn(given)).length === 0) {
        throw new InstalledAppRefused(["Nothing to change: the app has these commands already."]);
      }
    });
  }

  private async draftOf(given: Input): Promise<OfficeToolDraft> {
    let found: AppOnServer;
    let proposed: ProposedCommands;
    try {
      found = await this.apps.get(given.installedAppId);
      proposed = proposedIn(given);
    } catch (error) {
      if (isRefusal(error)) throw new ProposalRefused([error.message]);
      throw error;
    }
    const { app, server } = found;
    return {
      subject: {
        kind: "installed-app",
        id: app.id,
        title: `${app.name} on ${server.name}, ${MARK_LABELS[app.mark]}`,
      },
      fields: proposedSettings(app, proposed).map((setting) => ({ ...setting, form: "short" })),
      fingerprint: replacedBy(app, proposed),
    };
  }

  private async apply(
    given: Input,
    { user, proposedBy }: OfficeToolApplication,
  ): Promise<OfficeToolResult> {
    const person = await this.roleCards.find(proposedBy);
    const refused = await wordsOfRefusal(async () => {
      const proposed = proposedIn(given);
      await this.apps.changeCommands(
        given.installedAppId,
        changesOf(proposed),
        proposed.statusFields,
        user,
        person?.card.name ?? this.roleCards.roleTitle(proposedBy),
      );
    });
    return refused === undefined
      ? { text: "The Installed app's commands are set.", isError: false }
      : refusal(refused);
  }
}

/** The commands as the Installed app's page would take them; throws `InstalledAppRefused`. */
function proposedIn({ commands, statusFields }: Input): ProposedCommands {
  const problems: string[] = [];
  const checked: {
    -readonly [Key in keyof ProposedCommands["commands"]]: ProposedCommands["commands"][Key];
  } = {};
  for (const operation of OPERATIONS) {
    const given = commands[operation];
    if (given === undefined) continue;
    if (given === null) {
      checked[operation] = null;
      continue;
    }
    const { source, timeLimitSeconds = DEFAULT_TIME_LIMIT_SECONDS[operation], ...rest } = given;
    const command = operationCommandSchema.safeParse({ ...rest, timeLimitSeconds });
    const file = source.trim();
    if (!command.success) {
      problems.push(...problemsIn(`${OPERATION_LABELS[operation]}'s command`, command.error));
    } else if (file === "" || file.length > SOURCE_LIMIT || /[\p{Cc}\p{Cf}]/u.test(file)) {
      problems.push(`${OPERATION_LABELS[operation]}: name the file its command came from.`);
    } else {
      checked[operation] = { command: command.data, source: file };
    }
  }
  const fields = statusFieldsSchema.optional().safeParse(statusFields);
  if (!fields.success) problems.push(...problemsIn("The Status fields", fields.error));
  if (problems.length > 0) throw new InstalledAppRefused(problems);
  return { commands: checked, statusFields: fields.data };
}

function problemsIn(what: string, { issues }: z.ZodError): string[] {
  return issues.map(({ path, message }) => `${what}, ${path.join(".")}: ${message}`);
}

async function wordsOfRefusal(work: () => Promise<void>): Promise<string | undefined> {
  try {
    await work();
    return undefined;
  } catch (error) {
    if (isRefusal(error)) return error.message;
    throw error;
  }
}

function isRefusal(error: unknown): error is InstalledAppNotFound | InstalledAppRefused {
  return error instanceof InstalledAppNotFound || error instanceof InstalledAppRefused;
}

function refusal(text: string): OfficeToolResult {
  return { text, isError: true };
}
