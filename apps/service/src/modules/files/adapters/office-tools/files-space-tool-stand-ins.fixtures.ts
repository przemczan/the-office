import { Injectable, type OnModuleInit } from "@nestjs/common";
import { FILES_SPACE_TOOL_NAMES } from "@the-office/contracts";
import { z } from "zod";
import { CORE_AREA, OfficeToolRegistry } from "../../../engine/index.js";

/** Each hand-written Files space tool's Authority group; list_files_spaces is Core, with none. */
const GROUPS: Readonly<Record<string, "readFiles" | "writeFiles" | undefined>> = {
  [FILES_SPACE_TOOL_NAMES.listFilesSpaces]: undefined,
  [FILES_SPACE_TOOL_NAMES.listFolder]: "readFiles",
  [FILES_SPACE_TOOL_NAMES.readFile]: "readFiles",
  [FILES_SPACE_TOOL_NAMES.search]: "readFiles",
  [FILES_SPACE_TOOL_NAMES.listBin]: "readFiles",
  [FILES_SPACE_TOOL_NAMES.copyToWorktree]: "readFiles",
  [FILES_SPACE_TOOL_NAMES.saveToFilesSpace]: "writeFiles",
};

/**
 * Registers a stand-in for each of the Files space's hand-written tools (`FILES_SPACE_TOOL_NAMES`),
 * with its area and Authority group as Files registers it, for a test app that opens a Role's
 * session without the Files module. Each call answers that it is a stand-in.
 */
export function registerFilesSpaceToolStandIns(registry: OfficeToolRegistry): void {
  for (const name of Object.values(FILES_SPACE_TOOL_NAMES)) {
    const group = GROUPS[name];
    registry.register({
      name,
      area: group === undefined ? CORE_AREA : "filesSpace",
      description: `A stand-in for ${name}.`,
      input: z.object({}).passthrough(),
      ...(group !== undefined && {
        authority: {
          group,
          title: name,
          subject: () => ({ kind: "files-space", id: "stand-in" }),
        },
      }),
      run: () => Promise.resolve({ text: `${name} is a stand-in here.`, isError: false }),
    });
  }
}

/** The stand-ins as a provider: add it to a test app's providers beside `OfficeToolRegistry`. */
@Injectable()
export class FilesSpaceToolStandIns implements OnModuleInit {
  constructor(private readonly registry: OfficeToolRegistry) {}

  onModuleInit(): void {
    registerFilesSpaceToolStandIns(this.registry);
  }
}
