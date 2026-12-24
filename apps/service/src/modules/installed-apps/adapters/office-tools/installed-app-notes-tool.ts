import { Injectable, type OnModuleInit } from "@nestjs/common";
import { notesChangeSchema } from "@the-office/contracts";
import { z } from "zod";
import { ProposalRefused } from "../../../conversations/index.js";
import {
  OfficeToolRegistry,
  type OfficeToolApplication,
  type OfficeToolDraft,
  type OfficeToolResult,
} from "../../../engine/index.js";
import { InstalledApps, type AppOnServer } from "../../application/installed-apps.js";
import { textForAgents } from "../../domain/agents-text.js";
import { InstalledAppNotFound, InstalledAppRefused } from "../../domain/installed-app-refused.js";
import { MARK_LABELS } from "../../domain/installed-app.js";
import { lineWithSecret } from "../../domain/output-masking.js";
import { isSeenByAgents } from "../../domain/permissions.js";
import { AgentSessions } from "../../ports/agent-sessions.js";
import { answer, isRefusal, refusal, wordsOfRefusal } from "./tool-answers.js";

const input = z.object({
  installedAppId: z.string().describe("The Installed app's id, as list_installed_apps gives it."),
  text: z
    .string()
    .describe(
      "The Notes whole, in Markdown, replacing what is there: paths, useful commands, quirks. No password, token or key.",
    ),
  why: z.string().describe("Why the Notes should change, in a sentence or two."),
});
type Input = z.infer<typeof input>;

/** `propose_installed_app_notes` (spec §2.18, "Notes"): no Notes are written without the user's click. */
@Injectable()
export class InstalledAppNotesTool implements OnModuleInit {
  constructor(
    private readonly registry: OfficeToolRegistry,
    private readonly apps: InstalledApps,
    private readonly sessions: AgentSessions,
  ) {}

  onModuleInit(): void {
    this.registry.register({
      name: "propose_installed_app_notes",
      area: "installedApps",
      description:
        "Proposes the Notes of an Installed app you may see, which every later Agent reads before it does anything there. It drafts a Proposal: nothing counts until the user applies it. Read the app first and give the whole text, keeping what still holds.",
      input,
      authority: {
        group: "proposeCommandsAndNotes",
        title: "Set an Installed app's Notes",
        subject: (given) => ({ kind: "installed-app", id: (given as Input).installedAppId }),
        check: (given) => wordsOfRefusal(() => this.proposable(given as Input)),
      },
      run: () => Promise.resolve(refusal("Only the user sets Notes, by applying a Proposal.")),
      draft: (given) => this.draftOf(given),
      applyFor: (given, application) => this.apply(given, application),
    });
  }

  private async proposable({ installedAppId, text }: Input): Promise<AppOnServer> {
    const found = await this.apps.get(installedAppId);
    const { app, server } = found;
    if (!isSeenByAgents(app.permissions)) throw new InstalledAppNotFound(installedAppId);
    const parsed = notesChangeSchema.shape.text.safeParse(text);
    if (!parsed.success) {
      throw new InstalledAppRefused(parsed.error.issues.map(({ message }) => message));
    }
    if (text === app.notes.text) {
      throw new InstalledAppRefused(["Nothing to change: the Notes say this already."]);
    }
    // The Agent read them with its hidden parts left out, so writing them back would lose those.
    if (textForAgents(app.notes.text, app, server) !== app.notes.text) {
      throw new InstalledAppRefused([
        "The Notes hold parts hidden from you, which a new text would lose. Ask the user to change them.",
      ]);
    }
    const secretOnLine = lineWithSecret(text);
    if (secretOnLine !== undefined) {
      throw new InstalledAppRefused([
        `Line ${secretOnLine} looks like a secret. Leave passwords, tokens and keys out of the Notes.`,
      ]);
    }
    return found;
  }

  private async draftOf(given: Input): Promise<OfficeToolDraft> {
    try {
      const { app, server } = await this.proposable(given);
      return {
        subject: {
          kind: "installed-app",
          id: app.id,
          title: `${app.name} on ${server.name}, ${MARK_LABELS[app.mark]}`,
        },
        fields: [
          {
            label: "Notes",
            before: app.notes.text || null,
            after: given.text || null,
            form: "long",
          },
        ],
        fingerprint: app.notes.text,
      };
    } catch (error) {
      if (isRefusal(error)) throw new ProposalRefused([error.message]);
      throw error;
    }
  }

  private async apply(
    given: Input,
    { user, proposedBy }: OfficeToolApplication,
  ): Promise<OfficeToolResult> {
    const proposer = await this.sessions.nameOf(proposedBy);
    const refused = await wordsOfRefusal(async () => {
      await this.proposable(given);
      // `proposable` refused a text with a secret already.
      const notes = { text: given.text, evenWithSecret: true };
      await this.apps.changeNotes(given.installedAppId, notes, user, proposer);
    });
    return refused === undefined ? answer("The Installed app's Notes are set.") : refusal(refused);
  }
}
