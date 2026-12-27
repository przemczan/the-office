import { randomUUID } from "node:crypto";
import { Injectable, type OnModuleInit } from "@nestjs/common";
import { EventBus } from "../../../platform/events/event-bus.js";
import { Schedule } from "../../../platform/schedule/schedule.js";
import { readDeclaration, type Declaration } from "../domain/declaration.js";
import { referenceProblems } from "../domain/file-references.js";
import { scriptInHtmlProblems } from "../domain/scripts-in-html.js";
import {
  dataAsVersionStarts,
  needsOlderData,
  type DataCopy,
  type SavedData,
} from "../domain/saved-data.js";
import { authorWords } from "../domain/author-words.js";
import {
  ShelfToolChanged,
  ShelfToolDataChanged,
  ShelfToolRecordChanged,
  ShelfToolTokenLimitRaised,
} from "../domain/shelf-tool-events.js";
import { ShelfToolNotFound, ShelfToolRefused } from "../domain/shelf-tool-refused.js";
import {
  changedSites,
  chosenSites,
  sitesBeyond,
  sitesInUse,
  type AllowedSites,
  type SitesBeyond,
  type SitesChange,
} from "../domain/named-sites.js";
import {
  installedAppsOfAllowed,
  readingsOfApp,
  withRowInstalledApps,
  type ToolInstalledApps,
} from "../domain/row-installed-apps.js";
import type { AppReading } from "../domain/installed-app-read.js";
import {
  peopleOfAllowed,
  refuseUnlessAskable,
  withRowPeople,
  type ToolPeople,
} from "../domain/row-people.js";
import {
  projectsOfAllowed,
  withRowProjects,
  type RowProjects,
  type ToolProjects,
} from "../domain/row-projects.js";
import {
  checkedDetails,
  deletedForGoodAt,
  LINE_LIMITS,
  lineProblems,
  refuseUnlessNewest,
  withNextDue,
  type BackgroundStopReason,
  type ShelfTool,
  type ShelfToolAuthor,
  type ShelfToolDetails,
  type UserMention,
} from "../domain/shelf-tool.js";
import {
  changeFiles,
  type FilesChange,
  type ListedFile,
  type ToolFile,
} from "../domain/tool-files.js";
import {
  countedFor,
  givenByPerson,
  type AccessToGive,
  type GivenByPerson,
} from "../domain/access-by-person.js";
import { accessGiven, giversOfAllowed, withGiver } from "../domain/access-given.js";
import {
  askedBeyond,
  narrowedTo,
  withAccess,
  SCHEDULE_ACCESS,
  type AccessKey,
  type AccessSetting,
} from "../domain/tool-access.js";
import { refuseWithoutTokenLimit } from "../domain/token-limit.js";
import type { AskablePerson } from "../domain/tool-question.js";
import {
  declaredSecret,
  secretValueProblem,
  unusableSecrets,
  type SecretsChange,
  type SetSecret,
} from "../domain/tool-secret.js";
import { chosenSchedule, type ToolSchedule } from "../domain/tool-schedule.js";
import {
  makerLacks,
  withOlderData,
  withoutOlderData,
  withoutSecretsLack,
  withSecretsLack,
  type MakerRights,
  type WaitReason,
} from "../domain/version-review.js";
import { OfficePeople } from "../ports/office-people.js";
import {
  ShelfToolRepository,
  type KeptVersion,
  type ToolChange,
  type ToolToChange,
  type VersionToUse,
} from "../ports/shelf-tool-repository.js";

/** The line saying what changed in a version 1. */
export const FIRST_VERSION = "The first version.";
/** A change of the version in use, which allows no version that waited. */
const NO_VERSION = { allowsVersion: false } as const;
/** A review, which allows the version it puts in use. */
const WAITING_VERSION = { allowsVersion: true } as const;
export const REMOVED_TOOLS_SWEEP = "delete removed tools for good";

/** Who makes a version, and in which Thread. */
export interface MadeIn {
  readonly author: ShelfToolAuthor;
  readonly threadId: string | null;
  readonly rights: MakerRights;
}

/** What a user chose as they reviewed a version. */
export interface VersionReview {
  /** Each access they set; one left out stays as it is. */
  readonly access: Readonly<Partial<Record<AccessKey, AccessSetting | undefined>>>;
  /** What they picked for each row not Off then; one left out stays as it is. */
  readonly projects?: Readonly<Partial<Record<AccessKey, RowProjects | undefined>>>;
  /** The Installed apps they picked for each row that takes them; one left out stays as it is. */
  readonly installedApps?: Readonly<Partial<Record<AccessKey, readonly string[] | undefined>>>;
  /** The people they picked for each row that takes them; one left out stays as it is. */
  readonly people?: Readonly<Partial<Record<AccessKey, readonly string[] | undefined>>>;
  /** The daily token limit; left out, the tool's own. */
  readonly tokenLimit?: number | undefined;
  /** The sites they allow; left out, those `sitesInUse` gives. */
  readonly sites?: AllowedSites | undefined;
  /** The times it runs at; left out, the tool's own, else those the version suggests. */
  readonly schedule?: ToolSchedule | undefined;
  /** Which data a version that reads an older shape starts with: a copy, or with null the data now. */
  readonly data?: { readonly copyId: string | null } | undefined;
}

export interface VersionChange {
  readonly files: FilesChange;
  /** The line saying what changed. */
  readonly changed: string;
}

/** A version that waits for the user's review, as what lists it apart from the shelf reads it. */
export interface WaitingToolVersion {
  readonly tool: ShelfTool;
  readonly version: number;
  readonly madeAt: Date;
  /** What it asks for beyond what the tool is allowed now. */
  readonly asksFor: readonly AccessKey[];
  /** The sites it asks for beyond those the tool may reach now. */
  readonly asksForSites: SitesBeyond;
  /** Why else it waits, with who made it or went back to it in words. */
  readonly waitsFor: readonly (
    | Exclude<WaitReason, { kind: "older-data" }>
    | { readonly kind: "older-data"; readonly by: string }
  )[];
}

/** A tool that may read one Installed app, and what of it. */
export interface ToolReadingApp {
  readonly tool: ShelfTool;
  readonly readings: Readonly<Record<AppReading, boolean>>;
}

/** The Tool shelf (spec §2.19): its tools, their versions and files, and the removed ones. */
@Injectable()
export class ShelfTools implements OnModuleInit {
  constructor(
    private readonly repository: ShelfToolRepository,
    private readonly people: OfficePeople,
    private readonly events: EventBus,
    private readonly schedule: Schedule,
  ) {}

  async onModuleInit(): Promise<void> {
    this.schedule.daily(REMOVED_TOOLS_SWEEP, () => this.sweep());
    await this.holdToNamedSites();
  }

  /**
   * Holds each tool to the sites its version in use names. Only the release before, which knows none,
   * puts such a version in use without them, and The Office was rolled back to it and starts anew.
   */
  private async holdToNamedSites(): Promise<void> {
    const kept = [...(await this.repository.onShelf()), ...(await this.repository.removed())];
    for (const { id, sites, versionInUse } of kept) {
      if (sites !== null || versionInUse === null) continue;
      await this.repository.update(id, ({ tool, versions }) => ({
        tool: { ...tool, sites: sitesInUse(declarationInUse(tool, versions).sites, tool.sites) },
      }));
    }
  }

  /** The tools on the shelf, by name. */
  onShelf(): Promise<readonly ShelfTool[]> {
    return this.repository.onShelf();
  }

  /** The tools on the shelf that may read this Installed app, by name. */
  async readingApp(appId: string): Promise<readonly ToolReadingApp[]> {
    return (await this.onShelf())
      .map((tool) => ({ tool, readings: readingsOfApp(tool, appId) }))
      .filter(({ readings }) => readings.status || readings.logs);
  }

  /** Who a user may pick for a tool to ask, by name. */
  askablePeople(): Promise<readonly AskablePerson[]> {
    return this.people.askable();
  }

  /** The removed tools, the one removed last first. */
  removed(): Promise<readonly ShelfTool[]> {
    return this.repository.removed();
  }

  /** The versions that wait for the user's review, of the tools on the shelf, made first first. */
  async waitingVersions(): Promise<readonly WaitingToolVersion[]> {
    const waiting = await this.repository.waiting();
    return waiting.map(({ tool, version, versions }) => {
      const { number, madeAt, declaration, waitsFor } = version;
      const counted = countedFor(tool, versions, number, version);
      return {
        tool,
        version: number,
        madeAt,
        asksFor: askedBeyond(declaration.access, counted.access),
        asksForSites: sitesBeyond(declaration.sites, counted.sites),
        waitsFor: waitsFor.map((reason) =>
          reason.kind === "older-data" ? { ...reason, by: authorWords(reason.by) } : reason,
        ),
      };
    });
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
    return keptFiles(await this.repository.files(toolId, version), version);
  }

  /** The version's files by path and size, without what is in them. */
  async listedFiles(toolId: string, version: number): Promise<readonly ListedFile[]> {
    await this.get(toolId);
    return keptFiles(await this.repository.listedFiles(toolId, version), version);
  }

  async file(toolId: string, version: number, path: string): Promise<ToolFile> {
    await this.get(toolId);
    const file = await this.repository.file(toolId, version, path);
    if (!file) throw new ShelfToolRefused([`Version ${version} has no file ${path}.`]);
    return file;
  }

  /**
   * Makes a tool, its first version in use at once unless it waits for the user. `example` is the
   * key of the example it is made from.
   */
  async create(
    given: ShelfToolDetails,
    { files: change, changed }: VersionChange,
    { author, threadId, rights }: MadeIn,
    example: string | null = null,
  ): Promise<ShelfTool> {
    const { details, problems } = checkedDetails(given);
    const saved = checkedVersion([], { files: change, changed }, problems);
    const asked = saved.declaration.access;
    const waitsFor = makerLacks(asked, rights, {});
    const waits = waitsFor.length > 0 || askedBeyond(asked, {}).length > 0;
    const tool: ShelfTool = {
      id: randomUUID(),
      ...details,
      example,
      versionInUse: waits ? null : 1,
      waitingVersion: waits ? 1 : null,
      lastVersion: 1,
      access: {},
      projects: {},
      installedApps: {},
      people: {},
      accessGivers: {},
      siteGivers: {},
      tokenLimit: null,
      sites: waits ? null : sitesInUse(saved.declaration.sites, null),
      switchedOff: null,
      removed: null,
      backgroundStopped: null,
      backgroundResumedAt: null,
      schedule: null,
      scheduleNextDueAt: null,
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
        waitsFor,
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
   * Saves the next version, made from version `madeFrom`, and puts it in use, or leaves it waiting
   * for the user in place of the one that waited (spec §2.19, "A version that waits for you").
   */
  change(
    toolId: string,
    madeFrom: number,
    change: VersionChange,
    { author, threadId, rights }: MadeIn,
  ): Promise<ShelfTool> {
    return this.saved(toolId, () =>
      this.repository.addVersion(toolId, (now, filesBefore) => {
        const { tool, data, secrets } = now;
        refuseRemoved(tool);
        refuseUnlessNewest(tool, madeFrom);
        const saved = checkedVersion(filesBefore, change);
        const { declaration } = saved;
        const number = tool.lastVersion + 1;
        const madeAt = this.schedule.now();
        const reasons: readonly WaitReason[] = [
          ...makerLacks(declaration.access, rights, tool.installedApps),
          ...(madeFrom === tool.waitingVersion
            ? [{ kind: "made-from-waiting", version: madeFrom } as const]
            : []),
        ];
        const waitsFor = withSecretsSet(
          needsOlderData(data, declaration.dataFormat) ? withOlderData(reasons, author) : reasons,
          secrets,
          author,
        );
        const placed = putInUseOrWaiting(
          { ...now, tool: { ...tool, lastVersion: number } },
          number,
          { declaration, waitsFor, author, madeFrom, allowed: null },
          author,
          madeAt,
        );
        return {
          ...placed,
          tool: withNextDue(tool, placed.tool, madeAt),
          files: saved.files,
          version: {
            number,
            changed: saved.changed,
            filesChanged: saved.filesChanged,
            declaration,
            author,
            threadId,
            madeAt,
            madeFrom,
            waitsFor,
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
   * Puts another kept version in use; the later ones stay. One that needs a review is left waiting
   * when a person asks for it, and refused to a user, who reviews it with `useReviewed`.
   */
  useVersion(toolId: string, version: number, by: ShelfToolAuthor): Promise<ShelfTool> {
    return this.updated(toolId, (now) => {
      const { tool, versions, data, secrets } = now;
      const kept = keptVersion(versions, version);
      if (version === tool.versionInUse) return { tool };
      const older = needsOlderData(data, kept.declaration.dataFormat);
      const waitsFor = withSecretsSet(
        older ? withOlderData(kept.waitsFor, by) : withoutOlderData(kept.waitsFor),
        secrets,
        by,
      );
      const at = this.schedule.now();
      const change = putInUseOrWaiting(now, version, { ...kept, waitsFor }, by, at);
      if (change.tool.waitingVersion !== version) return change;
      if (by.kind === "user") {
        throw new ShelfToolRefused([
          `Version ${version} is used once you reviewed it, on the tool's page.`,
        ]);
      }
      return { ...change, waits: { version, for: waitsFor } };
    });
  }

  /** Puts a version in use as `by` chose on its review; nothing is left to wait for in it. */
  async useReviewed(
    toolId: string,
    version: number,
    review: VersionReview,
    by: ShelfToolAuthor,
  ): Promise<ShelfTool> {
    const askable = await this.askableKeys();
    return this.giving(toolId, by, WAITING_VERSION, (now) => {
      // What the version's own makers gave is the user's to choose again: left out, it is taken away.
      const kept = keptVersion(now.versions, version);
      const tool = countedFor(now.tool, now.versions, version, kept);
      return this.reviewed({ ...now, tool }, version, review, askable);
    });
  }

  /**
   * Gives the version in use, or the one that waits and is then put in use, what a person may give
   * it (spec §2.19, "A person who gives access"). The caller checked that the Projects and the
   * Installed apps are there.
   */
  async giveAsPerson(
    toolId: string,
    version: number,
    toGive: AccessToGive,
    { author, rights }: Pick<MadeIn, "author" | "rights">,
  ): Promise<ShelfTool> {
    if (author.kind !== "person") throw new Error("A user gives access with useReviewed.");
    const { roleKey } = author;
    return this.updated(toolId, (now) => {
      const given = givenByPerson(now, version, toGive, { roleKey, rights });
      return version === now.tool.waitingVersion
        ? // They pick no people, so none need to be askable.
          this.recorded(now, this.reviewed(now, version, given, new Set()), author, WAITING_VERSION)
        : this.recorded(now, withMoreAccess(now, version, given), author, NO_VERSION);
    });
  }

  /** Leaves the version that waits in the list, unused, so the one in use goes on alone. */
  keepUnused(toolId: string, version: number): Promise<ShelfTool> {
    return this.updated(toolId, ({ tool }) => {
      if (tool.versionInUse === null) {
        throw new ShelfToolRefused(["No version of this tool is in use yet, so none goes on."]);
      }
      return { tool: version === tool.waitingVersion ? { ...tool, waitingVersion: null } : tool };
    });
  }

  /**
   * Gives the tool what `version`, the one the user read, asks for, refused once another is in use.
   * It counts from the tool's next call on. `tokenLimit` left out, the tool keeps its own.
   */
  giveAccess(
    toolId: string,
    version: number,
    key: AccessKey,
    setting: Exclude<AccessSetting, "off">,
    by: ShelfToolAuthor,
    tokenLimit?: number,
  ): Promise<ShelfTool> {
    return this.withTokenLimit(
      toolId,
      (raise) => this.giving(toolId, by, NO_VERSION, raise),
      ({ tool, versions }) => {
        refuseUnlessInUse(tool, version);
        const { declaration } = keptVersion(versions, version);
        if (declaration.access[key] === undefined) throw notAskedFor(version);
        const access = withAccess(tool.access, declaration.access, key, setting);
        const given = { ...tool, access, tokenLimit: tokenLimit ?? tool.tokenLimit };
        refuseWithoutTokenLimit(given);
        return { tool: withTimes(given, declaration) };
      },
    );
  }

  /** Takes an access back, whichever version is in use; the next call for it is refused. */
  takeBackAccess(toolId: string, key: AccessKey): Promise<ShelfTool> {
    return this.updated(toolId, ({ tool }) => {
      const { [key]: _takenBack, ...access } = tool.access;
      return {
        tool: {
          ...tool,
          access,
          projects: projectsOfAllowed(tool.projects, access),
          installedApps: installedAppsOfAllowed(tool.installedApps, access),
          people: peopleOfAllowed(tool.people, access),
          accessGivers: giversOfAllowed(tool.accessGivers, access),
        },
      };
    });
  }

  /** Picks the same Projects for each of these rows, counting from the tool's next call on. */
  setProjects(
    toolId: string,
    keys: readonly AccessKey[],
    picked: RowProjects,
    by: ShelfToolAuthor,
  ): Promise<ShelfTool> {
    return this.giving(toolId, by, NO_VERSION, ({ tool }) => ({
      tool: {
        ...tool,
        projects: keys.reduce(
          (projects, key) => withRowProjects(projects, tool.access, key, picked),
          tool.projects,
        ),
      },
    }));
  }

  /** Picks the Installed apps of this row, counting from the tool's next call on. */
  setInstalledApps(
    toolId: string,
    key: AccessKey,
    picked: readonly string[],
    by: ShelfToolAuthor,
  ): Promise<ShelfTool> {
    return this.giving(toolId, by, NO_VERSION, ({ tool }) => ({
      tool: {
        ...tool,
        installedApps: withRowInstalledApps(tool.installedApps, tool.access, key, picked),
      },
    }));
  }

  /**
   * Picks the people of this row, each one a tool may ask, counting from the tool's next call on. One
   * picked before who can't be asked now may stay picked.
   */
  async setPeople(
    toolId: string,
    key: AccessKey,
    picked: readonly string[],
    by: ShelfToolAuthor,
  ): Promise<ShelfTool> {
    const askable = await this.askableKeys();
    return this.giving(toolId, by, NO_VERSION, ({ tool }) => {
      refuseUnlessAskable(picked, tool.people[key], askable);
      return {
        tool: { ...tool, people: withRowPeople(tool.people, tool.access, key, picked) },
      };
    });
  }

  /** Sets the tokens it may use on an office day, today included. */
  setTokenLimit(toolId: string, tokenLimit: number): Promise<ShelfTool> {
    return this.withTokenLimit(
      toolId,
      (raise) => this.updated(toolId, raise),
      ({ tool }) => ({ tool: { ...tool, tokenLimit } }),
    );
  }

  /**
   * Allows or not one site of those `version`, the one the user read, names or goes on with, the others
   * as they are now; or allows the whole internet, for a version that names none.
   */
  setSites(
    toolId: string,
    version: number,
    change: SitesChange,
    by: ShelfToolAuthor,
  ): Promise<ShelfTool> {
    return this.giving(toolId, by, NO_VERSION, ({ tool, versions }) => {
      refuseUnlessInUse(tool, version);
      const { sites: named } = keptVersion(versions, version).declaration;
      return { tool: { ...tool, sites: changedSites(named, tool.sites, change, version) } };
    });
  }

  /**
   * Keeps the value a user typed for a secret of `version`, the one they read, for that version's
   * site and header alone (spec §2.19.1, "Secrets"). It counts from the tool's next request on.
   */
  setSecret(
    toolId: string,
    version: number,
    { name, value }: { readonly name: string; readonly value: string },
    by: UserMention,
  ): Promise<ShelfTool> {
    const problem = secretValueProblem(value);
    if (problem !== undefined) return Promise.reject(new ShelfToolRefused([problem]));
    return this.updated(toolId, ({ tool, versions }) => {
      refuseUnlessInUse(tool, version);
      const named = declaredSecret(keptVersion(versions, version).declaration.secrets, name);
      if (!named) throw new ShelfToolRefused([`Version ${version} names no secret ${name}.`]);
      const { site, header, before } = named;
      const kept = { name, site, header, before, value, setBy: by, setAt: this.schedule.now() };
      return { tool, secrets: { deleted: [], kept } };
    });
  }

  /** Deletes a secret's value; one that isn't set stays so. */
  removeSecret(toolId: string, name: string): Promise<ShelfTool> {
    return this.updated(toolId, ({ tool }) => ({ tool, secrets: { deleted: [name] } }));
  }

  /** Sets the times it runs at, counted from now; the access to run at them stays as it is. */
  setSchedule(toolId: string, schedule: ToolSchedule): Promise<ShelfTool> {
    return this.updated(toolId, ({ tool, versions }) => ({
      tool: withChosenTimes(tool, declarationInUse(tool, versions), schedule),
    }));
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
      const copy = readableCopy(data, copyId, dataFormat);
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

  /** Stops the background part until a user starts it again; one stopped already keeps its reason. */
  stopBackground(toolId: string, why: BackgroundStopReason): Promise<ShelfTool> {
    return this.updated(toolId, ({ tool }) => ({
      tool: {
        ...tool,
        backgroundStopped: tool.backgroundStopped ?? { why, at: this.schedule.now() },
      },
    }));
  }

  /** Starts a stopped background part again, counting its runs afresh. */
  startBackgroundAgain(toolId: string): Promise<ShelfTool> {
    return this.updated(toolId, ({ tool }) => ({
      tool: tool.backgroundStopped
        ? { ...tool, backgroundStopped: null, backgroundResumedAt: this.schedule.now() }
        : tool,
    }));
  }

  /** A removed tool loses its access and its secrets, so one restored is allowed anew. */
  async remove(toolId: string, by: ShelfToolAuthor): Promise<void> {
    await this.updated(toolId, ({ tool, secrets }) => ({
      secrets: { deleted: secrets.map(({ name }) => name) },
      tool: {
        ...tool,
        access: {},
        projects: {},
        installedApps: {},
        people: {},
        accessGivers: {},
        siteGivers: {},
        tokenLimit: null,
        sites: tool.sites && [],
        removed: { by, at: this.schedule.now() },
      },
    }));
  }

  /** Brings a removed tool back; one already back stays as it is. */
  restore(toolId: string): Promise<ShelfTool> {
    return this.saved(toolId, () =>
      // Its access went as it was removed, so it runs on no schedule.
      this.repository.update(toolId, ({ tool }) => ({ tool: { ...tool, removed: null } })),
    );
  }

  async deleteForGood(toolId: string): Promise<void> {
    if (!(await this.repository.deleteRemoved(toolId))) throw new ShelfToolNotFound(toolId);
    await this.events.publish(new ShelfToolChanged(toolId));
  }

  private async askableKeys(): Promise<ReadonlySet<string>> {
    return new Set((await this.people.askable()).map(({ roleKey }) => roleKey));
  }

  /** What the user chose for a version that reads an older shape; any other has no choice. */
  private dataChosen(
    data: SavedData,
    version: number,
    dataFormat: number,
    chosen: VersionReview["data"],
  ): Pick<ToolChange, "data"> {
    if (!needsOlderData(data, dataFormat)) {
      if (chosen === undefined) return {};
      throw new ShelfToolRefused([
        `Version ${version} reads the saved data as it is, so there is nothing to choose.`,
      ]);
    }
    if (chosen === undefined) {
      throw new ShelfToolRefused([
        `Version ${version} reads an older shape of the saved data. Choose which data it starts with.`,
      ]);
    }
    const copy = chosen.copyId === null ? undefined : readableCopy(data, chosen.copyId, dataFormat);
    return {
      data: {
        copyBefore: { kind: "going-back", version },
        values: copy ? { fromCopy: copy.id } : "stay",
        dataFormat: copy?.dataFormat ?? dataFormat,
        at: this.schedule.now(),
      },
    };
  }

  private async sweep(): Promise<void> {
    const now = this.schedule.now();
    const keptFor = deletedForGoodAt(now).getTime() - now.getTime();
    const deleted = await this.repository.deleteRemovedBefore(new Date(now.getTime() - keptFor));
    for (const toolId of deleted) await this.events.publish(new ShelfToolChanged(toolId));
    await this.repository.deleteUnusedContents();
  }

  /** A change that may give the tool a higher daily token limit, which is told. */
  private async withTokenLimit(
    toolId: string,
    save: (change: (now: ToolToChange) => ToolChange) => Promise<ShelfTool>,
    change: (now: ToolToChange) => ToolChange,
  ): Promise<ShelfTool> {
    let before: number | null = null;
    const tool = await save((now) => {
      before = now.tool.tokenLimit;
      return change(now);
    });
    if (before !== null && (tool.tokenLimit ?? 0) > before) {
      await this.events.publish(new ShelfToolTokenLimitRaised(toolId));
    }
    return tool;
  }

  /** The tool with a version in use as its review chose. */
  private reviewed(
    now: ToolToChange,
    version: number,
    {
      access: set,
      projects: picked = {},
      installedApps: apps = {},
      people: pickedPeople = {},
      tokenLimit,
      sites,
      schedule,
      data: chosen,
    }: VersionReview,
    askable: ReadonlySet<string>,
  ): ToolChange {
    const { tool, versions, data } = now;
    const { declaration } = keptVersion(versions, version);
    if (version === tool.versionInUse) {
      throw new ShelfToolRefused([
        `Version ${version} is in use already. Change what it may do on its Access tab.`,
      ]);
    }
    let { access } = tool;
    for (const [key, setting] of Object.entries(set) as [AccessKey, AccessSetting][]) {
      if (declaration.access[key] === undefined) throw notAskedFor(version);
      access = withAccess(access, declaration.access, key, setting);
    }
    let projects: ToolProjects = projectsOfAllowed(tool.projects, access);
    for (const [key, ofRow] of Object.entries(picked) as [AccessKey, RowProjects][]) {
      projects = withRowProjects(projects, access, key, ofRow);
    }
    let installedApps: ToolInstalledApps = installedAppsOfAllowed(tool.installedApps, access);
    for (const [key, ofRow] of Object.entries(apps) as [AccessKey, readonly string[]][]) {
      installedApps = withRowInstalledApps(installedApps, access, key, ofRow);
    }
    let people: ToolPeople = peopleOfAllowed(tool.people, access);
    for (const [key, ofRow] of Object.entries(pickedPeople) as [AccessKey, readonly string[]][]) {
      refuseUnlessAskable(ofRow, tool.people[key], askable);
      people = withRowPeople(people, access, key, ofRow);
    }
    const limited = { access, tokenLimit: tokenLimit ?? tool.tokenLimit };
    refuseWithoutTokenLimit(limited);
    const change = inUse(
      { ...now, tool: { ...tool, ...limited, projects, installedApps, people } },
      version,
      declaration,
      this.schedule.now(),
    );
    const reviewed: ShelfTool =
      sites === undefined
        ? change.tool
        : {
            ...change.tool,
            sites: chosenSites(declaration.sites, change.tool.sites, sites, version),
          };
    return {
      ...change,
      tool: withTimes(
        schedule === undefined ? reviewed : withChosenTimes(reviewed, declaration, schedule),
        declaration,
      ),
      ...this.dataChosen(data, version, declaration.dataFormat, chosen),
      waits: { version, for: [] },
    };
  }

  /** A change that may give the tool more, which its record and its rows name `by` for. */
  private giving(
    toolId: string,
    by: ShelfToolAuthor,
    allows: { readonly allowsVersion: boolean },
    change: (now: ToolToChange) => ToolChange,
  ): Promise<ShelfTool> {
    return this.updated(toolId, (now) => this.recorded(now, change(now), by, allows));
  }

  private recorded(
    now: ToolToChange,
    changed: ToolChange,
    by: ShelfToolAuthor,
    { allowsVersion }: { readonly allowsVersion: boolean },
  ): ToolChange {
    const giver = { by, at: this.schedule.now() };
    const { versionInUse } = changed.tool;
    // What a user allows with a version is theirs from then on, also where its maker had given it.
    const before =
      allowsVersion && by.kind === "user" && versionInUse !== null
        ? countedFor(now.tool, now.versions, versionInUse, keptVersion(now.versions, versionInUse))
        : now.tool;
    const given = accessGiven(before, changed.tool, giver, allowsVersion);
    return given ? { ...changed, tool: withGiver(changed.tool, given), given } : changed;
  }

  private updated(toolId: string, change: (now: ToolToChange) => ToolChange): Promise<ShelfTool> {
    return this.saved(toolId, () =>
      this.repository.update(toolId, (now) => {
        refuseRemoved(now.tool);
        const changed = change(now);
        return { ...changed, tool: withNextDue(now.tool, changed.tool, this.schedule.now()) };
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
    if (change.given) await this.events.publish(new ShelfToolRecordChanged(toolId));
    if (change.data) await this.events.publish(new ShelfToolDataChanged(toolId, null, null));
    return change.tool;
  }
}

function refuseRemoved(tool: ShelfTool): void {
  if (tool.removed) throw new ShelfToolNotFound(tool.id);
}

function refuseUnlessInUse({ versionInUse }: ShelfTool, version: number): void {
  if (version === versionInUse) return;
  throw new ShelfToolRefused([
    versionInUse === null
      ? "No version is in use yet. Review the one that waits."
      : `Version ${versionInUse} is in use now. Look at what it asks for, then allow it.`,
  ]);
}

/** The version in use with what a person gave it, on top of what it has. */
function withMoreAccess(
  { tool, versions }: ToolToChange,
  version: number,
  { access, projects, installedApps, sites }: GivenByPerson,
): ToolChange {
  const { declaration } = keptVersion(versions, version);
  const given: ShelfTool = {
    ...tool,
    access: { ...tool.access, ...access },
    projects: { ...tool.projects, ...projects },
    installedApps: { ...tool.installedApps, ...installedApps },
    sites:
      sites === undefined ? tool.sites : chosenSites(declaration.sites, tool.sites, sites, version),
  };
  return { tool: withTimes(given, declaration) };
}

function keptVersion(versions: ToolToChange["versions"], version: number): VersionToUse {
  const kept = versions.get(version);
  if (!kept) throw versionNotKept(version);
  return kept;
}

function declarationInUse(tool: ShelfTool, versions: ToolToChange["versions"]): Declaration {
  if (tool.versionInUse === null) {
    throw new ShelfToolRefused(["No version of this tool is in use yet."]);
  }
  return keptVersion(versions, tool.versionInUse).declaration;
}

/**
 * With a secret set, a version a person puts forward waits, whoever they are, as none may use it
 * themselves; a user's own choice of version isn't held back by it.
 */
function withSecretsSet(
  reasons: readonly WaitReason[],
  set: readonly SetSecret[],
  by: ShelfToolAuthor,
): readonly WaitReason[] {
  if (set.length === 0) return withoutSecretsLack(reasons);
  return by.kind === "person" ? withSecretsLack(reasons) : reasons;
}

/**
 * The version in use, or waiting when it has a reason to or asks for more access or sites than allowed.
 * When a person puts it forward, what its own makers gave doesn't count as allowed.
 */
function putInUseOrWaiting(
  now: ToolToChange,
  version: number,
  kept: VersionToUse,
  by: ShelfToolAuthor,
  at: Date,
): ToolChange {
  const { declaration, waitsFor } = kept;
  const { access, sites } =
    by.kind === "person" ? countedFor(now.tool, now.versions, version, kept) : now.tool;
  return waitsFor.length > 0 ||
    askedBeyond(declaration.access, access).length > 0 ||
    sitesBeyond(declaration.sites, sites).length > 0
    ? { tool: { ...now.tool, waitingVersion: version } }
    : inUse(now, version, declaration, at);
}

/** The version in use, with no more access than it asks for, and none waiting. */
function inUse(
  { tool, versions, data, secrets }: ToolToChange,
  version: number,
  { access, dataFormat, sites, secrets: declared }: Declaration,
  at: Date,
): ToolChange & { readonly secrets: SecretsChange } {
  const before = tool.versionInUse === null ? undefined : declarationInUse(tool, versions);
  const narrowed = narrowedTo(access, tool.access);
  return {
    tool: {
      ...tool,
      versionInUse: version,
      waitingVersion: null,
      access: narrowed,
      projects: projectsOfAllowed(tool.projects, narrowed),
      installedApps: installedAppsOfAllowed(tool.installedApps, narrowed),
      people: peopleOfAllowed(tool.people, narrowed),
      accessGivers: giversOfAllowed(tool.accessGivers, narrowed),
      sites: sitesInUse(sites, tool.sites),
    },
    data: dataAsVersionStarts(data, before, { number: version, dataFormat }, at),
    secrets: { deleted: unusableSecrets(declared, secrets) },
  };
}

/** The tool with the version's suggested times, once it may run at them and has none of its own. */
function withTimes(tool: ShelfTool, { background }: Declaration): ShelfTool {
  return tool.schedule === null && tool.access[SCHEDULE_ACCESS] === "allowed"
    ? { ...tool, schedule: background?.schedule ?? null }
    : tool;
}

function withChosenTimes(
  tool: ShelfTool,
  { background }: Declaration,
  schedule: ToolSchedule,
): ShelfTool {
  if (!background?.schedule) {
    throw new ShelfToolRefused(["This version of the tool doesn't run on a schedule."]);
  }
  return { ...tool, schedule: chosenSchedule(schedule) };
}

/** A kept version always has files, so none means it isn't kept. */
function keptFiles<File>(files: readonly File[], version: number): readonly File[] {
  if (files.length === 0) throw versionNotKept(version);
  return files;
}

function notAskedFor(version: number): ShelfToolRefused {
  return new ShelfToolRefused([`Version ${version} doesn't ask for this access.`]);
}

/** The copy, refused when it isn't kept or its shape is newer than the version reads. */
function readableCopy(data: SavedData, copyId: string, dataFormat: number): DataCopy {
  const copy = data.copies.find(({ id }) => id === copyId);
  if (!copy) throw new ShelfToolRefused(["This copy isn't kept any more."]);
  if (copy.dataFormat > dataFormat) {
    throw new ShelfToolRefused([
      "This version can't read the copy, as a later one saved it in a newer shape.",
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
  else if (read.declaration.sites !== null) problems.push(...scriptInHtmlProblems(after));
  problems.push(...referenceProblems(after));
  if (problems.length > 0 || !read.declaration) throw new ShelfToolRefused(problems);
  return { files: after, changed, filesChanged, declaration: read.declaration };
}
