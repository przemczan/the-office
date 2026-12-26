import { randomBytes } from "node:crypto";
import { Injectable } from "@nestjs/common";
import { Schedule } from "../../../platform/schedule/schedule.js";
import { contentTypeOf } from "../domain/content-type.js";
import { OFFICE_FONTS, officeCss, type ToolLook } from "../domain/office-css.js";
import { OFFICE_JS } from "../domain/office-js.js";
import { withoutPeerConnections } from "../domain/peer-connections.js";
import { ShelfToolNotFound, ShelfToolRefused } from "../domain/shelf-tool-refused.js";
import { OFFICE_FONTS_FOLDER } from "../domain/tool-files.js";
import { OfficeFonts } from "../ports/office-fonts.js";
import { ShelfToolRepository } from "../ports/shelf-tool-repository.js";
import { ShelfTools } from "./shelf-tools.js";

const PASS_BYTES = 32;
/** Spec §2.19, "How it is served". */
const PASS_LASTS_MS = 24 * 60 * 60 * 1000;

interface PagePass {
  readonly toolId: string;
  readonly version: number;
  readonly look: ToolLook;
  readonly endsAt: number;
}

export interface GivenPass {
  readonly pass: string;
  readonly version: number;
  /** The path of the file that opens. */
  readonly page: string;
}

export interface PageFile {
  readonly contentType: string;
  readonly content: Uint8Array;
  /** Whether the tool is held to its named sites now, whichever version the pass opened. */
  readonly held: boolean;
}

/** What a pass opens, with whether its tool is held. */
interface OpenedPass extends PagePass {
  readonly held: boolean;
}

/**
 * The page passes, each reading one version's files while a tool is open and nothing else. They are
 * kept in memory: after a restart an open tool is reloaded, which asks for a new one.
 */
@Injectable()
export class ToolPages {
  private readonly passes = new Map<string, PagePass>();

  constructor(
    private readonly tools: ShelfTools,
    private readonly repository: ShelfToolRepository,
    private readonly fonts: OfficeFonts,
    private readonly schedule: Schedule,
  ) {}

  /** A pass for the version in use; refused while the tool is switched off. */
  async open(toolId: string, look: ToolLook): Promise<GivenPass> {
    const tool = await this.tools.get(toolId);
    if (tool.switchedOff) throw new ShelfToolRefused([`${tool.name} is switched off.`]);
    const version = tool.versionInUse;
    if (version === null) {
      throw new ShelfToolRefused([`Version ${tool.waitingVersion} of ${tool.name} waits for you.`]);
    }
    const inUse = (await this.repository.versions(toolId)).find(({ number }) => number === version);
    if (!inUse) throw new ShelfToolNotFound(toolId);
    const now = this.schedule.now().getTime();
    this.dropEnded(now);
    const pass = randomBytes(PASS_BYTES).toString("base64url");
    this.passes.set(pass, { toolId, version, look, endsAt: now + PASS_LASTS_MS });
    return { pass, version, page: inUse.declaration.page };
  }

  /** Ends a pass of the tool as it closes; one that has ended already stays so. */
  close(toolId: string, pass: string): void {
    if (this.passes.get(pass)?.toolId === toolId) this.passes.delete(pass);
  }

  /** The file at `path` below the pass's address, or undefined when it opens nothing. */
  async file(pass: string, path: string): Promise<PageFile | undefined> {
    const opened = await this.opened(pass);
    if (!opened) return undefined;
    const content = await this.contentOf(opened, path);
    if (!content) return undefined;
    const { held } = opened;
    const contentType = contentTypeOf(path);
    const isScript = contentType.startsWith("text/javascript");
    return {
      contentType,
      content: held && isScript ? withoutPeerConnections(content) : content,
      held,
    };
  }

  /** The pass while it lasts and its tool is on the shelf and switched on; else it ends here. */
  private async opened(pass: string): Promise<OpenedPass | undefined> {
    const kept = this.passes.get(pass);
    if (!kept) return undefined;
    const tool = await this.repository.find(kept.toolId);
    const lasts = kept.endsAt > this.schedule.now().getTime();
    if (lasts && tool && !tool.removed && !tool.switchedOff) {
      return { ...kept, held: tool.sites !== null };
    }
    this.passes.delete(pass);
    return undefined;
  }

  private async contentOf(
    { toolId, version, look }: PagePass,
    path: string,
  ): Promise<Uint8Array | undefined> {
    if (path === "office.js") return new TextEncoder().encode(OFFICE_JS);
    if (path === "office.css") return new TextEncoder().encode(officeCss(look));
    const font = OFFICE_FONTS.find((each) => path === `${OFFICE_FONTS_FOLDER}/${each}`);
    if (font !== undefined) return this.fonts.read(font);
    return (await this.repository.file(toolId, version, path))?.content;
  }

  private dropEnded(now: number): void {
    for (const [pass, { endsAt }] of this.passes) if (endsAt <= now) this.passes.delete(pass);
  }
}
