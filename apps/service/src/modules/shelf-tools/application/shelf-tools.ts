import { randomUUID } from "node:crypto";
import { Injectable, type OnModuleInit } from "@nestjs/common";
import { EventBus } from "../../../platform/events/event-bus.js";
import { Schedule } from "../../../platform/schedule/schedule.js";
import { readDeclaration, type Declaration } from "../domain/declaration.js";
import { referenceProblems } from "../domain/file-references.js";
import { ShelfToolChanged } from "../domain/shelf-tool-events.js";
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
import { ShelfToolRepository, type KeptVersion } from "../ports/shelf-tool-repository.js";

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
      switchedOff: null,
      removed: null,
    };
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
        madeAt: this.schedule.now(),
        madeFrom: null,
      },
    });
    await this.events.publish(new ShelfToolChanged(tool.id));
    return tool;
  }

  /** Saves the next version, made from version `madeFrom`, and puts it in use. */
  change(
    toolId: string,
    madeFrom: number,
    change: VersionChange,
    { author, threadId }: MadeIn,
  ): Promise<ShelfTool> {
    return this.saved(toolId, () =>
      this.repository.addVersion(toolId, (tool, filesInUse) => {
        refuseRemoved(tool);
        refuseUnlessInUse(tool, madeFrom);
        const saved = checkedVersion(filesInUse, change);
        const number = tool.lastVersion + 1;
        return {
          tool: { ...tool, versionInUse: number, lastVersion: number },
          files: saved.files,
          version: {
            number,
            changed: saved.changed,
            filesChanged: saved.filesChanged,
            declaration: saved.declaration,
            author,
            threadId,
            madeAt: this.schedule.now(),
            madeFrom,
          },
        };
      }),
    );
  }

  /** Changes the name, What it does, the icon or the colour; those left out stay. */
  rename(toolId: string, given: Partial<ShelfToolDetails>): Promise<ShelfTool> {
    return this.updated(toolId, (tool) => {
      const { details, problems } = checkedDetails({
        name: given.name ?? tool.name,
        whatItDoes: given.whatItDoes ?? tool.whatItDoes,
        icon: given.icon ?? tool.icon,
        colour: given.colour ?? tool.colour,
      });
      if (problems.length > 0) throw new ShelfToolRefused(problems);
      return { ...tool, ...details };
    });
  }

  /** Puts another kept version in use; the later ones stay. */
  useVersion(toolId: string, version: number): Promise<ShelfTool> {
    return this.updated(toolId, (tool, keptVersions) => {
      if (!keptVersions.includes(version)) throw versionNotKept(version);
      return { ...tool, versionInUse: version };
    });
  }

  /** Switching off a tool that is off keeps who switched it off first. */
  switchOff(toolId: string, by: ShelfToolAuthor): Promise<ShelfTool> {
    return this.updated(toolId, (tool) => ({
      ...tool,
      switchedOff: tool.switchedOff ?? { by, at: this.schedule.now() },
    }));
  }

  switchOn(toolId: string): Promise<ShelfTool> {
    return this.updated(toolId, (tool) => ({ ...tool, switchedOff: null }));
  }

  async remove(toolId: string, by: ShelfToolAuthor): Promise<void> {
    await this.updated(toolId, (tool) => ({
      ...tool,
      removed: { by, at: this.schedule.now() },
    }));
  }

  /** Brings a removed tool back; one already back stays as it is. */
  restore(toolId: string): Promise<ShelfTool> {
    return this.saved(toolId, () =>
      this.repository.update(toolId, (tool) => ({ ...tool, removed: null })),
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

  private updated(
    toolId: string,
    change: (tool: ShelfTool, keptVersions: readonly number[]) => ShelfTool,
  ): Promise<ShelfTool> {
    return this.saved(toolId, () =>
      this.repository.update(toolId, (tool, keptVersions) => {
        refuseRemoved(tool);
        return change(tool, keptVersions);
      }),
    );
  }

  private async saved(
    toolId: string,
    save: () => Promise<ShelfTool | undefined>,
  ): Promise<ShelfTool> {
    const tool = await save();
    if (!tool) throw new ShelfToolNotFound(toolId);
    await this.events.publish(new ShelfToolChanged(toolId));
    return tool;
  }
}

function refuseRemoved(tool: ShelfTool): void {
  if (tool.removed) throw new ShelfToolNotFound(tool.id);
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
  const filesChanged = change.write.length + change.edit.length + change.remove.length;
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
