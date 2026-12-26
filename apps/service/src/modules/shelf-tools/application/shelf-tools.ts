import { randomUUID } from "node:crypto";
import { Injectable, type OnModuleInit } from "@nestjs/common";
import { EventBus } from "../../../platform/events/event-bus.js";
import { Schedule } from "../../../platform/schedule/schedule.js";
import { readDeclaration, type Declaration } from "../domain/declaration.js";
import { referenceProblems } from "../domain/file-references.js";
import {
  dataAsVersionStarts,
  needsOlderData,
  type DataCopy,
  type SavedData,
} from "../domain/saved-data.js";
import { ShelfToolChanged, ShelfToolDataChanged } from "../domain/shelf-tool-events.js";
import { ShelfToolNotFound, ShelfToolRefused } from "../domain/shelf-tool-refused.js";
import {
  checkedDetails,
  deletedForGoodAt,
  LINE_LIMITS,
  lineProblems,
  refuseUnlessInUse,
  type ShelfTool,
  type ShelfToolAuthor,
  type ShelfToolDetails,
} from "../domain/shelf-tool.js";
import { changeFiles, type FilesChange, type ToolFile } from "../domain/tool-files.js";
import { withAccess, type AccessKey, type AccessSetting } from "../domain/tool-access.js";
import {
  ShelfToolRepository,
  type KeptVersion,
  type ToolChange,
  type ToolToChange,
} from "../ports/shelf-tool-repository.js";

export const REMOVED_TOOLS_SWEEP = "delete removed tools for good";

/** Who makes a version, and in which Thread. */
export interface MadeIn {
  readonly author: ShelfToolAuthor;
  readonly threadId: string | null;
}

export interface VersionChange {
  readonly files: FilesChange;
  /** The line saying what changed. */
  readonly changed: string;
}

/** The Tool shelf (spec §2.19): its tools, their versions and files, and the removed ones. */
@Injectable()
export class ShelfTools implements OnModuleInit {
  constructor(
    private readonly repository: ShelfToolRepository,
    private readonly events: EventBus,
    private readonly schedule: Schedule,
  ) {}

  onModuleInit(): void {
    this.schedule.daily(REMOVED_TOOLS_SWEEP, () => this.sweep());
  }

  /** The tools on the shelf, by name. */
  onShelf(): Promise<readonly ShelfTool[]> {
    return this.repository.onShelf();
  }

  /** The removed tools, the one removed last first. */
  removed(): Promise<readonly ShelfTool[]> {
    return this.repository.removed();
  }

  /** A tool on the shelf; one that was removed isn't found. */
  async get(toolId: string): Promise<ShelfTool> {
    const tool = await this.repository.find(toolId);
    if (!tool || tool.removed) throw new ShelfToolNotFound(toolId);
    return tool;
  }

  /** The kept versions of a tool on the shelf, newest first. */
  async versions(toolId: string): Promise<readonly KeptVersion[]> {
    await this.get(toolId);
    return this.repository.versions(toolId);
  }

  async files(toolId: string, version: number): Promise<readonly ToolFile[]> {
    await this.get(toolId);
    const files = await this.repository.files(toolId, version);
    if (files.length === 0) throw versionNotKept(version);
    return files;
  }

  async file(toolId: string, version: number, path: string): Promise<ToolFile> {
    await this.get(toolId);
    const file = await this.repository.file(toolId, version, path);
    if (!file) throw new ShelfToolRefused([`Version ${version} has no file ${path}.`]);
    return file;
  }

  /** Makes a tool, its first version in use at once. */
  async create(
    given: ShelfToolDetails,
    { files: change, changed }: VersionChange,
    { author, threadId }: MadeIn,
  ): Promise<ShelfTool> {
    const { details, problems } = checkedDetails(given);
    const saved = checkedVersion([], { files: change, changed }, problems);
    const tool: ShelfTool = {
      id: randomUUID(),
      ...details,
      versionInUse: 1,
      lastVersion: 1,
      access: {},
      switchedOff: null,
      removed: null,
    };
    const madeAt = this.schedule.now();
    await this.repository.add({
      tool,
      files: saved.files,
      version: {
        number: 1,
        changed: saved.changed,
        filesChanged: saved.filesChanged,
        declaration: saved.declaration,
        author,
        threadId,
        madeAt,
        madeFrom: null,
      },
      data: {
        copyBefore: null,
        values: "stay",
        dataFormat: saved.declaration.dataFormat,
        at: madeAt,
      },
    });
    await this.events.publish(new ShelfToolChanged(tool.id));
    return tool;
  }

  /**
   * Saves the next version, made from version `madeFrom`, and puts it in use. Until versions can
   * wait for the user, what the users allowed the version before ends with it.
   */
  change(
    toolId: string,
    madeFrom: number,
    change: VersionChange,
    { author, threadId }: MadeIn,
  ): Promise<ShelfTool> {
    return this.saved(toolId, () =>
      this.repository.addVersion(toolId, ({ tool, versions, data }, filesInUse) => {
        refuseRemoved(tool);
        refuseUnlessInUse(tool, madeFrom);
        const saved = checkedVersion(filesInUse, change);
        const number = tool.lastVersion + 1;
        const { dataFormat } = saved.declaration;
        if (needsOlderData(data, dataFormat)) {
          throw new ShelfToolRefused([
            `"dataFormat" is ${dataFormat} in tool.json, and the saved data already has format ${data.dataFormat}. A new version reads that format or a higher one.`,
          ]);
        }
        const madeAt = this.schedule.now();
        return {
          tool: { ...tool, versionInUse: number, lastVersion: number, access: {} },
          data: dataAsVersionStarts(
            data,
            declarationInUse(tool, versions),
            { number, dataFormat },
            madeAt,
          ),
          files: saved.files,
          version: {
            number,
            changed: saved.changed,
            filesChanged: saved.filesChanged,
            declaration: saved.declaration,
            author,
            threadId,
            madeAt,
            madeFrom,
          },
        };
      }),
    );
  }

  /** Changes the name, What it does, the icon or the colour; those left out stay. */
  rename(toolId: string, given: Partial<ShelfToolDetails>): Promise<ShelfTool> {
    return this.updated(toolId, ({ tool }) => {
      const { details, problems } = checkedDetails({
        name: given.name ?? tool.name,
        whatItDoes: given.whatItDoes ?? tool.whatItDoes,
        icon: given.icon ?? tool.icon,
        colour: given.colour ?? tool.colour,
      });
      if (problems.length > 0) throw new ShelfToolRefused(problems);
      return { tool: { ...tool, ...details } };
    });
  }

  /**
   * Puts another kept version in use; the later ones stay. One that reads an older shape of the
   * saved data is refused: `useVersionWithData` has the user choose its data.
   */
  useVersion(toolId: string, version: number): Promise<ShelfTool> {
    return this.updated(toolId, ({ tool, versions, data }) => {
      const { dataFormat } = declarationIn(versions, version);
      if (version === tool.versionInUse) return { tool };
      if (needsOlderData(data, dataFormat)) {
        throw new ShelfToolRefused([
          `Version ${version} reads an older shape of the saved data. Only the user chooses which data it starts with, by Use this version on the tool's Versions tab.`,
        ]);
      }
      return {
        tool: { ...tool, versionInUse: version, access: {} },
        data: dataAsVersionStarts(
          data,
          declarationInUse(tool, versions),
          { number: version, dataFormat },
          this.schedule.now(),
        ),
      };
    });
  }

  /**
   * Goes back to a version that reads an older shape of the saved data, which starts with the copy
   * `copyId` or, with null, the data as it is now. The data of before is kept as a copy.
   */
  useVersionWithData(toolId: string, version: number, copyId: string | null): Promise<ShelfTool> {
    return this.updated(toolId, ({ tool, versions, data }) => {
      const { dataFormat } = declarationIn(versions, version);
      if (!needsOlderData(data, dataFormat)) {
        throw new ShelfToolRefused([
          `Version ${version} reads the saved data as it is, so there is nothing to choose.`,
        ]);
      }
      const copy = copyId === null ? undefined : readableCopy(data, copyId, version, dataFormat);
      return {
        tool: { ...tool, versionInUse: version, access: {} },
        data: {
          copyBefore: { kind: "going-back", version },
          values: copy ? { fromCopy: copy.id } : "stay",
          dataFormat: copy?.dataFormat ?? dataFormat,
          at: this.schedule.now(),
        },
      };
    });
  }

  /**
   * Allows the tool what `version`, the one the user read, asks for, refused once another is in use,
   * or takes it back, whichever is. It counts from the tool's next call on.
   */
  setAccess(
    toolId: string,
    version: number,
    key: AccessKey,
    setting: AccessSetting,
  ): Promise<ShelfTool> {
    return this.updated(toolId, ({ tool, versions }) => {
      if (setting !== "off" && version !== tool.versionInUse) {
        throw new ShelfToolRefused([
          `Version ${tool.versionInUse} is in use now. Look at what it asks for, then allow it.`,
        ]);
      }
      if (declarationInUse(tool, versions).access[key] === undefined) {
        throw new ShelfToolRefused([`Version ${tool.versionInUse} doesn't ask for this access.`]);
      }
      return { tool: { ...tool, access: withAccess(tool.access, key, setting) } };
    });
  }

  /** Deletes everything the tool saved, a copy kept; with nothing saved, changes nothing. */
  clearData(toolId: string): Promise<ShelfTool> {
    return this.updated(toolId, ({ tool, versions, data }) => {
      if (data.values === 0) return { tool };
      return {
        tool,
        data: {
          copyBefore: { kind: "clear" },
          values: "go",
          dataFormat: declarationInUse(tool, versions).dataFormat,
          at: this.schedule.now(),
        },
      };
    });
  }

  /** Puts a copy in place of the saved data, itself kept as a copy first. */
  bringBackCopy(toolId: string, copyId: string): Promise<ShelfTool> {
    return this.updated(toolId, ({ tool, versions, data }) => {
      const { dataFormat } = declarationInUse(tool, versions);
      const copy = readableCopy(data, copyId, tool.versionInUse, dataFormat);
      return {
        tool,
        data: {
          copyBefore: { kind: "bring-back" },
          values: { fromCopy: copy.id },
          dataFormat: copy.dataFormat,
          at: this.schedule.now(),
        },
      };
    });
  }

  /** Switching off a tool that is off keeps who switched it off first. */
  switchOff(toolId: string, by: ShelfToolAuthor): Promise<ShelfTool> {
    return this.updated(toolId, ({ tool }) => ({
      tool: { ...tool, switchedOff: tool.switchedOff ?? { by, at: this.schedule.now() } },
    }));
  }

  switchOn(toolId: string): Promise<ShelfTool> {
    return this.updated(toolId, ({ tool }) => ({ tool: { ...tool, switchedOff: null } }));
  }

  /** A removed tool loses its access, so one restored is allowed anew. */
  async remove(toolId: string, by: ShelfToolAuthor): Promise<void> {
    await this.updated(toolId, ({ tool }) => ({
      tool: { ...tool, access: {}, removed: { by, at: this.schedule.now() } },
    }));
  }

  /** Brings a removed tool back; one already back stays as it is. */
  restore(toolId: string): Promise<ShelfTool> {
    return this.saved(toolId, () =>
      this.repository.update(toolId, ({ tool }) => ({ tool: { ...tool, removed: null } })),
    );
  }

  async deleteForGood(toolId: string): Promise<void> {
    if (!(await this.repository.deleteRemoved(toolId))) throw new ShelfToolNotFound(toolId);
    await this.events.publish(new ShelfToolChanged(toolId));
  }

  private async sweep(): Promise<void> {
    const now = this.schedule.now();
    const keptFor = deletedForGoodAt(now).getTime() - now.getTime();
    const deleted = await this.repository.deleteRemovedBefore(new Date(now.getTime() - keptFor));
    for (const toolId of deleted) await this.events.publish(new ShelfToolChanged(toolId));
    await this.repository.deleteUnusedContents();
  }

  private updated(toolId: string, change: (now: ToolToChange) => ToolChange): Promise<ShelfTool> {
    return this.saved(toolId, () =>
      this.repository.update(toolId, (now) => {
        refuseRemoved(now.tool);
        return change(now);
      }),
    );
  }

  private async saved(
    toolId: string,
    save: () => Promise<ToolChange | undefined>,
  ): Promise<ShelfTool> {
    const change = await save();
    if (!change) throw new ShelfToolNotFound(toolId);
    await this.events.publish(new ShelfToolChanged(toolId));
    if (change.data) await this.events.publish(new ShelfToolDataChanged(toolId, null, null));
    return change.tool;
  }
}

function refuseRemoved(tool: ShelfTool): void {
  if (tool.removed) throw new ShelfToolNotFound(tool.id);
}

function declarationIn(versions: ToolToChange["versions"], version: number): Declaration {
  const declaration = versions.get(version);
  if (!declaration) throw versionNotKept(version);
  return declaration;
}

function declarationInUse(tool: ShelfTool, versions: ToolToChange["versions"]): Declaration {
  return declarationIn(versions, tool.versionInUse);
}

/** The copy, refused when it isn't kept or its shape is newer than the version reads. */
function readableCopy(
  data: SavedData,
  copyId: string,
  version: number,
  dataFormat: number,
): DataCopy {
  const copy = data.copies.find(({ id }) => id === copyId);
  if (!copy) throw new ShelfToolRefused(["This copy isn't kept any more."]);
  if (copy.dataFormat > dataFormat) {
    throw new ShelfToolRefused([
      `Version ${version} can't read this copy, as a later version saved it in a newer shape.`,
    ]);
  }
  return copy;
}

function versionNotKept(version: number): ShelfToolRefused {
  return new ShelfToolRefused([`Version ${version} isn't among the versions kept.`]);
}

interface CheckedVersion {
  readonly files: readonly ToolFile[];
  readonly changed: string;
  readonly filesChanged: number;
  readonly declaration: Declaration;
}

/** What the change makes of `files`, or `ShelfToolRefused` with every problem, `earlier` first. */
function checkedVersion(
  files: readonly ToolFile[],
  { files: change, changed: given }: VersionChange,
  earlier: readonly string[] = [],
): CheckedVersion {
  const changed = given.trim();
  const filesChanged =
    change.write.length + change.edit.length + change.remove.length + (change.fetched?.length ?? 0);
  const problems = [
    ...earlier,
    ...lineProblems("The line saying what changed", changed, LINE_LIMITS.changed),
    ...(filesChanged === 0 ? ["The change writes, edits and deletes no file."] : []),
  ];
  let after: readonly ToolFile[];
  try {
    after = changeFiles(files, change);
  } catch (error) {
    if (error instanceof ShelfToolRefused) {
      throw new ShelfToolRefused([...problems, ...error.reasons]);
    }
    throw error;
  }
  const read = readDeclaration(after);
  if (!read.declaration) problems.push(...read.problems);
  problems.push(...referenceProblems(after));
  if (problems.length > 0 || !read.declaration) throw new ShelfToolRefused(problems);
  return { files: after, changed, filesChanged, declaration: read.declaration };
}
