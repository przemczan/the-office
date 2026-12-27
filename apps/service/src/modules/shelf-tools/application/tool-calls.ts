import { Injectable } from "@nestjs/common";
import { EventBus } from "../../../platform/events/event-bus.js";
import { KeyedLocks } from "../../../platform/locks/keyed-locks.js";
import { Schedule } from "../../../platform/schedule/schedule.js";
import { RECEIVED_BYTES } from "../domain/internet-limits.js";
import type { InstalledAppRead } from "../domain/installed-app-read.js";
import type { OfficeRead } from "../domain/office-read.js";
import type { RepositoryRead } from "../domain/repository-read.js";
import {
  opensAttachment,
  type ThreadOrAttachmentRead,
} from "../domain/thread-and-attachment-read.js";
import {
  convertsDataTo,
  refuseBadName,
  refusePastLimits,
  refuseUnlessReadable,
  storedValue,
} from "../domain/saved-data.js";
import { ShelfToolDataChanged } from "../domain/shelf-tool-events.js";
import type { ShelfTool, UserMention } from "../domain/shelf-tool.js";
import { accessOfCall } from "../domain/tool-access.js";
import {
  pickedFor,
  SiteNotNamed,
  ToolCallRefused,
  type ToolCall,
  type ToolRequestAnswer,
} from "../domain/tool-call.js";
import type { RequestSecret } from "../domain/tool-secret.js";
import { isReadingFiles, type FileToOpen, type ToolFilesCall } from "../domain/tool-file.js";
import { Internet } from "../ports/internet.js";
import {
  SavedDataRepository,
  type DataOfCall,
  type ValuesReader,
  type ValuesWriter,
} from "../ports/saved-data-repository.js";
import { ShelfToolRepository } from "../ports/shelf-tool-repository.js";
import { InstalledAppReads } from "./installed-app-reads.js";
import { OfficeReads } from "./office-reads.js";
import { RefusedSites } from "./refused-sites.js";
import { RepositoryReads } from "./repository-reads.js";
import { RequestLimits } from "./request-limits.js";
import { refuseGone, runningTool } from "./running-tool.js";
import { ThreadAndAttachmentReads } from "./thread-and-attachment-reads.js";
import { ToldCauses } from "./told-causes.js";
import { ToolCreates } from "./tool-creates.js";
import { ToolFileCalls } from "./tool-file-calls.js";
import { ToolNotifications } from "./tool-notifications.js";
import { ToolQuestions } from "./tool-questions.js";
import { ToolSecrets } from "./tool-secrets.js";
import { ToolWorkChanges } from "./tool-work-changes.js";

/** Which tool calls, in The Office's own words: nothing a tool sends names a tool. */
export interface OpenedTool {
  readonly toolId: string;
  /** The version open. */
  readonly version: number;
  /** This opening of it, or this background run, which its own changes of the data aren't told back to. */
  readonly page: string;
  /** The user who has it open; null for a background run. */
  readonly openedBy: UserMention | null;
  /** The tools behind the events a background run has; an open page's are what it was told of lately. */
  readonly causes?: readonly string[];
  /** Told of each request that leaves with a secret; for a background run, which keeps its own. */
  readonly onSecretUsed?: (secret: Pick<RequestSecret, "name" | "site">) => void;
}

type CallOf<Name extends ToolCall["call"]> = Extract<ToolCall, { readonly call: Name }>;

/**
 * The one way in from a tool to The Office (spec §2.19, "The way in"): checks as each call comes that
 * the tool is on, its access and the limits, does it, and answers it or throws `ToolCallRefused`.
 */
@Injectable()
export class ToolCalls {
  private readonly requestLimits: RequestLimits;
  /** By tool: it opens one Attachment at a time, and its other calls for one wait their turn. */
  private readonly openingAttachment = new KeyedLocks();

  constructor(
    private readonly tools: ShelfToolRepository,
    private readonly data: SavedDataRepository,
    private readonly internet: Internet,
    private readonly office: OfficeReads,
    private readonly repositories: RepositoryReads,
    private readonly threadsAndAttachments: ThreadAndAttachmentReads,
    private readonly installedApps: InstalledAppReads,
    private readonly creates: ToolCreates,
    private readonly workChanges: ToolWorkChanges,
    private readonly questions: ToolQuestions,
    private readonly refusedSites: RefusedSites,
    private readonly secrets: ToolSecrets,
    private readonly files: ToolFileCalls,
    private readonly notifications: ToolNotifications,
    private readonly toldCauses: ToldCauses,
    private readonly events: EventBus,
    private readonly schedule: Schedule,
  ) {
    this.requestLimits = new RequestLimits(() => schedule.now());
  }

  /** What the user answers first is answered with `CreateAskedFirst`, `WorkChangeAskedFirst` or `QuestionAskedFirst`, which aren't for the tool. */
  async answer(opened: OpenedTool, call: ToolCall): Promise<unknown> {
    switch (call.call) {
      case "data.get":
        return this.get(opened, call);
      case "data.list":
        return this.list(opened, call);
      case "data.set":
        return { saved: await this.set(opened, call) };
      case "data.delete":
        return { saved: await this.delete(opened, call) };
      case "data.read-to-convert":
        return this.readToConvert(opened);
      case "data.convert":
        return { saved: await this.convert(opened, call) };
      case "fetch":
        return this.fetch(opened, call);
      case "create": {
        const { toolId, version, openedBy, causes = this.toldCauses.of(toolId) } = opened;
        return this.creates.create({ toolId, version, openedBy, causes }, call.content);
      }
      case "work-change": {
        const { toolId, version, openedBy, causes = this.toldCauses.of(toolId) } = opened;
        return this.workChanges.make({ toolId, version, openedBy, causes }, call.asked);
      }
      case "people.list":
        return this.listPeople(opened);
      case "ask":
        return this.ask(opened, call);
      case "files.list":
      case "files.read":
      case "files.write":
      case "files.make-folder":
      case "files.move":
      case "files.delete":
        return this.useFiles(opened, call);
      case "notify":
        await this.notifications.send(await this.allowed(opened, call.call), opened, call);
        return null;
      case "open-record":
        return this.openRecord(opened);
      case "repository.releases":
      case "repository.tags":
      case "repository.commits":
      case "repository.pull-requests":
      case "repository.issues":
      case "repository.ci-runs":
      case "repository.files":
      case "repository.file":
        return this.readRepository(opened, call);
      case "threads.list":
      case "threads.messages":
      case "attachments.list":
      case "attachments.zip-files":
      case "attachments.text":
      case "attachments.file":
        return this.readThreadsAndAttachments(opened, call);
      case "installed-apps.list":
      case "installed-apps.status":
      case "installed-apps.logs":
        return this.readInstalledApps(opened, call);
      default:
        return this.readOffice(opened, call);
    }
  }

  /** The file `office.openFile` opens for the user, by the rules of a call that reads it. */
  async fileToOpen(toolId: string, path: string): Promise<FileToOpen> {
    const { tool } = await this.withSetting(toolId, "files.read");
    return this.files.toOpen(tool, path);
  }

  private get(opened: OpenedTool, { name }: CallOf<"data.get">): Promise<unknown> {
    refuseBadName(name);
    return this.read(opened, async ({ formats }, values) => {
      refuseUnlessReadable(formats);
      const saved = await values.value(name);
      return saved
        ? { value: JSON.parse(saved.json) as unknown, revision: saved.revision }
        : { revision: 0 };
    });
  }

  private list(opened: OpenedTool, { startsWith }: CallOf<"data.list">): Promise<unknown> {
    if (startsWith !== "") refuseBadName(startsWith);
    return this.read(opened, async ({ formats }, values) => {
      refuseUnlessReadable(formats);
      return { names: await values.names(startsWith) };
    });
  }

  private set(
    opened: OpenedTool,
    { name, value, ifRevision }: CallOf<"data.set">,
  ): Promise<boolean> {
    const stored = storedValue(name, value);
    return this.change(opened, [name], async ({ formats }, values) => {
      refuseUnlessReadable(formats);
      if (await hasChanged(values, name, ifRevision)) return false;
      await values.save(stored);
      refusePastLimits(await values.size());
      return true;
    });
  }

  private delete(
    opened: OpenedTool,
    { name, ifRevision }: CallOf<"data.delete">,
  ): Promise<boolean> {
    refuseBadName(name);
    return this.change(opened, [name], async ({ formats }, values) => {
      refuseUnlessReadable(formats);
      if (await hasChanged(values, name, ifRevision)) return false;
      await values.delete(name);
      return true;
    });
  }

  private readToConvert(opened: OpenedTool): Promise<unknown> {
    return this.read(opened, async ({ formats, revision }, values) => {
      if (convertsDataTo(formats) === undefined) return { needed: false };
      const all = await values.all();
      return {
        needed: true,
        from: formats.data,
        revision,
        values: Object.fromEntries(
          all.map(({ name, json }) => [name, JSON.parse(json) as unknown]),
        ),
      };
    });
  }

  /** Saves the values whole in the version's shape; false when they changed or were converted since. */
  private convert(
    opened: OpenedTool,
    { revision, values: given }: CallOf<"data.convert">,
  ): Promise<boolean> {
    const converted = Object.entries(given).map(([name, value]) => storedValue(name, value));
    refusePastLimits({
      values: converted.length,
      bytes: converted.reduce((sum, { bytes }) => sum + bytes, 0),
    });
    return this.change(opened, null, async ({ formats, revision: now }, values) => {
      const dataFormat = convertsDataTo(formats);
      if (dataFormat === undefined || revision !== now) return false;
      await values.replaceAll(converted, dataFormat);
      return true;
    });
  }

  private async fetch(
    { toolId, version, openedBy, onSecretUsed }: OpenedTool,
    { request, secret: name }: CallOf<"fetch">,
  ): Promise<ToolRequestAnswer> {
    const tool = runningTool(await this.tools.find(toolId));
    const { secret, secretsSet } = await this.secrets.forRequest(tool, name);
    let wasSecretSent = false;
    try {
      return await this.requestLimits.within(toolId, () =>
        this.internet.send(request, {
          homeNetwork: tool.access["reach-home-network"] === "allowed",
          sites: tool.sites,
          receivedBytes: RECEIVED_BYTES,
          secret,
          secretsSet,
          onSecretSent: () => {
            wasSecretSent = true;
          },
        }),
      );
    } catch (error) {
      if (error instanceof SiteNotNamed && openedBy) {
        await this.refusedSites.record({ toolId, version, openedBy, site: error.site });
      }
      throw error;
    } finally {
      if (secret && wasSecretSent) {
        const { name: used, site } = secret;
        if (openedBy) {
          await this.secrets.recordUse({ toolId, version, openedBy, name: used, site });
        } else onSecretUsed?.({ name: used, site });
      }
    }
  }

  private async readOffice(opened: OpenedTool, read: OfficeRead): Promise<unknown> {
    const tool = await this.allowed(opened, read.call);
    return this.office.answer(read, pickedFor(tool, accessOfCall(read.call).key));
  }

  private async readRepository(opened: OpenedTool, asked: RepositoryRead): Promise<unknown> {
    const tool = await this.allowed(opened, asked.call);
    const picked = pickedFor(tool, accessOfCall(asked.call).key);
    return this.repositories.answer(tool.id, asked, picked);
  }

  private async readThreadsAndAttachments(
    opened: OpenedTool,
    asked: ThreadOrAttachmentRead,
  ): Promise<unknown> {
    const read = async (): Promise<unknown> => {
      const tool = await this.allowed(opened, asked.call);
      return this.threadsAndAttachments.answer(
        asked,
        pickedFor(tool, accessOfCall(asked.call).key),
      );
    };
    return opensAttachment(asked) ? this.openingAttachment.run(opened.toolId, read) : read();
  }

  private async readInstalledApps(
    { toolId }: OpenedTool,
    asked: InstalledAppRead,
  ): Promise<unknown> {
    return this.installedApps.answer(runningTool(await this.tools.find(toolId)), asked);
  }

  /** Whether the user's page may open a record: the one it names isn't looked at, so nothing is said of it. */
  private async openRecord(opened: OpenedTool): Promise<null> {
    if (!opened.openedBy) {
      throw new ToolCallRefused("wrong-call", "A record is opened from the tool's page alone.");
    }
    await this.allowed(opened, "open-record");
    return null;
  }

  /** The tool, refused unless the access the call needs is Allowed. */
  private async allowed(
    { toolId }: OpenedTool,
    call: Parameters<typeof accessOfCall>[0],
  ): Promise<ShelfTool> {
    const tool = runningTool(await this.tools.find(toolId));
    const { key, mayNot } = accessOfCall(call);
    if (tool.access[key] !== "allowed") {
      throw new ToolCallRefused("not-allowed", `This tool may not ${mayNot}.`);
    }
    return tool;
  }

  private async useFiles(opened: OpenedTool, call: ToolFilesCall): Promise<unknown> {
    const { tool, setting } = await this.withSetting(opened.toolId, call.call);
    if (setting === "read-only" && !isReadingFiles(call)) {
      throw new ToolCallRefused("not-allowed", "This tool may only read its files.");
    }
    return this.files.answer(tool, opened, call);
  }

  private async listPeople({ toolId }: OpenedTool): Promise<unknown> {
    const people = await this.questions.peopleOf(toolId);
    return { people: people.map(({ roleKey, name }) => ({ id: roleKey, name })) };
  }

  private ask(
    { toolId, version, openedBy, causes = this.toldCauses.of(toolId) }: OpenedTool,
    { call: _call, ...asked }: CallOf<"ask">,
  ): Promise<unknown> {
    return this.questions.ask({ toolId, version, openedBy, causes }, asked);
  }

  /** The tool with how far the access the call needs is allowed; refused when it is Off. */
  private async withSetting(toolId: string, call: Parameters<typeof accessOfCall>[0]) {
    const tool: ShelfTool = runningTool(await this.tools.find(toolId));
    const { key, mayNot } = accessOfCall(call);
    const setting = tool.access[key];
    if (setting === undefined) {
      throw new ToolCallRefused("not-allowed", `This tool may not ${mayNot}.`);
    }
    return { tool, setting };
  }

  private async read<Answer extends object>(
    { toolId, version }: OpenedTool,
    work: (data: DataOfCall, values: ValuesReader) => Promise<Answer>,
  ): Promise<Answer> {
    const answer = await this.data.read(toolId, version, (data, values) => {
      runningTool(data.tool);
      return work(data, values);
    });
    return answer ?? refuseGone();
  }

  /** Runs `work`, and tells of the change of `names`, or of any value with null, when it made one. */
  private async change(
    { toolId, version, page }: OpenedTool,
    names: readonly string[] | null,
    work: (data: DataOfCall, values: ValuesWriter) => Promise<boolean>,
  ): Promise<boolean> {
    const saved = await this.data.change(
      toolId,
      version,
      (data, values) => {
        runningTool(data.tool);
        return work(data, values);
      },
      this.schedule.now(),
    );
    if (saved === undefined) return refuseGone();
    if (saved) await this.events.publish(new ShelfToolDataChanged(toolId, page, names));
    return saved;
  }
}

async function hasChanged(
  values: ValuesReader,
  name: string,
  ifRevision: number | undefined,
): Promise<boolean> {
  if (ifRevision === undefined) return false;
  return ((await values.value(name))?.revision ?? 0) !== ifRevision;
}
